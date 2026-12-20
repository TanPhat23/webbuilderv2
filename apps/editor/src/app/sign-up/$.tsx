import { createFileRoute } from "@tanstack/react-router";
import { AuthRedirectView } from "@/features/auth/components/AuthRedirectView";

export const Route = createFileRoute("/sign-up/$")({
  validateSearch: (search: Record<string, unknown>): { error?: string } => ({
    error: typeof search.error === "string" ? search.error : undefined,
  }),
  component: SignUpCatchAllPage,
});

function SignUpCatchAllPage(): React.ReactElement {
  const { error } = Route.useSearch();
  return <AuthRedirectView mode="signup" errorCode={error} />;
}
