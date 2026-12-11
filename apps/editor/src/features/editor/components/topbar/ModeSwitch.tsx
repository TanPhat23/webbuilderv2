import type { ReactElement } from "react";
import { Code2, Database, LayoutTemplate, Paintbrush, type LucideIcon } from "lucide-react";
import { useEditorContext } from "@/features/editor/context/EditorContext";
import {
  fromSurface,
  toSurface,
  type EditorSurface,
} from "@/features/editor/lib/editor-surface";
import { cn } from "@webbuilder/site-runtime/lib/utils";

const SURFACES: readonly { id: EditorSurface; label: string; icon: LucideIcon }[] = [
  { id: "design", label: "Design", icon: Paintbrush },
  { id: "wireframe", label: "Wireframe", icon: LayoutTemplate },
  { id: "code", label: "Code", icon: Code2 },
  { id: "cms", label: "CMS", icon: Database },
];

export default function ModeSwitch(): ReactElement {
  const { mode, setMode, editingMode, setEditingMode } = useEditorContext();
  const current = toSurface(mode, editingMode);

  return (
    <div
      role="radiogroup"
      aria-label="Editor mode"
      className="flex h-8 items-center gap-0.5 rounded-lg border border-border/80 bg-muted/40 p-0.5"
    >
      {SURFACES.map(({ id, label, icon: Icon }) => {
        const active = current === id;
        return (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => {
              const next = fromSurface(id);
              setEditingMode(next.editingMode);
              setMode(next.mode);
            }}
            className={cn(
              "inline-flex h-full items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-all",
              active
                ? "bg-background text-foreground shadow-xs ring-1 ring-border/60"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            <Icon className={cn("size-3.5", active ? "text-foreground" : "opacity-65")} />
            <span className="hidden md:inline">{label}</span>
          </button>
        );
      })}
    </div>
  );
}
