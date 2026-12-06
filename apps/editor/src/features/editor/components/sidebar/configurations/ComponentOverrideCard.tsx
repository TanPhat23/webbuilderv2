import { useId, useState, type ReactElement } from "react";
import {
  ChevronDown,
  ChevronRight,
  Image as ImageIcon,
  ImageOff,
  Link2,
  LocateFixed,
  MousePointerClick,
  RotateCcw,
  Type,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  componentOverrideFields,
  visitComponentTree,
  type ComponentOverride,
} from "@webbuilder/site-runtime/projects/components";
import { elementUtils } from "@webbuilder/site-runtime/elements/lib/elementhelper";
import type { EditorElement } from "@webbuilder/site-runtime/types/global.type";
import { cn } from "@webbuilder/site-runtime/lib/utils";
import { useSelectionStore } from "../../../store/selection-store";

export interface OverrideNodeEntry {
  readonly node: EditorElement;
  readonly canvasElementId: string;
  readonly label: string;
}

const FIELD_LABELS: Readonly<Record<keyof ComponentOverride, string>> = {
  text: "Text",
  src: "Image URL",
  alt: "Alt text",
  href: "Link URL",
};

/** Returns the master baseline value for an editable override field on `node`. */
export function overrideFieldBaseline(
  node: EditorElement,
  field: keyof ComponentOverride,
): string {
  if (field === "alt") return node.name ?? node.content ?? "";
  if (field === "text") return node.content ?? "";
  return node[field] ?? "";
}

/** True when `src` is an inline SVG data URI (`data:image/svg+xml,...`). */
export function isSvgDataUri(src: string): boolean {
  return src.trimStart().toLowerCase().startsWith("data:image/svg+xml");
}

/** Walks the master component subtree and builds uniquely labeled entries mapped to canvas instance IDs. */
export function buildOverrideNodeEntries(
  root: EditorElement,
  resolved: EditorElement[],
  instanceId: string,
): OverrideNodeEntry[] {
  const raw: { node: EditorElement; canvasElementId: string; baseLabel: string }[] = [];
  const counts = new Map<string, number>();

  visitComponentTree([root], (node) => {
    const baseline = elementUtils.findById(resolved, node.id);
    if (!baseline || componentOverrideFields(baseline).length === 0) return;
    const baseLabel = (baseline.name ?? "").trim() || baseline.type;
    counts.set(baseLabel, (counts.get(baseLabel) ?? 0) + 1);
    raw.push({
      node: baseline,
      canvasElementId: node.id === root.id ? instanceId : `${instanceId}~${node.id}`,
      baseLabel,
    });
  });

  const seen = new Map<string, number>();
  return raw.map(({ node, canvasElementId, baseLabel }) => {
    const total = counts.get(baseLabel) ?? 1;
    if (total <= 1) return { node, canvasElementId, label: baseLabel };
    const nextIndex = (seen.get(baseLabel) ?? 0) + 1;
    seen.set(baseLabel, nextIndex);
    return { node, canvasElementId, label: `${baseLabel} #${nextIndex}` };
  });
}

function effectiveValue(
  node: EditorElement,
  override: ComponentOverride | undefined,
  field: keyof ComponentOverride,
): string {
  return override?.[field] ?? overrideFieldBaseline(node, field);
}

/** Builds a concise 1-line summary of the node's live value so slots are recognizable before hovering. */
export function summarizeOverrideNode(
  node: EditorElement,
  override: ComponentOverride | undefined,
): string {
  if (node.type === "Image") {
    const src = effectiveValue(node, override, "src");
    const alt = effectiveValue(node, override, "alt").trim();
    if (alt) return isSvgDataUri(src) ? `SVG · ${alt}` : alt;
    if (isSvgDataUri(src)) return "Inline SVG graphic";
    return src ? src.split("/").pop() || src : "No image";
  }

  const text = effectiveValue(node, override, "text").trim();
  const href =
    node.type === "Link" || node.type === "Button"
      ? effectiveValue(node, override, "href").trim()
      : "";
  if (text && href) return `${text} → ${href}`;
  if (text) return text;
  if (href) return href;
  return "Empty";
}

