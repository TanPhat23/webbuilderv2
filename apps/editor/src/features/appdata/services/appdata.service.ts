import { URLBuilder } from "@/utils/urlbuilder";
import apiClient from "@/services/apiclient";
import { API_ENDPOINTS } from "@/utils/shared/constants/endpoints";
import type {
  ApplySchemaInput,
  ApplySchemaResult,
  AppRow,
  AppSchema,
  PayOSConfigInput,
  PayOSStatus,
  RowQuery,
  RowQueryResult,
  SchemaPlan,
  StoredSchema,
} from "../interfaces/appdata.interface";

const url = (path: string): string => new URLBuilder("api").setPath(path).build();

export const appDataService = {
  getSchema: (projectId: string, token: string): Promise<StoredSchema> =>
    apiClient.get<StoredSchema>(url(API_ENDPOINTS.APP_DATA.SCHEMA(projectId)), undefined, token),

  planSchema: (projectId: string, schema: AppSchema, token: string): Promise<SchemaPlan> =>
    apiClient.post<SchemaPlan>(url(API_ENDPOINTS.APP_DATA.PLAN(projectId)), { schema }, undefined, token),

  applySchema: (projectId: string, input: ApplySchemaInput, token: string): Promise<ApplySchemaResult> =>
    apiClient.put<ApplySchemaResult, ApplySchemaInput>(
      url(API_ENDPOINTS.APP_DATA.SCHEMA(projectId)),
      input,
      undefined,
      token,
    ),

  query: (projectId: string, query: RowQuery, token: string): Promise<RowQueryResult> =>
    apiClient.post<RowQueryResult>(url(API_ENDPOINTS.APP_DATA.QUERY(projectId)), query, undefined, token),

  insertRow: (projectId: string, table: string, values: AppRow, token: string): Promise<AppRow> =>
    apiClient.post<AppRow>(url(API_ENDPOINTS.APP_DATA.ROWS(projectId, table)), values, undefined, token),

  updateRow: (projectId: string, table: string, id: string, values: AppRow, token: string): Promise<AppRow> =>
    apiClient.patch<AppRow, AppRow>(
      url(API_ENDPOINTS.APP_DATA.ROW(projectId, table, id)),
      values,
      undefined,
      token,
    ),

  deleteRow: (projectId: string, table: string, id: string, token: string): Promise<boolean> =>
    apiClient.delete(url(API_ENDPOINTS.APP_DATA.ROW(projectId, table, id)), undefined, token),

  getPayOSStatus: (projectId: string, token: string): Promise<PayOSStatus> =>
    apiClient.get<PayOSStatus>(url(API_ENDPOINTS.APP_DATA.PAYOS(projectId)), undefined, token),

  savePayOSConfig: (projectId: string, input: PayOSConfigInput, token: string): Promise<PayOSStatus> =>
    apiClient.put<PayOSStatus, PayOSConfigInput>(url(API_ENDPOINTS.APP_DATA.PAYOS(projectId)), input, undefined, token),

  deletePayOSConfig: (projectId: string, token: string): Promise<boolean> =>
    apiClient.delete(url(API_ENDPOINTS.APP_DATA.PAYOS(projectId)), undefined, token),
};
