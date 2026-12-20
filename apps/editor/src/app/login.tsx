import type { ReactElement } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { AuthPage } from "@/features/auth/components/AuthPage";

interface LoginSearch {
  readonly authRequest?: string;
  readonly error?: string;
  readonly verified?: string;
  readonly reset?: string;
}

export const Route = createFileRoute("/login")({
  validateSearch: (search: Record<string, unknown>): LoginSearch => ({
    authRequest: typeof search.authRequest === "string" ? search.authRequest : undefined,
    error: typeof search.error === "string" ? search.error : undefined,
    verified: typeof search.verified === "string" ? search.verified : undefined,
    reset: typeof search.reset === "string" ? search.reset : undefined,
  }),
  component: LoginV2Page,
});

function LoginV2Page(): ReactElement {
  const { authRequest, error, verified, reset } = Route.useSearch();
  return (
    <AuthPage
      initialMode="signin"
      authRequestId={authRequest}
      errorCode={error}
      verified={verified === "1"}
      resetSuccess={reset === "1"}
    />
  );
}