function NodeTypeIcon({ type }: { readonly type: EditorElement["type"] }): ReactElement {
  if (type === "Image") {
    return (
      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded bg-emerald-500/12 text-emerald-400">
        <ImageIcon className="h-3 w-3" />
      </span>
    );
  }
  if (type === "Button") {
    return (
      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded bg-sky-500/12 text-sky-400">
        <MousePointerClick className="h-3 w-3" />
      </span>
    );
  }
  if (type === "Link") {
    return (
      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded bg-sky-500/12 text-sky-400">
        <Link2 className="h-3 w-3" />
      </span>
    );
  }
  return (
    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded bg-amber-500/12 text-amber-400">
      <Type className="h-3 w-3" />
    </span>
  );
}

interface OverrideFieldRowProps {
  readonly inputId: string;
  readonly nodeLabel: string;
  readonly field: keyof ComponentOverride;
  readonly value: string;
  readonly baseline: string;
  readonly isOverridden: boolean;
  readonly editable: boolean;
  readonly onCommit: (nextValue: string) => void;
  readonly onReset: () => void;
}

function OverrideFieldRow({
  inputId,
  nodeLabel,
  field,
  value,
  baseline,
  isOverridden,
  editable,
  onCommit,
  onReset,
}: OverrideFieldRowProps): ReactElement {
  const [editingDraft, setEditingDraft] = useState<string | null>(null);
  const draft = editingDraft ?? value;

  const fieldLabel = FIELD_LABELS[field];
  const svgSrc = field === "src" && isSvgDataUri(draft);

  const commit = (): void => {
    if (editingDraft !== null && editingDraft !== value) {
      onCommit(editingDraft);
    }
    setEditingDraft(null);
  };

  return (
    <div className="min-w-0 space-y-1">
      <div className="flex items-center justify-between gap-1">
        <div className="flex min-w-0 items-center gap-1.5">
          <Label htmlFor={inputId} className="text-[11px] font-medium text-muted-foreground">
            {fieldLabel}
          </Label>
          {svgSrc && (
            <span className="rounded bg-muted px-1 py-0 text-[9px] font-medium text-muted-foreground">
              SVG
            </span>
          )}
          {isOverridden && (
            <span
              className="h-1.5 w-1.5 shrink-0 rounded-full bg-violet-400"
              title="Modified from component master"
            />
          )}
        </div>
        {isOverridden && (
          <button
            type="button"
            disabled={!editable}
            aria-label={`Reset ${fieldLabel} for ${nodeLabel}`}
            title={`Reset ${fieldLabel} to master`}
            onClick={() => {
              setEditingDraft(null);
              onReset();
            }}
            className="inline-flex items-center gap-0.5 rounded px-1 py-0.5 text-[10px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-40"
          >
            <RotateCcw className="h-2.5 w-2.5" />
          </button>
        )}
      </div>
      <div className="relative flex min-w-0 items-center">
        {field === "href" && (
          <Link2 className="pointer-events-none absolute left-2 h-3 w-3 text-muted-foreground/70" />
        )}
        <Input
          id={inputId}
          value={draft}
          disabled={!editable}
          maxLength={20_000}
          placeholder={baseline || `Enter ${fieldLabel.toLowerCase()}…`}
          className={cn(
            "h-7 w-full min-w-0 text-[11px]",
            field === "href" && "pl-6 font-mono",
            field === "src" && "font-mono text-[10px]",
            isOverridden && "border-violet-500/40 bg-violet-500/[0.04]",
          )}
          onChange={(event) => setEditingDraft(event.target.value)}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.currentTarget.blur();
            } else if (event.key === "Escape") {
              setEditingDraft(null);
              event.currentTarget.blur();
            }
          }}
        />
      </div>
    </div>
  );
}

