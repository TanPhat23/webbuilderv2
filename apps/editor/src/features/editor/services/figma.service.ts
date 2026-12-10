import apiClient from "@/services/apiclient";
import { URLBuilder } from "@/utils/urlbuilder";
import { API_ENDPOINTS } from "@/utils/shared/constants/endpoints";
import { normalizeFigmaStatus, type FigmaStatus } from "../lib/figma/figmaStatus";
import type { FigmaNode } from "../lib/figma/figmaTypes";
import type { FigmaTarget } from "../lib/figma/parseFigmaUrl";

export type { FigmaStatus };
type FigmaStatusResponse = Parameters<typeof normalizeFigmaStatus>[0];
export interface FigmaImportResponse { document: FigmaNode; assets: Record<string, string>; warnings: string[] | null }

// apiClient needs an absolute URL; a bare path would hit the editor's own server.
const apiUrl = (path: string) => new URLBuilder("api").setPath(path).build();
// The server allows 60 s per import; leave headroom for upload and transfer.
const IMPORT_TIMEOUT_MS = 75_000;

export const figmaService = {
  status: () => apiClient.get<FigmaStatusResponse>(apiUrl(API_ENDPOINTS.FIGMA.STATUS)).then(normalizeFigmaStatus),
  connect: (token: string) =>
    apiClient
      .put<FigmaStatusResponse, { token: string }>(apiUrl(API_ENDPOINTS.FIGMA.CONNECT), { token })
      .then(normalizeFigmaStatus),
  disconnect: () => apiClient.delete(apiUrl(API_ENDPOINTS.FIGMA.DISCONNECT)),
  importNode: (projectId: string, target: FigmaTarget) =>
    apiClient.post<FigmaImportResponse, FigmaTarget>(apiUrl(API_ENDPOINTS.FIGMA.IMPORT(projectId)), target, {
      timeoutMs: IMPORT_TIMEOUT_MS,
    }),
};
