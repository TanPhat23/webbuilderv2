import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowUpRight,
  Braces,
  Calendar,
  Clock,
  DollarSign,
  FileImage,
  Fingerprint,
  GripHorizontal,
  Hash,
  KeyRound,
  Link2,
  ListFilter,
  Maximize2,
  Minus,
  Plus,
  RotateCcw,
  ToggleLeft,
  Type,
} from "lucide-react";
import { cn } from "@webbuilder/site-runtime/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { AppSchema, AppTable, ColumnType, OnDelete } from "../interfaces/appdata.interface";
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

interface Point {
  readonly x: number;
  readonly y: number;
}

const CARD_WIDTH = 276;
const HEADER_HEIGHT = 42;
const ROW_HEIGHT = 31;
const COL_GAP = 110;
const ROW_GAP = 56;

const TABLE_ACCENTS = [
  { bar: "bg-sky-500", icon: "text-sky-400", ring: "ring-sky-500/40" },
  { bar: "bg-violet-500", icon: "text-violet-400", ring: "ring-violet-500/40" },
  { bar: "bg-emerald-500", icon: "text-emerald-400", ring: "ring-emerald-500/40" },
  { bar: "bg-amber-500", icon: "text-amber-400", ring: "ring-amber-500/40" },
  { bar: "bg-rose-500", icon: "text-rose-400", ring: "ring-rose-500/40" },
  { bar: "bg-cyan-500", icon: "text-cyan-400", ring: "ring-cyan-500/40" },
] as const;

const ON_DELETE_SHORT: Record<OnDelete, string> = {
  set_null: "set null",
  restrict: "restrict",
  cascade: "cascade",
};

function cardHeight(table: AppTable): number {
  const colRows = Math.max(1, table.columns.length);
  return HEADER_HEIGHT + ROW_HEIGHT * (1 + colRows) + 12;
}

/** Places parent (referenced) tables on the left and dependent/join tables to the right. */
function computeInitialLayout(tables: readonly AppTable[], edges: readonly RelationEdge[]): Record<string, Point> {
  const depth = new Map<string, number>();
  for (const t of tables) depth.set(t.id, 0);

  // Relax topological depth so any table pointing to another sits to its right.
  for (let pass = 0; pass < tables.length; pass++) {
    let changed = false;
    for (const edge of edges) {
      if (edge.fromTableId === edge.toTableId) continue;
      const targetDepth = depth.get(edge.toTableId) ?? 0;
      const currentDepth = depth.get(edge.fromTableId) ?? 0;
      if (currentDepth <= targetDepth) {
        depth.set(edge.fromTableId, Math.min(targetDepth + 1, 3));
        changed = true;
      }
    }
    if (!changed) break;
  }

  const columns = new Map<number, AppTable[]>();
  for (const t of tables) {
    const d = depth.get(t.id) ?? 0;
    const list = columns.get(d) ?? [];
    list.push(t);
    columns.set(d, list);
  }

  const sortedCols = Array.from(columns.entries()).sort((a, b) => a[0] - b[0]);
  const positions: Record<string, Point> = {};

  for (let colIdx = 0; colIdx < sortedCols.length; colIdx++) {
    const [, colTables] = sortedCols[colIdx]!;
    let y = 48;
    const x = 48 + colIdx * (CARD_WIDTH + COL_GAP);
    for (const t of colTables) {
      positions[t.id] = { x, y };
      y += cardHeight(t) + ROW_GAP;
    }
  }
  return positions;
}

