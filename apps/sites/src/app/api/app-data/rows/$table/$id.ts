import { createFileRoute } from "@tanstack/react-router";
import { serveAppData } from "@/server/app-data-handlers";

/** Changes or removes one row of the site's own tables. */
export const Route = createFileRoute("/api/app-data/rows/$table/$id")({
  server: {
    handlers: {
      PATCH: ({ request, params }: { request: Request; params: { table: string; id: string } }) =>
        serveAppData(request, { kind: "update", table: params.table, id: params.id }),
      DELETE: ({ request, params }: { request: Request; params: { table: string; id: string } }) =>
        serveAppData(request, { kind: "delete", table: params.table, id: params.id }),
    },
  },
});
