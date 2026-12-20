import type { ReactElement } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { AuthPage } from "@/features/auth/components/AuthPage";

export const Route = createFileRoute("/register")({
  validateSearch: (search: Record<string, unknown>): { readonly authRequest?: string; readonly error?: string } => ({
    authRequest: typeof search.authRequest === "string" ? search.authRequest : undefined,
    error: typeof search.error === "string" ? search.error : undefined,
  }),
  component: RegisterPage,
});

function RegisterPage(): ReactElement {
  const { authRequest, error } = Route.useSearch();
  return <AuthPage initialMode="signup" authRequestId={authRequest} errorCode={error} />;
}
