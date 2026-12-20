import React, { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { Check, ChevronDown, ChevronRight, Database, ExternalLink, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { isRecord } from "@webbuilder/site-runtime/lib/guards";
import type { EditorElement } from "@webbuilder/site-runtime/types/global.type";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { updateAppRow } from "@/features/appdata/api/appdata.api";
import { useAppSchema } from "@/features/appdata/hooks/useAppSchema";
import type { AppColumn, AppRow, AppTable, JsonValue } from "@/features/appdata/interfaces/appdata.interface";
import { displayValue, parseFieldValue } from "@/features/appdata/lib/row-values";
import { appDataKeys } from "@/features/appdata/query-keys";
import {
  listContentFieldsByContentType,
  listPublicContent,
  updateContentItem,
} from "@/features/cms/api/cms.api";
import type {
  ContentField,
  ContentFieldValueInput,
  ContentItem,
} from "@/features/cms/interfaces/cms.interface";
import { cmsKeys } from "@/features/cms/query-keys";
import {
  extractCodeTextFieldNames,
  type DataBindingInfo,
} from "@/features/editor/components/elements/shared/canvasCodeBindings";
import { useEditorContext } from "@/features/editor/context/EditorContext";
import { useSelectionStore } from "@/features/editor/store/selection-store";

interface InlineItemEditorProps {
  readonly element: EditorElement;
  readonly binding: DataBindingInfo;
  readonly disabled: boolean;
}

interface AppDataMatch {
  readonly table: AppTable;
  readonly row: AppRow;
}

const SYSTEM_COLUMNS: ReadonlySet<string> = new Set([
  "id",
  "owner_id",
  "created_at",
  "updated_at",
]);

function readSelectedItemId(node: HTMLElement | null): string | undefined {
  if (!node) return undefined;
  const direct = node.dataset.itemId?.trim();
  if (direct) return direct;
  const ancestor = node.closest<HTMLElement>("[data-item-id]");
  const inherited = ancestor?.dataset.itemId?.trim();
  return inherited || undefined;
}

function readRowId(row: Readonly<Record<string, unknown>>): string | undefined {
  const id = row.id;
  if (typeof id === "string" && id.trim().length > 0) return id.trim();
  if (typeof id === "number" && Number.isFinite(id)) return String(id);
  return undefined;
}

function readRowsFromCacheEntry(data: unknown): readonly AppRow[] {
  if (!isRecord(data) || !Array.isArray(data.rows)) return [];
  const rows: AppRow[] = [];
  for (const entry of data.rows) {
    if (isRecord(entry)) {
      rows.push(entry as AppRow);
    }
  }
  return rows;
}

function findCachedAppDataMatch(
  queryClient: QueryClient,
  projectId: string,
  tables: readonly AppTable[],
  itemId: string,
  preferredTable: string | undefined,
): AppDataMatch | null {
  const ordered = preferredTable
    ? [
        ...tables.filter((t) => t.name === preferredTable),
        ...tables.filter((t) => t.name !== preferredTable),
      ]
    : tables;

  for (const table of ordered) {
    const entries = queryClient.getQueriesData({
      queryKey: appDataKeys.rows(projectId, table.name),
    });
    for (const [, data] of entries) {
      for (const row of readRowsFromCacheEntry(data)) {
        if (readRowId(row) === itemId) {
          return { table, row };
        }
      }
    }
  }
  return null;
}

function readFriendlyItemTitle(record: Readonly<Record<string, unknown>>, fallbackId: string): string {
  for (const key of ["name", "title", "label", "sku", "order_number", "slug"]) {
    const val = record[key];
    if (typeof val === "string" && val.trim().length > 0) {
      return val.trim();
    }
  }
  return fallbackId.length > 8 ? `${fallbackId.slice(0, 8)}…` : fallbackId;
}

function toColumnDraft(columns: readonly AppColumn[], row: AppRow): Record<string, string> {
  const draft: Record<string, string> = {};
  for (const col of columns) {
    if (SYSTEM_COLUMNS.has(col.name)) continue;
    draft[col.name] = displayValue(row[col.name]);
  }
  return draft;
}

function columnLabel(col: AppColumn): string {
  if (col.label && col.label.trim().length > 0) return col.label.trim();
  return col.name
    .replace(/[_-]+/g, " ")
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function readErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message.trim().length > 0) {
    return error.message;
  }
  return fallback;
}

function AppDataColumnField({
  column,
  value,
  disabled,
  highlighted,
  onChange,
}: {
  readonly column: AppColumn;
  readonly value: string;
  readonly disabled: boolean;
  readonly highlighted: boolean;
  readonly onChange: (next: string) => void;
}): React.ReactElement {
  const inputId = `inline-col-${column.id}`;
  const label = columnLabel(column);
  const enumValues = column.config?.enumValues ?? [];

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-1">
        <Label
          htmlFor={inputId}
          className={
            highlighted
              ? "text-[11px] font-medium text-primary"
              : "text-[11px] font-medium text-foreground"
          }
        >
          {label}
        </Label>
        <span className="font-mono text-[9px] text-muted-foreground">{column.type}</span>
      </div>

      {column.type === "longtext" || column.type === "json" ? (
        <Textarea
          id={inputId}
          value={value}
          disabled={disabled}
          rows={column.type === "json" ? 3 : 3}
          onChange={(e) => onChange(e.target.value)}
          className="min-h-[60px] resize-y text-[11px] leading-snug"
        />
      ) : column.type === "bool" ? (
        <select
          id={inputId}
          value={value === "true" || value === "false" ? value : ""}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
          className="h-7 w-full rounded-md border border-input bg-background px-2 text-[11px] text-foreground disabled:opacity-50"
        >
          {column.nullable && <option value="">—</option>}
          <option value="true">Yes</option>
          <option value="false">No</option>
        </select>
      ) : column.type === "enum" && enumValues.length > 0 ? (
        <select
          id={inputId}
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
          className="h-7 w-full rounded-md border border-input bg-background px-2 text-[11px] text-foreground disabled:opacity-50"
        >
          {column.nullable && <option value="">—</option>}
          {enumValues.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
      ) : (
        <Input
          id={inputId}
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
          className="h-7 text-[11px]"
        />
      )}
    </div>
  );
}

function AppDataInlineEditor({
  projectId,
  element,
  match,
  itemId,
  disabled,
  onOpenCms,
}: {
  readonly projectId: string;
  readonly element: EditorElement;
  readonly match: AppDataMatch;
  readonly itemId: string;
  readonly disabled: boolean;
  readonly onOpenCms: () => void;
}): React.ReactElement {
  const queryClient = useQueryClient();
  const { table, row } = match;
  const editableColumns = useMemo(
    () => table.columns.filter((col) => !SYSTEM_COLUMNS.has(col.name)),
    [table.columns],
  );
  const targetFieldSet = useMemo(() => {
    const raw = extractCodeTextFieldNames(element.settings);
    const validNames = new Set(editableColumns.map((col) => col.name));
    return new Set(raw.filter((name) => validNames.has(name)));
  }, [element.settings, editableColumns]);

  const primaryColumns = useMemo(
    () => editableColumns.filter((col) => targetFieldSet.has(col.name)),
    [editableColumns, targetFieldSet],
  );
  const extraColumns = useMemo(
    () => editableColumns.filter((col) => !targetFieldSet.has(col.name)),
    [editableColumns, targetFieldSet],
  );

  const initialDraft = useMemo(() => toColumnDraft(editableColumns, row), [editableColumns, row]);
  const [draft, setDraft] = useState<Record<string, string>>(initialDraft);
  const [showAll, setShowAll] = useState<boolean>(primaryColumns.length === 0);
  const [validationError, setValidationError] = useState<string | null>(null);

  useEffect(() => {
    setDraft(initialDraft);
    setValidationError(null);
  }, [initialDraft, itemId, table.name]);

  useEffect(() => {
    if (primaryColumns.length === 0) {
      setShowAll(true);
    }
  }, [primaryColumns.length]);

  const dirtyColumns = useMemo(
    () =>
      editableColumns.filter(
        (col) => (draft[col.name] ?? "") !== (initialDraft[col.name] ?? ""),
      ),
    [draft, editableColumns, initialDraft],
  );

  const mutation = useMutation<AppRow, Error, AppRow>({
    mutationFn: (values) =>
      updateAppRow({ data: { projectId, table: table.name, id: itemId, values } }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: appDataKeys.rows(projectId, table.name) });
      toast.success(`Updated ${table.label || table.name} item`);
    },
    onError: (err) => {
      toast.error(readErrorMessage(err, "Could not update item"));
    },
  });

  const handleSave = (): void => {
    if (disabled || dirtyColumns.length === 0 || mutation.isPending) return;
    setValidationError(null);
    const patch: Record<string, JsonValue> = {};
    try {
      for (const col of dirtyColumns) {
        const raw = draft[col.name] ?? "";
        const parsed = parseFieldValue(col, raw);
        if (parsed === undefined) {
          if (col.nullable) {
            patch[col.name] = null;
          } else {
            throw new Error(`${columnLabel(col)} cannot be empty`);
          }
        } else {
          patch[col.name] = parsed;
        }
      }
    } catch (error) {
      setValidationError(readErrorMessage(error, "Invalid value"));
      return;
    }
    mutation.mutate(patch);
  };

  const title = readFriendlyItemTitle(row, itemId);
  const tableLabel = table.label?.trim() || table.name;
  const visibleExtras = showAll ? extraColumns : [];

  return (
    <div className="mb-3 rounded-md border border-primary/25 bg-card px-3 py-3 space-y-2.5">
      <div className="flex items-start gap-2">
        <div className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded bg-primary/10 text-primary">
          <Database className="h-3 w-3" />
        </div>
        <div className="min-w-0 flex-1 space-y-0.5">
          <p className="text-[11px] font-medium text-foreground truncate" title={title}>
            Editing: {title}
          </p>
          <p className="text-[10px] text-muted-foreground">
            {tableLabel} · updates only this item
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenCms}
          aria-label="Open in CMS"
          title="Open full table in CMS"
          className="inline-flex h-5 shrink-0 items-center gap-1 rounded px-1.5 text-[10px] font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <ExternalLink className="h-3 w-3" />
          CMS
        </button>
      </div>

      <div className="space-y-2">
        {primaryColumns.map((col) => (
          <AppDataColumnField
            key={col.id}
            column={col}
            value={draft[col.name] ?? ""}
            disabled={disabled || mutation.isPending}
            highlighted
            onChange={(next) => setDraft((prev) => ({ ...prev, [col.name]: next }))}
          />
        ))}

        {extraColumns.length > 0 && primaryColumns.length > 0 && (
          <button
            type="button"
            onClick={() => setShowAll((prev) => !prev)}
            className="inline-flex items-center gap-1 text-[10px] font-medium text-muted-foreground hover:text-foreground"
          >
            {showAll ? (
              <ChevronDown className="h-3 w-3" />
            ) : (
              <ChevronRight className="h-3 w-3" />
            )}
            {showAll ? "Hide" : "Show"} all {editableColumns.length} fields on this item
          </button>
        )}

        {visibleExtras.map((col) => (
          <AppDataColumnField
            key={col.id}
            column={col}
            value={draft[col.name] ?? ""}
            disabled={disabled || mutation.isPending}
            highlighted={false}
            onChange={(next) => setDraft((prev) => ({ ...prev, [col.name]: next }))}
          />
        ))}
      </div>

      {validationError && (
        <p className="rounded bg-destructive/10 px-2 py-1 text-[10px] text-destructive">
          {validationError}
        </p>
      )}

      <div className="flex items-center gap-1.5 pt-0.5">
        <Button
          type="button"
          size="sm"
          disabled={disabled || dirtyColumns.length === 0 || mutation.isPending}
          onClick={handleSave}
          className="h-7 flex-1 gap-1.5 text-[11px]"
        >
          <Check className="h-3 w-3" />
          {mutation.isPending ? "Saving..." : "Save item"}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={dirtyColumns.length === 0 || mutation.isPending}
          onClick={() => {
            setDraft(initialDraft);
            setValidationError(null);
          }}
          className="h-7 px-2"
          aria-label="Reset changes"
          title="Reset changes"
        >
          <RotateCcw className="h-3 w-3" />
        </Button>
      </div>
    </div>
  );
}

