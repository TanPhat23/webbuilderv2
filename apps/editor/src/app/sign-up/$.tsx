import type { ReactElement } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { AuthPage } from "@/features/auth/components/AuthPage";

export const Route = createFileRoute("/sign-up/$")({
  validateSearch: (search: Record<string, unknown>): { readonly error?: string } => ({
    error: typeof search.error === "string" ? search.error : undefined,
  }),
  component: SignUpCatchAllPage,
});

function SignUpCatchAllPage(): ReactElement {
  const { error } = Route.useSearch();
  return <AuthPage initialMode="signup" errorCode={error} />;
}
