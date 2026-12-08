import React, { useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
  Archive,
  ArrowLeft,
  ArrowRight,
  Check,
  Download,
  Image as ImageIcon,
  Maximize2,
  Plus,
  Search,
  Trash2,
  Upload,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { cn } from "@webbuilder/site-runtime/lib/utils";
import { bulkContentItems, reorderContentFields } from "../api/cms.api";
import type {
  BulkContentItemAction,
  CMSJsonValue,
  ContentField,
  ContentItem,
  ContentStatus,
} from "../interfaces/cms.interface";
import { useCMSContext } from "../provider/CMSProvider";
import { getFieldTypeMeta } from "./fieldTypeMeta";
import { FIELD_TYPES, type FieldType } from "./types";

interface CMSSpreadsheetViewProps {
  readonly onOpenDrawer: (item: ContentItem) => void;
  readonly onRefreshItems: () => void;
  readonly onRefreshFields: () => void;
}

type StatusFilter = "all" | ContentStatus;

function readFieldValue(item: ContentItem, field: ContentField): unknown {
  if (item.data && field.name in item.data) {
    return item.data[field.name];
  }
  const match = item.fieldValues?.find(
    (fv) => fv.fieldId === field.id || fv.field?.name === field.name,
  );
  return match?.value;
}

function effectiveStatus(item: ContentItem): ContentStatus {
  if (
    item.status === "draft" ||
    item.status === "published" ||
    item.status === "archived"
  ) {
    return item.status;
  }
  return item.published ? "published" : "draft";
}

function toJsonValue(value: unknown): CMSJsonValue {
  if (
    value === null ||
    typeof value === "string" ||
    typeof value === "number" ||
    typeof value === "boolean"
  ) {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((v) =>
      typeof v === "string" || typeof v === "number" || typeof v === "boolean" || v === null
        ? v
        : String(v),
    );
  }
  return String(value);
}

function buildFieldValuesMap(
  item: ContentItem,
  fields: readonly ContentField[],
  overrideFieldName?: string,
  overrideValue?: unknown,
): {
  readonly data: Record<string, CMSJsonValue>;
  readonly fieldValues: Array<{ fieldId: string; value: string }>;
} {
  const data: Record<string, CMSJsonValue> = { ...(item.data ?? {}) };
  for (const f of fields) {
    if (!(f.name in data)) {
      const existing = readFieldValue(item, f);
      if (existing !== undefined) {
        data[f.name] = toJsonValue(existing);
      }
    }
  }
  if (overrideFieldName !== undefined) {
    data[overrideFieldName] = toJsonValue(overrideValue ?? null);
  }

  const fieldValues: Array<{ fieldId: string; value: string }> = [];
  for (const f of fields) {
    const val = data[f.name];
    if (val === undefined || val === null) continue;
    fieldValues.push({
      fieldId: f.id,
      value: Array.isArray(val) ? val.join(", ") : String(val),
    });
  }
  return { data, fieldValues };
}

function slugify(text: string): string {
  return (
    text
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || `item-${Date.now().toString(36)}`
  );
}

export function CMSSpreadsheetView({
  onOpenDrawer,
  onRefreshItems,
  onRefreshFields,
}: CMSSpreadsheetViewProps): React.ReactElement {
  const {
    selectedType,
    selectedTypeId,
    contentFields,
    contentItems,
    createItemMutation,
    updateItemMutation,
    createFieldMutation,
  } = useCMSContext();

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const [bulkBusy, setBulkBusy] = useState(false);

  // Add-column popover state
  const [addFieldOpen, setAddFieldOpen] = useState(false);
  const [newFieldName, setNewFieldName] = useState("");
  const [newFieldType, setNewFieldType] = useState<FieldType>("text");
  const [newFieldRequired, setNewFieldRequired] = useState(false);
  const [newFieldOptions, setNewFieldOptions] = useState("");

  const importInputRef = useRef<HTMLInputElement | null>(null);

  const orderedFields = useMemo(
    () =>
      [...contentFields].sort(
        (a, b) => (a.position ?? 0) - (b.position ?? 0) || a.name.localeCompare(b.name),
      ),
    [contentFields],
  );

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return contentItems.filter((item) => {
      const st = effectiveStatus(item);
      if (statusFilter !== "all" && st !== statusFilter) return false;
      if (!q) return true;
      if (
        item.title.toLowerCase().includes(q) ||
        item.slug.toLowerCase().includes(q)
      ) {
        return true;
      }
      return orderedFields.some((f) => {
        const val = readFieldValue(item, f);
        return val !== undefined && String(val).toLowerCase().includes(q);
      });
    });
  }, [contentItems, orderedFields, search, statusFilter]);

  const allSelected =
    filteredItems.length > 0 &&
    filteredItems.every((item) => selectedIds.has(item.id));

  const toggleAll = (): void => {
    if (allSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filteredItems.map((i) => i.id)));
    }
  };

  const toggleOne = (id: string): void => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleQuickAddRow = (): void => {
    if (!selectedTypeId) return;
    const count = contentItems.length + 1;
    const title = `New ${selectedType?.name ?? "Item"} ${count}`;
    const defaultData: Record<string, CMSJsonValue> = {};
    for (const f of orderedFields) {
      if (f.config?.defaultValue !== undefined) {
        defaultData[f.name] = f.config.defaultValue;
      } else if (f.type === "boolean") {
        defaultData[f.name] = false;
      }
    }
    createItemMutation.mutate(
      {
        contentTypeId: selectedTypeId,
        data: {
          title,
          slug: slugify(`${title}-${Date.now().toString(36).slice(-4)}`),
          published: false,
          status: "draft",
          data: defaultData,
        },
      },
      {
        onSuccess: () => toast.success("Row added"),
        onError: () => toast.error("Failed to add row"),
      },
    );
  };

  const handlePatchCell = (
    item: ContentItem,
    patch: {
      readonly title?: string;
      readonly slug?: string;
      readonly status?: ContentStatus;
      readonly fieldName?: string;
      readonly fieldValue?: unknown;
    },
  ): void => {
    if (!selectedTypeId) return;
    const payload: {
      title?: string;
      slug?: string;
      status?: ContentStatus;
      published?: boolean;
      data?: Record<string, CMSJsonValue>;
      fieldValues?: Array<{ fieldId: string; value: string }>;
    } = {};

    if (patch.title !== undefined) payload.title = patch.title;
    if (patch.slug !== undefined) payload.slug = patch.slug;
    if (patch.status !== undefined) {
      payload.status = patch.status;
      payload.published = patch.status === "published";
    }
    if (patch.fieldName !== undefined) {
      const merged = buildFieldValuesMap(
        item,
        orderedFields,
        patch.fieldName,
        patch.fieldValue,
      );
      payload.data = merged.data;
      payload.fieldValues = merged.fieldValues;
    }

    updateItemMutation.mutate(
      {
        contentTypeId: selectedTypeId,
        itemId: item.id,
        data: payload,
      },
      {
        onError: () => toast.error("Failed to save cell"),
      },
    );
  };

  const handleAddField = (e: React.FormEvent<HTMLFormElement>): void => {
    e.preventDefault();
    if (!selectedTypeId || !newFieldName.trim()) return;
    const options =
      newFieldType === "select" || newFieldType === "multiselect"
        ? newFieldOptions
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean)
        : undefined;

    createFieldMutation.mutate(
      {
        contentTypeId: selectedTypeId,
        data: {
          name: newFieldName.trim(),
          type: newFieldType,
          required: newFieldRequired,
          position: orderedFields.length,
          config: options && options.length > 0 ? { options } : undefined,
        },
      },
      {
        onSuccess: () => {
          setNewFieldName("");
          setNewFieldType("text");
          setNewFieldRequired(false);
          setNewFieldOptions("");
          setAddFieldOpen(false);
          toast.success("Column added");
        },
        onError: () => toast.error("Failed to add column"),
      },
    );
  };

  const handleMoveField = async (
    fieldId: string,
    direction: -1 | 1,
  ): Promise<void> => {
    if (!selectedTypeId) return;
    const idx = orderedFields.findIndex((f) => f.id === fieldId);
    const targetIdx = idx + direction;
    if (idx < 0 || targetIdx < 0 || targetIdx >= orderedFields.length) return;
    const nextOrder = [...orderedFields];
    const [moved] = nextOrder.splice(idx, 1);
    if (!moved) return;
    nextOrder.splice(targetIdx, 0, moved);
    try {
      await reorderContentFields({
        data: {
          contentTypeId: selectedTypeId,
          fieldIds: nextOrder.map((f) => f.id),
        },
      });
      onRefreshFields();
    } catch {
      toast.error("Failed to reorder columns");
    }
  };

  const handleBulkAction = async (
    action: BulkContentItemAction,
  ): Promise<void> => {
    if (!selectedTypeId || selectedIds.size === 0) return;
    setBulkBusy(true);
    try {
      await bulkContentItems({
        data: {
          contentTypeId: selectedTypeId,
          action,
          ids: [...selectedIds],
        },
      });
      setSelectedIds(new Set());
      onRefreshItems();
      toast.success(`Updated ${selectedIds.size} item(s)`);
    } catch {
      toast.error(`Bulk ${action} failed`);
    } finally {
      setBulkBusy(false);
    }
  };

  const handleExportJSON = (): void => {
    const rows = filteredItems.map((item) => {
      const record: Record<string, unknown> = {
        id: item.id,
        title: item.title,
        slug: item.slug,
        status: effectiveStatus(item),
      };
      for (const f of orderedFields) {
        record[f.name] = readFieldValue(item, f) ?? null;
      }
      return record;
    });
    const blob = new Blob([JSON.stringify(rows, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${selectedType?.slug || "collection"}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportJSON = async (
    event: React.ChangeEvent<HTMLInputElement>,
  ): Promise<void> => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || !selectedTypeId) return;
    try {
      const text = await file.text();
      const parsed: unknown = JSON.parse(text);
      if (!Array.isArray(parsed)) {
        toast.error("JSON file must contain an array of objects");
        return;
      }
      let imported = 0;
      for (const row of parsed.slice(0, 100)) {
        if (!row || typeof row !== "object" || Array.isArray(row)) continue;
        const rec = row as Record<string, unknown>;
        const title =
          typeof rec.title === "string" && rec.title.trim()
            ? rec.title.trim()
            : `Imported ${imported + 1}`;
        const slug =
          typeof rec.slug === "string" && rec.slug.trim()
            ? rec.slug.trim()
            : slugify(`${title}-${Date.now().toString(36).slice(-4)}-${imported}`);
        const data: Record<string, CMSJsonValue> = {};
        for (const f of orderedFields) {
          if (f.name in rec) data[f.name] = toJsonValue(rec[f.name]);
        }
        await createItemMutation.mutateAsync({
          contentTypeId: selectedTypeId,
          data: {
            title,
            slug,
            published: rec.status === "published" || rec.published === true,
            status:
              rec.status === "published" || rec.status === "archived"
                ? rec.status
                : "draft",
            data,
          },
        });
        imported++;
      }
      toast.success(`Imported ${imported} item(s)`);
    } catch {
      toast.error("Failed to import JSON file");
    }
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-2 border-b border-border/60 bg-card/30 px-4 py-2.5">
        <div className="relative min-w-[200px] flex-1 max-w-xs">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter rows..."
            className="h-8 pl-8 text-xs"
          />
        </div>

        <div className="flex items-center gap-0.5 rounded-md border border-border/60 bg-muted/40 p-0.5">
          {(["all", "published", "draft", "archived"] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={cn(
                "rounded px-2 py-1 text-[11px] font-medium capitalize transition-colors",
                statusFilter === st
                  ? "bg-background text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {st}
            </button>
          ))}
        </div>

        {selectedIds.size > 0 && (
          <div className="flex items-center gap-1 rounded-md border border-primary/30 bg-primary/5 px-2 py-1">
            <span className="mr-1 text-[11px] font-medium text-primary">
              {selectedIds.size} selected
            </span>
            <Button
              size="xs"
              variant="ghost"
              disabled={bulkBusy}
              onClick={() => void handleBulkAction("publish")}
              className="h-6 gap-1 px-2 text-[11px]"
            >
              <Check className="size-3" /> Publish
            </Button>
            <Button
              size="xs"
              variant="ghost"
              disabled={bulkBusy}
              onClick={() => void handleBulkAction("archive")}
              className="h-6 gap-1 px-2 text-[11px]"
            >
              <Archive className="size-3" /> Archive
            </Button>
            <Button
              size="xs"
              variant="ghost"
              disabled={bulkBusy}
              onClick={() => void handleBulkAction("delete")}
              className="h-6 gap-1 px-2 text-[11px] text-destructive hover:text-destructive"
            >
              <Trash2 className="size-3" /> Delete
            </Button>
          </div>
        )}

        <div className="ml-auto flex items-center gap-1.5">
          <input
            ref={importInputRef}
            type="file"
            accept="application/json"
            className="hidden"
            onChange={(e) => void handleImportJSON(e)}
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => importInputRef.current?.click()}
            className="h-8 gap-1.5 text-xs"
          >
            <Upload className="size-3.5" /> Import
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleExportJSON}
            className="h-8 gap-1.5 text-xs"
          >
            <Download className="size-3.5" /> Export
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={handleQuickAddRow}
            disabled={createItemMutation.isPending}
            className="h-8 gap-1.5 text-xs"
          >
            <Plus className="size-3.5" /> New Row
          </Button>
        </div>
      </div>

      {/* Spreadsheet Grid */}
      <div className="flex-1 overflow-auto">
        <table className="w-full border-collapse text-left text-xs">
          <thead className="sticky top-0 z-10 bg-muted/60 backdrop-blur">
            <tr className="border-b border-border/70">
              <th className="w-10 border-r border-border/40 px-3 py-2">
                <Checkbox
                  checked={allSelected}
                  onCheckedChange={toggleAll}
                  aria-label="Select all rows"
                />
              </th>
              <th className="w-9 border-r border-border/40 px-2 py-2 text-center text-[10px] font-medium text-muted-foreground">
                #
              </th>
              <th className="min-w-[200px] border-r border-border/40 px-3 py-2 font-semibold text-foreground">
                Title
              </th>
              <th className="min-w-[140px] border-r border-border/40 px-3 py-2 font-semibold text-foreground">
                Status
              </th>
              <th className="min-w-[150px] border-r border-border/40 px-3 py-2 font-semibold text-foreground">
                Slug
              </th>
              {orderedFields.map((field, index) => {
                const meta = getFieldTypeMeta(field.type);
                const Icon = meta.icon;
                return (
                  <th
                    key={field.id}
                    className="group min-w-[160px] border-r border-border/40 px-3 py-2 font-semibold text-foreground"
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="flex items-center gap-1.5 truncate">
                        <Icon className="size-3.5 shrink-0 text-muted-foreground" />
                        <span className="truncate">{field.name}</span>
                        {field.required && (
                          <span className="text-destructive">*</span>
                        )}
                      </span>
                      <span className="flex items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100">
                        <button
                          type="button"
                          disabled={index === 0}
                          onClick={() => void handleMoveField(field.id, -1)}
                          aria-label={`Move ${field.name} left`}
                          className="rounded p-0.5 text-muted-foreground hover:bg-accent hover:text-foreground disabled:opacity-30"
                        >
                          <ArrowLeft className="size-3" />
                        </button>
                        <button
                          type="button"
                          disabled={index === orderedFields.length - 1}
                          onClick={() => void handleMoveField(field.id, 1)}
                          aria-label={`Move ${field.name} right`}
                          className="rounded p-0.5 text-muted-foreground hover:bg-accent hover:text-foreground disabled:opacity-30"
                        >
                          <ArrowRight className="size-3" />
                        </button>
                      </span>
                    </div>
                  </th>
                );
              })}
              <th className="w-36 px-2 py-1.5">
                <Popover open={addFieldOpen} onOpenChange={setAddFieldOpen}>
                  <PopoverTrigger asChild>
                    <Button
                      type="button"
                      variant="ghost"
                      size="xs"
                      className="h-7 gap-1 text-xs text-muted-foreground hover:text-foreground"
                    >
                      <Plus className="size-3.5" /> Add Field
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent align="end" className="w-72 p-3">
                    <form
                      onSubmit={handleAddField}
                      className="flex flex-col gap-2.5"
                    >
                      <div className="text-xs font-semibold">New Column</div>
                      <Input
                        value={newFieldName}
                        onChange={(e) => setNewFieldName(e.target.value)}
                        placeholder="Field name (e.g. Price, Cover)"
                        className="h-8 text-xs"
                        autoFocus
                      />
                      <select
                        value={newFieldType}
                        onChange={(e) =>
                          setNewFieldType(e.target.value as FieldType)
                        }
                        className="h-8 rounded-md border border-input bg-background px-2 text-xs"
                      >
                        {FIELD_TYPES.map((ft) => (
                          <option key={ft} value={ft}>
                            {getFieldTypeMeta(ft).label} ({ft})
                          </option>
                        ))}
                      </select>
                      {(newFieldType === "select" ||
                        newFieldType === "multiselect") && (
                        <Input
                          value={newFieldOptions}
                          onChange={(e) => setNewFieldOptions(e.target.value)}
                          placeholder="Options (comma-separated)"
                          className="h-8 text-xs"
                        />
                      )}
                      <label className="flex items-center gap-2 text-xs text-muted-foreground">
                        <Checkbox
                          checked={newFieldRequired}
                          onCheckedChange={(v) =>
                            setNewFieldRequired(Boolean(v))
                          }
                        />
                        Required field
                      </label>
                      <div className="flex justify-end gap-1.5 pt-1">
                        <Button
                          type="button"
                          variant="ghost"
                          size="xs"
                          onClick={() => setAddFieldOpen(false)}
                        >
                          Cancel
                        </Button>
                        <Button
                          type="submit"
                          size="xs"
                          disabled={
                            !newFieldName.trim() ||
                            createFieldMutation.isPending
                          }
                        >
                          Add Column
                        </Button>
                      </div>
                    </form>
                  </PopoverContent>
                </Popover>
              </th>
            </tr>
          </thead>

          <tbody className="divide-y divide-border/50">
            {filteredItems.map((item, rowIndex) => {
              const st = effectiveStatus(item);
              const checked = selectedIds.has(item.id);
              return (
                <tr
                  key={item.id}
                  className={cn(
                    "group transition-colors hover:bg-muted/30",
                    checked && "bg-primary/5",
                  )}
                >
                  <td className="border-r border-border/30 px-3 py-1.5">
                    <Checkbox
                      checked={checked}
                      onCheckedChange={() => toggleOne(item.id)}
                      aria-label={`Select ${item.title}`}
                    />
                  </td>
                  <td className="border-r border-border/30 px-2 py-1.5 text-center">
                    <button
                      type="button"
                      onClick={() => onOpenDrawer(item)}
                      title="Open full item editor"
                      className="inline-flex size-6 items-center justify-center rounded text-muted-foreground hover:bg-accent hover:text-foreground"
                    >
                      <span className="group-hover:hidden">{rowIndex + 1}</span>
                      <Maximize2 className="hidden size-3 group-hover:block" />
                    </button>
                  </td>
                  <td className="border-r border-border/30 p-0">
                    <InlineTextCell
                      value={item.title}
                      bold
                      onCommit={(next) => {
                        if (next !== item.title) {
                          handlePatchCell(item, { title: next });
                        }
                      }}
                    />
                  </td>
                  <td className="border-r border-border/30 px-2 py-1">
                    <select
                      value={st}
                      onChange={(e) =>
                        handlePatchCell(item, {
                          status: e.target.value as ContentStatus,
                        })
                      }
                      className={cn(
                        "h-6 rounded-full border px-2 text-[11px] font-medium outline-none cursor-pointer",
                        st === "published" &&
                          "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
                        st === "draft" &&
                          "border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400",
                        st === "archived" &&
                          "border-border bg-muted text-muted-foreground",
                      )}
                    >
                      <option value="published">Published</option>
                      <option value="draft">Draft</option>
                      <option value="archived">Archived</option>
                    </select>
                  </td>
                  <td className="border-r border-border/30 p-0 font-mono text-[11px] text-muted-foreground">
                    <InlineTextCell
                      value={item.slug}
                      onCommit={(next) => {
                        if (next !== item.slug) {
                          handlePatchCell(item, { slug: next });
                        }
                      }}
                    />
                  </td>
                  {orderedFields.map((field) => (
                    <td
                      key={field.id}
                      className="border-r border-border/30 p-0"
                    >
                      <DynamicCell
                        field={field}
                        value={readFieldValue(item, field)}
                        onCommit={(nextVal) =>
                          handlePatchCell(item, {
                            fieldName: field.name,
                            fieldValue: nextVal,
                          })
                        }
                        onExpand={() => onOpenDrawer(item)}
                      />
                    </td>
                  ))}
                  <td className="px-2 py-1 text-right">
                    <Button
                      type="button"
                      variant="ghost"
                      size="xs"
                      onClick={() => onOpenDrawer(item)}
                      className="h-6 text-[11px] text-muted-foreground opacity-0 group-hover:opacity-100"
                    >
                      Edit
                    </Button>
                  </td>
                </tr>
              );
            })}

            {filteredItems.length === 0 && (
              <tr>
                <td
                  colSpan={orderedFields.length + 6}
                  className="py-12 text-center text-xs text-muted-foreground"
                >
                  {contentItems.length === 0
                    ? "No items yet. Click “New Row” to add your first record."
                    : "No rows match your current filter."}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function InlineTextCell({
  value,
  type = "text",
  bold = false,
  placeholder,
  onCommit,
}: {
  readonly value: string;
  readonly type?: "text" | "number" | "date";
  readonly bold?: boolean;
  readonly placeholder?: string;
  readonly onCommit: (next: string) => void;
}): React.ReactElement {
  const [draft, setDraft] = useState(value);

  React.useEffect(() => {
    setDraft(value);
  }, [value]);

  return (
    <input
      type={type}
      value={draft}
      placeholder={placeholder}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => onCommit(draft)}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          (e.currentTarget as HTMLInputElement).blur();
        }
      }}
      className={cn(
        "h-9 w-full bg-transparent px-3 text-xs outline-none focus:bg-background focus:ring-2 focus:ring-inset focus:ring-primary/50",
        bold && "font-medium text-foreground",
      )}
    />
  );
}

