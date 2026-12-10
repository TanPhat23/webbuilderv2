import { createFileRoute } from "@tanstack/react-router";
import { cmsListHandlers } from "../../cms/$contentTypeId/index";

/** The collection API under its new name; the same handlers as /api/cms/<collection>/. */
export const Route = createFileRoute("/api/data/$contentTypeId/")({
  server: { handlers: cmsListHandlers },
});
