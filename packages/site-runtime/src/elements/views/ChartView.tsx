import React from "react";
import type { ChartDataPoint, ChartElement } from "../../types/elements";
import type { ViewProps } from "../view-props";
import { runtimeCn } from "../../preview/runtimeCn";

const DEFAULT_DATA: readonly ChartDataPoint[] = [
  { label: "Jan", value: 42 },
  { label: "Feb", value: 58 },
  { label: "Mar", value: 74 },
  { label: "Apr", value: 65 },
  { label: "May", value: 92 },
  { label: "Jun", value: 86 },
];

const PALETTE = [
  "var(--primary, #2563eb)",
  "#0ea5e9",
  "#10b981",
  "#f59e0b",
  "#8b5cf6",
  "#ec4899",
];

export default function ChartView({
  element,
  rootProps,
}: ViewProps<ChartElement>): React.JSX.Element {
  const settings = element.settings;
  const chartType = settings?.chartType ?? "bar";
  const title = settings?.title;
  const data: readonly ChartDataPoint[] =
    settings?.data && settings.data.length > 0 ? settings.data : DEFAULT_DATA;
  const showValues = settings?.showValues !== false;
  const showLegend = Boolean(settings?.showLegend);
  const showGrid = settings?.showGrid !== false;
  const height = Math.max(120, Math.min(600, settings?.height ?? 220));
  const accent = settings?.accentColor || "var(--primary, #2563eb)";

  const maxVal = Math.max(1, ...data.map((d) => Math.max(0, d.value)));
  const totalVal = Math.max(
    1,
    data.reduce((sum, d) => sum + Math.max(0, d.value), 0),
  );

  const renderDonut = (): React.JSX.Element => {
    const size = Math.min(height, 220);
    const radius = size * 0.36;
    const strokeWidth = size * 0.14;
    const circumference = 2 * Math.PI * radius;
    let offset = 0;

    return (
      <div className="flex flex-wrap items-center justify-center gap-6 py-2">
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
          <g transform={`rotate(-90 ${size / 2} ${size / 2})`}>
            {data.map((pt, idx) => {
              const frac = Math.max(0, pt.value) / totalVal;
              const dash = frac * circumference;
              const currentOffset = offset;
              offset += dash;
              const color = pt.color || PALETTE[idx % PALETTE.length];
              return (
                <circle
                  key={`${pt.label}-${idx}`}
                  cx={size / 2}
                  cy={size / 2}
                  r={radius}
                  fill="none"
                  stroke={color}
                  strokeWidth={strokeWidth}
                  strokeDasharray={`${dash} ${circumference - dash}`}
                  strokeDashoffset={-currentOffset}
                />
              );
            })}
          </g>
          <text
            x={size / 2}
            y={size / 2}
            textAnchor="middle"
            dominantBaseline="central"
            fill="currentColor"
            fontSize="16"
            fontWeight="700"
          >
            {totalVal}
          </text>
        </svg>
        <div className="flex flex-col gap-1.5 text-xs">
          {data.map((pt, idx) => {
            const color = pt.color || PALETTE[idx % PALETTE.length];
            const pct = Math.round((Math.max(0, pt.value) / totalVal) * 100);
            return (
              <div key={`${pt.label}-${idx}`} className="flex items-center gap-2">
                <span
                  className="h-2.5 w-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: color }}
                />
                <span className="text-foreground font-medium">{pt.label}</span>
                <span className="text-muted-foreground tabular-nums">
                  {pt.value} ({pct}%)
                </span>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  const renderCartesian = (): React.JSX.Element => {
    const vbW = 500;
    const vbH = height;
    const padTop = 22;
    const padBottom = 28;
    const padX = 24;
    const plotW = vbW - padX * 2;
    const plotH = vbH - padTop - padBottom;
    const stepX = data.length > 1 ? plotW / (data.length - 1) : plotW;
    const barSlot = plotW / Math.max(1, data.length);
    const barW = Math.min(44, barSlot * 0.58);

    const points = data.map((pt, idx) => {
      const x =
        chartType === "bar"
          ? padX + idx * barSlot + barSlot / 2
          : data.length === 1
            ? padX + plotW / 2
            : padX + idx * stepX;
      const y = padTop + plotH - (Math.max(0, pt.value) / maxVal) * plotH;
      return { x, y, pt, idx };
    });

    const linePath = points
      .map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
      .join(" ");

    const areaPath =
      points.length > 0
        ? `${linePath} L ${points[points.length - 1]!.x.toFixed(1)} ${(padTop + plotH).toFixed(1)} L ${points[0]!.x.toFixed(1)} ${(padTop + plotH).toFixed(1)} Z`
        : "";

    return (
      <svg
        viewBox={`0 0 ${vbW} ${vbH}`}
        className="w-full h-auto overflow-visible"
        role="img"
        aria-label={title || `${chartType} chart`}
      >
        {showGrid &&
          [0, 0.25, 0.5, 0.75, 1].map((t) => {
            const y = padTop + plotH * (1 - t);
            return (
              <line
                key={t}
                x1={padX}
                x2={vbW - padX}
                y1={y}
                y2={y}
                stroke="currentColor"
                strokeOpacity="0.1"
                strokeDasharray="3 3"
              />
            );
          })}

        {chartType === "bar" &&
          points.map(({ x, y, pt, idx }) => {
            const barH = Math.max(2, padTop + plotH - y);
            const fill = pt.color || accent;
            return (
              <g key={`${pt.label}-${idx}`}>
                <rect
                  x={x - barW / 2}
                  y={y}
                  width={barW}
                  height={barH}
                  rx={5}
                  fill={fill}
                  fillOpacity={0.9}
                />
                {showValues && (
                  <text
                    x={x}
                    y={y - 6}
                    textAnchor="middle"
                    fill="currentColor"
                    fillOpacity="0.7"
                    fontSize="11"
                  >
                    {pt.value}
                  </text>
                )}
              </g>
            );
          })}

        {chartType === "area" && areaPath && (
          <path d={areaPath} fill={accent} fillOpacity={0.16} />
        )}

        {(chartType === "line" || chartType === "area") && linePath && (
          <>
            <path
              d={linePath}
              fill="none"
              stroke={accent}
              strokeWidth={2.5}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            {points.map(({ x, y, pt, idx }) => (
              <g key={`${pt.label}-${idx}`}>
                <circle
                  cx={x}
                  cy={y}
                  r={4}
                  fill="var(--card, #ffffff)"
                  stroke={pt.color || accent}
                  strokeWidth={2.5}
                />
                {showValues && (
                  <text
                    x={x}
                    y={y - 9}
                    textAnchor="middle"
                    fill="currentColor"
                    fillOpacity="0.7"
                    fontSize="11"
                  >
                    {pt.value}
                  </text>
                )}
              </g>
            ))}
          </>
        )}

        {points.map(({ x, pt, idx }) => (
          <text
            key={`lbl-${pt.label}-${idx}`}
            x={x}
            y={vbH - 6}
            textAnchor="middle"
            fill="currentColor"
            fillOpacity="0.6"
            fontSize="11"
          >
            {pt.label}
          </text>
        ))}
      </svg>
    );
  };

  return (
    <div
      {...rootProps}
      className={runtimeCn(
        "w-full rounded-xl border border-border bg-card p-4 text-card-foreground",
        typeof rootProps.className === "string" ? rootProps.className : undefined,
      )}
    >
      {title && (
        <div className="mb-3 text-sm font-semibold text-foreground">{title}</div>
      )}
      {chartType === "donut" ? renderDonut() : renderCartesian()}
      {showLegend && chartType !== "donut" && (
        <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
          {data.map((pt, idx) => (
            <span key={`${pt.label}-${idx}`} className="inline-flex items-center gap-1.5">
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: pt.color || accent }}
              />
              {pt.label}: {pt.value}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
