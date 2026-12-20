import { createFileRoute } from "@tanstack/react-router";
import { proxyAuthToGo } from "@/features/auth/server/auth-proxy";

export const Route = createFileRoute("/api/auth/$")({
  server: {
    handlers: {
      GET: async ({ request }) => proxyAuthToGo(request),
      POST: async ({ request }) => proxyAuthToGo(request),
    },
  },
});