function ImageThumbnail({
  src,
  alt,
  size = "md",
}: {
  readonly src: string;
  readonly alt: string;
  readonly size?: "sm" | "md";
}): ReactElement {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const broken = !src.trim() || failedSrc === src;
  const dim = size === "sm" ? "h-6 w-6 rounded p-0.5" : "h-10 w-10 rounded-md p-1";
  const iconDim = size === "sm" ? "h-3 w-3" : "h-4 w-4";

  return (
    <div
      className={cn(
        "flex shrink-0 items-center justify-center overflow-hidden border border-border bg-[linear-gradient(45deg,rgba(255,255,255,0.06)_25%,transparent_25%,transparent_75%,rgba(255,255,255,0.06)_75%),linear-gradient(45deg,rgba(255,255,255,0.06)_25%,transparent_25%,transparent_75%,rgba(255,255,255,0.06)_75%)] [background-size:10px_10px] [background-position:0_0,5px_5px]",
        dim,
      )}
    >
      {broken ? (
        <ImageOff className={cn("text-muted-foreground/60", iconDim)} />
      ) : (
        <img
          src={src}
          alt={alt || "Component image"}
          onError={() => setFailedSrc(src)}
          className="max-h-full max-w-full object-contain"
        />
      )}
    </div>
  );
}

export interface ComponentOverrideCardProps {
  readonly entry: OverrideNodeEntry;
  readonly override: ComponentOverride | undefined;
  readonly editable: boolean;
  readonly expanded?: boolean;
  readonly defaultExpanded?: boolean;
  readonly onToggleExpand?: (nodeId: string, nextExpanded: boolean) => void;
  readonly onChangeField: (
    nodeId: string,
    field: keyof ComponentOverride,
    value: string,
    baseline: string,
  ) => void;
  readonly onResetNode: (nodeId: string) => void;
}

