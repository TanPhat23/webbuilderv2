import { createFileRoute } from "@tanstack/react-router";
import { handleForgotPassword } from "@webbuilder/site-runtime/preview/supabase-site-auth-handlers";
import { loadProjectAuthConfigForRequest } from "@/server/go-api";

export const Route = createFileRoute("/api/site-auth/forgot-password")({
  server: {
    handlers: {
      POST: ({ request }) =>
        handleForgotPassword(request, loadProjectAuthConfigForRequest),
    },
  },
});
