import type { ReactElement } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { AuthPage } from "@/features/auth/components/AuthPage";

interface VerifySearch {
  readonly userId?: string;
  readonly code?: string;
}

export const Route = createFileRoute("/verify-email")({
  validateSearch: (search: Record<string, unknown>): VerifySearch => ({
    userId: typeof search.userId === "string" ? search.userId : undefined,
    code: typeof search.code === "string" ? search.code : undefined,
  }),
  component: VerifyEmailPage,
});

function VerifyEmailPage(): ReactElement {
  const { userId, code } = Route.useSearch();
  return <AuthPage initialMode="verify" verifyUserId={userId} verifyCode={code} />;
}
