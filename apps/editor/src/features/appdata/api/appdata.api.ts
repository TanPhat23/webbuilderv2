import { createServerFn } from "@tanstack/react-start";
import z from "zod";

import { appDataService } from "@/features/appdata/services/appdata.service";
import type {
  ApplySchemaResult,
  AppRow,
  AppSchema,
  PayOSConfigInput,
  PayOSStatus,
  RowQuery,
  RowQueryResult,
  SchemaPlan,
  StoredSchema,
} from "@/features/appdata/interfaces/appdata.interface";
import { getAuthToken } from "@/features/auth/lib/gettoken";

const ProjectSchema = z.object({ projectId: z.string().min(1, "Project ID is required") });
// The server validates the schema thoroughly and returns specific messages, so only its outer
// shape is checked here.
const SchemaBody = z.object({ tables: z.array(z.record(z.string(), z.unknown())) });
const ValuesSchema = z.record(z.string(), z.any());
const TableSchema = z.string().min(1, "Table is required");

export const getAppSchema = createServerFn({ method: "GET" })
  .validator((data: { projectId: string }) => ProjectSchema.parse(data))
  .handler(async ({ data }): Promise<StoredSchema> => {
    const { token } = await getAuthToken();
    return appDataService.getSchema(data.projectId, token);
  });

export const planAppSchema = createServerFn({ method: "POST" })
  .validator((data: { projectId: string; schema: AppSchema }) =>
    ProjectSchema.extend({ schema: SchemaBody }).parse(data),
  )
  .handler(async ({ data }): Promise<SchemaPlan> => {
    const { token } = await getAuthToken();
    return appDataService.planSchema(data.projectId, data.schema as unknown as AppSchema, token);
  });

export const applyAppSchema = createServerFn({ method: "POST" })
  .validator(
    (data: { projectId: string; schema: AppSchema; expectedVersion: number; confirmDestructive?: boolean }) =>
      ProjectSchema.extend({
        schema: SchemaBody,
        expectedVersion: z.number().int().min(0),
        confirmDestructive: z.boolean().optional(),
      }).parse(data),
  )
  .handler(async ({ data }): Promise<ApplySchemaResult> => {
    const { token } = await getAuthToken();
    return appDataService.applySchema(
      data.projectId,
      {
        schema: data.schema as unknown as AppSchema,
        expectedVersion: data.expectedVersion,
        confirmDestructive: data.confirmDestructive,
      },
      token,
    );
  });

export const queryAppRows = createServerFn({ method: "POST" })
  .validator((data: { projectId: string; query: RowQuery }) =>
    ProjectSchema.extend({ query: z.object({ table: TableSchema }).passthrough() }).parse(data),
  )
  .handler(async ({ data }): Promise<RowQueryResult> => {
    const { token } = await getAuthToken();
    return appDataService.query(data.projectId, data.query as unknown as RowQuery, token);
  });

export const insertAppRow = createServerFn({ method: "POST" })
  .validator((data: { projectId: string; table: string; values: AppRow }) =>
    ProjectSchema.extend({ table: TableSchema, values: ValuesSchema }).parse(data) as { projectId: string; table: string; values: AppRow },
  )
  .handler(async ({ data }): Promise<AppRow> => {
    const { token } = await getAuthToken();
    return appDataService.insertRow(data.projectId, data.table, data.values, token);
  });

export const updateAppRow = createServerFn({ method: "POST" })
  .validator((data: { projectId: string; table: string; id: string; values: AppRow }) =>
    ProjectSchema.extend({ table: TableSchema, id: z.string().min(1), values: ValuesSchema }).parse(data) as {
      projectId: string;
      table: string;
      id: string;
      values: AppRow;
    },
  )
  .handler(async ({ data }): Promise<AppRow> => {
    const { token } = await getAuthToken();
    return appDataService.updateRow(data.projectId, data.table, data.id, data.values, token);
  });

export const deleteAppRow = createServerFn({ method: "POST" })
  .validator((data: { projectId: string; table: string; id: string }) =>
    ProjectSchema.extend({ table: TableSchema, id: z.string().min(1) }).parse(data),
  )
  .handler(async ({ data }): Promise<boolean> => {
    const { token } = await getAuthToken();
    return appDataService.deleteRow(data.projectId, data.table, data.id, token);
  });

export const getPayOSStatus = createServerFn({ method: "GET" })
  .validator((data: { projectId: string }) => ProjectSchema.parse(data))
  .handler(async ({ data }): Promise<PayOSStatus> => {
    const { token } = await getAuthToken();
    return appDataService.getPayOSStatus(data.projectId, token);
  });

export const savePayOSConfig = createServerFn({ method: "POST" })
  .validator((data: { projectId: string } & PayOSConfigInput) =>
    ProjectSchema.extend({
      clientId: z.string().min(1, "Client ID is required"),
      apiKey: z.string().min(1, "API key is required"),
      checksumKey: z.string().min(1, "Checksum key is required"),
    }).parse(data),
  )
  .handler(async ({ data }): Promise<PayOSStatus> => {
    const { token } = await getAuthToken();
    return appDataService.savePayOSConfig(
      data.projectId,
      { clientId: data.clientId, apiKey: data.apiKey, checksumKey: data.checksumKey },
      token,
    );
  });

export const deletePayOSConfig = createServerFn({ method: "POST" })
  .validator((data: { projectId: string }) => ProjectSchema.parse(data))
  .handler(async ({ data }): Promise<boolean> => {
    const { token } = await getAuthToken();
    return appDataService.deletePayOSConfig(data.projectId, token);
  });
