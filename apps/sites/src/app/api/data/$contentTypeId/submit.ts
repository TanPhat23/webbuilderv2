import { createFileRoute } from "@tanstack/react-router";
import { cmsSubmitHandlers } from "../../cms/$contentTypeId/submit";

/** The collection API under its new name; the same handlers as /api/cms/<collection>/submit. */
export const Route = createFileRoute("/api/data/$contentTypeId/submit")({
  server: { handlers: cmsSubmitHandlers },
});
