import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { sanitizeRedirectPath } from "@webbuilder/site-runtime/auth";
export {
  buildDirectPreviewUrl,
  buildPreviewEnterUrl,
  resolvePreviewOrigin,
} from "./preview-ticket.url";

const SAFE_PROJECT_ID = /^[A-Za-z0-9_-]{1,128}$/;

export const createPreviewLaunchUrl = createServerFn({ method: "POST" })
  .validator((data: { projectId: string; path?: string }) => {
    const projectId =
      typeof data?.projectId === "string" ? data.projectId.trim() : "";
    if (!SAFE_PROJECT_ID.test(projectId)) {
      throw new Error("Invalid projectId");
    }
    const rawPath =
      typeof data?.path === "string" ? data.path.trim() : undefined;
    return {
      projectId,
      path: rawPath ? sanitizeRedirectPath(rawPath, "/") : "/",
    };
  })
  .handler(async ({ data: { projectId, path } }) => {
    setResponseHeader("Cache-Control", "private, no-store");
    const { mintPreviewLaunchUrl } = await import("./preview-ticket.server");
    return mintPreviewLaunchUrl(projectId, path);
  });