function DynamicCell({
  field,
  value,
  onCommit,
  onExpand,
}: {
  readonly field: ContentField;
  readonly value: unknown;
  readonly onCommit: (next: unknown) => void;
  readonly onExpand: () => void;
}): React.ReactElement {
  if (field.type === "boolean") {
    const checked =
      value === true || String(value).toLowerCase() === "true";
    return (
      <div className="flex h-9 items-center px-3">
        <Switch
          checked={checked}
          onCheckedChange={(next) => onCommit(next)}
          aria-label={field.name}
        />
      </div>
    );
  }

  if (field.type === "number") {
    const str = value !== undefined && value !== null ? String(value) : "";
    return (
      <InlineTextCell
        type="number"
        value={str}
        placeholder="0"
        onCommit={(next) => {
          if (next === str) return;
          onCommit(next === "" ? null : Number(next));
        }}
      />
    );
  }

  if (field.type === "date") {
    const str = value !== undefined && value !== null ? String(value).slice(0, 10) : "";
    return (
      <InlineTextCell
        type="date"
        value={str}
        onCommit={(next) => {
          if (next !== str) onCommit(next);
        }}
      />
    );
  }

  if (field.type === "select" && field.config?.options?.length) {
    const str = value !== undefined && value !== null ? String(value) : "";
    return (
      <div className="flex h-9 items-center px-2">
        <select
          value={str}
          onChange={(e) => onCommit(e.target.value)}
          className="h-7 w-full rounded bg-transparent px-1.5 text-xs outline-none hover:bg-muted/60 focus:bg-background focus:ring-1 focus:ring-primary/50"
        >
          <option value="">—</option>
          {field.config.options.map((opt) => (
            <option key={opt} value={opt}>
              {opt}
            </option>
          ))}
        </select>
      </div>
    );
  }

  if (field.type === "image") {
    const url = typeof value === "string" ? value : "";
    return (
      <div className="flex h-9 items-center gap-2 px-2">
        {url ? (
          <img
            src={url}
            alt={field.name}
            className="size-6 shrink-0 rounded border border-border/60 object-cover"
          />
        ) : (
          <div className="flex size-6 shrink-0 items-center justify-center rounded border border-dashed border-border text-muted-foreground">
            <ImageIcon className="size-3" />
          </div>
        )}
        <InlineTextCell
          value={url}
          placeholder="https://..."
          onCommit={(next) => {
            if (next !== url) onCommit(next);
          }}
        />
      </div>
    );
  }

  if (field.type === "richtext" || field.type === "json") {
    const preview =
      value !== undefined && value !== null
        ? String(value).replace(/<[^>]+>/g, " ").trim().slice(0, 36)
        : "";
    return (
      <button
        type="button"
        onClick={onExpand}
        className="flex h-9 w-full items-center gap-1.5 px-3 text-left text-xs text-muted-foreground hover:text-foreground"
      >
        <Badge variant="secondary" className="h-5 px-1.5 text-[10px]">
          {field.type}
        </Badge>
        <span className="truncate">{preview || "Click to edit..."}</span>
      </button>
    );
  }

  const str = Array.isArray(value)
    ? value.join(", ")
    : value !== undefined && value !== null
      ? String(value)
      : "";
  return (
    <InlineTextCell
      value={str}
      onCommit={(next) => {
        if (next === str) return;
        if (field.type === "multiselect") {
          onCommit(
            next
              .split(",")
              .map((s) => s.trim())
              .filter(Boolean),
          );
        } else {
          onCommit(next);
        }
      }}
    />
  );
}
