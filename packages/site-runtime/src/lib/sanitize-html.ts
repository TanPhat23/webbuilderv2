import DOMPurify, { type Config } from "isomorphic-dompurify";

function enforceSafeBlankLinkAttributes(node: Element): void {
  if (node.tagName !== "A") return;
  if (node.getAttribute("target")?.toLowerCase() !== "_blank") return;
  const tokens = new Set(
    (node.getAttribute("rel") ?? "")
      .split(/\s+/)
      .map((t) => t.trim().toLowerCase())
      .filter((t) => t.length > 0 && t !== "opener"),
  );
  tokens.add("noopener");
  tokens.add("noreferrer");
  node.setAttribute("rel", Array.from(tokens).join(" "));
}

export function sanitizeHtmlWithSafeLinks(html: string, config: Config): string {
  if (!html) return "";
  DOMPurify.addHook("afterSanitizeAttributes", enforceSafeBlankLinkAttributes);
  try {
    const clean = DOMPurify.sanitize(html, config);
    return typeof clean === "string" ? clean : "";
  } finally {
    DOMPurify.removeHook("afterSanitizeAttributes");
  }
}
