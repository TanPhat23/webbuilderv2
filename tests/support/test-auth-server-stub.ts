/** Controllable stand-in for `@/features/auth/server/session`. */
import type { StubAuthUser } from './test-auth-stub';

export interface StubServerAuthState {
  userId: string | null;
  sessionId: string | null;
  token: string | null;
  user: StubAuthUser | null;
}

export interface ServerAuthResult {
  readonly isAuthenticated: boolean;
  readonly userId: string | null;
  readonly sessionId: string | null;
  readonly user: StubAuthUser | null;
  readonly getToken: () => Promise<string | null>;
}

export const serverAuth: StubServerAuthState = {
  userId: 'user-1',
  sessionId: 'sess-1',
  token: 'tok-1',
  user: null,
};

export async function auth(): Promise<ServerAuthResult> {
  const isAuthenticated = serverAuth.userId !== null;
  return {
    isAuthenticated,
    userId: isAuthenticated ? serverAuth.userId : null,
    sessionId: isAuthenticated ? serverAuth.sessionId : null,
    user: isAuthenticated ? serverAuth.user : null,
    getToken: async (): Promise<string | null> => (isAuthenticated ? serverAuth.token : null),
  };
}

export function validateSafeRedirect(raw: string | null | undefined): string {
  if (typeof raw !== 'string') return '/';
  const trimmed = raw.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.includes('\\')) {
    return '/';
  }
  return trimmed;
}

export function encryptCookiePayload(payload: unknown, _secret?: string): string {
  return JSON.stringify(payload);
}

export function decryptCookiePayload(encoded: string, _secret?: string): unknown {
  try {
    return JSON.parse(encoded) as unknown;
  } catch {
    return null;
  }
}

export async function setSessionCookies(): Promise<void> {
  // no-op in unit test stub
}

export async function clearSessionCookies(): Promise<void> {
  // no-op in unit test stub
}
