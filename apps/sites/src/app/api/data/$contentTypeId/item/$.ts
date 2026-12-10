import { createFileRoute } from "@tanstack/react-router";
import { cmsItemHandlers } from "../../../cms/$contentTypeId/item/$";

/** The collection API under its new name; the same handlers as /api/cms/<collection>/item/$. */
export const Route = createFileRoute("/api/data/$contentTypeId/item/$")({
  server: { handlers: cmsItemHandlers },
});
