import {
  effectivePageSlug,
  validatePageSlugPattern,
} from "@webbuilder/site-runtime/routing";
import { toComponentPascalName } from "../code/catalog";

export type VirtualFileKind =
  | "page"
  | "component"
  | "css"
  | "theme"
  | "interactions";

export interface VirtualFileEntry {
  readonly path: string;
  readonly kind: VirtualFileKind;
  readonly language: "typescript" | "css";
  readonly readOnly: boolean;
  readonly pageId?: string;
  readonly pageType?: "sp" | "dp" | "cp";
  readonly label: string;
}

export interface WorkspacePageSummary {
  readonly id: string;
  readonly name: string;
  readonly slug?: string | null;
  readonly type?: string | null;
  readonly deletedAt?: string | null;
}

export type ParsedNewFilePath =
  | {
      readonly ok: true;
      readonly kind: "page";
      readonly pageType: "sp" | "dp";
      readonly slug: string;
      readonly name: string;
    }
  | {
      readonly ok: true;
      readonly kind: "component";
      readonly name: string;
      readonly pascalName: string;
    }
  | {
      readonly ok: false;
      readonly message: string;
    };

export const VIRTUAL_CSS_PATH = "src/styles/globals.css";
export const VIRTUAL_THEME_PATH = "src/theme.ts";
export const VIRTUAL_INTERACTIONS_PATH = "src/interactions.ts";

const MAX_VIRTUAL_PATH_LENGTH = 255;
const PAGES_PREFIX = "src/pages/";
const COMPONENTS_PREFIX = "src/components/";
const VALID_PASCAL_COMPONENT_RE = /^[A-Z][A-Za-z0-9]*$/;
const STATIC_PAGE_SEGMENT_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const CATCHALL_BRACKET_RE = /^\[\.\.\.([a-z][a-z0-9_]*)\]$/;
const PARAM_BRACKET_RE = /^\[([a-z][a-z0-9_]*)\]$/;

/** Normalizes slashes and trims surrounding whitespace in a virtual workspace path. */
export function normalizeVirtualPath(raw: string): string {
  return raw.trim().replace(/\\/g, "/").replace(/\/{2,}/g, "/");
}

function slugToVirtualPageStem(slug: string): string {
  if (!slug) return "index";
  const segments = slug.split("/").filter((seg) => seg.length > 0);
  if (segments.length === 0) return "index";

  return segments
    .map((seg) => {
      if (seg.startsWith(":") && seg.length > 1) {
        return `[${seg.slice(1)}]`;
      }
      if (seg === "*") {
        return "[...slug]";
      }
      if (seg.startsWith("*") && seg.length > 1) {
        return `[...${seg.slice(1)}]`;
      }
      return seg;
    })
    .join("/");
}

function deduplicatePagePath(
  baseStem: string,
  pageId: string,
  usedPaths: Set<string>,
): string {
  const primary = `${PAGES_PREFIX}${baseStem}.tsx`;
  if (!usedPaths.has(primary)) {
    usedPaths.add(primary);
    return primary;
  }

  const shortId = pageId.slice(0, 6) || "page";
  const withShortId = `${PAGES_PREFIX}${baseStem}-${shortId}.tsx`;
  if (!usedPaths.has(withShortId)) {
    usedPaths.add(withShortId);
    return withShortId;
  }

  let suffix = 2;
  let candidate = `${PAGES_PREFIX}${baseStem}-${shortId}-${suffix}.tsx`;
  while (usedPaths.has(candidate)) {
    suffix += 1;
    candidate = `${PAGES_PREFIX}${baseStem}-${shortId}-${suffix}.tsx`;
  }
  usedPaths.add(candidate);
  return candidate;
}

