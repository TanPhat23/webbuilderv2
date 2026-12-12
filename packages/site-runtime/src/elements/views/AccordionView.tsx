import React, { useState } from "react";
import type { AccordionElement, AccordionItem } from "../../types/elements";
import type { ViewProps } from "../view-props";
import { runtimeCn } from "../../preview/runtimeCn";

const DEFAULT_ITEMS: readonly AccordionItem[] = [
  {
    id: "acc-1",
    title: "How does shipping work?",
    content: "All orders ship within 24 hours with full tracking included.",
  },
  {
    id: "acc-2",
    title: "What is your return policy?",
    content: "You can return any item within 30 days for a full refund.",
  },
  {
    id: "acc-3",
    title: "Do you offer international support?",
    content: "Yes, we ship to over 60 countries worldwide with localized duties.",
  },
];

export default function AccordionView({
  element,
  rootProps,
  children,
}: ViewProps<AccordionElement>): React.JSX.Element {
  const settings = element.settings;
  const items: readonly AccordionItem[] =
    settings?.items && settings.items.length > 0 ? settings.items : DEFAULT_ITEMS;
  const allowMultiple = Boolean(settings?.allowMultiple);
  const variant = settings?.variant ?? "bordered";

  const [openIds, setOpenIds] = useState<string[]>(() => {
    if (settings?.defaultOpenIds && settings.defaultOpenIds.length > 0) {
      return settings.defaultOpenIds;
    }
    return items[0] ? [items[0].id] : [];
  });

  const toggleItem = (id: string): void => {
    setOpenIds((prev) => {
      const exists = prev.includes(id);
      if (exists) {
        return prev.filter((item) => item !== id);
      }
      return allowMultiple ? [...prev, id] : [id];
    });
  };

  const containerClass = runtimeCn(
    "w-full",
    variant === "bordered" && "rounded-xl border border-border divide-y divide-border overflow-hidden bg-card",
    variant === "separated" && "flex flex-col gap-2.5",
    variant === "flush" && "divide-y divide-border",
    typeof rootProps.className === "string" ? rootProps.className : undefined,
  );

  return (
    <div {...rootProps} className={containerClass}>
      {items.map((item) => {
        const isOpen = openIds.includes(item.id);
        return (
          <div
            key={item.id}
            className={runtimeCn(
              variant === "separated" && "rounded-xl border border-border bg-card overflow-hidden",
            )}
          >
            <button
              type="button"
              aria-expanded={isOpen}
              onClick={(e) => {
                e.stopPropagation();
                toggleItem(item.id);
              }}
              className="w-full flex items-center justify-between gap-3 px-4 py-3.5 text-left text-sm font-medium text-foreground hover:bg-muted/40 transition-colors cursor-pointer"
            >
              <span>{item.title}</span>
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className={runtimeCn(
                  "shrink-0 text-muted-foreground transition-transform duration-200",
                  isOpen && "rotate-180",
                )}
              >
                <path d="m6 9 6 6 6-6" />
              </svg>
            </button>
            {isOpen && (
              <div className="px-4 pb-4 pt-0.5 text-sm leading-relaxed text-muted-foreground">
                {item.content}
              </div>
            )}
          </div>
        );
      })}
      {children}
    </div>
  );
}
