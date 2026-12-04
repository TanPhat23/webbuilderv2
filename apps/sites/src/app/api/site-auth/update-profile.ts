import { createFileRoute } from "@tanstack/react-router";
import { handleUpdateProfile } from "@webbuilder/site-runtime/preview/supabase-site-auth-handlers";
import { loadProjectAuthConfigForRequest } from "@/server/go-api";

export const Route = createFileRoute("/api/site-auth/update-profile")({
  server: {
    handlers: {
      POST: ({ request }) =>
        handleUpdateProfile(request, loadProjectAuthConfigForRequest),
    },
  },
});
