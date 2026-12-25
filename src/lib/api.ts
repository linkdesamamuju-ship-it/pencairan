import { getFreshFirebaseIdToken } from './firebase.ts';

// In-memory ONLY local session token (never localStorage or sessionStorage)
let inMemoryLocalToken: string | null = null;
let authMode: 'google' | 'local' | null = null;

export function setApiLocalSession(token: string) {
  inMemoryLocalToken = token;
  authMode = 'local';
}

export function setApiGoogleSession() {
  inMemoryLocalToken = null;
  authMode = 'google';
}

export function clearApiSession() {
  inMemoryLocalToken = null;
  authMode = null;
}

export function getApiAuthMode() {
  return authMode;
}

export async function resolveBearerToken(): Promise<string | null> {
  if (authMode === 'local' && inMemoryLocalToken) {
    return inMemoryLocalToken;
  }
  if (authMode === 'google') {
    return getFreshFirebaseIdToken();
  }
  return null;
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export async function apiFetch<T>(
  url: string,
  options: RequestInit = {},
  overrideToken?: string
): Promise<T> {
  const token = overrideToken ?? (await resolveBearerToken());
  const headers = new Headers(options.headers);
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  if (options.body && typeof options.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(url, { ...options, headers });
  let payload: unknown = null;
  try {
    payload = await res.json();
  } catch {
    payload = null;
  }

  if (!res.ok) {
    const errMsg =
      payload && typeof payload === 'object' && 'error' in payload && typeof (payload as { error: unknown }).error === 'string'
        ? (payload as { error: string }).error
        : `Permintaan gagal (${res.status}).`;
    throw new ApiError(errMsg, res.status);
  }
  return payload as T;
}
