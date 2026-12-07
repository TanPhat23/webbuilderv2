import { z } from "zod";
import { createServerFn } from "@tanstack/react-start";
import type { Page } from "@/features/pages";
import {
  CreatePageSchema,
  PageTypeSchema,
  type CreatePageInput,
  type JsonRecord,
} from "@/features/pages/schema/page";
import { newEntityId } from "@webbuilder/site-runtime/lib/entity-id";
import type { PersistedCodePreamble } from "@webbuilder/site-runtime/types/site";
import {
  MAX_CODE_PREAMBLE_PART_LENGTH,
  MAX_CODE_PREAMBLE_BYTES,
  MAX_COMPILED_JS_LENGTH,
  codePreambleByteLength,
} from "@webbuilder/site-runtime/preview/codeRuntimeContract";
import { deletePageInputSchema } from "@/features/projects/schema/page-deletion";
import { getAuthToken } from "@/features/auth/lib/gettoken";
import {
  projectService,
  mapApiPageToPage,
} from "@/features/projects/services/project.service";
import { readPageProgram, type PageProgram } from "@webbuilder/site-runtime/program/types";

export const createPage = createServerFn({ method: "POST" })
  .validator((data: CreatePageInput) => CreatePageSchema.parse(data))
  .handler(async ({ data }): Promise<Page> => {
    const { token } = await getAuthToken();
    const created = await projectService.createPage(
      data.ProjectId,
      {
        id: data.Id ?? newEntityId(),
        name: data.Name,
        ...(data.Slug !== undefined ? { slug: data.Slug } : {}),
        type: data.Type,
        ...(data.ContentTypeId ? { contentTypeId: data.ContentTypeId } : {}),
        ...(data.RequireAuth !== undefined ? { requireAuth: data.RequireAuth } : {}),
        ...(data.AllowedRoles !== undefined ? { allowedRoles: data.AllowedRoles } : {}),
        styles: (data.Styles ?? {}) as JsonRecord,
      },
      token,
    );
    return mapApiPageToPage(created);
  });

const updatePageSchema = z.object({
  projectId: z.string().min(1),
  pageId: z.string().min(1),
  name: z.string().trim().min(1).max(255).optional(),
  slug: z.string().trim().max(200).optional(),
  type: PageTypeSchema.exclude(["cp"]).optional(),
  contentTypeId: z.string().max(255).nullable().optional(),
  requireAuth: z.boolean().optional(),
  allowedRoles: z.array(z.string().max(64)).max(20).optional(),
  codePreamble: z
    .strictObject({
      version: z.number().optional(),
      imports: z.string().max(MAX_CODE_PREAMBLE_PART_LENGTH),
      top: z.string().max(MAX_CODE_PREAMBLE_PART_LENGTH),
      body: z.string().max(MAX_CODE_PREAMBLE_PART_LENGTH),
      compiledJs: z.string().max(MAX_COMPILED_JS_LENGTH).optional(),
      program: z.custom<PageProgram>((value) => readPageProgram(value) !== undefined).optional(),
    })
    .refine((value) => codePreambleByteLength(value) <= MAX_CODE_PREAMBLE_BYTES, {
      message: `codePreamble must be ${MAX_CODE_PREAMBLE_BYTES} bytes or fewer`,
    })
    .nullable()
    .optional(),
});

export const updateProjectPage = createServerFn({ method: "POST" })
  .validator(
    (data: {
      projectId: string;
      pageId: string;
      name?: string;
      slug?: string;
      type?: "sp" | "dp";
      contentTypeId?: string | null;
      requireAuth?: boolean;
      allowedRoles?: string[];
      codePreamble?: PersistedCodePreamble | null;
    }) => updatePageSchema.parse(data),
  )
  .handler(async ({ data }): Promise<Page> => {
    const { token } = await getAuthToken();
    const updated = await projectService.updatePage(
      data.projectId,
      data.pageId,
      {
        ...(data.name !== undefined ? { name: data.name } : {}),
        ...(data.slug !== undefined ? { slug: data.slug } : {}),
        ...(data.type !== undefined ? { type: data.type } : {}),
        ...(data.contentTypeId !== undefined
          ? { contentTypeId: data.contentTypeId ?? "" }
          : {}),
        ...(data.requireAuth !== undefined ? { requireAuth: data.requireAuth } : {}),
        ...(data.allowedRoles !== undefined ? { allowedRoles: data.allowedRoles } : {}),
        ...(data.codePreamble !== undefined ? { codePreamble: data.codePreamble } : {}),
      },
      token,
    );
    return mapApiPageToPage(updated);
  });

export const deleteProjectPage = createServerFn({ method: "POST" })
  .validator((data: { projectId: string; pageId: string }) =>
    deletePageInputSchema.parse(data),
  )
  .handler(async ({ data }) => {
    const { token } = await getAuthToken();
    await projectService.deletePage(data.projectId, data.pageId, token);
  });

const componentNameSchema = z.string().trim().min(1).max(255);

export const renameComponentPage = createServerFn({ method: "POST" })
  .validator((data: { projectId: string; pageId: string; name: string }) => ({
    ...deletePageInputSchema.parse(data),
    name: componentNameSchema.parse(data.name),
  }))
  .handler(async ({ data }): Promise<void> => {
    const { token } = await getAuthToken();
    await projectService.renamePage(data.projectId, data.pageId, data.name, token);
  });