/** Projects project pages, component masters, and project styles into a deterministic virtual file tree. */
export function buildVirtualFileTree(
  pages: readonly WorkspacePageSummary[],
  opts?: {
    readonly canEditElements?: boolean;
    readonly canEditProject?: boolean;
    readonly hasInteractions?: boolean;
  },
): readonly VirtualFileEntry[] {
  const canEditElements = opts?.canEditElements ?? true;
  const canEditProject = opts?.canEditProject ?? true;
  const hasInteractions = opts?.hasInteractions ?? false;

  const activePages = pages.filter((page) => !page.deletedAt);
  const routePages = activePages.filter((page) => page.type !== "cp");
  const componentPages = activePages.filter((page) => page.type === "cp");

  const usedPaths = new Set<string>();
  const usedComponentNames = new Set<string>();
  const entries: VirtualFileEntry[] = [];

  for (const page of routePages) {
    const pageType: "sp" | "dp" = page.type === "dp" ? "dp" : "sp";
    const slug = effectivePageSlug({
      name: page.name,
      ...(typeof page.slug === "string" ? { slug: page.slug } : {}),
    });
    const baseStem = slugToVirtualPageStem(slug);
    const path = deduplicatePagePath(baseStem, page.id, usedPaths);

    entries.push({
      path,
      kind: "page",
      language: "typescript",
      readOnly: !canEditElements,
      pageId: page.id,
      pageType,
      label: page.name || path,
    });
  }

  for (const component of componentPages) {
    const pascalName = toComponentPascalName(component.name, usedComponentNames);
    const path = `${COMPONENTS_PREFIX}${pascalName}.tsx`;
    usedPaths.add(path);

    entries.push({
      path,
      kind: "component",
      language: "typescript",
      readOnly: !canEditElements,
      pageId: component.id,
      pageType: "cp",
      label: component.name || pascalName,
    });
  }

  entries.push(
    {
      path: VIRTUAL_CSS_PATH,
      kind: "css",
      language: "css",
      readOnly: !canEditProject,
      label: "globals.css",
    },
    {
      path: VIRTUAL_THEME_PATH,
      kind: "theme",
      language: "typescript",
      readOnly: !canEditProject,
      label: "theme.ts",
    },
  );

  if (hasInteractions) {
    entries.push({
      path: VIRTUAL_INTERACTIONS_PATH,
      kind: "interactions",
      language: "typescript",
      readOnly: true,
      label: "interactions.ts",
    });
  }

  return entries;
}

