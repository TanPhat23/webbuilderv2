import { createFileRoute } from "@tanstack/react-router";
import {
  handleGetSession,
  handleSessionHandoff,
} from "@webbuilder/site-runtime/preview/supabase-site-auth-handlers";
import { loadProjectAuthConfigForRequest } from "@/server/go-api";

export const Route = createFileRoute("/api/site-auth/session")({
  server: {
    handlers: {
      GET: ({ request }) =>
        handleGetSession(request, loadProjectAuthConfigForRequest),
      POST: ({ request }) =>
        handleSessionHandoff(request, loadProjectAuthConfigForRequest),
    },
  },
});
