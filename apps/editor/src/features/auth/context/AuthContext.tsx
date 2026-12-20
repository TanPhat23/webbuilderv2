import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { z } from "zod";
import fetchToken, { clearTokenCache } from "@/services/token";
import { AuthUserSchema, type AuthUser } from "../types";

export type { AuthUser };

const SessionResponseSchema = z.object({
  isAuthenticated: z.boolean(),
  user: AuthUserSchema.nullable(),
});

const LogoutResponseSchema = z.object({
  redirectUrl: z.string().min(1),
});

export interface AuthContextValue {
  readonly user: AuthUser | null;
  readonly userId: string | null;
  readonly isLoaded: boolean;
  readonly isAuthenticated: boolean;
  readonly isSignedIn: boolean;
  readonly reload: () => Promise<void>;
  readonly getToken: () => Promise<string | null>;
  readonly signOut: (redirectUrl?: string) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function sanitizeClientRedirect(url: string): string {
  const trimmed = url.trim();
  if (!trimmed) {
    return "/";
  }
  if (
    trimmed.startsWith("/") &&
    !trimmed.startsWith("//") &&
    !trimmed.includes("\\")
  ) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
  } catch {
    return "/";
  }
  return "/";
}

export function AuthProvider({
  children,
}: {
  readonly children: React.ReactNode;
}): React.ReactElement {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isLoaded, setIsLoaded] = useState(false);
  const fetchPromiseRef = useRef<Promise<void> | null>(null);

  const reload = useCallback(async (): Promise<void> => {
    if (fetchPromiseRef.current) {
      return fetchPromiseRef.current;
    }

    const run = (async (): Promise<void> => {
      try {
        const response = await fetch("/api/auth/session", {
          method: "GET",
          credentials: "include",
          cache: "no-store",
        });
        if (!response.ok) {
          setUser(null);
          clearTokenCache();
          return;
        }
        const raw: unknown = await response.json();
        const parsed = SessionResponseSchema.safeParse(raw);
        if (!parsed.success || !parsed.data.isAuthenticated) {
          setUser(null);
          clearTokenCache();
          return;
        }
        setUser(parsed.data.user);
      } catch (error) {
        console.error("[auth] Failed to fetch session:", error);
        setUser(null);
      } finally {
        setIsLoaded(true);
        fetchPromiseRef.current = null;
      }
    })();

    fetchPromiseRef.current = run;
    return run;
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const getToken = useCallback(async (): Promise<string | null> => {
    try {
      return await fetchToken();
    } catch {
      return null;
    }
  }, []);

  const signOut = useCallback(async (redirectUrl?: string): Promise<void> => {
    clearTokenCache();
    let target = redirectUrl ? sanitizeClientRedirect(redirectUrl) : "/";
    try {
      const response = await fetch("/api/auth/logout", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          redirectUrl ? { redirect: redirectUrl } : {},
        ),
      });
      if (response.ok) {
        const raw: unknown = await response.json();
        const parsed = LogoutResponseSchema.safeParse(raw);
        if (parsed.success) {
          target = sanitizeClientRedirect(parsed.data.redirectUrl);
        }
      }
    } catch (error) {
      console.error("[auth] Sign-out request failed:", error);
    } finally {
      setUser(null);
    }

    if (typeof window !== "undefined") {
      window.location.assign(target);
    }
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      userId: user?.id ?? null,
      isLoaded,
      isAuthenticated: Boolean(user),
      isSignedIn: Boolean(user),
      reload,
      getToken,
      signOut,
    }),
    [user, isLoaded, reload, getToken, signOut],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

function useAuthContext(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth/useUser must be used within an AuthProvider");
  }
  return ctx;
}

export function useAuth(): {
  readonly userId: string | null;
  readonly isLoaded: boolean;
  readonly isAuthenticated: boolean;
  readonly getToken: () => Promise<string | null>;
  readonly signOut: (redirectUrl?: string) => Promise<void>;
} {
  const { userId, isLoaded, isAuthenticated, getToken, signOut } =
    useAuthContext();
  return { userId, isLoaded, isAuthenticated, getToken, signOut };
}

export function useUser(): {
  readonly user: AuthUser | null;
  readonly isLoaded: boolean;
  readonly isSignedIn: boolean;
  readonly reload: () => Promise<void>;
} {
  const { user, isLoaded, isSignedIn, reload } = useAuthContext();
  return { user, isLoaded, isSignedIn, reload };
}

export function SignOutButton({
  redirectUrl,
  children,
}: {
  readonly redirectUrl?: string;
  readonly children: React.ReactElement<{
    readonly onClick?: (event: React.MouseEvent<HTMLElement>) => void;
  }>;
}): React.ReactElement {
  const { signOut } = useAuth();
  const originalOnClick = children.props.onClick;

  return React.cloneElement(children, {
    onClick: (event: React.MouseEvent<HTMLElement>) => {
      originalOnClick?.(event);
      void signOut(redirectUrl);
    },
  });
}
