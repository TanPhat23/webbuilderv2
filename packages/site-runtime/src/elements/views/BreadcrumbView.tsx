import React from "react";
import type { BreadcrumbElement, BreadcrumbItem } from "../../types/elements";
import type { ViewProps } from "../view-props";
import { runtimeCn } from "../../preview/runtimeCn";

const DEFAULT_CRUMBS: readonly BreadcrumbItem[] = [
  { id: "c1", label: "Home", href: "/" },
  { id: "c2", label: "Products", href: "/products" },
  { id: "c3", label: "Audio" },
];

export default function BreadcrumbView({
  element,
  rootProps,
  mode,
}: ViewProps<BreadcrumbElement>): React.JSX.Element {
  const settings = element.settings;
  const items: readonly BreadcrumbItem[] =
    settings?.items && settings.items.length > 0 ? settings.items : DEFAULT_CRUMBS;
  const separator = settings?.separator ?? "/";

  return (
    <nav
      {...rootProps}
      aria-label="Breadcrumb"
      className={runtimeCn(
        "flex items-center text-sm text-muted-foreground",
        typeof rootProps.className === "string" ? rootProps.className : undefined,
      )}
    >
      <ol className="flex flex-wrap items-center gap-1.5 list-none m-0 p-0">
        {items.map((item, idx) => {
          const isLast = idx === items.length - 1;
          return (
            <li key={item.id} className="inline-flex items-center gap-1.5">
              {idx > 0 && (
                <span aria-hidden="true" className="opacity-50 select-none">
                  {separator}
                </span>
              )}
              {!isLast && item.href ? (
                <a
                  href={item.href}
                  onClick={mode === "edit" ? (e) => e.preventDefault() : undefined}
                  className="hover:text-foreground transition-colors no-underline text-inherit"
                >
                  {item.label}
                </a>
              ) : (
                <span
                  aria-current={isLast ? "page" : undefined}
                  className={isLast ? "font-medium text-foreground" : undefined}
                >
                  {item.label}
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
