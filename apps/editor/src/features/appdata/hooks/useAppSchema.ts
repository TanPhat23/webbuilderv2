import { useCallback, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { isApiError } from "@webbuilder/site-runtime/api-error";

import { applyAppSchema, getAppSchema, planAppSchema } from "../api/appdata.api";
import type { AppSchema, SchemaPlan } from "../interfaces/appdata.interface";
import { appDataKeys } from "../query-keys";
import { validateSchema } from "../lib/schema-editing";

const EMPTY: AppSchema = { tables: [] };

export type SaveOutcome =
  | { kind: "saved"; version: number }
  | { kind: "needs_confirmation"; plan: SchemaPlan }
  | { kind: "stale" }
  | { kind: "data_conflict"; message: string; rows: number | undefined }
  | { kind: "invalid"; message: string };

/**
 * Edits an app's schema locally and saves it in one step.
 *
 * `draft` is what the designer shows; it starts as the stored schema. `save` plans first, so a
 * destructive change is reported back for the user to confirm instead of being applied.
 */
export function useAppSchema(projectId: string) {
  const queryClient = useQueryClient();
  const stored = useQuery({
    queryKey: appDataKeys.schema(projectId),
    queryFn: () => getAppSchema({ data: { projectId } }),
    enabled: projectId !== "",
  });
  const [edits, setEdits] = useState<{ base: number; schema: AppSchema } | null>(null);

  const version = stored.data?.version ?? 0;
  // Edits made against an older version are dropped when the stored schema moves on.
  const draft = edits && edits.base === version ? edits.schema : (stored.data?.schema ?? EMPTY);
  const dirty = edits !== null && edits.base === version;
  const problems = useMemo(() => validateSchema(draft), [draft]);

  const edit = useCallback(
    (fn: (current: AppSchema) => AppSchema) => setEdits({ base: version, schema: fn(draft) }),
    [draft, version],
  );
  const discard = useCallback(() => setEdits(null), []);

  const planMutation = useMutation({
    mutationFn: () => planAppSchema({ data: { projectId, schema: draft } }),
  });

  const saveMutation = useMutation({
    mutationFn: async (confirmDestructive: boolean): Promise<SaveOutcome> => {
      if (problems.length > 0) return { kind: "invalid", message: problems[0] ?? "Fix the problems first" };
      try {
        if (!confirmDestructive) {
          const plan = await planAppSchema({ data: { projectId, schema: draft } });
          if (plan.highest === "destructive") return { kind: "needs_confirmation", plan };
        }
        const res = await applyAppSchema({
          data: { projectId, schema: draft, expectedVersion: version, confirmDestructive },
        });
        setEdits(null);
        await queryClient.invalidateQueries({ queryKey: appDataKeys.schema(projectId) });
        return { kind: "saved", version: res.version };
      } catch (error) {
        if (isApiError(error)) {
          if (error.code === "version_conflict") return { kind: "stale" };
          if (error.code === "needs_confirmation") {
            return { kind: "needs_confirmation", plan: error.body?.plan as SchemaPlan };
          }
          if (error.code === "data_conflict") {
            return { kind: "data_conflict", message: error.message, rows: error.body?.rows as number | undefined };
          }
          if (error.status === 400) return { kind: "invalid", message: error.message };
        }
        throw error;
      }
    },
  });

  return {
    isLoading: stored.isLoading,
    error: stored.error as Error | null,
    version,
    /** What the database has now; rows can only be read for tables that exist here. */
    saved: stored.data?.schema ?? EMPTY,
    draft,
    dirty,
    problems,
    edit,
    discard,
    plan: planMutation,
    save: saveMutation,
    reload: () => {
      setEdits(null);
      return stored.refetch();
    },
  };
}
