import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, KeyRound, Link2, Plus, Table2 } from "lucide-react";
import { cn } from "@webbuilder/site-runtime/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { AppSchema, AppTable, OnDelete } from "../interfaces/appdata.interface";
import { addColumn, defaultColumn, nameProblem, toName } from "../lib/schema-editing";
import {
  incomingRelations,
  listSchemaRelations,
  suggestRelationColumnName,
  type RelationEdge,
} from "../lib/schema-relations";

interface Props {
  readonly saved: AppSchema;
  readonly draft: AppSchema;
  readonly canEdit: boolean;
  readonly onSelectTable: (tableId: string) => void;
  readonly onEdit: (fn: (current: AppSchema) => AppSchema) => void;
}

interface LineCoords {
  readonly edge: RelationEdge;
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
}

const ON_DELETE_SHORT: Record<OnDelete, string> = {
  set_null: "set null",
  restrict: "restrict",
  cascade: "cascade",
};

function tableStatus(saved: AppSchema, table: AppTable): "new" | "edited" | "saved" {
  const prev = saved.tables.find((t) => t.id === table.id);
  if (!prev) return "new";
  if (JSON.stringify(prev) !== JSON.stringify(table)) return "edited";
  return "saved";
}

export function SchemaDiagramView({
  saved,
  draft,
  canEdit,
  onSelectTable,
  onEdit,
}: Props): React.ReactElement {
  const edges = useMemo(() => listSchemaRelations(draft), [draft]);
  const [hoveredEdgeId, setHoveredEdgeId] = useState<string | null>(null);
  const [linking, setLinking] = useState(false);
  const [fromTableId, setFromTableId] = useState<string>("");
  const [toTableId, setToTableId] = useState<string>("");
  const [colName, setColName] = useState<string>("");
  const [onDelete, setOnDelete] = useState<OnDelete>("restrict");

  const containerRef = useRef<HTMLDivElement | null>(null);
  const tableRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const colRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const [lines, setLines] = useState<readonly LineCoords[]>([]);

  const computeLines = useCallback((): void => {
    const container = containerRef.current;
    if (!container) {
      setLines([]);
      return;
    }
    const base = container.getBoundingClientRect();
    const next: LineCoords[] = [];

    for (const edge of edges) {
      const fromColEl = colRefs.current.get(`${edge.fromTableId}:${edge.columnId}`);
      const fromTableEl = tableRefs.current.get(edge.fromTableId);
      const toTableEl = tableRefs.current.get(edge.toTableId);
      if (!fromTableEl || !toTableEl) continue;

      const fromRect = (fromColEl ?? fromTableEl).getBoundingClientRect();
      const fromCardRect = fromTableEl.getBoundingClientRect();
      const toRect = toTableEl.getBoundingClientRect();

      const fromCenterX = fromCardRect.left + fromCardRect.width / 2;
      const toCenterX = toRect.left + toRect.width / 2;
      const goRight = toCenterX >= fromCenterX;

      const x1 = (goRight ? fromCardRect.right : fromCardRect.left) - base.left;
      const y1 = fromRect.top + fromRect.height / 2 - base.top;
      const x2 = (goRight ? toRect.left : toRect.right) - base.left;
      const y2 = toRect.top + 24 - base.top;

      next.push({ edge, x1, y1, x2, y2 });
    }
    setLines(next);
  }, [edges]);

  useLayoutEffect(() => {
    computeLines();
  }, [computeLines, draft.tables]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => computeLines());
    observer.observe(container);
    return () => observer.disconnect();
  }, [computeLines]);

  const openLinker = (): void => {
    const first = draft.tables[0]?.id ?? "";
    const second = draft.tables[1]?.id ?? first;
    setFromTableId(first);
    setToTableId(second);
    const fromTable = draft.tables.find((t) => t.id === first);
    const toTable = draft.tables.find((t) => t.id === second);
    if (toTable) {
      setColName(
        suggestRelationColumnName(
          toTable.name,
          (fromTable?.columns ?? []).map((c) => c.name),
        ),
      );
    }
    setOnDelete("restrict");
    setLinking(true);
  };

  const handleTargetChange = (nextTargetId: string): void => {
    setToTableId(nextTargetId);
    const fromTable = draft.tables.find((t) => t.id === fromTableId);
    const toTable = draft.tables.find((t) => t.id === nextTargetId);
    if (toTable) {
      setColName(
        suggestRelationColumnName(
          toTable.name,
          (fromTable?.columns ?? []).map((c) => c.name),
        ),
      );
    }
  };

  const fromTable = draft.tables.find((t) => t.id === fromTableId);
  const linkNameProblem = fromTable
    ? nameProblem(
        colName.trim(),
        fromTable.columns.map((c) => c.name),
        "column",
      )
    : undefined;

  const submitLink = (e: React.FormEvent): void => {
    e.preventDefault();
    if (!fromTable || !toTableId || linkNameProblem) return;
    const col = defaultColumn("relation", toName(colName.trim()));
    onEdit((cur) =>
      addColumn(cur, fromTable.id, {
        ...col,
        nullable: onDelete === "set_null",
        config: { target: toTableId, onDelete },
      }),
    );
    setLinking(false);
  };

  const highlightedEdge = hoveredEdgeId
    ? edges.find((e) => e.id === hoveredEdgeId)
    : undefined;

  return (
    <div className="flex h-full flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <span>
            <strong className="font-semibold text-foreground">{draft.tables.length}</strong>{" "}
            {draft.tables.length === 1 ? "table" : "tables"}
          </span>
          <span>·</span>
          <span>
            <strong className="font-semibold text-foreground">{edges.length}</strong>{" "}
            {edges.length === 1 ? "relation" : "relations"}
          </span>
          {highlightedEdge && (
            <>
              <span>·</span>
              <span className="inline-flex items-center gap-1 rounded bg-primary/10 px-2 py-0.5 font-mono text-[11px] text-primary">
                {highlightedEdge.fromTableName}.{highlightedEdge.columnName}
                <ArrowRight className="size-3" />
                {highlightedEdge.toTableName}.id ({ON_DELETE_SHORT[highlightedEdge.onDelete]})
              </span>
            </>
          )}
        </div>
        {canEdit && draft.tables.length >= 1 && (
          <Button type="button" variant="outline" size="sm" onClick={openLinker} disabled={linking}>
            <Link2 className="size-3.5" />
            Add relation
          </Button>
        )}
      </div>

      {linking && (
        <form
          onSubmit={submitLink}
          className="flex flex-wrap items-end gap-3 rounded-lg border border-primary/40 bg-primary/5 p-3.5"
        >
          <label className="flex flex-col gap-1 text-[11px] text-muted-foreground">
            From table
            <Select value={fromTableId} onValueChange={setFromTableId}>
              <SelectTrigger className="h-8 w-40 bg-background text-xs">
                <SelectValue placeholder="Choose table" />
              </SelectTrigger>
              <SelectContent>
                {draft.tables.map((t) => (
                  <SelectItem key={t.id} value={t.id} className="text-xs">
                    {t.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </label>

          <label className="flex flex-col gap-1 text-[11px] text-muted-foreground">
            Column name
            <Input
              value={colName}
              onChange={(e) => setColName(e.target.value)}
              placeholder="product_id"
              className="h-8 w-40 bg-background font-mono text-xs"
            />
          </label>

          <label className="flex flex-col gap-1 text-[11px] text-muted-foreground">
            Links to table
            <Select value={toTableId} onValueChange={handleTargetChange}>
              <SelectTrigger className="h-8 w-40 bg-background text-xs">
                <SelectValue placeholder="Target table" />
              </SelectTrigger>
              <SelectContent>
                {draft.tables.map((t) => (
                  <SelectItem key={t.id} value={t.id} className="text-xs">
                    {t.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </label>

          <label className="flex flex-col gap-1 text-[11px] text-muted-foreground">
            On delete
            <Select value={onDelete} onValueChange={(v) => setOnDelete(v as OnDelete)}>
              <SelectTrigger className="h-8 w-44 bg-background text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="restrict" className="text-xs">Block delete (restrict)</SelectItem>
                <SelectItem value="cascade" className="text-xs">Delete linked rows (cascade)</SelectItem>
                <SelectItem value="set_null" className="text-xs">Clear link (set null)</SelectItem>
              </SelectContent>
            </Select>
          </label>

          <div className="flex items-center gap-1.5">
            <Button type="submit" size="sm" disabled={!fromTable || !toTableId || Boolean(linkNameProblem)}>
              <Plus className="size-3.5" />
              Create link
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={() => setLinking(false)}>
              Cancel
            </Button>
          </div>
          {linkNameProblem && (
            <p className="w-full text-[11px] text-destructive">{linkNameProblem}</p>
          )}
        </form>
      )}

      <div ref={containerRef} className="relative min-h-[340px] flex-1 rounded-xl border border-border/60 bg-muted/20 p-6">
        <svg
          className="pointer-events-none absolute inset-0 size-full overflow-visible"
          aria-hidden="true"
        >
          {lines.map(({ edge, x1, y1, x2, y2 }) => {
            const dx = Math.max(48, Math.abs(x2 - x1) * 0.45);
            const c1x = x2 >= x1 ? x1 + dx : x1 - dx;
            const c2x = x2 >= x1 ? x2 - dx : x2 + dx;
            const d = `M ${x1} ${y1} C ${c1x} ${y1}, ${c2x} ${y2}, ${x2} ${y2}`;
            const active = hoveredEdgeId === edge.id;
            const dimmed = hoveredEdgeId !== null && !active;
            return (
              <g key={edge.id}>
                <path
                  d={d}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={active ? 2.5 : 1.5}
                  strokeDasharray={edge.nullable ? "4 3" : undefined}
                  className={cn(
                    "transition-colors",
                    active
                      ? "text-primary"
                      : dimmed
                        ? "text-border/40"
                        : "text-primary/50",
                  )}
                />
                <circle
                  cx={x1}
                  cy={y1}
                  r={active ? 4 : 3}
                  className={active ? "fill-primary" : "fill-primary/60"}
                />
                <circle
                  cx={x2}
                  cy={y2}
                  r={active ? 4 : 3}
                  className={active ? "fill-primary" : "fill-primary/60"}
                />
              </g>
            );
          })}
        </svg>

        <div className="relative z-10 grid grid-cols-1 gap-8 md:grid-cols-2 xl:grid-cols-3">
          {draft.tables.map((table) => {
            const status = tableStatus(saved, table);
            const incoming = incomingRelations(draft, table.id);
            const isHighlighted =
              highlightedEdge?.fromTableId === table.id ||
              highlightedEdge?.toTableId === table.id;

            return (
              <div
                key={table.id}
                ref={(el) => {
                  if (el) tableRefs.current.set(table.id, el);
                  else tableRefs.current.delete(table.id);
                }}
                className={cn(
                  "flex flex-col overflow-hidden rounded-lg border bg-card shadow-sm transition-all",
                  isHighlighted
                    ? "border-primary ring-1 ring-primary/40"
                    : "border-border/70 hover:border-border",
                )}
              >
                <div className="flex items-center justify-between gap-2 border-b border-border/60 bg-muted/40 px-3.5 py-2.5">
                  <button
                    type="button"
                    onClick={() => onSelectTable(table.id)}
                    className="flex min-w-0 items-center gap-2 text-left hover:text-primary"
                  >
                    <Table2 className="size-3.5 shrink-0 text-primary" />
                    <span className="truncate font-mono text-xs font-semibold">{table.name}</span>
                  </button>
                  <div className="flex shrink-0 items-center gap-1.5">
                    {status === "new" && (
                      <Badge variant="secondary" className="h-4 bg-primary/15 px-1.5 text-[10px] text-primary">
                        new
                      </Badge>
                    )}
                    {status === "edited" && (
                      <Badge variant="secondary" className="h-4 bg-amber-500/15 px-1.5 text-[10px] text-amber-500">
                        edited
                      </Badge>
                    )}
                    <Button
                      type="button"
                      variant="ghost"
                      size="xs"
                      className="h-6 px-2 text-[11px]"
                      onClick={() => onSelectTable(table.id)}
                    >
                      Edit
                    </Button>
                  </div>
                </div>

                <div className="flex flex-col divide-y divide-border/40 text-xs">
                  <div className="flex items-center justify-between bg-muted/15 px-3.5 py-1.5 text-[11px] text-muted-foreground">
                    <span className="flex items-center gap-1.5 font-mono">
                      <KeyRound className="size-3 text-amber-500" />
                      id
                    </span>
                    <span className="font-mono text-[10px]">uuid · PK</span>
                  </div>

                  {table.columns.length === 0 ? (
                    <div className="px-3.5 py-3 text-[11px] text-muted-foreground">
                      No custom columns yet
                    </div>
                  ) : (
                    table.columns.map((col) => {
                      const edge =
                        col.type === "relation"
                          ? edges.find((e) => e.fromTableId === table.id && e.columnId === col.id)
                          : undefined;
                      const isEdgeActive = edge !== undefined && hoveredEdgeId === edge.id;

                      return (
                        <div
                          key={col.id}
                          ref={(el) => {
                            const key = `${table.id}:${col.id}`;
                            if (el) colRefs.current.set(key, el);
                            else colRefs.current.delete(key);
                          }}
                          onMouseEnter={() => edge && setHoveredEdgeId(edge.id)}
                          onMouseLeave={() => edge && setHoveredEdgeId(null)}
                          className={cn(
                            "flex items-center justify-between gap-2 px-3.5 py-1.5 transition-colors",
                            isEdgeActive && "bg-primary/10",
                          )}
                        >
                          <div className="flex min-w-0 items-center gap-1.5">
                            {edge && <Link2 className="size-3 shrink-0 text-primary" />}
                            <span className="truncate font-mono text-[11px]">{col.name}</span>
                            {!col.nullable && (
                              <span className="text-[10px] font-semibold text-destructive" title="Required">
                                *
                              </span>
                            )}
                            {col.unique && (
                              <span className="rounded bg-muted px-1 text-[9px] text-muted-foreground">
                                UQ
                              </span>
                            )}
                          </div>
                          {edge ? (
                            <button
                              type="button"
                              onClick={() => onSelectTable(edge.toTableId)}
                              className="inline-flex shrink-0 items-center gap-1 rounded bg-primary/10 px-1.5 py-0.5 font-mono text-[10px] text-primary hover:bg-primary/20"
                              title={`Links to ${edge.toTableName} (${ON_DELETE_SHORT[edge.onDelete]})`}
                            >
                              → {edge.toTableName}
                            </button>
                          ) : (
                            <span className="shrink-0 font-mono text-[10px] text-muted-foreground">
                              {col.type}
                            </span>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>

                {incoming.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1 border-t border-border/50 bg-muted/20 px-3.5 py-2 text-[10px] text-muted-foreground">
                    <span>Linked from:</span>
                    {incoming.map((edge) => (
                      <button
                        key={edge.id}
                        type="button"
                        onMouseEnter={() => setHoveredEdgeId(edge.id)}
                        onMouseLeave={() => setHoveredEdgeId(null)}
                        onClick={() => onSelectTable(edge.fromTableId)}
                        className="rounded bg-background px-1.5 py-0.5 font-mono text-[10px] text-foreground hover:text-primary"
                      >
                        {edge.fromTableName}.{edge.columnName}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
