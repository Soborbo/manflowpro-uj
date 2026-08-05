/**
 * Structured JSON logging with request correlation.
 *
 * The id is exposed so the route can thread the SAME value into the submission
 * pipeline's error reports — otherwise a single lead's logs and its
 * SHEETS/EMAIL/CRM reports cannot be joined.
 */

export interface RequestLogger {
  readonly requestId: string;
  info(message: string, data?: Record<string, unknown>): void;
  warn(message: string, data?: Record<string, unknown>): void;
  error(message: string, data?: Record<string, unknown>): void;
}

export function newRequestId(): string {
  return crypto.randomUUID().slice(0, 12);
}

export function createLogger(requestId?: string): RequestLogger {
  const id = requestId || newRequestId();

  return {
    requestId: id,
    info: (message: string, data?: Record<string, unknown>) => {
      console.log(JSON.stringify({ level: 'info', requestId: id, message, ...data, timestamp: new Date().toISOString() }));
    },
    warn: (message: string, data?: Record<string, unknown>) => {
      console.warn(JSON.stringify({ level: 'warn', requestId: id, message, ...data, timestamp: new Date().toISOString() }));
    },
    error: (message: string, data?: Record<string, unknown>) => {
      console.error(JSON.stringify({ level: 'error', requestId: id, message, ...data, timestamp: new Date().toISOString() }));
    },
  };
}
