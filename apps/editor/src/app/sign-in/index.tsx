import type { ReactElement } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { AuthPage } from "@/features/auth/components/AuthPage";

interface AuthSearch {
  readonly error?: string;
  readonly authRequest?: string;
  readonly verified?: string;
  readonly reset?: string;
  readonly redirect?: string;
}

export const Route = createFileRoute("/sign-in/")({
  validateSearch: (search: Record<string, unknown>): AuthSearch => ({
    error: typeof search.error === "string" ? search.error : undefined,
    authRequest: typeof search.authRequest === "string" ? search.authRequest : undefined,
    verified: typeof search.verified === "string" ? search.verified : undefined,
    reset: typeof search.reset === "string" ? search.reset : undefined,
    redirect: typeof search.redirect === "string" ? search.redirect : undefined,
  }),
  component: SignInPage,
});

function SignInPage(): ReactElement {
  const { error, authRequest, verified, reset, redirect } = Route.useSearch();
  return (
    <AuthPage
      initialMode="signin"
      errorCode={error}
      authRequestId={authRequest}
      verified={verified === "1"}
      resetSuccess={reset === "1"}
      redirect={redirect}
    />
  );
}
