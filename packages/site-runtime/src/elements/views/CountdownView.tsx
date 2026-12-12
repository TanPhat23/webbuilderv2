import React, { useEffect, useState } from "react";
import type { CountdownElement } from "../../types/elements";
import type { ViewProps } from "../view-props";
import { runtimeCn } from "../../preview/runtimeCn";

interface TimeLeft {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  completed: boolean;
}

function computeTimeLeft(targetIso: string): TimeLeft {
  const targetMs = Date.parse(targetIso);
  if (Number.isNaN(targetMs)) {
    return { days: 3, hours: 12, minutes: 45, seconds: 30, completed: false };
  }
  const diff = targetMs - Date.now();
  if (diff <= 0) {
    return { days: 0, hours: 0, minutes: 0, seconds: 0, completed: true };
  }
  const totalSec = Math.floor(diff / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;
  return { days, hours, minutes, seconds, completed: false };
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

export default function CountdownView({
  element,
  rootProps,
  mode,
}: ViewProps<CountdownElement>): React.JSX.Element {
  const settings = element.settings;
  const variant = settings?.variant ?? "boxes";
  const showDays = settings?.showDays !== false;
  const showSeconds = settings?.showSeconds !== false;
  const label = settings?.label;
  const completedText = settings?.completedText || "Event started";
  const targetDate = settings?.targetDate || "";

  const [timeLeft, setTimeLeft] = useState<TimeLeft>(() =>
    computeTimeLeft(targetDate),
  );

  useEffect(() => {
    setTimeLeft(computeTimeLeft(targetDate));
    if (mode !== "preview" || !targetDate) return;
    const id = window.setInterval(() => {
      setTimeLeft(computeTimeLeft(targetDate));
    }, 1000);
    return () => window.clearInterval(id);
  }, [targetDate, mode]);

  const segments: { value: string; unit: string }[] = [];
  if (showDays) segments.push({ value: pad2(timeLeft.days), unit: "Days" });
  segments.push({ value: pad2(timeLeft.hours), unit: "Hours" });
  segments.push({ value: pad2(timeLeft.minutes), unit: "Mins" });
  if (showSeconds) segments.push({ value: pad2(timeLeft.seconds), unit: "Secs" });

  return (
    <div
      {...rootProps}
      className={runtimeCn(
        "inline-flex flex-col items-center gap-2",
        typeof rootProps.className === "string" ? rootProps.className : undefined,
      )}
    >
      {label && (
        <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
          {label}
        </span>
      )}
      {timeLeft.completed ? (
        <span className="text-base font-semibold text-foreground">
          {completedText}
        </span>
      ) : variant === "inline" ? (
        <div className="font-mono text-2xl font-bold tracking-tight text-foreground tabular-nums">
          {segments.map((s) => s.value).join(" : ")}
        </div>
      ) : variant === "minimal" ? (
        <div className="flex items-baseline gap-3 font-mono tabular-nums text-foreground">
          {segments.map((s) => (
            <span key={s.unit} className="inline-flex items-baseline gap-1">
              <span className="text-2xl font-bold">{s.value}</span>
              <span className="text-xs text-muted-foreground">
                {s.unit[0]?.toLowerCase()}
              </span>
            </span>
          ))}
        </div>
      ) : (
        <div className="flex items-center gap-2.5">
          {segments.map((s) => (
            <div
              key={s.unit}
              className="min-w-[60px] rounded-xl border border-border bg-card px-3 py-2.5 text-center shadow-xs"
            >
              <div className="font-mono text-2xl font-bold leading-none text-foreground tabular-nums">
                {s.value}
              </div>
              <div className="mt-1 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                {s.unit}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
