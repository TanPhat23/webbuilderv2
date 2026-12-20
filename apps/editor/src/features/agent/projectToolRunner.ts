import { isRecord } from "@webbuilder/site-runtime/lib/guards";
import { sanitizeProjectCss } from "@webbuilder/site-runtime/projects/project-css";
import { validatePageSlugPattern } from "@webbuilder/site-runtime/routing";
import {
  findColorPreset,
  PRESET_COLORS,
  validateThemePatchObject,
} from "@/features/projects/lib/theme-tokens";
import type { AgentHost, CreatePageOptions, ProjectStylePatch } from "./types";
import type { AgentOutcome, AgentRequest } from "./protocol";

export interface ProjectToolRunnerDeps {
  readonly host: AgentHost;
  readonly maxCss: number;
  readonly maxPageName: number;
  readonly maxThemeJson: number;
  readonly error: (
    code: string,
    message: string,
    issues?: { path: string; message: string }[],
  ) => AgentOutcome;
  readonly toRecord: (value: unknown) => Record<string, unknown>;
}

/** Tools about the project, not the open page: they work whichever page is open. */
export async function runProjectTool(
  req: AgentRequest,
  deps: ProjectToolRunnerDeps,
): Promise<AgentOutcome> {
  const { host, maxCss, maxPageName, maxThemeJson, error, toRecord } = deps;
  const args = toRecord(req.args);
  if (req.tool === "create_page") {
    if (!host.canCreatePages()) return error("forbidden", "The user cannot create pages in this project.");
    const name = typeof args.name === "string" ? args.name.trim() : "";
    if (!name) return error("invalid_edit", "Nothing was done.", [{ path: "name", message: "a page name is required" }]);
    if (name.length > maxPageName) return error("invalid_edit", "Nothing was done.", [{ path: "name", message: `longer than ${maxPageName} characters` }]);
    if (args.open !== undefined && typeof args.open !== "boolean") return error("invalid_edit", "Nothing was done.", [{ path: "open", message: "must be true or false" }]);

    let pageType: "sp" | "dp" | undefined;
    if (args.type !== undefined) {
      if (args.type !== "sp" && args.type !== "dp") {
        return error("invalid_edit", "Nothing was done.", [{ path: "type", message: "must be 'sp' or 'dp'" }]);
      }
      pageType = args.type;
    }
    const isDynamic = pageType === "dp";

    let normalizedSlug: string | undefined;
    if (args.slug !== undefined) {
      if (typeof args.slug !== "string") {
        return error("invalid_edit", "Nothing was done.", [{ path: "slug", message: "must be a string" }]);
      }
      if (args.slug.trim().length > 0) {
        const checked = validatePageSlugPattern(args.slug, isDynamic);
        if (!checked.valid) {
          return error("invalid_edit", "Nothing was done.", [{ path: "slug", message: checked.error }]);
        }
        normalizedSlug = checked.normalized;
      }
    }

    let contentTypeId: string | undefined;
    if (args.contentTypeId !== undefined) {
      if (typeof args.contentTypeId !== "string") {
        return error("invalid_edit", "Nothing was done.", [{ path: "contentTypeId", message: "must be a string" }]);
      }
      const trimmedCt = args.contentTypeId.trim();
      if (trimmedCt.length > 0) {
        if (!isDynamic) {
          return error("invalid_edit", "Nothing was done.", [{ path: "contentTypeId", message: "binding a collection requires type 'dp'" }]);
        }
        if (trimmedCt.length > maxPageName) {
          return error("invalid_edit", "Nothing was done.", [{ path: "contentTypeId", message: `longer than ${maxPageName} characters` }]);
        }
        contentTypeId = trimmedCt;
      }
    }

    let requireAuth: boolean | undefined;
    if (args.requireAuth !== undefined) {
      if (typeof args.requireAuth !== "boolean") {
        return error("invalid_edit", "Nothing was done.", [{ path: "requireAuth", message: "must be true or false" }]);
      }
      requireAuth = args.requireAuth;
    }

    let allowedRoles: string[] | undefined;
    if (args.allowedRoles !== undefined) {
      if (!Array.isArray(args.allowedRoles) || args.allowedRoles.some((r) => typeof r !== "string" || !r.trim())) {
        return error("invalid_edit", "Nothing was done.", [{ path: "allowedRoles", message: "must be an array of non-empty role names" }]);
      }
      allowedRoles = [...new Set(args.allowedRoles.map((r) => r.trim().toLowerCase()))].slice(0, 20);
      if (allowedRoles.length > 0 && requireAuth === undefined) {
        requireAuth = true;
      }
    }

    const options: CreatePageOptions | undefined =
      pageType !== undefined ||
      normalizedSlug !== undefined ||
      contentTypeId !== undefined ||
      requireAuth !== undefined ||
      allowedRoles !== undefined
        ? {
            ...(pageType !== undefined ? { type: pageType } : {}),
            ...(normalizedSlug !== undefined ? { slug: normalizedSlug } : {}),
            ...(contentTypeId !== undefined ? { contentTypeId } : {}),
            ...(requireAuth !== undefined ? { requireAuth } : {}),
            ...(allowedRoles !== undefined ? { allowedRoles } : {}),
          }
        : undefined;

    const page = options
      ? await host.createPage(name, options)
      : await host.createPage(name);
    host.notifyProjectChanged(`Page "${page.name}" created`);
    const opened = args.open === true && (await host.openPage(page.id));
    return {
      ok: true,
      result: {
        pageId: page.id,
        name: page.name,
        ...(page.slug !== undefined ? { slug: page.slug } : {}),
        ...(page.type !== undefined ? { type: page.type } : {}),
        ...(page.contentTypeId ? { contentTypeId: page.contentTypeId } : {}),
        ...(page.requireAuth ? { requireAuth: true } : {}),
        ...(page.allowedRoles && page.allowedRoles.length > 0 ? { allowedRoles: page.allowedRoles } : {}),
        opened,
        note: opened
          ? "The editor is loading the new page. If the next call says editor_not_ready or no_editor_session, wait a moment and retry."
          : "The page is empty. Call open_page to work on it.",
      },
    };
  }
  if (req.tool === "open_page") {
    if (typeof args.pageId !== "string" || !args.pageId) return error("invalid_edit", "Nothing was done.", [{ path: "pageId", message: "a page id is required" }]);
    if (host.getPageId() === args.pageId) return { ok: true, result: { pageId: args.pageId, alreadyOpen: true } };
    if (!(await host.openPage(args.pageId))) return error("page_not_found", `This project has no page ${args.pageId}. Use list_pages.`);
    // The editor reloads for the new page, so the next call can briefly answer editor_not_ready.
    return { ok: true, result: { pageId: args.pageId, opened: true, note: "The editor is loading the page. If the next call says editor_not_ready or no_editor_session, wait a moment and retry." } };
  }
  // set_project_style
  if (!host.canEditProject()) return error("forbidden", "The user cannot change this project's settings.");
  const patch: ProjectStylePatch = {};
  let mergedTheme: Record<string, unknown> | undefined;

  if (args.css !== undefined) {
    if (typeof args.css !== "string") return error("invalid_edit", "Nothing was applied.", [{ path: "css", message: "must be a string" }]);
    if (args.css.length > maxCss) return error("invalid_edit", "Nothing was applied.", [{ path: "css", message: `longer than ${maxCss} characters` }]);
    patch.css = sanitizeProjectCss(args.css);
  }

  if (args.preset !== undefined) {
    if (typeof args.preset !== "string") {
      return error("invalid_edit", "Nothing was applied.", [{ path: "preset", message: "must be a preset name string" }]);
    }
    const preset = findColorPreset(args.preset);
    if (!preset) {
      const available = PRESET_COLORS.map((p) => p.name).join(", ");
      return error("invalid_edit", "Nothing was applied.", [{ path: "preset", message: `unknown preset "${args.preset}". Available: ${available}` }]);
    }
    mergedTheme = { ...preset.colors };
  }

  if (args.theme !== undefined) {
    const t = args.theme;
    if (!isRecord(t)) return error("invalid_edit", "Nothing was applied.", [{ path: "theme", message: "must be an object" }]);
    if (JSON.stringify(t).length > maxThemeJson) return error("invalid_edit", "Nothing was applied.", [{ path: "theme", message: "too large" }]);
    const issues = validateThemePatchObject(t, "theme");
    if (issues.length > 0) return error("invalid_edit", "Nothing was applied.", issues);
    mergedTheme = { ...(mergedTheme ?? {}), ...t };
  }

  if (args.autoCreateComponents !== undefined) {
    if (typeof args.autoCreateComponents !== "boolean") {
      return error("invalid_edit", "Nothing was applied.", [{ path: "autoCreateComponents", message: "must be true or false" }]);
    }
    patch.autoCreateComponents = args.autoCreateComponents;
  }

  if (mergedTheme !== undefined) {
    patch.theme = mergedTheme;
  }

  if (patch.css === undefined && patch.theme === undefined && patch.autoCreateComponents === undefined) {
    return error("invalid_edit", "Nothing was applied.", [{ path: "css", message: "send css, theme, preset, autoCreateComponents or a combination" }]);
  }
  const before = await host.setProjectStyle(patch);
  const summary = [
    patch.css !== undefined && "custom CSS",
    patch.theme && "theme",
    patch.autoCreateComponents !== undefined && `auto-create components ${patch.autoCreateComponents ? "enabled" : "disabled"}`,
  ].filter(Boolean).join(" and ") + " updated";
  host.notifyProjectChanged(summary, () => void host.setProjectStyle(before));
  return {
    ok: true,
    result: {
      summary,
      previousCss: before.css ?? "",
      ...(patch.autoCreateComponents !== undefined ? { autoCreateComponents: patch.autoCreateComponents } : {}),
    },
  };
}
