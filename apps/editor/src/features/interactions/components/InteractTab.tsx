// src/features/interactions/components/InteractTab.tsx
import { useMemo } from "react";
import { toast } from "sonner";
import { Code2, Plus, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { EditorElement } from "@webbuilder/site-runtime/types/global.type";
import { useEditorContext } from "@/features/editor/context/EditorContext";
import { useEventModeStore } from "@/features/editor/store/event-mode-store";
import { getInteractionsEditorAdapter } from "../editor-bridge";
import { validateInteractionMap, type Interaction } from "@webbuilder/site-runtime/interactions/schema";
import { referenceWarnings } from "../references";
import { getInteractions, type OpResult } from "../ops";
import { createOperations } from "../ops-store";
import { menuVerbs } from "../editing/fields";
import { InteractionCard } from "./InteractionCard";
import { ConditionsPanel } from "./ConditionsPanel";
import { useActiveLogic } from "../logic-hooks";

const operations = createOperations();

function flatten(tree: EditorElement[]): { id: string; name: string }[] {
  const out: { id: string; name: string }[] = [];
  const visit = (list: EditorElement[]) => {
    for (const el of list) {
      out.push({ id: el.id, name: el.name || `${el.type} ${el.id.slice(0, 4)}` });
      const kids = (el as unknown as { elements?: EditorElement[] }).elements;
      if (Array.isArray(kids)) visit(kids);
    }
  };
  visit(tree);
  return out;
}

function readCodeProps(element: EditorElement): readonly string[] {
  const settings = element.settings;
  if (!settings || typeof settings !== "object" || !("codeProps" in settings)) {
    return [];
  }
  const raw = (settings as { codeProps?: unknown }).codeProps;
  if (!Array.isArray(raw)) return [];
  return raw.filter((item): item is string => typeof item === "string" && item.trim().length > 0);
}

function describeCodeProp(prop: string): string {
  const setMatch = /^onClick=\{\(\)\s*=>\s*set([A-Za-z0-9_]+)\((['"`]?)(.*?)\2\)\}$/.exec(prop.trim());
  if (setMatch) {
    const varName = setMatch[1].charAt(0).toLowerCase() + setMatch[1].slice(1);
    return `When clicked → set "${varName}" to "${setMatch[3]}"`;
  }
  if (prop.startsWith("className=")) {
    const cmpMatch = /([A-Za-z0-9_]+)\s*===\s*['"`]([^'"`]+)['"`]/.exec(prop);
    if (cmpMatch) {
      return `Changes style when "${cmpMatch[1]}" is "${cmpMatch[2]}"`;
    }
    return "Dynamic style controlled by page state";
  }
  if (prop.startsWith("onClick=")) return "Runs an action when clicked";
  if (prop.startsWith("open=")) return "Controls dialog open/closed state";
  return prop;
}

export default function InteractTab() {
  const adapter = getInteractionsEditorAdapter();
  const { setEditingMode } = useEditorContext();
  const isEventModeEnabled = useEventModeStore((s) => s.isEventModeEnabled);
  const toggleEventMode = useEventModeStore((s) => s.toggleEventMode);
  const selected = adapter.useSelectedElement();
  const tree = adapter.useElements();
  const elements = useMemo(() => flatten(tree), [tree]);
  const names = useMemo(() => new Map(elements.map((e) => [e.id, e.name])), [elements]);
  const map = getInteractions(selected);
  const logic = useActiveLogic();
  const variableNames = useMemo(() => Object.keys(logic.variables), [logic.variables]);
  const flowNames = useMemo(() => Object.keys(logic.flows), [logic.flows]);

  const issues = useMemo(
    () => [
      ...validateInteractionMap(map),
      ...referenceWarnings(map, {
        elementIds: new Set(names.keys()),
        variables: new Set(variableNames),
        flows: new Set(flowNames),
      }),
    ],
    [map, names, variableNames, flowNames],
  );

  if (!selected) return null;

  const apply = (r: OpResult) => {
    if (!r.ok) toast.error(r.issues[0]?.message ?? "That change isn't valid");
  };
  const shared = {
    issues,
    nameOf: (id: string) => names.get(id),
    elements,
    variables: variableNames,
    flows: flowNames,
    verbs: menuVerbs({ variables: variableNames.length, flows: flowNames.length }),
  };
  const entries = Object.entries(map);
  const codeProps = readCodeProps(selected);

  return (
    <div className="flex flex-col gap-2 p-3">
      {codeProps.length > 0 && (
        <div className="flex flex-col gap-2 rounded-lg border border-border bg-muted/40 p-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-foreground">
              <Code2 className="h-3.5 w-3.5 text-primary" />
              Code state bindings
            </span>
            <span className="text-[10px] text-muted-foreground">
              {isEventModeEnabled ? "Live on canvas" : "Preview / ⚡ mode"}
            </span>
          </div>
          <div className="flex flex-col gap-1">
            {codeProps.map((prop, index) => (
              <div
                key={`${index}-${prop.slice(0, 24)}`}
                className="rounded bg-background px-2 py-1 text-[11px] text-foreground border border-border/70"
                title={prop}
              >
                {describeCodeProp(prop)}
              </div>
            ))}
          </div>
          <div className="flex items-center gap-1.5 pt-0.5">
            <Button
              variant="outline"
              size="sm"
              className="h-6 flex-1 gap-1 text-[10px]"
              onClick={() => setEditingMode("code")}
            >
              <Code2 className="h-3 w-3" /> Edit in Code
            </Button>
            <Button
              variant={isEventModeEnabled ? "default" : "outline"}
              size="sm"
              className="h-6 flex-1 gap-1 text-[10px]"
              onClick={toggleEventMode}
            >
              <Zap className="h-3 w-3" /> {isEventModeEnabled ? "Interactive ON" : "Test live"}
            </Button>
          </div>
        </div>
      )}
      {entries.length === 0 && codeProps.length === 0 && (
        <div className="flex flex-col items-center gap-1 py-6 text-center text-[11px] text-muted-foreground">
          <Zap className="h-4 w-4" />
          <p>Nothing happens when people interact with this element yet.</p>
        </div>
      )}
      {entries.map(([ixId, ix]) => (
        <InteractionCard
          key={ixId}
          ixId={ixId}
          ix={ix}
          shared={shared}
          onChange={(patch: Partial<Interaction>) =>
            apply(operations.updateInteraction(selected.id, ixId, patch, { allowIncomplete: true }))
          }
          onRemove={() => apply(operations.removeInteraction(selected.id, ixId))}
        />
      ))}
      <Button
        variant="outline"
        size="sm"
        className="h-7 w-full gap-1 text-[11px]"
        onClick={() => apply(operations.addInteraction(selected.id, "click", [], { allowIncomplete: true }))}
      >
        <Plus className="h-3 w-3" /> Add interaction
      </Button>
      <ConditionsPanel element={selected} variableNames={variableNames} />
    </div>
  );
}
