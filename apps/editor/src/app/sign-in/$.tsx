import type { ReactElement } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { AuthPage } from "@/features/auth/components/AuthPage";

export const Route = createFileRoute("/sign-in/$")({
  validateSearch: (search: Record<string, unknown>): { readonly error?: string } => ({
    error: typeof search.error === "string" ? search.error : undefined,
  }),
  component: SignInCatchAllPage,
});

function SignInCatchAllPage(): ReactElement {
  const { error } = Route.useSearch();
  return <AuthPage initialMode="signin" errorCode={error} />;
}
