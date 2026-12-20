import { sanitizeRedirectPath } from "@webbuilder/site-runtime/auth";

export function resolvePreviewOrigin(): string {
  const raw =
    process.env.PREVIEW_ORIGIN ||
    process.env.VITE_PREVIEW_ORIGIN ||
    (typeof import.meta !== "undefined" ? import.meta.env?.VITE_PREVIEW_ORIGIN : undefined) ||
    "http://localhost:3001";
  return raw.trim().replace(/\/+$/, "");
}

export function buildPreviewEnterUrl(
  previewOrigin: string,
  projectId: string,
  ticket: string,
  path?: string,
): string {
  const origin = previewOrigin.trim().replace(/\/+$/, "");
  const safeNext = sanitizeRedirectPath(path, "/");
  const params = new URLSearchParams({
    ticket,
    projectId,
    next: safeNext,
  });
  return `${origin}/api/preview/enter?${params.toString()}`;
}

export function buildDirectPreviewUrl(
  previewOrigin: string,
  projectId: string,
  path?: string,
): string {
  const origin = previewOrigin.trim().replace(/\/+$/, "");
  const safeNext = sanitizeRedirectPath(path, "/");
  const base = `${origin}/preview/${encodeURIComponent(projectId)}`;
  return safeNext === "/" ? base : `${base}${safeNext}`;
}
