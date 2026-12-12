import React from "react";
import type { MarqueeElement } from "../../types/elements";
import type { ViewProps } from "../view-props";
import { runtimeCn } from "../../preview/runtimeCn";

const DEFAULT_MARQUEE_ITEMS = [
  "Acme Corp",
  "Northstar",
  "Kanso Studio",
  "Linear Labs",
  "Orbit Cloud",
  "Vertex AI",
];

export default function MarqueeView({
  element,
  rootProps,
  children,
}: ViewProps<MarqueeElement>): React.JSX.Element {
  const settings = element.settings;
  const speed = Math.max(4, Math.min(120, settings?.speed ?? 25));
  const direction = settings?.direction ?? "left";
  const pauseOnHover = settings?.pauseOnHover !== false;
  const gap = Math.max(0, Math.min(96, settings?.gap ?? 24));
  const items =
    settings?.items && settings.items.length > 0
      ? settings.items
      : DEFAULT_MARQUEE_ITEMS;

  const hasChildren = React.Children.count(children) > 0;
  const animName = direction === "right" ? "wb-marquee-right" : "wb-marquee-left";

  const renderTrack = (copyKey: string): React.JSX.Element => (
    <div
      key={copyKey}
      className="flex shrink-0 items-center"
      style={{ gap: `${gap}px`, paddingRight: `${gap}px` }}
      aria-hidden={copyKey === "b" ? true : undefined}
    >
      {hasChildren
        ? children
        : items.map((item, idx) => (
            <span
              key={`${copyKey}-${idx}`}
              className="inline-flex items-center rounded-full border border-border bg-card px-4 py-1.5 text-sm font-medium text-foreground whitespace-nowrap shadow-xs"
            >
              {item}
            </span>
          ))}
    </div>
  );

  return (
    <div
      {...rootProps}
      className={runtimeCn(
        "w-full overflow-hidden relative group",
        typeof rootProps.className === "string" ? rootProps.className : undefined,
      )}
    >
      <style>{`
        @keyframes wb-marquee-left {
          0% { transform: translateX(0); }
          100% { transform: translateX(-50%); }
        }
        @keyframes wb-marquee-right {
          0% { transform: translateX(-50%); }
          100% { transform: translateX(0); }
        }
        .wb-marquee-track:hover {
          animation-play-state: paused !important;
        }
      `}</style>
      <div
        className={runtimeCn(
          "flex w-max",
          pauseOnHover && "wb-marquee-track",
        )}
        style={{
          animation: `${animName} ${speed}s linear infinite`,
        }}
      >
        {renderTrack("a")}
        {renderTrack("b")}
      </div>
    </div>
  );
}
