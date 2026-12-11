import { createFileRoute } from "@tanstack/react-router";
import { serveAppData } from "@/server/app-data-handlers";

/** Runs a server-side app-data action (such as `place-order`) for `useAction`. */
export const Route = createFileRoute("/api/app-data/actions/$action")({
  server: {
    handlers: {
      POST: ({ request, params }: { request: Request; params: { action: string } }) =>
        serveAppData(request, { kind: "action", action: params.action }),
    },
  },
});
