import { replacePlaceholders } from "./replacePlaceholders";

interface ContentElement {
  content?: unknown;
  settings?: unknown;
}

export function hasCodeTextSetting(element: ContentElement): boolean {
  const settings: unknown = Reflect.get(element, "settings");
  if (typeof settings !== "object" || settings === null || Array.isArray(settings)) {
    return false;
  }
  return Array.isArray(Reflect.get(settings, "codeText"));
}

/**
 * Resolves visible text for element views while preventing implicit `data.content`
 * from leaking into container links/buttons (when `hasChildren` is true) or
 * elements whose text is bound via `settings.codeText`.
 */
export function resolveViewContent(
  element: ContentElement,
  data: unknown,
  hasChildren: boolean,
): string {
  const rawContent = typeof element.content === "string" ? element.content : "";
  if (rawContent.length === 0 && (hasChildren || hasCodeTextSetting(element))) {
    return "";
  }
  return resolveContent(element, data, false);
}

export function resolveContent(
  element: ContentElement,
  data: unknown,
  isEditing: boolean,
): string {
  const rawContent = typeof element.content === "string" ? element.content : "";
  const dataContent =
    typeof data === "string"
      ? data
      : data && typeof data === "object" && "content" in data && typeof data.content === "string"
        ? data.content
        : "";

  let content = dataContent || rawContent;

  if (rawContent && data && typeof data === "object") {
    content = replacePlaceholders(rawContent, data);
  }

  return isEditing ? rawContent : content;
}
