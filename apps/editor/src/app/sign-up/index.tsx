import type { ReactElement } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { AuthPage } from "@/features/auth/components/AuthPage";

interface SignUpSearch {
  readonly error?: string;
  readonly authRequest?: string;
  readonly redirect?: string;
}

export const Route = createFileRoute("/sign-up/")({
  validateSearch: (search: Record<string, unknown>): SignUpSearch => ({
    error: typeof search.error === "string" ? search.error : undefined,
    authRequest: typeof search.authRequest === "string" ? search.authRequest : undefined,
    redirect: typeof search.redirect === "string" ? search.redirect : undefined,
  }),
  component: SignUpPage,
});

function SignUpPage(): ReactElement {
  const { error, authRequest, redirect } = Route.useSearch();
  return (
    <AuthPage
      initialMode="signup"
      errorCode={error}
      authRequestId={authRequest}
      redirect={redirect}
    />
  );
}
