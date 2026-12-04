import { createFileRoute } from "@tanstack/react-router";
import { handleChangePassword } from "@webbuilder/site-runtime/preview/supabase-site-auth-handlers";
import { loadProjectAuthConfigForRequest } from "@/server/go-api";

export const Route = createFileRoute("/api/site-auth/change-password")({
  server: {
    handlers: {
      POST: ({ request }) =>
        handleChangePassword(request, loadProjectAuthConfigForRequest),
    },
  },
});
