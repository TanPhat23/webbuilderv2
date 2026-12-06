import { createFileRoute } from "@tanstack/react-router";
import { handleSignup } from "@webbuilder/site-runtime/preview/supabase-site-auth-handlers";
import { loadProjectAuthConfigForRequest } from "@/server/go-api";

export const Route = createFileRoute("/api/site-auth/signup")({
  server: {
    handlers: {
      POST: ({ request }) => handleSignup(request, loadProjectAuthConfigForRequest),
    },
  },
});
