import { createFileRoute } from "@tanstack/react-router";
import { serveAppData } from "@/server/app-data-handlers";

/** Adds a row to one of the site's own tables. */
export const Route = createFileRoute("/api/app-data/rows/$table/")({
  server: {
    handlers: {
      POST: ({ request, params }: { request: Request; params: { table: string } }) =>
        serveAppData(request, { kind: "insert", table: params.table }),
    },
  },
});
