/** Controllable stand-in for `@/features/auth/context/AuthContext` used in unit tests. */
export interface StubAuthUser {
  id: string;
  sub: string;
  email: string;
  firstName: string;
  lastName: string;
  username: string;
  bio: string;
  address: string;
  imageUrl: string;
  createdAt: string;
  updatedAt: string;
}

export interface StubAuth {
  userId: string | null;
  isLoaded: boolean;
}

export interface StubUserState {
  user: StubAuthUser | null;
  isLoaded: boolean;
}

export interface UseAuthStubResult {
  readonly userId: string | null;
  readonly isLoaded: boolean;
  readonly isAuthenticated: boolean;
  readonly getToken: () => Promise<string | null>;
  readonly signOut: (redirectUrl?: string) => Promise<void>;
}

export interface UseUserStubResult {
  readonly user: StubAuthUser | null;
  readonly isLoaded: boolean;
  readonly isSignedIn: boolean;
  readonly reload: () => Promise<void>;
}

export const authState: StubAuth = { userId: null, isLoaded: true };
export const userState: StubUserState = { user: null, isLoaded: true };

const stubGetToken = async (): Promise<string | null> => 'tok-test';
const stubSignOut = async (_redirectUrl?: string): Promise<void> => undefined;
const stubReload = async (): Promise<void> => undefined;

export function useAuth(): UseAuthStubResult {
  return {
    userId: authState.userId,
    isLoaded: authState.isLoaded,
    isAuthenticated: authState.userId !== null,
    getToken: stubGetToken,
    signOut: stubSignOut,
  };
}

export function useUser(): UseUserStubResult {
  return {
    user: userState.user,
    isLoaded: userState.isLoaded,
    isSignedIn: userState.user !== null,
    reload: stubReload,
  };
}

export function AuthProvider({ children }: { readonly children?: unknown }): unknown {
  return children ?? null;
}

export function SignOutButton({ children }: { readonly children?: unknown }): unknown {
  return children ?? null;
}
