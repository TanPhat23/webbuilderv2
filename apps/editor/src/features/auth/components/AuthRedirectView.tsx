import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Loader2 } from "lucide-react";

const ERROR_MESSAGES: Readonly<Record<string, string>> = {
  oauth_error: "Sign-in was cancelled or denied by the identity provider.",
  invalid_callback: "The sign-in callback was incomplete. Please try again.",
  invalid_state: "Your sign-in session expired. Please try again.",
  auth_failed: "We could not complete sign-in. Please try again.",
  login_unavailable: "Sign-in is temporarily unavailable. Please try again later.",
};

export function AuthRedirectView({
  mode,
  errorCode,
}: {
  readonly mode: "signin" | "signup";
  readonly errorCode?: string;
}): React.ReactElement {
  const loginHref =
    mode === "signup"
      ? "/api/auth/login?mode=signup&redirect=/dashboard"
      : "/api/auth/login?redirect=/dashboard";
  const errorMessage = errorCode ? ERROR_MESSAGES[errorCode] ?? ERROR_MESSAGES.auth_failed : null;

  useEffect(() => {
    if (!errorMessage && typeof window !== "undefined") {
      window.location.replace(loginHref);
    }
  }, [errorMessage, loginHref]);

  return (
    <main className="flex min-h-screen w-full items-center justify-center p-6">
      <div className="w-full max-w-sm space-y-4 rounded-xl border bg-card p-6 text-center shadow-sm">
        <h1 className="text-xl font-semibold">
          {mode === "signup" ? "Create your account" : "Sign in to WebBuilder"}
        </h1>
        {errorMessage ? (
          <p className="text-sm text-destructive">{errorMessage}</p>
        ) : (
          <p className="flex items-center justify-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            Redirecting to sign in...
          </p>
        )}
        <Button asChild className="w-full">
          <a href={loginHref}>
            {mode === "signup" ? "Continue to sign up" : "Continue to sign in"}
          </a>
        </Button>
      </div>
    </main>
  );
}
