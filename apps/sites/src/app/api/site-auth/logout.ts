import { createFileRoute } from "@tanstack/react-router";
import { handleLogout } from "@webbuilder/site-runtime/preview/supabase-site-auth-handlers";
import { loadProjectAuthConfigForRequest } from "@/server/go-api";

export const Route = createFileRoute("/api/site-auth/logout")({
  server: {
    handlers: {
      POST: ({ request }) => handleLogout(request, loadProjectAuthConfigForRequest),
    },
  },
});
