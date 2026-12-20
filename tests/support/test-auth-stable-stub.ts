/**
 * AuthContext stand-in whose `getToken` and hook object keep one identity across
 * renders, matching the real hook. Components that list `getToken` as an effect
 * dependency would otherwise refetch forever.
 */
import type { UseAuthStubResult, UseUserStubResult } from './test-auth-stub';

const stableAuth: UseAuthStubResult = {
  userId: 'user-1',
  isLoaded: true,
  isAuthenticated: true,
  getToken: async (): Promise<string | null> => 'tok-test',
  signOut: async (): Promise<void> => undefined,
};

const stableUser: UseUserStubResult = {
  user: null,
  isLoaded: true,
  isSignedIn: false,
  reload: async (): Promise<void> => undefined,
};

export function useAuth(): UseAuthStubResult {
  return stableAuth;
}

export function useUser(): UseUserStubResult {
  return stableUser;
}

export function AuthProvider({ children }: { readonly children?: unknown }): unknown {
  return children ?? null;
}

export function SignOutButton({ children }: { readonly children?: unknown }): unknown {
  return children ?? null;
}
