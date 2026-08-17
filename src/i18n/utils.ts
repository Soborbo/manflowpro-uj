import en from './en.json';
import hu from './hu.json';
import { config } from '../config';

type NestedKeyOf<T> = T extends object
  ? { [K in keyof T & string]: T[K] extends object
      ? `${K}.${NestedKeyOf<T[K]>}`
      : K
    }[keyof T & string]
  : never;

/** Dotted paths whose value is an array — arrays terminate the recursion. */
type ArrayKeyOf<T> = T extends object
  ? { [K in keyof T & string]: T[K] extends readonly unknown[]
      ? K
      : T[K] extends object
        ? `${K}.${ArrayKeyOf<T[K]>}`
        : never
    }[keyof T & string]
  : never;

type TranslationKey = NestedKeyOf<typeof en>;
type ArrayTranslationKey = ArrayKeyOf<typeof en>;

type Vars = Record<string, string | number>;

/**
 * Locale files are allowed to be PARTIAL. resolve() falls back to English per
 * key, not per file, so a new locale can ship only the pages it actually
 * covers and grow into the rest — which is why this is not `typeof en`.
 * `en` stays the completeness contract: TranslationKey is derived from it.
 */
const translations: Record<string, unknown> = { en, hu };

const isDev = import.meta.env?.DEV === true;

function getNestedValue(obj: Record<string, unknown>, path: string): unknown {
  return path.split('.').reduce<unknown>((acc, key) => {
    if (acc && typeof acc === 'object' && key in (acc as Record<string, unknown>)) {
      return (acc as Record<string, unknown>)[key];
    }
    return undefined;
  }, obj);
}

/** Resolve a key against the active locale, then fall back to English. */
function resolve(key: string): unknown {
  const locale = config.locale.split('-')[0];
  const dict = translations[locale] ?? translations.en ?? en;
  const value = getNestedValue(dict as unknown as Record<string, unknown>, key);
  return value === undefined
    ? getNestedValue(en as unknown as Record<string, unknown>, key)
    : value;
}

/** Loud in dev, silent in production — a missing key is an authoring bug. */
function warnMissing(key: string, reason: string): void {
  if (isDev) console.warn(`[i18n] ${reason}: "${key}"`);
}

/** Values every string may reference without the caller passing them. */
function defaultVars(): Vars {
  return {
    year: new Date().getFullYear(),
    companyName: config.name,
    phone: config.contact.phoneDisplay,
    email: config.contact.email,
    sla: config.forms.responseSla,
  };
}

function interpolate(text: string, vars: Vars): string {
  let result = text;
  for (const [k, v] of Object.entries(vars)) {
    result = result.replaceAll(`{${k}}`, String(v));
  }
  return result;
}

/** Arrays hold strings and objects of strings; every leaf gets interpolated. */
function interpolateDeep(value: unknown, vars: Vars): unknown {
  if (typeof value === 'string') return interpolate(value, vars);
  if (Array.isArray(value)) return value.map(item => interpolateDeep(item, vars));
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .map(([k, v]) => [k, interpolateDeep(v, vars)]),
    );
  }
  return value;
}

/**
 * Get a nested array value from translations (for structured data like steps).
 * Interpolates the same placeholders as t(), including nested object values.
 */
export function tArray<T = unknown>(key: ArrayTranslationKey, vars?: Vars): T[] {
  const value = resolve(key);
  if (!Array.isArray(value)) {
    warnMissing(key, 'missing array');
    return [];
  }
  return interpolateDeep(value, { ...defaultVars(), ...vars }) as T[];
}

/**
 * Translation helper. Interpolates {year}, {companyName}, {phone}, {email},
 * {sla} and any caller-supplied vars such as {area}.
 */
export function t(key: TranslationKey, vars?: Vars): string {
  const value = resolve(key);

  if (typeof value !== 'string') {
    warnMissing(key, value === undefined ? 'missing key' : 'key is not a string');
    // Dev surfaces the path so the gap is obvious; production renders nothing
    // rather than leaking a dotted key into customer-facing copy.
    return isDev ? key : '';
  }

  return interpolate(value, { ...defaultVars(), ...vars });
}
