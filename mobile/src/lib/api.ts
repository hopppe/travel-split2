import Constants from 'expo-constants';
import * as SecureStore from 'expo-secure-store';

/** Error with a stable code; errors.ts maps codes to translated messages. */
export class AppError extends Error {
  constructor(
    public code: string,
    message?: string,
    public status = 0,
    public data: Record<string, any> = {},
  ) {
    super(message ?? code);
  }
}

export const API_URL: string = (Constants.expoConfig?.extra as any)?.apiUrl ?? 'https://equisplit-sigma.vercel.app';
const TOKEN_KEY = 'equisplit_session';
const TIMEOUT_MS = 15000;

let token: string | null | undefined;

export async function getToken(): Promise<string | null> {
  if (token === undefined) token = await SecureStore.getItemAsync(TOKEN_KEY).catch(() => null);
  return token ?? null;
}

export async function setToken(t: string | null) {
  token = t;
  if (t) await SecureStore.setItemAsync(TOKEN_KEY, t, { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK });
  else await SecureStore.deleteItemAsync(TOKEN_KEY).catch(() => {});
}

/** Called when the server says the session is gone (set by session.ts). */
let onUnauthorized: (() => void) | null = null;
export const setUnauthorizedHandler = (fn: () => void) => (onUnauthorized = fn);

export async function api<T = any>(method: string, path: string, body?: unknown, opts: { auth?: boolean } = {}): Promise<T> {
  const headers: Record<string, string> = { accept: 'application/json' };
  if (body !== undefined) headers['content-type'] = 'application/json';
  const t = opts.auth === false ? null : await getToken();
  if (t) headers.authorization = `Bearer ${t}`;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  let res: Response;
  try {
    res = await fetch(`${API_URL}/api/${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal: ctrl.signal });
  } catch (e) {
    throw new AppError('offline', (e as Error)?.message);
  } finally {
    clearTimeout(timer);
  }
  let data: any = {};
  try {
    data = await res.json();
  } catch {
    // empty or non-JSON body
  }
  if (!res.ok) {
    const code = typeof data?.error === 'string' ? data.error : res.status >= 500 ? 'server' : 'error';
    // Only a rejection of the token still in use means we were signed out. A request that left with an
    // older token (e.g. a guest that just signed in to an account, whose row is now gone) is ignored.
    if (res.status === 401 && code === 'auth' && t && t === (await getToken())) onUnauthorized?.();
    throw new AppError(code, `${method} ${path} -> ${res.status}`, res.status, data);
  }
  return data as T;
}
