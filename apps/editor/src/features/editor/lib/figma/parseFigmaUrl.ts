export interface FigmaTarget { fileKey: string; nodeId: string }
export type ParseFigmaUrlResult = { ok: true; target: FigmaTarget } | { ok: false; error: string };

const NOT_FIGMA = "That doesn't look like a Figma frame link.";
const NO_NODE = "Select a frame in Figma, then use Copy link to selection.";
// Same patterns as webbuilder.api.go/internal/figma/service.go.
const KEY = "[A-Za-z0-9]{10,128}";
const PATH = new RegExp(`^/(?:file|design|proto|board)/(${KEY})(?:/branch/(${KEY}))?(?:/|$)`);
const NODE_ID = /^I?\d+:\d+(;\d+:\d+)*$/;

export function parseFigmaUrl(input: string): ParseFigmaUrlResult {
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    return { ok: false, error: NOT_FIGMA };
  }
  if (url.protocol !== "https:" || !/(^|\.)figma\.com$/.test(url.hostname)) return { ok: false, error: NOT_FIGMA };
  const match = PATH.exec(url.pathname);
  if (!match) return { ok: false, error: NOT_FIGMA };
  const raw = url.searchParams.get("node-id");
  const nodeId = raw?.replace(/-/g, ":");
  if (!nodeId || !NODE_ID.test(nodeId)) return { ok: false, error: NO_NODE };
  return { ok: true, target: { fileKey: match[2] ?? match[1], nodeId } };
}