export function ComponentOverrideCard({
  entry,
  override,
  editable,
  expanded: controlledExpanded,
  defaultExpanded = true,
  onToggleExpand,
  onChangeField,
  onResetNode,
}: ComponentOverrideCardProps): ReactElement {
  const { node, canvasElementId, label } = entry;
  const idPrefix = useId();
  const [uncontrolledExpanded, setUncontrolledExpanded] = useState(defaultExpanded);
  const [hoveredCard, setHoveredCard] = useState(false);
  const expanded = controlledExpanded ?? uncontrolledExpanded;

  const fields = componentOverrideFields(node);
  const overrideCount = fields.filter((field) => {
    const val = override?.[field];
    return typeof val === "string" && val !== overrideFieldBaseline(node, field);
  }).length;
  const hasOverrides = overrideCount > 0;
  const summary = summarizeOverrideNode(node, override);

  const setHighlight = (mode: "hover" | "focus" | "locate"): void => {
    useSelectionStore.getState().setHighlightedElement({
      id: canvasElementId,
      label,
      mode,
      ...(mode === "locate" ? { scrollNonce: Date.now() } : {}),
    });
  };

  const clearHighlightIfMode = (mode: "hover" | "focus"): void => {
    const current = useSelectionStore.getState().highlightedElement;
    if (current?.id === canvasElementId && current.mode === mode) {
      useSelectionStore.getState().setHighlightedElement(undefined);
    }
  };

  const toggleExpand = (): void => {
    const next = !expanded;
    if (onToggleExpand) onToggleExpand(node.id, next);
    else setUncontrolledExpanded(next);
    if (next) setHighlight("locate");
  };

  const renderField = (field: keyof ComponentOverride): ReactElement => {
    const baseline = overrideFieldBaseline(node, field);
    const val = override?.[field] ?? baseline;
    const isOverridden = typeof override?.[field] === "string" && val !== baseline;
    return (
      <OverrideFieldRow
        key={field}
        inputId={`${idPrefix}-${node.id}-${field}`}
        nodeLabel={label}
        field={field}
        value={val}
        baseline={baseline}
        isOverridden={isOverridden}
        editable={editable}
        onCommit={(nextValue) => onChangeField(node.id, field, nextValue, baseline)}
        onReset={() => onChangeField(node.id, field, baseline, baseline)}
      />
    );
  };

  return (
    <fieldset
      data-override-node={node.id}
      data-canvas-target={canvasElementId}
      className={cn(
        "w-full min-w-0 [min-inline-size:0] overflow-hidden rounded-lg border border-border/80 bg-background/50 transition-colors",
        hasOverrides && "border-l-2 border-l-violet-500",
        hoveredCard && "border-violet-500/70 bg-violet-500/[0.04]",
      )}
      onMouseEnter={() => {
        setHoveredCard(true);
        setHighlight("hover");
      }}
      onMouseLeave={(event) => {
        setHoveredCard(false);
        const activeInside = event.currentTarget.contains(
          event.currentTarget.ownerDocument.activeElement,
        );
        if (!activeInside) clearHighlightIfMode("hover");
      }}
      onFocusCapture={() => setHighlight("focus")}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) {
          clearHighlightIfMode("focus");
        }
      }}
    >
      <div className="flex min-w-0 items-center gap-1.5 px-2 py-1.5">
        <button
          type="button"
          aria-expanded={expanded}
          onClick={toggleExpand}
          className="flex min-w-0 flex-1 items-center gap-2 overflow-hidden text-left"
        >
          {node.type === "Image" && !expanded ? (
            <ImageThumbnail
              size="sm"
              src={effectiveValue(node, override, "src")}
              alt={effectiveValue(node, override, "alt")}
            />
          ) : (
            <NodeTypeIcon type={node.type} />
          )}
          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 items-center gap-1.5">
              <span className="min-w-0 truncate text-[11px] font-medium text-foreground">
                {label}
              </span>
              <span className="shrink-0 rounded bg-muted px-1 py-0 text-[9px] font-medium text-muted-foreground">
                {node.type}
              </span>
              {hasOverrides && (
                <span
                  className="h-1.5 w-1.5 shrink-0 rounded-full bg-violet-400"
                  aria-label={`${overrideCount} edited`}
                />
              )}
            </div>
            <p className="truncate text-[10px] text-muted-foreground/80">
              {summary}
            </p>
          </div>
          {expanded ? (
            <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
          )}
        </button>

        <div className="flex shrink-0 items-center gap-0.5">
          <button
            type="button"
            aria-label={`Locate ${label}`}
            title="Highlight & scroll to element on canvas"
            onClick={() => setHighlight("locate")}
            className="inline-flex h-5 w-5 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-violet-500/15 hover:text-violet-400"
          >
            <LocateFixed className="h-3 w-3" />
          </button>
          {hasOverrides && (
            <button
              type="button"
              disabled={!editable}
              aria-label={`Reset ${label}`}
              title={`Reset ${label} overrides`}
              onClick={() => onResetNode(node.id)}
              className="inline-flex h-5 w-5 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-40"
            >
              <RotateCcw className="h-3 w-3" />
            </button>
          )}
        </div>
      </div>

      {expanded && (
        <div className="min-w-0 space-y-2 border-t border-border/60 px-2.5 py-2">
          {node.type === "Image" ? (
            <>
              <div className="flex items-start gap-2">
                <ImageThumbnail
                  src={effectiveValue(node, override, "src")}
                  alt={effectiveValue(node, override, "alt")}
                />
                <div className="min-w-0 flex-1">{renderField("alt")}</div>
              </div>
              {renderField("src")}
            </>
          ) : (
            fields.map((field) => renderField(field))
          )}
        </div>
      )}
    </fieldset>
  );
}
