import { createFileRoute } from "@tanstack/react-router";
import { ApiError } from "@webbuilder/site-runtime/api-error";
import { SAFE_CMS_PROJECT_ID, serveCmsReadRequest } from "@/server/go-api";
import { draftSchema, projectSchema } from "@/server/collection-schema";
import type { CollectionRouteContext } from "@/server/collection-route";
import type { CollectionSchema } from "@webbuilder/site-runtime/preview/collectionSchema";

function found(schema: CollectionSchema | null): CollectionSchema {
  if (!schema) throw new ApiError("Collection not found", 404, "not_found");
  return schema;
}

/**
 * A collection's id, slug, name and fields (name, type, required), for typing its items.
 * Needs projectId; in Preview it describes the draft collection.
 */
export const collectionSchemaHandlers = {
  GET: async ({ params, request }: CollectionRouteContext) => {
    const collection = params.contentTypeId?.trim() ?? "";
    const projectId = new URL(request.url).searchParams.get("projectId")?.trim() ?? "";
    if (!collection || !SAFE_CMS_PROJECT_ID.test(projectId)) {
      return Response.json({ error: "A collection id or slug and a projectId are required" }, { status: 400 });
    }
    return serveCmsReadRequest({
      request,
      projectId,
      errorLabel: "fetch collection schema",
      fetchDraft: async (previewToken) => found(await draftSchema(projectId, collection, previewToken)),
      fetchScoped: async () => found(await projectSchema(projectId, collection)),
      fetchPublic: async () => found(null),
    });
  },
};

export const Route = createFileRoute("/api/data/$contentTypeId/schema")({
  server: { handlers: collectionSchemaHandlers },
});
