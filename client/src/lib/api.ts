import { auth as firebaseAuth, isFirebaseClientConfigured } from './firebase';

const API_BASE = import.meta.env.VITE_API_BASE_URL || '/api';
const LOCAL_TOKEN_KEY = 'zw_auth_token';

export function getStoredToken(): string | null {
  return localStorage.getItem(LOCAL_TOKEN_KEY);
}

export function setStoredToken(token: string | null): void {
  if (token) {
    localStorage.setItem(LOCAL_TOKEN_KEY, token);
  } else {
    localStorage.removeItem(LOCAL_TOKEN_KEY);
  }
}

async function resolveAuthToken(): Promise<string | null> {
  if (isFirebaseClientConfigured && firebaseAuth?.currentUser) {
    return firebaseAuth.currentUser.getIdToken();
  }
  return getStoredToken();
}

export async function apiRequest<T = any>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const token = await resolveAuthToken();
  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  const contentType = res.headers.get('content-type') || '';
  if (!res.ok) {
    let message = `Request failed with status ${res.status}`;
    if (contentType.includes('application/json')) {
      const data = await res.json().catch(() => null);
      if (data?.error) message = data.error;
    } else {
      const text = await res.text().catch(() => '');
      if (text) message = text;
    }
    throw new Error(message);
  }

  if (contentType.includes('application/json')) {
    return res.json();
  }
  return (await res.text()) as unknown as T;
}

export function getApiBaseUrl(): string {
  return API_BASE;
}