function buildCmsDraft(
  item: ContentItem,
  fields: readonly ContentField[],
): { readonly title: string; readonly values: Record<string, string> } {
  const values: Record<string, string> = {};
  for (const field of fields) {
    const match = item.fieldValues?.find(
      (entry) => entry.fieldId === field.id || entry.field?.name === field.name,
    );
    values[field.id] = match?.value ?? "";
  }
  return { title: item.title ?? "", values };
}

function CmsInlineEditor({
  contentTypeId,
  element,
  itemId,
  disabled,
  onOpenCms,
}: {
  readonly contentTypeId: string;
  readonly element: EditorElement;
  readonly itemId: string;
  readonly disabled: boolean;
  readonly onOpenCms: () => void;
}): React.ReactElement | null {
  const queryClient = useQueryClient();
  const fieldsQuery = useQuery<ContentField[], Error>({
    queryKey: cmsKeys.contentFields(contentTypeId),
    queryFn: () => listContentFieldsByContentType({ data: { contentTypeId } }),
  });
  const itemsQuery = useQuery<ContentItem[], Error>({
    queryKey: cmsKeys.publicContentList(contentTypeId, 50, "createdAt", "desc"),
    queryFn: () =>
      listPublicContent({
        data: { contentTypeId, limit: 50, sortBy: "createdAt", sortOrder: "desc" },
      }),
  });

  const item = useMemo(
    () => itemsQuery.data?.find((entry) => entry.id === itemId),
    [itemsQuery.data, itemId],
  );
  const fields = fieldsQuery.data ?? [];

  const targetFieldSet = useMemo(
    () => new Set(extractCodeTextFieldNames(element.settings)),
    [element.settings],
  );
  const initialDraft = useMemo(
    () => (item ? buildCmsDraft(item, fields) : { title: "", values: {} }),
    [item, fields],
  );

  const [title, setTitle] = useState<string>(initialDraft.title);
  const [values, setValues] = useState<Record<string, string>>(initialDraft.values);
  const [showAll, setShowAll] = useState<boolean>(targetFieldSet.size === 0);

  useEffect(() => {
    setTitle(initialDraft.title);
    setValues(initialDraft.values);
  }, [initialDraft, itemId]);

  const mutation = useMutation<ContentItem, Error, { title: string; fieldValues: ContentFieldValueInput[] }>({
    mutationFn: (data) =>
      updateContentItem({ data: { contentTypeId, itemId, data } }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: cmsKeys.contentItems(contentTypeId) }),
        queryClient.invalidateQueries({ queryKey: cmsKeys.publicContent() }),
      ]);
      toast.success("CMS item updated");
    },
    onError: (err) => {
      toast.error(readErrorMessage(err, "Could not update CMS item"));
    },
  });

  if (fieldsQuery.isLoading || itemsQuery.isLoading) {
    return (
      <div className="mb-3 rounded-md border border-border bg-muted/20 px-3 py-2.5 text-[11px] text-muted-foreground">
        Loading clicked item…
      </div>
    );
  }
  if (!item) {
    return (
      <InlineItemFallbackCard
        itemId={itemId}
        sourceLabel="CMS collection"
        onOpenCms={onOpenCms}
      />
    );
  }

  const isDirty =
    title !== initialDraft.title ||
    fields.some((f) => (values[f.id] ?? "") !== (initialDraft.values[f.id] ?? ""));
  const showTitle = showAll || targetFieldSet.has("title") || targetFieldSet.size === 0;
  const visibleFields = showAll
    ? fields
    : fields.filter((f) => targetFieldSet.has(f.name) || (f.slug ? targetFieldSet.has(f.slug) : false));

  const handleSave = (): void => {
    if (disabled || !isDirty || mutation.isPending) return;
    const fieldValues: ContentFieldValueInput[] = fields.map((field) => ({
      fieldId: field.id,
      value: values[field.id] ?? "",
    }));
    mutation.mutate({ title, fieldValues });
  };

  return (
    <div className="mb-3 rounded-md border border-primary/25 bg-card px-3 py-3 space-y-2.5">
      <div className="flex items-start gap-2">
        <div className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded bg-primary/10 text-primary">
          <Database className="h-3 w-3" />
        </div>
        <div className="min-w-0 flex-1 space-y-0.5">
          <p className="text-[11px] font-medium text-foreground truncate" title={item.title}>
            Editing: {item.title || "Untitled item"}
          </p>
          <p className="text-[10px] text-muted-foreground">
            CMS collection · updates only this item
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenCms}
          aria-label="Open in CMS"
          title="Open item in CMS"
          className="inline-flex h-5 shrink-0 items-center gap-1 rounded px-1.5 text-[10px] font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <ExternalLink className="h-3 w-3" />
          CMS
        </button>
      </div>

      <div className="space-y-2">
        {showTitle && (
          <div className="space-y-1">
            <Label htmlFor="inline-cms-title" className="text-[11px] font-medium text-primary">
              Title
            </Label>
            <Input
              id="inline-cms-title"
              value={title}
              disabled={disabled || mutation.isPending}
              onChange={(e) => setTitle(e.target.value)}
              className="h-7 text-[11px]"
            />
          </div>
        )}

        {visibleFields.map((field) => (
          <div key={field.id} className="space-y-1">
            <Label htmlFor={`inline-cms-${field.id}`} className="text-[11px] font-medium">
              {field.name}
            </Label>
            {field.type === "textarea" || field.type === "richtext" ? (
              <Textarea
                id={`inline-cms-${field.id}`}
                value={values[field.id] ?? ""}
                disabled={disabled || mutation.isPending}
                rows={3}
                onChange={(e) =>
                  setValues((prev) => ({ ...prev, [field.id]: e.target.value }))
                }
                className="min-h-[60px] resize-y text-[11px] leading-snug"
              />
            ) : (
              <Input
                id={`inline-cms-${field.id}`}
                value={values[field.id] ?? ""}
                disabled={disabled || mutation.isPending}
                onChange={(e) =>
                  setValues((prev) => ({ ...prev, [field.id]: e.target.value }))
                }
                className="h-7 text-[11px]"
              />
            )}
          </div>
        ))}

        {fields.length > 0 && targetFieldSet.size > 0 && (
          <button
            type="button"
            onClick={() => setShowAll((prev) => !prev)}
            className="inline-flex items-center gap-1 text-[10px] font-medium text-muted-foreground hover:text-foreground"
          >
            {showAll ? (
              <ChevronDown className="h-3 w-3" />
            ) : (
              <ChevronRight className="h-3 w-3" />
            )}
            {showAll ? "Hide" : "Show"} all {fields.length + 1} fields on this item
          </button>
        )}
      </div>

      <div className="flex items-center gap-1.5 pt-0.5">
        <Button
          type="button"
          size="sm"
          disabled={disabled || !isDirty || mutation.isPending}
          onClick={handleSave}
          className="h-7 flex-1 gap-1.5 text-[11px]"
        >
          <Check className="h-3 w-3" />
          {mutation.isPending ? "Saving..." : "Save item"}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={!isDirty || mutation.isPending}
          onClick={() => {
            setTitle(initialDraft.title);
            setValues(initialDraft.values);
          }}
          className="h-7 px-2"
          aria-label="Reset changes"
          title="Reset changes"
        >
          <RotateCcw className="h-3 w-3" />
        </Button>
      </div>
    </div>
  );
}