function ColumnTypeIcon({ type }: { readonly type: ColumnType }): React.ReactElement {
  switch (type) {
    case "relation":
      return <Link2 className="size-3.5 shrink-0 text-sky-400" />;
    case "money":
      return <DollarSign className="size-3.5 shrink-0 text-emerald-400" />;
    case "int":
    case "bigint":
    case "decimal":
      return <Hash className="size-3.5 shrink-0 text-cyan-400" />;
    case "enum":
      return <ListFilter className="size-3.5 shrink-0 text-rose-400" />;
    case "bool":
      return <ToggleLeft className="size-3.5 shrink-0 text-amber-400" />;
    case "date":
      return <Calendar className="size-3.5 shrink-0 text-indigo-400" />;
    case "timestamptz":
      return <Clock className="size-3.5 shrink-0 text-indigo-400" />;
    case "file":
      return <FileImage className="size-3.5 shrink-0 text-pink-400" />;
    case "json":
      return <Braces className="size-3.5 shrink-0 text-orange-400" />;
    case "uuid":
      return <Fingerprint className="size-3.5 shrink-0 text-violet-400" />;
    default:
      return <Type className="size-3.5 shrink-0 text-muted-foreground/75" />;
  }
}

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
  const defaultPositions = useMemo(() => computeInitialLayout(draft.tables, edges), [draft.tables, edges]);

  const [positions, setPositions] = useState<Record<string, Point>>(defaultPositions);
  const [pan, setPan] = useState<Point>({ x: 0, y: 0 });
  const [zoom, setZoom] = useState<number>(1);
  const [hoveredEdgeId, setHoveredEdgeId] = useState<string | null>(null);
  const [linking, setLinking] = useState(false);
  const [fromTableId, setFromTableId] = useState<string>("");
  const [toTableId, setToTableId] = useState<string>("");
  const [colName, setColName] = useState<string>("");
  const [onDelete, setOnDelete] = useState<OnDelete>("restrict");

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<
    | { kind: "node"; tableId: string; startClient: Point; startPos: Point }
    | { kind: "pan"; startClient: Point; startPan: Point }
    | null
  >(null);

  // Ensure newly created tables get a position without resetting manually dragged cards.
  useEffect(() => {
    setPositions((prev) => {
      let changed = false;
      const next: Record<string, Point> = { ...prev };
      for (const t of draft.tables) {
        if (!next[t.id]) {
          next[t.id] = defaultPositions[t.id] ?? { x: 48, y: 48 };
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [draft.tables, defaultPositions]);

  const getPos = useCallback(
    (tableId: string): Point => positions[tableId] ?? defaultPositions[tableId] ?? { x: 48, y: 48 },
    [positions, defaultPositions],
  );

  const fitView = useCallback((): void => {
    const el = viewportRef.current;
    if (!el || draft.tables.length === 0) return;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const t of draft.tables) {
      const p = getPos(t.id);
      minX = Math.min(minX, p.x);
      minY = Math.min(minY, p.y);
      maxX = Math.max(maxX, p.x + CARD_WIDTH);
      maxY = Math.max(maxY, p.y + cardHeight(t));
    }
    const contentW = Math.max(1, maxX - minX + 96);
    const contentH = Math.max(1, maxY - minY + 96);
    const scale = Math.min(1, Math.max(0.55, Math.min(el.clientWidth / contentW, el.clientHeight / contentH)));
    const nextX = (el.clientWidth - (maxX - minX) * scale) / 2 - minX * scale;
    const nextY = (el.clientHeight - (maxY - minY) * scale) / 2 - minY * scale;
    setZoom(Number(scale.toFixed(2)));
    setPan({ x: Math.round(nextX), y: Math.round(nextY) });
  }, [draft.tables, getPos]);

  const resetLayout = (): void => {
    setPositions(defaultPositions);
    setPan({ x: 0, y: 0 });
    setZoom(1);
  };

  const onCanvasPointerDown = (e: React.PointerEvent<HTMLDivElement>): void => {
    if (e.button !== 0 && e.button !== 1) return;
    dragRef.current = {
      kind: "pan",
      startClient: { x: e.clientX, y: e.clientY },
      startPan: pan,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onNodePointerDown = (tableId: string, e: React.PointerEvent<HTMLDivElement>): void => {
    if (e.button !== 0) return;
    e.stopPropagation();
    dragRef.current = {
      kind: "node",
      tableId,
      startClient: { x: e.clientX, y: e.clientY },
      startPos: getPos(tableId),
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>): void => {
    const active = dragRef.current;
    if (!active) return;
    const dx = e.clientX - active.startClient.x;
    const dy = e.clientY - active.startClient.y;
    if (active.kind === "pan") {
      setPan({ x: active.startPan.x + dx, y: active.startPan.y + dy });
    } else {
      setPositions((prev) => ({
        ...prev,
        [active.tableId]: {
          x: Math.round(active.startPos.x + dx / zoom),
          y: Math.round(active.startPos.y + dy / zoom),
        },
      }));
    }
  };

  const onPointerUp = (): void => {
    dragRef.current = null;
  };

  const onWheel = (e: React.WheelEvent<HTMLDivElement>): void => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    const delta = e.deltaY > 0 ? -0.1 : 0.1;
    setZoom((z) => Number(Math.min(1.5, Math.max(0.5, z + delta)).toFixed(2)));
  };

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

  const highlightedEdge = hoveredEdgeId ? edges.find((e) => e.id === hoveredEdgeId) : undefined;

  // Compute SVG connector geometry directly from card coordinates (0 layout thrash, 60fps drag!).
  const connectors = useMemo(() => {
    const tableById = new Map<string, AppTable>();
    for (const t of draft.tables) tableById.set(t.id, t);

    return edges.flatMap((edge) => {
      const src = tableById.get(edge.fromTableId);
      const dst = tableById.get(edge.toTableId);
      if (!src || !dst) return [];

      const pSrc = getPos(src.id);
      const pDst = getPos(dst.id);
      const colIndex = src.columns.findIndex((c) => c.id === edge.columnId);
      const y1 = pSrc.y + HEADER_HEIGHT + ROW_HEIGHT + (Math.max(0, colIndex) + 0.5) * ROW_HEIGHT;
      const y2 = pDst.y + HEADER_HEIGHT + 0.5 * ROW_HEIGHT;

      const srcCenter = pSrc.x + CARD_WIDTH / 2;
      const dstCenter = pDst.x + CARD_WIDTH / 2;
      const exitRight = dstCenter >= srcCenter;

      const x1 = exitRight ? pSrc.x + CARD_WIDTH : pSrc.x;
      const x2 = exitRight ? pDst.x : pDst.x + CARD_WIDTH;
      const dir1 = exitRight ? 1 : -1;
      const dir2 = exitRight ? -1 : 1;
      const bend = Math.max(64, Math.min(180, Math.abs(x2 - x1) * 0.48));

      const path = `M ${x1} ${y1} C ${x1 + dir1 * bend} ${y1}, ${x2 + dir2 * bend} ${y2}, ${x2} ${y2}`;
      const midX = (x1 + x2) / 2;
      const midY = (y1 + y2) / 2;

      return [{ edge, path, x1, y1, x2, y2, dir1, dir2, midX, midY }];
    });
  }, [draft.tables, edges, getPos]);

  return (
    <div className="relative flex h-full w-full flex-col overflow-hidden">
      {linking && (
        <form
          onSubmit={submitLink}
          className="z-30 flex flex-wrap items-end gap-3 border-b border-primary/30 bg-card/95 px-5 py-3 backdrop-blur-md"
        >
          <label className="flex flex-col gap-1 text-[11px] text-muted-foreground">
            From table
            <Select value={fromTableId} onValueChange={setFromTableId}>
              <SelectTrigger className="h-8 w-36 bg-background text-xs">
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
            Foreign key column
            <Input
              value={colName}
              onChange={(e) => setColName(e.target.value)}
              placeholder="product_id"
              className="h-8 w-36 bg-background font-mono text-xs"
            />
          </label>

          <label className="flex flex-col gap-1 text-[11px] text-muted-foreground">
            References table
            <Select value={toTableId} onValueChange={handleTargetChange}>
              <SelectTrigger className="h-8 w-36 bg-background text-xs">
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
          {linkNameProblem && <p className="w-full text-[11px] text-destructive">{linkNameProblem}</p>}
        </form>
      )}

      {/* Interactive dot-grid ER canvas */}
      <div
        ref={viewportRef}
        onPointerDown={onCanvasPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onWheel={onWheel}
        style={{
          backgroundImage:
            "radial-gradient(circle, color-mix(in oklab, var(--border) 65%, transparent) 1px, transparent 1px)",
          backgroundSize: `${22 * zoom}px ${22 * zoom}px`,
          backgroundPosition: `${pan.x}px ${pan.y}px`,
        }}
        className="relative flex-1 cursor-grab overflow-hidden bg-background/90 select-none active:cursor-grabbing"
      >
        {/* Top-left floating schema stats & Add relation action */}
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className="absolute top-4 left-4 z-20 flex items-center gap-2 rounded-full border border-border/70 bg-card/85 px-3 py-1.5 text-xs shadow-lg shadow-black/25 backdrop-blur-md"
        >
          <span className="text-muted-foreground">
            <strong className="font-semibold text-foreground">{draft.tables.length}</strong>{" "}
            {draft.tables.length === 1 ? "table" : "tables"}
          </span>
          <span className="text-border">·</span>
          <span className="text-muted-foreground">
            <strong className="font-semibold text-foreground">{edges.length}</strong>{" "}
            {edges.length === 1 ? "relation" : "relations"}
          </span>
          {canEdit && draft.tables.length >= 1 && (
            <>
              <span className="text-border">|</span>
              <button
                type="button"
                onClick={openLinker}
                className="inline-flex items-center gap-1 font-medium text-primary transition-colors hover:text-primary/80"
              >
                <Link2 className="size-3.5" />
                Add relation
              </button>
            </>
          )}
        </div>

        {/* Transformed infinite canvas plane */}
        <div
          style={{
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
            transformOrigin: "0 0",
          }}
          className="absolute inset-0"
        >
          {/* SVG relation lines + crow's-foot cardinality */}
          <svg className="pointer-events-none absolute inset-0 overflow-visible" width="1" height="1">
            {connectors.map(({ edge, path, x1, y1, x2, y2, dir1, dir2, midX, midY }) => {
              const active = hoveredEdgeId === edge.id;
              const dimmed = hoveredEdgeId !== null && !active;
              // Crow's-foot prongs at FK end (x1, y1)
              const footX = x1 + dir1 * 10;
              // Cardinality bar at PK end (x2, y2)
              const oneX = x2 + dir2 * 8;
              return (
                <g key={edge.id}>
                  {/* Invisible wider hit-area path */}
                  <path
                    d={path}
                    fill="none"
                    stroke="transparent"
                    strokeWidth={14}
                    className="pointer-events-auto cursor-pointer"
                    onMouseEnter={() => setHoveredEdgeId(edge.id)}
                    onMouseLeave={() => setHoveredEdgeId(null)}
                  />
                  <path
                    d={path}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={active ? 2.25 : 1.5}
                    strokeDasharray={edge.nullable ? "5 4" : undefined}
                    className={cn(
                      "transition-colors duration-150",
                      active
                        ? "text-sky-400"
                        : dimmed
                          ? "text-border/35"
                          : "text-muted-foreground/55",
                    )}
                  />
                  {/* Crow's foot (Many / N) on source FK */}
                  <path
                    d={`M ${footX} ${y1} L ${x1} ${y1 - 5} M ${footX} ${y1} L ${x1} ${y1 + 5}`}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={active ? 2 : 1.5}
                    className={active ? "text-sky-400" : dimmed ? "text-border/35" : "text-muted-foreground/65"}
                  />
                  {/* One (1) bar + dot on target PK */}
                  <line
                    x1={oneX}
                    y1={y2 - 5}
                    x2={oneX}
                    y2={y2 + 5}
                    stroke="currentColor"
                    strokeWidth={active ? 2 : 1.5}
                    className={active ? "text-sky-400" : dimmed ? "text-border/35" : "text-muted-foreground/65"}
                  />
                  <circle
                    cx={x2}
                    cy={y2}
                    r={active ? 3.5 : 2.75}
                    className={active ? "fill-sky-400" : dimmed ? "fill-border/40" : "fill-muted-foreground/75"}
                  />
                  {active && (
                    <g transform={`translate(${midX}, ${midY})`}>
                      <rect
                        x={-54}
                        y={-11}
                        width={108}
                        height={22}
                        rx={11}
                        className="fill-card stroke-sky-500/60"
                        strokeWidth={1}
                      />
                      <text
                        textAnchor="middle"
                        dominantBaseline="central"
                        className="fill-sky-300 font-mono text-[10px]"
                      >
                        N → 1 · {ON_DELETE_SHORT[edge.onDelete]}
                      </text>
                    </g>
                  )}
                </g>
              );
            })}
          </svg>

          {/* Draggable Table Cards */}
          {draft.tables.map((table, index) => {
            const pos = getPos(table.id);
            const accent = TABLE_ACCENTS[index % TABLE_ACCENTS.length]!;
            const status = tableStatus(saved, table);
            const incoming = incomingRelations(draft, table.id);
            const isConnected =
              highlightedEdge?.fromTableId === table.id ||
              highlightedEdge?.toTableId === table.id;

            return (
              <div
                key={table.id}
                style={{ left: pos.x, top: pos.y, width: CARD_WIDTH }}
                onDoubleClick={() => onSelectTable(table.id)}
                className={cn(
                  "absolute flex flex-col overflow-hidden rounded-xl border bg-card/95 shadow-xl shadow-black/35 backdrop-blur-sm transition-shadow",
                  isConnected
                    ? `border-sky-400/70 ring-2 ${accent.ring}`
                    : "border-border/80 hover:border-border",
                )}
              >
                {/* Subtle colored top accent bar */}
                <div className={cn("h-1 w-full", accent.bar)} />

                {/* Draggable header */}
                <div
                  onPointerDown={(e) => onNodePointerDown(table.id, e)}
                  className="group flex h-[38px] cursor-grab items-center justify-between gap-2 border-b border-border/60 bg-muted/35 px-3 active:cursor-grabbing"
                >
                  <div className="flex min-w-0 items-center gap-1.5">
                    <GripHorizontal className="size-3.5 shrink-0 text-muted-foreground/45 transition-colors group-hover:text-muted-foreground" />
                    <span className="truncate font-mono text-xs font-semibold tracking-tight text-foreground">
                      {table.name}
                    </span>
                    {status === "new" && (
                      <span className="size-1.5 shrink-0 rounded-full bg-sky-400" title="New table (unsaved)" />
                    )}
                    {status === "edited" && (
                      <span className="size-1.5 shrink-0 rounded-full bg-amber-400" title="Edited (unsaved)" />
                    )}
                  </div>
                  <button
                    type="button"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={() => onSelectTable(table.id)}
                    className="inline-flex shrink-0 items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[11px] text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                    title={`Open ${table.name}`}
                  >
                    Open
                    <ArrowUpRight className="size-3" />
                  </button>
                </div>

                {/* Columns list */}
                <div className="flex flex-col divide-y divide-border/35">
                  <div className="flex h-[31px] items-center justify-between bg-muted/15 px-3 text-[11px]">
                    <span className="flex items-center gap-2 font-mono text-foreground/85">
                      <KeyRound className="size-3.5 shrink-0 text-amber-400" />
                      id
                    </span>
                    <span className="rounded bg-amber-500/10 px-1.5 py-0.5 font-mono text-[10px] text-amber-400">
                      PK · uuid
                    </span>
                  </div>

                  {table.columns.length === 0 ? (
                    <div className="flex h-[31px] items-center px-3 text-[11px] text-muted-foreground">
                      No custom columns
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
                          onMouseEnter={() => edge && setHoveredEdgeId(edge.id)}
                          onMouseLeave={() => edge && setHoveredEdgeId(null)}
                          className={cn(
                            "flex h-[31px] items-center justify-between gap-2 px-3 text-[11px] transition-colors",
                            isEdgeActive ? "bg-sky-500/12" : "hover:bg-muted/25",
                          )}
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            <ColumnTypeIcon type={col.type} />
                            <span className="truncate font-mono text-foreground/90">{col.name}</span>
                            {!col.nullable && (
                              <span className="text-[10px] font-bold text-rose-400" title="Required">
                                *
                              </span>
                            )}
                            {col.unique && (
                              <span className="rounded border border-border/70 px-1 font-mono text-[9px] text-muted-foreground">
                                UQ
                              </span>
                            )}
                          </div>
                          {edge ? (
                            <button
                              type="button"
                              onPointerDown={(e) => e.stopPropagation()}
                              onClick={() => onSelectTable(edge.toTableId)}
                              className="inline-flex shrink-0 items-center gap-1 rounded-full bg-sky-500/15 px-2 py-0.5 font-mono text-[10px] text-sky-400 transition-colors hover:bg-sky-500/25"
                              title={`References ${edge.toTableName}.id (${ON_DELETE_SHORT[edge.onDelete]})`}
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
                  <div className="flex flex-wrap items-center gap-1 border-t border-border/50 bg-muted/20 px-3 py-1.5 text-[10px] text-muted-foreground">
                    <span className="opacity-70">←</span>
                    {incoming.map((edge) => (
                      <button
                        key={edge.id}
                        type="button"
                        onPointerDown={(e) => e.stopPropagation()}
                        onMouseEnter={() => setHoveredEdgeId(edge.id)}
                        onMouseLeave={() => setHoveredEdgeId(null)}
                        onClick={() => onSelectTable(edge.fromTableId)}
                        className="rounded px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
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

        {/* Bottom-right floating glass zoom & layout controls */}
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className="absolute right-4 bottom-4 z-20 flex items-center gap-1 rounded-full border border-border/70 bg-card/85 p-1 shadow-lg shadow-black/30 backdrop-blur-md"
        >
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-7 rounded-full"
            title="Zoom out"
            onClick={() => setZoom((z) => Number(Math.max(0.5, z - 0.1).toFixed(2)))}
          >
            <Minus className="size-3.5" />
          </Button>
          <span className="min-w-10 text-center font-mono text-[11px] text-muted-foreground">
            {Math.round(zoom * 100)}%
          </span>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-7 rounded-full"
            title="Zoom in"
            onClick={() => setZoom((z) => Number(Math.min(1.5, z + 0.1).toFixed(2)))}
          >
            <Plus className="size-3.5" />
          </Button>
          <div className="mx-0.5 h-4 w-px bg-border/70" />
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-7 rounded-full"
            title="Fit view"
            onClick={fitView}
          >
            <Maximize2 className="size-3.5" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-7 rounded-full"
            title="Reset auto-layout"
            onClick={resetLayout}
          >
            <RotateCcw className="size-3.5" />
          </Button>
        </div>
      </div>
    </div>
  );
}
