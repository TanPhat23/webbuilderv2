import { createFileRoute } from "@tanstack/react-router";
import { proxyAuthToGo } from "@/features/auth/server/auth-proxy";

export const Route = createFileRoute("/api/gettoken")({
  server: {
    handlers: {
      GET: async ({ request }) => proxyAuthToGo(request),
    },
  },
});
