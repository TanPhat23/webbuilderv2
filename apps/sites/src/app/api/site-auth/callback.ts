import { createFileRoute } from "@tanstack/react-router";
import { handleAuthCallback } from "@webbuilder/site-runtime/preview/supabase-site-auth-handlers";
import { loadProjectAuthConfigForRequest } from "@/server/go-api";

export const Route = createFileRoute("/api/site-auth/callback")({
  server: {
    handlers: {
      GET: ({ request }) =>
        handleAuthCallback(request, loadProjectAuthConfigForRequest),
      POST: ({ request }) =>
        handleAuthCallback(request, loadProjectAuthConfigForRequest),
    },
  },
});