/** Finds a virtual file entry by its normalized path (accepting optional `file:///` or leading `/`). */
export function findVirtualFileByPath(
  files: readonly VirtualFileEntry[],
  rawPath: string,
): VirtualFileEntry | undefined {
  const normalized = normalizeVirtualPath(rawPath)
    .replace(/^file:\//, "")
    .replace(/^\/+/, "");
  if (!normalized) return undefined;
  return files.find((entry) => entry.path === normalized);
}

/** Finds the virtual page or component entry associated with a given `pageId`. */
export function findVirtualFileByPageId(
  files: readonly VirtualFileEntry[],
  pageId: string | undefined,
): VirtualFileEntry | undefined {
  if (!pageId) return undefined;
  return files.find((entry) => entry.pageId === pageId);
}

function titleCaseSegment(segment: string): string {
  return segment
    .split(/[-_]+/)
    .filter((word) => word.length > 0)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

function derivePageName(normalizedSlug: string): string {
  if (!normalizedSlug) return "Home";
  const staticParts = normalizedSlug
    .split("/")
    .filter((seg) => seg.length > 0 && !seg.startsWith(":") && !seg.startsWith("*"))
    .map(titleCaseSegment)
    .filter((part) => part.length > 0);
  if (staticParts.length > 0) {
    return staticParts.join(" ");
  }
  return "Page";
}

function parseComponentFilePath(rest: string): ParsedNewFilePath {
  if (!rest || rest.includes("/")) {
    return {
      ok: false,
      message: "Components must be created directly under src/components/<Name>.tsx",
    };
  }
  if (!VALID_PASCAL_COMPONENT_RE.test(rest)) {
    return {
      ok: false,
      message: "Component filename must be a PascalCase identifier (e.g. PricingCard.tsx)",
    };
  }
  if (toComponentPascalName(rest) !== rest) {
    return {
      ok: false,
      message: `"${rest}" is a reserved component name`,
    };
  }
  return {
    ok: true,
    kind: "component",
    name: rest,
    pascalName: rest,
  };
}

function parsePageFilePath(rest: string): ParsedNewFilePath {
  if (!rest) {
    return { ok: false, message: "Page path must include a filename under src/pages/" };
  }

  const segments = rest.split("/");
  if (
    segments.some(
      (seg) =>
        seg === "" ||
        seg === "." ||
        seg === ".." ||
        seg !== seg.trim() ||
        /\s/.test(seg),
    )
  ) {
    return { ok: false, message: "Page path contains invalid segments" };
  }

  if (rest === "index") {
    return {
      ok: true,
      kind: "page",
      pageType: "sp",
      slug: "",
      name: "Home",
    };
  }

  let isDynamic = false;
  const converted: string[] = [];

  for (const seg of segments) {
    const catchAllMatch = CATCHALL_BRACKET_RE.exec(seg);
    if (catchAllMatch?.[1]) {
      isDynamic = true;
      converted.push(`*${catchAllMatch[1]}`);
      continue;
    }

    const paramMatch = PARAM_BRACKET_RE.exec(seg);
    if (paramMatch?.[1]) {
      isDynamic = true;
      converted.push(`:${paramMatch[1]}`);
      continue;
    }

    if (seg.includes("[") || seg.includes("]")) {
      return {
        ok: false,
        message: `Invalid dynamic route segment "${seg}". Use [param] or [...param].`,
      };
    }

    if (!STATIC_PAGE_SEGMENT_RE.test(seg)) {
      return {
        ok: false,
        message: `Page segment "${seg}" must use lowercase letters, numbers, and single hyphens`,
      };
    }

    converted.push(seg);
  }

  const rawSlug = converted.join("/");
  const validation = validatePageSlugPattern(rawSlug, isDynamic);
  if (!validation.valid) {
    return { ok: false, message: validation.error };
  }

  return {
    ok: true,
    kind: "page",
    pageType: isDynamic ? "dp" : "sp",
    slug: validation.normalized,
    name: derivePageName(validation.normalized),
  };
}

/** Validates and parses a new virtual file path under `src/pages/*.tsx` or `src/components/*.tsx`. */
export function parseNewVirtualFilePath(rawPath: string): ParsedNewFilePath {
  if (rawPath.includes("\0")) {
    return { ok: false, message: "File path must not contain null bytes" };
  }

  const normalized = normalizeVirtualPath(rawPath);
  if (!normalized) {
    return { ok: false, message: "File path cannot be empty" };
  }
  if (normalized.length > MAX_VIRTUAL_PATH_LENGTH) {
    return { ok: false, message: `File path must be ${MAX_VIRTUAL_PATH_LENGTH} characters or fewer` };
  }
  if (normalized.startsWith("/")) {
    return { ok: false, message: "File path must be relative (no leading '/')" };
  }

  const rawSegments = normalized.split("/");
  if (rawSegments.some((seg) => seg === ".." || seg === ".")) {
    return { ok: false, message: "File path must not contain traversal segments" };
  }

  if (!normalized.endsWith(".tsx")) {
    return { ok: false, message: "New workspace files must use the .tsx extension" };
  }

  if (normalized.startsWith(COMPONENTS_PREFIX)) {
    const rest = normalized.slice(COMPONENTS_PREFIX.length, -".tsx".length);
    return parseComponentFilePath(rest);
  }

  if (normalized.startsWith(PAGES_PREFIX)) {
    const rest = normalized.slice(PAGES_PREFIX.length, -".tsx".length);
    return parsePageFilePath(rest);
  }

  return {
    ok: false,
    message: "New files must be placed under src/pages/*.tsx or src/components/*.tsx",
  };
}
