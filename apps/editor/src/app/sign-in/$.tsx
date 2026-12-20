import { createFileRoute } from "@tanstack/react-router";
import { AuthRedirectView } from "@/features/auth/components/AuthRedirectView";

export const Route = createFileRoute("/sign-in/$")({
  validateSearch: (search: Record<string, unknown>): { error?: string } => ({
    error: typeof search.error === "string" ? search.error : undefined,
  }),
  component: SignInCatchAllPage,
});

function SignInCatchAllPage(): React.ReactElement {
  const { error } = Route.useSearch();
  return <AuthRedirectView mode="signin" errorCode={error} />;
}
