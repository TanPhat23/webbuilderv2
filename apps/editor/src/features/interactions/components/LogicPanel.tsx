// src/features/interactions/components/LogicPanel.tsx
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { ChevronRight, Plus, Redo2, Trash2, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@webbuilder/site-runtime/lib/utils";
import type { EditorElement } from "@webbuilder/site-runtime/types/global.type";
import { getInteractionsEditorAdapter } from "../editor-bridge";
import { NAME_RE, validateInteractionMap, type Issue, type Step } from "@webbuilder/site-runtime/interactions/schema";
import { referenceWarnings } from "../references";
import { getInteractions } from "../ops";
import { menuVerbs } from "../editing/fields";
import { defaultFor, formatDefault, parseDefault, VARIABLE_TYPES } from "../editing/logic-edit";
import { findUsageLocations, useLogicStore, type LogicScope } from "../logic-store";
import { useActiveLogic } from "../logic-hooks";
import type { LogicDocument } from "@webbuilder/site-runtime/interactions/logic";
import type { VariableDef } from "@webbuilder/site-runtime/interactions/runtime/variables";
import { StepList } from "./StepList";
import { createOperations } from "../ops-store";
import { useTranslation } from "@/features/i18n";

const operations = createOperations();

const FLOW_KEY = "ix_aaaaaaaa";
const LIFETIMES: Record<string, string> = { page: "Resets on load", session: "This tab", local: "This browser" };
const RESERVED = new Set(["__proto__", "constructor", "prototype"]);

function walkElements(tree: EditorElement[], out: EditorElement[] = []) {
  for (const el of tree) {
    out.push(el);
    const kids = (el as unknown as { elements?: EditorElement[] }).elements;
    if (Array.isArray(kids)) walkElements(kids, out);
  }
  return out;
}

type Entry<T> = { scope: LogicScope; label: string; name: string; value: T };

export default function LogicPanel() {
  const { t } = useTranslation();
  const { pageId, projectId } = useActiveLogic();
  const project = useLogicStore((s) => s.project);
  const pages = useLogicStore((s) => s.pages);
  const { undo, redo } = useLogicStore.getState();
  const canUndo = useLogicStore((s) => s.past.length > 0);
  const canRedo = useLogicStore((s) => s.future.length > 0);
  const adapter = getInteractionsEditorAdapter();
  const tree = adapter.useElements();
  const selectElement = adapter.useSetSelectedElement();
  const elements = useMemo(() => walkElements(tree), [tree]);
  const [pendingRemoval, setPendingRemoval] = useState<{ kind: "variable" | "flow"; entry: Entry<unknown> } | null>(null);

  const pageScope: LogicScope | null = pageId ? { page: pageId } : null;
  const docs: { scope: LogicScope; label: string; doc: LogicDocument }[] = [
    { scope: "project", label: t("editor.logic.scopeProject"), doc: project },
    ...(pageId ? [{ scope: { page: pageId } as LogicScope, label: t("editor.logic.scopePage"), doc: pages[pageId] ?? { v: 1 as const, variables: {}, flows: {} } }] : []),
  ];
  const variables: Entry<VariableDef>[] = docs.flatMap((d) => Object.entries(d.doc.variables).map(([name, value]) => ({ scope: d.scope, label: d.label, name, value })));
  const flows: Entry<{ do: Step[] }>[] = docs.flatMap((d) => Object.entries(d.doc.flows).map(([name, value]) => ({ scope: d.scope, label: d.label, name, value })));
  const visibleNames = useMemo(() => ({ variables: variables.map((v) => v.name), flows: flows.map((f) => f.name) }), [variables, flows]);

  const report = (r: { ok: boolean; issues?: Issue[] }) => {
    if (!r.ok) toast.error(r.issues?.[0]?.message ?? t("editor.logic.invalidChange"));
    return r.ok;
  };
  const change = (scope: LogicScope, fn: (d: LogicDocument) => LogicDocument, opts?: { allowIncomplete?: boolean }) =>
    report(operations.editLogic(scope, (d) => ({ ok: true, logic: fn(d) }), opts));

  const usageSources = [
    ...elements.map((el) => ({ label: `Element: ${el.name || `${el.type} ${el.id.slice(0, 4)}`}`, elementId: el.id, value: getInteractions(el) })),
    ...Object.entries(pages).flatMap(([id, p]) => Object.entries(p.flows).filter(([name]) => !(pendingRemoval?.kind === "flow" && pendingRemoval.entry.name === name && typeof pendingRemoval.entry.scope !== "string" && pendingRemoval.entry.scope.page === id)).map(([name, value]) => ({ label: `${id === pageId ? "This page" : `Page ${id}`} flow: ${name}`, value }))),
    ...Object.entries(project.flows).filter(([name]) => !(pendingRemoval?.kind === "flow" && pendingRemoval.entry.name === name && pendingRemoval.entry.scope === "project")).map(([name, value]) => ({ label: `Project flow: ${name}`, value })),
  ];
  const usages = pendingRemoval ? findUsageLocations(pendingRemoval.kind, pendingRemoval.entry.name, usageSources) : [];
  const selectUsage = (id: string) => {
    const element = elements.find((item) => item.id === id);
    if (element) selectElement(element);
  };

  const remove = (kind: "variable" | "flow", entry: Entry<unknown>) => {
    // Steps that still point at it keep their text; they just warn until fixed.
    const key = kind === "variable" ? "variables" : "flows";
    change(entry.scope, (d) => {
      const { [entry.name]: _gone, ...rest } = d[key];
      return { ...d, [key]: rest };
    }, { allowIncomplete: true });
  };

  if (!projectId) return <p className="p-3 text-[11px] text-muted-foreground">{t("editor.logic.openProject")}</p>;

  return (
    <div className="flex flex-col gap-4 p-3">
      <div className="flex items-center justify-between">
        <p className="text-[11px] leading-snug text-muted-foreground">{t("editor.logic.intro")}</p>
        <div className="flex shrink-0">
          <Button variant="ghost" size="icon" className="h-6 w-6" aria-label={t("editor.logic.undoAria")} disabled={!canUndo} onClick={() => { const r = undo(); if (r) report(r); }}><Undo2 className="h-3 w-3" /></Button>
          <Button variant="ghost" size="icon" className="h-6 w-6" aria-label={t("editor.logic.redoAria")} disabled={!canRedo} onClick={() => { const r = redo(); if (r) report(r); }}><Redo2 className="h-3 w-3" /></Button>
        </div>
      </div>

      <section aria-label={t("editor.logic.variables")} className="flex flex-col gap-2">
        <h3 className="text-[10px] font-semibold uppercase text-muted-foreground">{t("editor.logic.variables")}</h3>
        {variables.length === 0 && <p className="text-[11px] text-muted-foreground">{t("editor.logic.noVariables")}</p>}
        {variables.map((v) => (
          <VariableRow
            key={`${v.label}:${v.name}`}
            entry={v}
            onChange={(def) => change(v.scope, (d) => ({ ...d, variables: { ...d.variables, [v.name]: def } }))}
            onRemove={() => setPendingRemoval({ kind: "variable", entry: v })}
            onMove={pageId ? () => report(operations.moveLogic(pageId, "variable", v.name, v.scope === "project" ? "page" : "project")) : undefined}
            usages={findUsageLocations("variable", v.name, usageSources)}
            onSelectUsage={selectUsage}
          />
        ))}
        <AddForm
          kind="variable"
          pageScope={pageScope}
          taken={[...visibleNames.variables, ...Object.keys(pages).flatMap((id) => Object.keys(pages[id].variables)), ...Object.keys(project.variables)]}
          onAdd={(scope, name) => change(scope, (d) => ({ ...d, variables: { ...d.variables, [name]: { type: "string", default: "" } } }))}
        />
      </section>

      <section aria-label={t("editor.logic.flows")} className="flex flex-col gap-2">
        <h3 className="text-[10px] font-semibold uppercase text-muted-foreground">{t("editor.logic.flows")}</h3>
        {flows.length === 0 && <p className="text-[11px] text-muted-foreground">{t("editor.logic.noFlows")}</p>}
        {flows.map((f) => (
          <FlowRow
            key={`${f.label}:${f.name}`}
            entry={f}
            elements={elements.map((el) => ({ id: el.id, name: el.name || `${el.type} ${el.id.slice(0, 4)}` }))}
            variables={visibleNames.variables}
            flows={visibleNames.flows}
            onSteps={(steps) => change(f.scope, (d) => ({ ...d, flows: { ...d.flows, [f.name]: { do: steps } } }), { allowIncomplete: true })}
            onRemove={() => setPendingRemoval({ kind: "flow", entry: f })}
            onMove={pageId ? () => report(operations.moveLogic(pageId, "flow", f.name, f.scope === "project" ? "page" : "project")) : undefined}
            usages={findUsageLocations("flow", f.name, usageSources)}
            onSelectUsage={selectUsage}
          />
        ))}
        <AddForm
          kind="flow"
          pageScope={pageScope}
          taken={[...Object.keys(pages).flatMap((id) => Object.keys(pages[id].flows)), ...Object.keys(project.flows)]}
          onAdd={(scope, name) => change(scope, (d) => ({ ...d, flows: { ...d.flows, [name]: { do: [] } } }), { allowIncomplete: true })}
        />
      </section>
      <AlertDialog open={pendingRemoval !== null} onOpenChange={(open) => { if (!open) setPendingRemoval(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t("editor.logic.deleteTitle", {
                kind: pendingRemoval?.kind ?? "",
                name: pendingRemoval?.entry.name ?? "",
              })}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {usages.length ? t("editor.logic.deleteUsedDesc") : t("editor.logic.deleteUnusedDesc")} {t("editor.logic.deleteOtherPagesNote")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {usages.length > 0 && <UsageList usages={usages} defaultOpen onSelect={(id) => { setPendingRemoval(null); selectUsage(id); }} />}
          <AlertDialogFooter>
            <AlertDialogCancel>{t("editor.logic.cancel")}</AlertDialogCancel>
            <AlertDialogAction onClick={() => { if (pendingRemoval) remove(pendingRemoval.kind, pendingRemoval.entry); }}>{t("editor.logic.delete")}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function AddForm({ kind, pageScope, taken, onAdd }: {
  kind: "variable" | "flow";
  pageScope: LogicScope | null;
  taken: string[];
  onAdd(scope: LogicScope, name: string): boolean;
}) {
  const { t } = useTranslation();
  const [name, setName] = useState("");
  const [shared, setShared] = useState(!pageScope);
  const trimmed = name.trim();
  const problem = !trimmed ? null : RESERVED.has(trimmed) || !NAME_RE.test(trimmed) ? "Use letters, numbers and _ , starting with a letter" : taken.includes(trimmed) ? `Another ${kind} already has this name` : null;
  const submit = () => {
    if (!trimmed || problem) return;
    if (onAdd(shared || !pageScope ? "project" : pageScope, trimmed)) setName("");
  };
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-1">
        <Input
          aria-label={`New ${kind} name`}
          aria-invalid={!!problem}
          className="h-7 flex-1 text-[11px]"
          placeholder={kind === "variable" ? "newVariable" : "newFlow"}
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && submit()}
        />
        <Button variant="outline" size="sm" className="h-7 gap-1 text-[11px]" disabled={!trimmed || !!problem} onClick={submit}>
          <Plus className="h-3 w-3" /> {t("editor.logic.add")}
        </Button>
      </div>
      {pageScope && (
        <label className="flex items-center gap-1.5 text-[10px] text-muted-foreground">
          <input type="checkbox" checked={shared} onChange={(e) => setShared(e.target.checked)} /> {t("editor.logic.sharedAllPages")}
        </label>
      )}
      {problem && <p role="alert" className="text-[10px] text-destructive">{problem}</p>}
    </div>
  );
}

type Usage = { label: string; count: number; elementId?: string };

function UsageList({ usages, onSelect, defaultOpen = false }: { usages: Usage[]; onSelect(id: string): void; defaultOpen?: boolean }) {
  if (!usages.length) return null;
  return <details open={defaultOpen || undefined} className="text-[10px] text-muted-foreground"><summary className="cursor-pointer">Used by {usages.length} location{usages.length === 1 ? "" : "s"}</summary><ul className="flex max-h-32 flex-col gap-1 overflow-y-auto">{usages.map((usage, index) => <li key={`${usage.label}-${index}`}>{usage.elementId ? <button type="button" className="text-left underline" onClick={() => onSelect(usage.elementId!)}>{usage.label}</button> : usage.label} ({usage.count})</li>)}</ul></details>;
}

function VariableRow({ entry, onChange, onRemove, onMove, usages, onSelectUsage }: { entry: Entry<VariableDef>; onChange(def: VariableDef): boolean; onRemove(): void; onMove?: () => void; usages: Usage[]; onSelectUsage(id: string): void }) {
  const { t } = useTranslation();
  const { name, value: def } = entry;
  const stored = formatDefault(def.type, def.default);
  const [text, setText] = useState(stored);
  const [shownFor, setShownFor] = useState(stored);
  if (shownFor !== stored) { setShownFor(stored); setText(stored); }
  const parsed = parseDefault(def.type, text);
  const commitText = () => {
    if (parsed.ok) { if (text !== stored) onChange({ ...def, default: parsed.value }); }
    else setText(stored);
  };
  return (
    <div className="flex flex-col gap-1 rounded-md border border-border p-2">
      <div className="flex items-center gap-1">
        <code className="min-w-0 flex-1 truncate text-[11px] font-medium">{name}</code>
        <span className="rounded bg-muted px-1 text-[10px] text-muted-foreground">{entry.label}</span>
        {onMove && <Button variant="ghost" size="sm" className="h-6 px-1 text-[10px]" onClick={onMove}>{entry.scope === "project" ? t("editor.logic.moveToPage") : t("editor.logic.moveToProject")}</Button>}
        <Button variant="ghost" size="icon" className="h-6 w-6" aria-label={`Delete variable ${name}`} onClick={onRemove}><Trash2 className="h-3 w-3" /></Button>
      </div>
      <div className="flex items-center gap-1">
        <Select value={def.type} onValueChange={(t) => onChange({ ...def, type: t as VariableDef["type"], default: defaultFor(t as VariableDef["type"]) })}>
          <SelectTrigger aria-label={`${name} type`} className="h-7 w-[84px] text-[11px]"><SelectValue /></SelectTrigger>
          <SelectContent>{VARIABLE_TYPES.map((t) => <SelectItem key={t} value={t} className="text-[11px]">{t}</SelectItem>)}</SelectContent>
        </Select>
        <Input
          aria-label={`${name} default`}
          aria-invalid={!parsed.ok}
          className={cn("h-7 min-w-0 flex-1 text-[11px]", !parsed.ok && "border-destructive")}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onBlur={commitText}
          onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
        />
      </div>
      <div className="flex items-center gap-1">
        <span className="text-[10px] text-muted-foreground">{t("editor.logic.keep")}</span>
        <Select value={def.lifetime ?? "page"} onValueChange={(l) => onChange({ ...def, lifetime: l as VariableDef["lifetime"] })}>
          <SelectTrigger aria-label={`${name} lifetime`} className="h-7 flex-1 text-[11px]"><SelectValue /></SelectTrigger>
          <SelectContent>{Object.entries(LIFETIMES).map(([k, label]) => <SelectItem key={k} value={k} className="text-[11px]">{k === "page" ? t("editor.logic.lifetimePage") : k === "session" ? t("editor.logic.lifetimeSession") : k === "local" ? t("editor.logic.lifetimeLocal") : label}</SelectItem>)}</SelectContent>
        </Select>
      </div>
      {!parsed.ok && <p role="alert" className="text-[10px] text-destructive">{parsed.message}</p>}
      <UsageList usages={usages} onSelect={onSelectUsage} />
    </div>
  );
}

function FlowRow({ entry, elements, variables, flows, onSteps, onRemove, onMove, usages, onSelectUsage }: {
  entry: Entry<{ do: Step[] }>;
  elements: { id: string; name: string }[];
  variables: string[];
  flows: string[];
  onSteps(steps: Step[]): void;
  onRemove(): void;
  onMove?: () => void;
  usages: Usage[];
  onSelectUsage(id: string): void;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const steps = entry.value.do;
  const issues = useMemo(() => {
    const map = { [FLOW_KEY]: { on: "click" as const, do: steps } };
    return [
      ...validateInteractionMap(map),
      ...referenceWarnings(map, { elementIds: new Set(elements.map((e) => e.id)), variables: new Set(variables), flows: new Set(flows) }),
    ];
  }, [steps, elements, variables, flows]);
  return (
    <div className="rounded-md border border-border">
      <div className="flex items-center gap-1 px-1 py-1">
        <button type="button" className="flex min-w-0 flex-1 items-center gap-1 text-left text-[11px]" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          <ChevronRight className={cn("h-3 w-3 shrink-0 transition-transform", open && "rotate-90")} />
          <code className="truncate font-medium">{entry.name}</code>
          <span className="text-muted-foreground">{steps.length} step{steps.length === 1 ? "" : "s"}</span>
        </button>
        <span className="rounded bg-muted px-1 text-[10px] text-muted-foreground">{entry.label}</span>
        {onMove && <Button variant="ghost" size="sm" className="h-6 px-1 text-[10px]" onClick={onMove}>{entry.scope === "project" ? t("editor.logic.moveToPage") : t("editor.logic.moveToProject")}</Button>}
        <Button variant="ghost" size="icon" className="h-6 w-6" aria-label={`Delete flow ${entry.name}`} onClick={onRemove}><Trash2 className="h-3 w-3" /></Button>
      </div>
      {usages.length > 0 && <div className="px-2 pb-1"><UsageList usages={usages} onSelect={onSelectUsage} /></div>}
      {open && (
        <div className="border-t border-border p-2">
          <StepList
            listPath={[]}
            steps={steps}
            shared={{
              ixId: FLOW_KEY,
              root: steps,
              onRootChange: onSteps,
              issues,
              nameOf: (id) => elements.find((e) => e.id === id)?.name,
              elements,
              variables,
              flows: flows.filter((f) => f !== entry.name),
              verbs: menuVerbs({ variables: variables.length, flows: Math.max(0, flows.length - 1) }),
            }}
          />
        </div>
      )}
    </div>
  );
}
