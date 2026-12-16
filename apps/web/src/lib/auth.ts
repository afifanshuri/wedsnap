import type {
  AuthLoginInput,
  AuthRegisterInput,
  AuthSessionResponse,
  HostUser,
} from '@wedsnap/shared';

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';
export const AUTH_COOKIE_NAME = 'wedsnap_host_token';
const TOKEN_STORAGE_KEY = AUTH_COOKIE_NAME;
const AUTH_COOKIE_MAX_AGE_SECONDS = 604800; // 7 days
export const AUTH_CHANGE_EVENT = 'wedsnap-auth-change';

export class AuthApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'AuthApiError';
    this.status = status;
  }
}

function notifyAuthChange(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(AUTH_CHANGE_EVENT));
  }
}

function getAuthCookie(): string | null {
  if (typeof document === 'undefined') return null;
  const prefix = `${AUTH_COOKIE_NAME}=`;
  const cookies = document.cookie ? document.cookie.split('; ') : [];
  for (const cookie of cookies) {
    if (cookie.startsWith(prefix)) {
      const raw = cookie.slice(prefix.length);
      try {
        const decoded = decodeURIComponent(raw).trim();
        return decoded.length > 0 ? decoded : null;
      } catch {
        return raw.trim().length > 0 ? raw.trim() : null;
      }
    }
  }
  return null;
}

function setAuthCookie(token: string): void {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;
  const secure = window.location.protocol === 'https:' ? '; Secure' : '';
  document.cookie = `${AUTH_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; SameSite=Lax; Max-Age=${AUTH_COOKIE_MAX_AGE_SECONDS}${secure}`;
}

function clearAuthCookie(): void {
  if (typeof document === 'undefined') return;
  document.cookie = `${AUTH_COOKIE_NAME}=; Path=/; SameSite=Lax; Max-Age=0`;
}

export function getAuthToken(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const rawStorageToken = window.localStorage.getItem(TOKEN_STORAGE_KEY);
    const storageToken =
      rawStorageToken && rawStorageToken.trim().length > 0 ? rawStorageToken : null;
    const cookieToken = getAuthCookie();

    if (storageToken) {
      if (!cookieToken) {
        setAuthCookie(storageToken);
      }
      return storageToken;
    }

    if (cookieToken) {
      window.localStorage.setItem(TOKEN_STORAGE_KEY, cookieToken);
      return cookieToken;
    }

    return null;
  } catch {
    return getAuthCookie();
  }
}

export function setAuthToken(token: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
  } catch {
    // Ignore storage quota / private-mode restrictions
  }
  setAuthCookie(token);
  notifyAuthChange();
}

export function clearAuthToken(): void {
  if (typeof window === 'undefined') return;
  let hadToken = Boolean(getAuthCookie());
  try {
    if (window.localStorage.getItem(TOKEN_STORAGE_KEY) !== null) {
      hadToken = true;
    }
    window.localStorage.removeItem(TOKEN_STORAGE_KEY);
  } catch {
    // Ignore storage restrictions
  }
  clearAuthCookie();
  if (hadToken) {
    notifyAuthChange();
  }
}

export function getAuthHeaders(): Record<string, string> {
  const token = getAuthToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

/**
 * SEC-3: Strictly validate relative redirect paths to prevent open redirects.
 * Rejects protocol-relative URLs (//evil.com), backslashes, and absolute URLs.
 */
export function sanitizeRedirectPath(
  nextPath: string | null | undefined,
  fallback = '/dashboard'
): string {
  if (!nextPath) return fallback;
  const trimmed = nextPath.trim();
  if (
    !trimmed.startsWith('/') ||
    trimmed.startsWith('//') ||
    trimmed.includes('\\') ||
    /[\x00-\x1F\x7F]/.test(trimmed)
  ) {
    return fallback;
  }
  return trimmed;
}

async function parseAuthResponse<T>(res: Response): Promise<T> {
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new AuthApiError(body.error || `Request failed (${res.status})`, res.status);
  }
  return res.json() as Promise<T>;
}

export async function fetchCurrentHost(): Promise<HostUser | null> {
  const token = getAuthToken();
  if (!token) {
    clearAuthToken();
    return null;
  }

  try {
    const res = await fetch(`${API_BASE_URL}/api/auth/me`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
    });
    if (res.status === 401 || res.status === 403) {
      clearAuthToken();
      return null;
    }
    if (!res.ok) return null;
    const data = (await res.json()) as { user?: HostUser };
    return data.user ?? null;
  } catch {
    return null;
  }
}

export async function registerHost(input: AuthRegisterInput): Promise<AuthSessionResponse> {
  const res = await fetch(`${API_BASE_URL}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  const session = await parseAuthResponse<AuthSessionResponse>(res);
  setAuthToken(session.accessToken);
  return session;
}

export async function loginHost(input: AuthLoginInput): Promise<AuthSessionResponse> {
  const res = await fetch(`${API_BASE_URL}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  const session = await parseAuthResponse<AuthSessionResponse>(res);
  setAuthToken(session.accessToken);
  return session;
}

export async function loginDemoHost(): Promise<AuthSessionResponse> {
  const res = await fetch(`${API_BASE_URL}/api/auth/demo`, {
    method: 'POST',
  });
  const session = await parseAuthResponse<AuthSessionResponse>(res);
  setAuthToken(session.accessToken);
  return session;
}

export async function loginDemoAdmin(): Promise<AuthSessionResponse> {
  const res = await fetch(`${API_BASE_URL}/api/auth/demo-admin`, {
    method: 'POST',
  });
  const session = await parseAuthResponse<AuthSessionResponse>(res);
  setAuthToken(session.accessToken);
  return session;
}

export async function logoutHost(): Promise<void> {
  const headers = getAuthHeaders();
  clearAuthToken();
  try {
    await fetch(`${API_BASE_URL}/api/auth/logout`, {
      method: 'POST',
      headers,
    });
  } catch {
    // Token is already cleared locally
  }
}
