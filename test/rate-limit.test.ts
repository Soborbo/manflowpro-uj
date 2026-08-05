import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { checkRateLimit, type RateLimiterBinding } from '../src/lib/forms/rate-limit';
import { findRecentSubmission, markSubmitted } from '../src/lib/forms/dedupe';

interface KvOpts {
  failGet?: boolean;
  failPut?: boolean;
}

interface FakeKv {
  kv: KVNamespace;
  store: Map<string, string>;
  ttls: Map<string, number>;
}

function fakeKv(opts: KvOpts = {}, seed: Record<string, string> = {}): FakeKv {
  const store = new Map<string, string>(Object.entries(seed));
  const ttls = new Map<string, number>();
  const kv = {
    async get(key: string) {
      if (opts.failGet) throw new Error('KV read unavailable');
      return store.get(key) ?? null;
    },
    async put(key: string, value: string, options?: { expirationTtl?: number }) {
      if (opts.failPut) throw new Error('KV write unavailable');
      store.set(key, value);
      if (options?.expirationTtl) ttls.set(key, options.expirationTtl);
    },
    async delete(key: string) {
      store.delete(key);
    },
  } as unknown as KVNamespace;
  return { kv, store, ttls };
}

let errors: string[];

beforeEach(() => {
  errors = [];
  vi.spyOn(console, 'error').mockImplementation((line: unknown) => {
    errors.push(String(line));
  });
});

afterEach(() => vi.restoreAllMocks());

const reported = () => errors.map((line) => {
  try {
    return (JSON.parse(line) as { code?: string }).code ?? '';
  } catch {
    return '';
  }
});

describe('checkRateLimit — KV path', () => {
  it('counts up to the limit and then denies', async () => {
    const { kv } = fakeKv();
    for (let i = 0; i < 3; i++) {
      expect((await checkRateLimit(kv, '1.2.3.4', 3)).allowed).toBe(true);
    }
    expect(await checkRateLimit(kv, '1.2.3.4', 3)).toMatchObject({ allowed: false, remaining: 0 });
  });

  it('does NOT slide the window forward on every hit', async () => {
    const now = Date.now();
    vi.spyOn(Date, 'now').mockReturnValue(now);
    const { kv, store, ttls } = fakeKv();

    await checkRateLimit(kv, '1.2.3.4', 5, 3600);
    const firstResetAt = (JSON.parse(store.get('rate:1.2.3.4')!) as { resetAt: number }).resetAt;

    // 59 minutes later the window must still end where it originally did.
    vi.spyOn(Date, 'now').mockReturnValue(now + 59 * 60 * 1000);
    await checkRateLimit(kv, '1.2.3.4', 5, 3600);
    const secondResetAt = (JSON.parse(store.get('rate:1.2.3.4')!) as { resetAt: number }).resetAt;

    expect(secondResetAt).toBe(firstResetAt);
    // The physical TTL shrinks with the remaining window instead of being reset to a full hour.
    expect(ttls.get('rate:1.2.3.4')).toBeLessThan(3600);
  });

  it('starts a fresh window once the stored one has expired', async () => {
    const now = Date.now();
    vi.spyOn(Date, 'now').mockReturnValue(now);
    const { kv } = fakeKv({}, { 'rate:1.2.3.4': JSON.stringify({ count: 5, resetAt: now - 1 }) });
    expect(await checkRateLimit(kv, '1.2.3.4', 5, 3600)).toMatchObject({ allowed: true, remaining: 4 });
  });

  it('treats an unparseable stored value as an empty window rather than throwing', async () => {
    const { kv } = fakeKv({}, { 'rate:1.2.3.4': 'not json' });
    expect((await checkRateLimit(kv, '1.2.3.4')).allowed).toBe(true);
  });
});

