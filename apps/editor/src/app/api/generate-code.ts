import { createFileRoute } from "@tanstack/react-router";
import { auth } from "@clerk/tanstack-react-start/server";
import { verifySameOriginRequest } from "@webbuilder/site-runtime/supabase-auth";
import type { EditorElement } from "@webbuilder/site-runtime/types/global.type";
import { readDocument } from "@webbuilder/site-runtime/interactions/logicSnapshot";
import {
  buildComponentCatalog,
  MAX_CATALOG_COMPONENTS,
  type CatalogComponentInput,
} from "@/features/editor/lib/code/catalog";
import { codeGenerator, type InteractionLogic } from "@/features/editor/lib/code/generator";
import { codegenRequestErrors } from "@/features/interactions/codegen/validate";
import { toPreamble } from "@/features/editor/lib/code/customCode";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isEditorElementLike(value: unknown): value is EditorElement {
  return isRecord(value) && typeof value.id === "string" && typeof value.type === "string";
}

function parseCatalogComponents(
  raw: unknown,
): { readonly ok: true; readonly components: CatalogComponentInput[] } | { readonly ok: false; readonly error: string } {
  if (raw === undefined || raw === null) {
    return { ok: true, components: [] };
  }
  if (!Array.isArray(raw)) {
    return { ok: false, error: "Invalid payload: `components` must be an array." };
  }
  if (raw.length > MAX_CATALOG_COMPONENTS) {
    return {
      ok: false,
      error: `Invalid payload: \`components\` exceeds limit of ${MAX_CATALOG_COMPONENTS}.`,
    };
  }
  const components: CatalogComponentInput[] = [];
  for (const item of raw) {
    if (
      !isRecord(item) ||
      typeof item.pageId !== "string" ||
      typeof item.name !== "string" ||
      !isEditorElementLike(item.root)
    ) {
      return {
        ok: false,
        error: "Invalid payload: `components` items must include string `pageId`, string `name`, and `root` with string `id` and `type`.",
      };
    }
    components.push({ pageId: item.pageId, name: item.name, root: item.root });
  }
  return { ok: true, components };
}

function parsePageMeta(
  raw: unknown,
): { readonly ok: true; readonly pageMeta?: { readonly isComponentPage?: boolean; readonly componentName?: string } } | { readonly ok: false; readonly error: string } {
  if (raw === undefined || raw === null) {
    return { ok: true };
  }
  if (!isRecord(raw)) {
    return { ok: false, error: "Invalid payload: `pageMeta` must be an object." };
  }
  if (raw.isComponentPage !== undefined && typeof raw.isComponentPage !== "boolean") {
    return { ok: false, error: "Invalid payload: `pageMeta.isComponentPage` must be a boolean." };
  }
  if (raw.componentName !== undefined && typeof raw.componentName !== "string") {
    return { ok: false, error: "Invalid payload: `pageMeta.componentName` must be a string." };
  }
  return {
    ok: true,
    pageMeta: {
      ...(raw.isComponentPage !== undefined ? { isComponentPage: raw.isComponentPage } : {}),
      ...(raw.componentName !== undefined ? { componentName: raw.componentName } : {}),
    },
  };
}

export const Route = createFileRoute("/api/generate-code")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        if (!verifySameOriginRequest(request)) {
          return Response.json({ error: "Cross-site requests are not allowed" }, { status: 403 });
        }
        const { userId } = await auth();
        if (!userId) {
          return Response.json({ error: "Unauthorized" }, { status: 401 });
        }
        try {
          const rawBody: unknown = await request.json();
          const body = isRecord(rawBody) ? rawBody : undefined;
          const elements = body?.elements;

          if (!Array.isArray(elements)) {
            return Response.json(
              { error: "Invalid payload: `elements` must be an array." },
              { status: 400 },
            );
          }

          if (elements.length > 5000) {
            return Response.json(
              { error: "Payload too large" },
              { status: 413 },
            );
          }

          const parsedComponents = parseCatalogComponents(body?.components);
          if (!parsedComponents.ok) {
            return Response.json({ error: parsedComponents.error }, { status: 400 });
          }

          const parsedPageMeta = parsePageMeta(body?.pageMeta);
          if (!parsedPageMeta.ok) {
            return Response.json({ error: parsedPageMeta.error }, { status: 400 });
          }

          // Interactions and the optional logic become source code: refuse
          // anything malformed. Incomplete (draft) steps are allowed and skipped.
          const issues = codegenRequestErrors(elements, body?.logic);
          if (issues.length) {
            return Response.json(
              { error: "Invalid interactions or logic.", issues },
              { status: 400 },
            );
          }
          // Optional: the variables and flows the elements' interactions use.
          let logic: InteractionLogic | undefined;
          if (body?.logic !== undefined && body.logic !== null) {
            const doc = readDocument(body.logic);
            if (doc) {
              logic = { variables: doc.variables, flows: doc.flows };
            }
          }

          // Optional: code the user wrote around the JSX. Only formatted, never run.
          let preamble;
          if (body?.preamble !== undefined && body.preamble !== null) {
            preamble = toPreamble(body.preamble) ?? undefined;
            if (!preamble) {
              return Response.json({ error: "Invalid payload: `preamble` is malformed or too large." }, { status: 400 });
            }
          }

          const catalog = buildComponentCatalog(parsedComponents.components);
          const validatedElements = elements.filter(isEditorElementLike);
          const code = await codeGenerator.generateToJSX(validatedElements, logic, {
            tagIds: true,
            preamble,
            catalog,
            pageMeta: parsedPageMeta.pageMeta,
          });
          const interactions = codeGenerator.generateInteractions(validatedElements, logic);
          return Response.json({ code, interactions }, { status: 200 });
        } catch (err) {
          console.error("Server code generation failed:", err);
          return Response.json(
            { error: "Code generation failed on the server." },
            { status: 500 },
          );
        }
      },
    },
  },
});