import { createFileRoute } from "@tanstack/react-router";
import { handleSessionHandoff } from "@webbuilder/site-runtime/preview/supabase-site-auth-handlers";
import { loadProjectAuthConfigForRequest } from "@/server/go-api";

export const Route = createFileRoute("/api/site-auth/session")({
  server: {
    handlers: {
      POST: ({ request }) =>
        handleSessionHandoff(request, loadProjectAuthConfigForRequest),
    },
  },
});
