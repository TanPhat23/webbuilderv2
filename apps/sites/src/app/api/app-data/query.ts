import { createFileRoute } from "@tanstack/react-router";
import { serveAppData } from "@/server/app-data-handlers";

/** Reads rows of the site's own tables for `useTable`. */
export const Route = createFileRoute("/api/app-data/query")({
  server: { handlers: { POST: ({ request }: { request: Request }) => serveAppData(request, { kind: "query" }) } },
});