function InlineItemFallbackCard({
  itemId,
  sourceLabel,
  onOpenCms,
}: {
  readonly itemId: string;
  readonly sourceLabel: string;
  readonly onOpenCms: () => void;
}): React.ReactElement {
  const shortId = itemId.length > 10 ? `${itemId.slice(0, 8)}…` : itemId;
  return (
    <div className="mb-3 rounded-md border border-border/80 bg-muted/30 px-3 py-2.5 space-y-2">
      <div className="flex items-start gap-2">
        <div className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded bg-muted text-muted-foreground">
          <Database className="h-3 w-3" />
        </div>
        <div className="min-w-0 flex-1 space-y-0.5">
          <p className="text-[11px] font-medium text-foreground">
            Item {shortId} isn&apos;t loaded here
          </p>
          <p className="text-[10px] leading-snug text-muted-foreground">
            This {sourceLabel} record wasn&apos;t found in the quick cache. Open CMS to search and edit it directly.
          </p>
        </div>
      </div>
      <Button
        type="button"
        size="sm"
        variant="outline"
        onClick={onOpenCms}
        className="h-7 w-full gap-1.5 text-[11px]"
      >
        <ExternalLink className="h-3 w-3" />
        Open in CMS / Data
      </Button>
    </div>
  );
}

