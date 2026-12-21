import React from "react";
import { sanitizeHtmlWithSafeLinks } from "../../lib/sanitize-html";
import type { EditorElement } from "../../types/global.type";
import { resolveViewContent } from "../lib/resolveContent";
import type { ViewProps } from "../view-props";

type Text = Extract<EditorElement, { type: "Text" | "Span" | "Label" | "Heading" | "Blockquote" }>;
const headings = ["h1", "h2", "h3", "h4", "h5", "h6"] as const;

const FORBIDDEN_TEXT_TAGS: string[] = [
  "script",
  "style",
  "iframe",
  "frame",
  "frameset",
  "object",
  "embed",
  "form",
  "input",
  "button",
  "textarea",
  "select",
  "option",
  "optgroup",
  "meta",
  "base",
  "link",
  "svg",
  "math",
];

const FORBIDDEN_TEXT_ATTRS: string[] = ["style", "formaction"];

export function sanitizeTextContent(content: string): string {
  return sanitizeHtmlWithSafeLinks(content, {
    FORBID_TAGS: FORBIDDEN_TEXT_TAGS,
    FORBID_ATTR: FORBIDDEN_TEXT_ATTRS,
    ADD_ATTR: ["target"],
  });
}

export default function TextView({ element, rootProps, data }: ViewProps<Text>) {
  const content = resolveViewContent(element, data, false);
  const Tag = element.type === "Text" ? "div"
    : element.type === "Heading" ? headings[(element.settings?.level ?? 2) - 1] ?? "h2"
    : element.type === "Label" ? "label" : element.type === "Blockquote" ? "blockquote" : "span";

  return <Tag {...rootProps}
    htmlFor={element.type === "Label" ? element.settings?.htmlFor : undefined}
    cite={element.type === "Blockquote" ? element.settings?.cite : undefined}
    dangerouslySetInnerHTML={{ __html: sanitizeTextContent(content) }} />;
}
