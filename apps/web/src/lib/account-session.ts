/**
 * The account session in the browser (006, research R1): an opaque token in localStorage, sent in
 * `Authorization` to /v1/account and nowhere else. No cookie, ever. Only the account islands may
 * import this module (`pnpm boundaries`), so the tool pages never read the session (FR-052).
 */
import { API_URL } from './config.ts';
import { readPref, removePref, writePref } from './storage.ts';

export const SESSION_KEY = 'urlkit.account.session';

export const sessionToken = () => readPref(SESSION_KEY);
export const saveSession = (token: string) => writePref(SESSION_KEY, token);
export const forgetSession = () => removePref(SESSION_KEY);

/** Calls `fn` when another tab signs in or out (the `storage` event). */
export function onSessionChange(fn: (token: string | null) => void): () => void {
  const listener = (event: StorageEvent) => {
    if (event.key === SESSION_KEY || event.key === null) fn(sessionToken());
  };
  window.addEventListener('storage', listener);
  return () => window.removeEventListener('storage', listener);
}

export type AccountResponse<T> =
  | { kind: 'ok'; status: number; value: T }
  | {
      kind: 'error';
      status: number;
      code: string;
      params: Record<string, number>;
      retryAfter: number;
    }
  | { kind: 'network' };

/** A request to /v1/account, with the session when there is one. */
export async function accountFetch<T>(
  path: string,
  { method = 'GET', body }: { method?: string; body?: unknown } = {},
): Promise<AccountResponse<T>> {
  const token = sessionToken();
  const headers: Record<string, string> = {};
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (token) headers.authorization = `Bearer ${token}`;
  let res: Response;
  try {
    res = await fetch(`${API_URL}/v1/account${path}`, {
      method,
      headers,
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      referrerPolicy: 'no-referrer',
      credentials: 'omit',
    });
  } catch {
    return { kind: 'network' };
  }
  const text = await res.text();
  let value:
    | (T & {
        code?: string;
        message?: { params?: Record<string, number> };
        retryAfterSeconds?: number;
      })
    | undefined;
  try {
    value = text ? JSON.parse(text) : undefined;
  } catch {
    // Something other than the API answered (a captive portal, a proxy's page): no connection.
    // An error page keeps its status, like accountFile().
    if (res.ok) return { kind: 'network' };
  }
  if (res.ok) return { kind: 'ok', status: res.status, value: value as T };
  return {
    kind: 'error',
    status: res.status,
    code: value?.code ?? 'internal.error',
    params: value?.message?.params ?? {},
    retryAfter: retryAfterOf(res, value?.retryAfterSeconds),
  };
}

/** The wait the API asked for: the header, then the body of a refused quota, then a minute. */
function retryAfterOf(res: Response, fromBody: unknown): number {
  const header = Number(res.headers.get('Retry-After') ?? NaN);
  if (Number.isFinite(header) && header >= 0) return header;
  return typeof fromBody === 'number' ? fromBody : 60;
}

/**
 * A file from /v1/account (008: the history report), with the session. Errors keep the JSON body
 * of every account response; the file itself is never parsed.
 */
export async function accountFile(
  path: string,
): Promise<{ kind: 'ok'; blob: Blob } | Exclude<AccountResponse<never>, { kind: 'ok' }>> {
  const token = sessionToken();
  let res: Response;
  try {
    res = await fetch(`${API_URL}/v1/account${path}`, {
      headers: token ? { authorization: `Bearer ${token}` } : {},
      referrerPolicy: 'no-referrer',
      credentials: 'omit',
    });
  } catch {
    return { kind: 'network' };
  }
  if (res.ok) return { kind: 'ok', blob: await res.blob() };
  const value = (await res.json().catch(() => undefined)) as
    | { code?: string; message?: { params?: Record<string, number> }; retryAfterSeconds?: number }
    | undefined;
  return {
    kind: 'error',
    status: res.status,
    code: value?.code ?? 'internal.error',
    params: value?.message?.params ?? {},
    retryAfter: retryAfterOf(res, value?.retryAfterSeconds),
  };
}