describe('checkRateLimit — doctrine: fail OPEN', () => {
  it('lets the lead through and reports when the KV read throws', async () => {
    const { kv } = fakeKv({ failGet: true });
    expect(await checkRateLimit(kv, '1.2.3.4')).toMatchObject({ allowed: true, degraded: true });
    expect(reported()).toContain('KV-READ-001');
  });

  it('lets the lead through and reports when the KV write throws', async () => {
    const { kv } = fakeKv({ failPut: true });
    expect(await checkRateLimit(kv, '1.2.3.4')).toMatchObject({ allowed: true, degraded: true });
    expect(reported()).toContain('KV-WRITE-001');
  });

  it('lets the lead through and reports when the binding is missing entirely', async () => {
    expect(await checkRateLimit(undefined, '1.2.3.4')).toMatchObject({ allowed: true, degraded: true });
    expect(reported()).toContain('KV-BIND-001');
  });
});

describe('checkRateLimit — Cloudflare Rate Limiting binding', () => {
  it('is preferred over KV when present', async () => {
    const limit = vi.fn(async () => ({ success: false }));
    const limiter: RateLimiterBinding = { limit };
    const { kv, store } = fakeKv();

    expect(await checkRateLimit(kv, '1.2.3.4', 5, 3600, limiter)).toMatchObject({ allowed: false });
    expect(limit).toHaveBeenCalledWith({ key: '1.2.3.4' });
    // KV must not be touched when the atomic backend answered.
    expect(store.size).toBe(0);
  });

  it('fails open when the binding throws', async () => {
    const limiter: RateLimiterBinding = { limit: async () => { throw new Error('binding down'); } };
    expect(await checkRateLimit(undefined, '1.2.3.4', 5, 3600, limiter)).toMatchObject({ allowed: true, degraded: true });
  });
});

describe('dedupe', () => {
  it('reports no recent submission until one is marked', async () => {
    const { kv } = fakeKv();
    expect(await findRecentSubmission(kv, 'jane@example.com', 'contact')).toBeNull();
    await markSubmitted(kv, 'jane@example.com', 'contact', 'evt-1');
    expect(await findRecentSubmission(kv, 'jane@example.com', 'contact')).toBe('evt-1');
  });

  it('stores the fingerprint hashed — no raw email ever becomes a KV key', async () => {
    const { kv, store } = fakeKv();
    await markSubmitted(kv, 'jane@example.com', 'contact', 'evt-1');
    const key = [...store.keys()][0];
    expect(key).toMatch(/^dedup:[0-9a-f]{64}$/);
    expect(key).not.toContain('jane');
  });

  it('is case- and whitespace-insensitive on the address', async () => {
    const { kv } = fakeKv();
    await markSubmitted(kv, 'Jane@Example.com', 'contact', 'evt-1');
    expect(await findRecentSubmission(kv, ' jane@example.com ', 'contact')).toBe('evt-1');
  });

  it('separates form ids', async () => {
    const { kv } = fakeKv();
    await markSubmitted(kv, 'jane@example.com', 'contact', 'evt-1');
    expect(await findRecentSubmission(kv, 'jane@example.com', 'quote')).toBeNull();
  });

  it('never lets a KV outage look like a duplicate', async () => {
    const { kv } = fakeKv({ failGet: true });
    expect(await findRecentSubmission(kv, 'jane@example.com', 'contact')).toBeNull();
    expect(reported()).toContain('KV-READ-001');
  });

  it('never throws when the mark write fails', async () => {
    const { kv } = fakeKv({ failPut: true });
    await expect(markSubmitted(kv, 'jane@example.com', 'contact', 'evt-1')).resolves.toBeUndefined();
    expect(reported()).toContain('KV-WRITE-001');
  });

  it('clamps the TTL to the KV floor of 60s', async () => {
    const { kv, ttls } = fakeKv();
    await markSubmitted(kv, 'jane@example.com', 'contact', 'evt-1', 5);
    expect([...ttls.values()][0]).toBe(60);
  });
});
