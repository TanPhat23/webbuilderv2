import { sanitizeRedirectPath } from "@webbuilder/site-runtime/auth";
import apiClient from "@/services/apiclient";
import { URLBuilder } from "@/utils/urlbuilder";
import { API_ENDPOINTS } from "@/utils/shared/constants/endpoints";
import { auth } from "@/features/auth/server/session";
import {
  buildDirectPreviewUrl,
  buildPreviewEnterUrl,
  resolvePreviewOrigin,
} from "./preview-ticket.url";

interface PreviewTicketResponse {
  readonly ticket: string;
  readonly expiresIn: number;
}

function isPreviewTicketResponse(value: unknown): value is PreviewTicketResponse {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }
  const obj = value as Record<string, unknown>;
  return (
    typeof obj.ticket === "string" &&
    obj.ticket.length > 0 &&
    typeof obj.expiresIn === "number"
  );
}

export async function mintPreviewLaunchUrl(
  projectId: string,
  path?: string,
): Promise<{ readonly url: string; readonly authenticated: boolean }> {
  const origin = resolvePreviewOrigin();
  const safeNext = sanitizeRedirectPath(path, "/");
  const { userId, getToken } = await auth();
  const token = userId ? await getToken() : null;
  if (!token) {
    return {
      url: buildDirectPreviewUrl(origin, projectId, safeNext),
      authenticated: false,
    };
  }

  const endpoint = new URLBuilder("api")
    .setPath(API_ENDPOINTS.PROJECTS.PREVIEW_TICKET(projectId))
    .build();
  const raw = await apiClient.post<unknown>(endpoint, {}, undefined, token);
  if (!isPreviewTicketResponse(raw)) {
    throw new Error("Invalid preview ticket response from server");
  }

  return {
    url: buildPreviewEnterUrl(origin, projectId, raw.ticket, safeNext),
    authenticated: true,
  };
}
