import type { ReactElement } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { AuthPage } from "@/features/auth/components/AuthPage";

interface ForgotSearch {
  readonly step?: string;
  readonly userId?: string;
  readonly code?: string;
}

export const Route = createFileRoute("/forgot-password")({
  validateSearch: (search: Record<string, unknown>): ForgotSearch => ({
    step: typeof search.step === "string" ? search.step : undefined,
    userId: typeof search.userId === "string" ? search.userId : undefined,
    code: typeof search.code === "string" ? search.code : undefined,
  }),
  component: ForgotPasswordPage,
});

function ForgotPasswordPage(): ReactElement {
  const { step, userId, code } = Route.useSearch();
  const isReset = step === "reset" && Boolean(userId);
  return (
    <AuthPage
      initialMode={isReset ? "reset" : "forgot"}
      verifyUserId={userId}
      verifyCode={code}
    />
  );
}
