import { createFileRoute } from "@tanstack/react-router";
import { handleLogin } from "@webbuilder/site-runtime/preview/supabase-site-auth-handlers";
import { loadProjectAuthConfigForRequest } from "@/server/go-api";

export const Route = createFileRoute("/api/site-auth/login")({
  server: {
    handlers: {
      POST: ({ request }) => handleLogin(request, loadProjectAuthConfigForRequest),
    },
  },
});
