import React, { useMemo, useState } from "react";
import type { TabItem, TabsElement } from "../../types/elements";
import type { ViewProps } from "../view-props";
import { runtimeCn } from "../../preview/runtimeCn";

const DEFAULT_TABS: readonly TabItem[] = [
  { id: "overview", label: "Overview", content: "Overview content goes here." },
  { id: "specs", label: "Specifications", content: "Detailed technical specifications." },
  { id: "reviews", label: "Reviews", content: "Customer ratings and feedback." },
];

export default function TabsView({
  element,
  rootProps,
  children,
}: ViewProps<TabsElement>): React.JSX.Element {
  const settings = element.settings;
  const items: readonly TabItem[] =
    settings?.items && settings.items.length > 0 ? settings.items : DEFAULT_TABS;
  const variant = settings?.variant ?? "underline";
  const orientation = settings?.orientation ?? "horizontal";

  const initialTab = useMemo((): string => {
    if (settings?.defaultTab && items.some((t) => t.id === settings.defaultTab)) {
      return settings.defaultTab;
    }
    return items[0]?.id ?? "tab-1";
  }, [items, settings?.defaultTab]);

  const [activeTab, setActiveTab] = useState<string>(initialTab);
  const currentId = items.some((t) => t.id === activeTab) ? activeTab : items[0]?.id ?? "";
  const activeIndex = Math.max(0, items.findIndex((t) => t.id === currentId));
  const activeItem = items[activeIndex];

  const childArray = React.Children.toArray(children);
  const hasMappedChildren = childArray.length > 1;

  const isVertical = orientation === "vertical";

  const listClassName = runtimeCn(
    "flex gap-1",
    isVertical ? "flex-col min-w-[160px] shrink-0" : "flex-row flex-wrap items-center",
    variant === "underline" &&
      (isVertical
        ? "border-r border-border pr-2"
        : "border-b border-border pb-0"),
    variant === "pills" && "rounded-lg bg-muted/60 p-1",
    variant === "enclosed" && "border-b border-border",
  );

  const getTabClassName = (isActive: boolean): string =>
    runtimeCn(
      "px-3.5 py-2 text-sm font-medium transition-colors cursor-pointer select-none whitespace-nowrap",
      variant === "underline" &&
        (isActive
          ? isVertical
            ? "border-r-2 border-primary text-primary -mr-[9px]"
            : "border-b-2 border-primary text-primary -mb-px"
          : "text-muted-foreground hover:text-foreground"),
      variant === "pills" &&
        (isActive
          ? "rounded-md bg-background text-foreground shadow-xs"
          : "rounded-md text-muted-foreground hover:text-foreground"),
      variant === "enclosed" &&
        (isActive
          ? "rounded-t-md border border-b-0 border-border bg-background text-foreground -mb-px"
          : "text-muted-foreground hover:text-foreground"),
    );

  return (
    <div
      {...rootProps}
      className={runtimeCn(
        "w-full flex",
        isVertical ? "flex-row gap-4" : "flex-col gap-3",
        typeof rootProps.className === "string" ? rootProps.className : undefined,
      )}
    >
      <div
        role="tablist"
        aria-orientation={orientation}
        className={listClassName}
      >
        {items.map((tab) => {
          const isActive = tab.id === currentId;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              className={getTabClassName(isActive)}
              onClick={(e) => {
                e.stopPropagation();
                setActiveTab(tab.id);
              }}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      <div
        role="tabpanel"
        className="flex-1 rounded-lg border border-border/60 bg-card p-4 text-sm text-card-foreground"
      >
        {hasMappedChildren ? (
          childArray[activeIndex] ?? childArray[0]
        ) : childArray.length === 1 ? (
          childArray[0]
        ) : (
          <p className="m-0 leading-relaxed text-muted-foreground">
            {activeItem?.content || "Add content or drop elements inside this Tabs container."}
          </p>
        )}
      </div>
    </div>
  );
}
