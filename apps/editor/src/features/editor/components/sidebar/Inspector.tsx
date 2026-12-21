import React, { Suspense, type ReactElement } from "react";
import { PanelRightClose } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { useSelectedElement } from "@/features/editor";
import { useCanvasViewportStore } from "@/features/editor/store/canvas-viewport-store";
import {
  useEditorChromeStore,
  type InspectorTab,
} from "@/features/editor/store/editor-chrome-store";
import { componentSetting } from "@webbuilder/site-runtime/projects/components";
import { ComponentConfiguration } from "./configurations/ComponentConfiguration";
import PageProperties from "./PageProperties";

import { ensureInteractionsEditorBridge } from "@/features/editor/lib/registerInteractionsBridge";
import { BreakpointButtons } from "./style/BreakpointButtons";
import { useTranslation } from "@/features/i18n";

ensureInteractionsEditorBridge();

const Settings = React.lazy(() => import("./configurations/Settings"));
const StyleTab = React.lazy(() => import("./style/StyleTab"));
const InteractTab = React.lazy(() => import("@/features/interactions/components/InteractTab"));

/**
 * The shared shadcn Input/Select carry `h-9` and `md:text-sm` (and Select's
 * `data-[size=default]:h-9` beats a plain `h-7`), so property controls came
 * out 36px tall in 14px text. Force one compact density inside the inspector.
 */
const DENSE =
  "[&_[data-slot=input]]:h-7! [&_[data-slot=input]]:text-[11px]! [&_[data-slot=input]]:px-2! " +
  "[&_[data-slot=select-trigger]]:h-7! [&_[data-slot=select-trigger]]:text-[11px]! [&_[data-slot=select-trigger]]:px-2! " +
  "[&_[data-slot=select-trigger]_svg]:size-3.5!";

function Fallback() {
  return (
    <div className="flex items-center justify-center py-8">
      <div className="h-4 w-4 animate-spin rounded-full border-2 border-muted-foreground border-t-transparent" />
    </div>
  );
}

function CollapseButton(): ReactElement {
  const toggleInspector = useEditorChromeStore((s) => s.toggleInspector);
  const { t } = useTranslation();
  return (
    <Button
      variant="ghost"
      size="icon"
      className="h-6 w-6 text-muted-foreground"
      aria-label={t("editor.inspector.collapse")}
      onClick={toggleInspector}
    >
      <PanelRightClose className="h-3.5 w-3.5" />
    </Button>
  );
}

function isInspectorTab(value: string): value is InspectorTab {
  return value === "style" || value === "settings" || value === "interact";
}

export default function Inspector(): ReactElement {
  const { t } = useTranslation();
  const selected = useSelectedElement();
  const tab = useEditorChromeStore((s) => s.inspectorTab);
  const setTab = useEditorChromeStore((s) => s.setInspectorTab);
  const breakpoint = useCanvasViewportStore((s) => s.activeBreakpoint);
  const setBreakpoint = useCanvasViewportStore((s) => s.setActiveBreakpoint);

  return (
    <aside
      aria-label={t("editor.inspector.ariaLabel")}
      className="absolute right-3 top-3 bottom-3 z-30 flex w-[280px] max-w-[calc(100%-24px)] flex-col overflow-hidden rounded-xl border border-border bg-card/95 shadow-xl backdrop-blur-sm"
    >
      {selected && componentSetting(selected) ? (
        <>
          <div className="flex h-10 shrink-0 items-center justify-between border-b border-border pl-3 pr-1.5">
            <span className="text-xs font-semibold">{t("editor.inspector.component")}</span>
            <CollapseButton />
          </div>
          <ComponentConfiguration key={selected.id} element={selected} />
        </>
      ) : selected ? (
        <Tabs
          value={tab}
          onValueChange={(value) => {
            if (isInspectorTab(value)) {
              setTab(value);
            }
          }}
          className="flex min-h-0 flex-1 flex-col gap-0"
        >
          <div className="flex h-10 shrink-0 items-center justify-between gap-2 border-b border-border pl-2 pr-1.5">
            <TabsList
              variant="line"
              className="h-10! min-w-0 gap-0.5 rounded-none p-0"
            >
              <TabsTrigger
                value="style"
                className="h-full flex-none rounded-none px-2.5 text-[11px] font-medium group-data-[orientation=horizontal]/tabs:after:bottom-0!"
              >
                {t("editor.inspector.tab.style")}
              </TabsTrigger>
              <TabsTrigger
                value="settings"
                className="h-full flex-none rounded-none px-2.5 text-[11px] font-medium group-data-[orientation=horizontal]/tabs:after:bottom-0!"
              >
                {t("editor.inspector.tab.settings")}
              </TabsTrigger>
              <TabsTrigger
                value="interact"
                className="h-full flex-none rounded-none px-2.5 text-[11px] font-medium group-data-[orientation=horizontal]/tabs:after:bottom-0!"
              >
                {t("editor.inspector.tab.interact")}
              </TabsTrigger>
            </TabsList>
            <div className="shrink-0">
              <CollapseButton />
            </div>
          </div>

          {tab === "style" && (
            <div className="shrink-0 border-b border-border/60 px-2 py-1.5">
              <BreakpointButtons value={breakpoint} onChange={setBreakpoint} />
            </div>
          )}

          <TabsContent
            value="style"
            className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto"
          >
            <Suspense fallback={<Fallback />}>
              <StyleTab
                key={`${selected.id}:${breakpoint}`}
                breakpoint={breakpoint}
              />
            </Suspense>
          </TabsContent>

          <TabsContent
            value="settings"
            className={`min-h-0 flex-1 overflow-x-hidden overflow-y-auto p-3 ${DENSE}`}
          >
            <Suspense fallback={<Fallback />}>
              <Settings />
            </Suspense>
          </TabsContent>
          <TabsContent value="interact" className={`min-h-0 flex-1 overflow-x-hidden overflow-y-auto ${DENSE}`}>
            <Suspense fallback={<Fallback />}><InteractTab key={selected.id} /></Suspense>
          </TabsContent>
        </Tabs>
      ) : (
        <>
          <div className="flex h-10 shrink-0 items-center justify-between border-b border-border pl-3 pr-1.5">
            <span className="text-xs font-semibold">{t("editor.inspector.page")}</span>
            <CollapseButton />
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto p-3">
            <PageProperties />
          </div>
        </>
      )}
    </aside>
  );
}
