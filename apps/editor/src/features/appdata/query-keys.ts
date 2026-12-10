export const appDataKeys = {
  all: ["appdata"] as const,
  schema: (projectId: string) => [...appDataKeys.all, "schema", projectId] as const,
  rows: (projectId: string, table: string) => [...appDataKeys.all, "rows", projectId, table] as const,
  rowQuery: (projectId: string, table: string, query: unknown) =>
    [...appDataKeys.rows(projectId, table), query] as const,
};
