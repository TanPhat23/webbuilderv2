import { createFileRoute } from "@tanstack/react-router";
import { handleResetPassword } from "@webbuilder/site-runtime/preview/supabase-site-auth-handlers";
import { loadProjectAuthConfigForRequest } from "@/server/go-api";

export const Route = createFileRoute("/api/site-auth/reset-password")({
  server: {
    handlers: {
      POST: ({ request }) =>
        handleResetPassword(request, loadProjectAuthConfigForRequest),
    },
  },
});