/**
 * Lets users edit the exact CMS item or App Data row backing the card they
 * clicked on the canvas, right inside the Inspector Settings tab.
 */
export function InlineItemEditor({
  element,
  binding,
  disabled,
}: InlineItemEditorProps): React.ReactElement | null {
  const { projectId, setMode } = useEditorContext();
  const handleOpenCms = (): void => setMode("cms");
  const queryClient = useQueryClient();
  const selectedElementNode = useSelectionStore((s) => s.selectedElementNode);
  const itemId = readSelectedItemId(selectedElementNode);
  const schemaQuery = useAppSchema(projectId ?? "");
  const [cacheRevision, setCacheRevision] = useState<number>(0);

  useEffect(() => {
    if (!projectId || !itemId) return;
    return queryClient.getQueryCache().subscribe((event) => {
      if (
        event.type === "updated" &&
        event.query.queryKey[0] === appDataKeys.all[0]
      ) {
        setCacheRevision((prev) => prev + 1);
      }
    });
  }, [queryClient, projectId, itemId]);

  const tables = schemaQuery.saved.tables;
  const match = useMemo(() => {
    if (!projectId || !itemId || !binding.isInsideRepeat) return null;
    if (binding.sourceKind === "cms" && binding.contentTypeId) return null;
    return findCachedAppDataMatch(
      queryClient,
      projectId,
      tables,
      itemId,
      binding.appTable,
    );
    // cacheRevision triggers re-read when ElementLoader finishes or refetches rows
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queryClient, projectId, tables, itemId, binding.isInsideRepeat, binding.sourceKind, binding.contentTypeId, binding.appTable, cacheRevision]);

  if (!projectId || !itemId || !binding.isInsideRepeat) {
    return null;
  }

  if (binding.sourceKind === "cms" && binding.contentTypeId) {
    return (
      <CmsInlineEditor
        contentTypeId={binding.contentTypeId}
        element={element}
        itemId={itemId}
        disabled={disabled}
        onOpenCms={handleOpenCms}
      />
    );
  }

  if (!match) {
    return (
      <InlineItemFallbackCard
        itemId={itemId}
        sourceLabel={binding.appTable ? `"${binding.appTable}" table` : "App Data"}
        onOpenCms={handleOpenCms}
      />
    );
  }

  return (
    <AppDataInlineEditor
      projectId={projectId}
      element={element}
      match={match}
      itemId={itemId}
      disabled={disabled}
      onOpenCms={handleOpenCms}
    />
  );
}
