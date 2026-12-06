import { createFileRoute } from "@tanstack/react-router";
import { handleMagicLink } from "@webbuilder/site-runtime/preview/supabase-site-auth-handlers";
import { loadProjectAuthConfigForRequest } from "@/server/go-api";

export const Route = createFileRoute("/api/site-auth/magic-link")({
  server: {
    handlers: {
      POST: ({ request }) =>
        handleMagicLink(request, loadProjectAuthConfigForRequest),
    },
  },
});
