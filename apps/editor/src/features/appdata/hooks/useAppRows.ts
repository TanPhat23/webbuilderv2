import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { deleteAppRow, insertAppRow, queryAppRows, updateAppRow } from "../api/appdata.api";
import type { AppRow, RowQuery } from "../interfaces/appdata.interface";
import { appDataKeys } from "../query-keys";

/** Rows of one table, as the builder sees them, with create, update and delete. */
export function useAppRows(projectId: string, table: string | undefined, query: Omit<RowQuery, "table"> = {}) {
  const queryClient = useQueryClient();
  const enabled = projectId !== "" && !!table;
  const rows = useQuery({
    queryKey: appDataKeys.rowQuery(projectId, table ?? "", query),
    queryFn: () => queryAppRows({ data: { projectId, query: { ...query, table: table as string } } }),
    enabled,
  });
  const invalidate = () => queryClient.invalidateQueries({ queryKey: appDataKeys.rows(projectId, table ?? "") });

  const insert = useMutation({
    mutationFn: (values: AppRow) => insertAppRow({ data: { projectId, table: table as string, values } }),
    onSuccess: invalidate,
  });
  const update = useMutation({
    mutationFn: (v: { id: string; values: AppRow }) =>
      updateAppRow({ data: { projectId, table: table as string, id: v.id, values: v.values } }),
    onSuccess: invalidate,
  });
  const remove = useMutation({
    mutationFn: (id: string) => deleteAppRow({ data: { projectId, table: table as string, id } }),
    onSuccess: invalidate,
  });

  return { rows, insert, update, remove };
}
