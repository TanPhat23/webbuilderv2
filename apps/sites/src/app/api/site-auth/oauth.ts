import { createFileRoute } from "@tanstack/react-router";
import { handleOAuthStart } from "@webbuilder/site-runtime/preview/supabase-site-auth-handlers";
import { loadProjectAuthConfigForRequest } from "@/server/go-api";

export const Route = createFileRoute("/api/site-auth/oauth")({
  server: {
    handlers: {
      GET: ({ request }) =>
        handleOAuthStart(request, loadProjectAuthConfigForRequest),
    },
  },
});
