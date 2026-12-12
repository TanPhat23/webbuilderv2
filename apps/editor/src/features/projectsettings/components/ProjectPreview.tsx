import { useState, type CSSProperties, type ReactElement } from "react";
import { AlertCircle, CheckCircle2, Monitor, Smartphone, Tablet } from "lucide-react";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { cn } from "@webbuilder/site-runtime/lib/utils";
import { DEFAULT_COLORS } from "../constants/themePresets";
import type {
  ColorScheme,
  DesignSystem,
  SimpleColorScheme,
} from "../utils/designSystemUtils";

type PreviewViewport = "desktop" | "tablet" | "mobile";

interface ViewportConfig {
  readonly label: string;
  readonly widthClass: string;
}

const VIEWPORT_CONFIGS: Readonly<Record<PreviewViewport, ViewportConfig>> = {
  desktop: { label: "Desktop", widthClass: "w-full" },
  tablet: { label: "Tablet", widthClass: "w-full max-w-[640px]" },
  mobile: { label: "Mobile", widthClass: "w-full max-w-[375px]" },
};

const SHADOW_MAP: Readonly<Record<string, string>> = {
  none: "none",
  sm: "0 1px 2px 0 rgb(0 0 0 / 0.06)",
  md: "0 4px 12px -2px rgb(0 0 0 / 0.1)",
  lg: "0 12px 24px -6px rgb(0 0 0 / 0.16)",
  xl: "0 20px 36px -10px rgb(0 0 0 / 0.22)",
};

interface ProjectPreviewProps {
  readonly projectId: string;
  readonly className?: string;
  readonly colors?: SimpleColorScheme;
  readonly designSystem?: DesignSystem;
  readonly customCSS?: string;
}

function isPreviewViewport(value: string): value is PreviewViewport {
  return value === "desktop" || value === "tablet" || value === "mobile";
}

function resolveColors(
  colors?: SimpleColorScheme,
  dsColors?: Partial<ColorScheme>,
): ColorScheme {
  return {
    ...DEFAULT_COLORS,
    ...(colors ?? {}),
    ...(dsColors ?? {}),
  };
}

export function ProjectPreview({
  className = "",
  colors,
  designSystem,
}: ProjectPreviewProps): ReactElement {
  const [viewport, setViewport] = useState<PreviewViewport>("desktop");

  const palette = resolveColors(colors, designSystem?.colors);
  const fontFamily = designSystem?.fontFamily || "Inter";
  const letterTracking = designSystem?.letterTracking ?? 0;
  const borderRadius = designSystem?.borderRadius ?? 8;
  const spacing = designSystem?.spacing ?? 4;
  const shadowStyle = designSystem?.shadowStyle || "md";
  const boxShadow = SHADOW_MAP[shadowStyle] ?? SHADOW_MAP.md;

  const surfaceStyle: CSSProperties = {
    backgroundColor: palette.background,
    color: palette.foreground,
    fontFamily,
    letterSpacing: `${letterTracking}em`,
  };

  const cardStyle: CSSProperties = {
    backgroundColor: palette.card,
    color: palette.cardForeground,
    borderColor: palette.border,
    borderRadius: `${Math.min(borderRadius + 4, 24)}px`,
    boxShadow,
  };

  const buttonRadius = `${borderRadius}px`;
  const gapPx = Math.max(8, Math.min(spacing * 4, 24));

  return (
    <div
      className={cn(
        "flex h-full flex-col overflow-hidden rounded-xl border border-border bg-card shadow-xs",
        className,
      )}
    >
      {/* Specimen toolbar */}
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border bg-muted/30 px-3.5 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="size-2 rounded-full bg-emerald-500" />
          <span className="text-xs font-medium text-foreground">Live Token Specimen</span>
          <span className="hidden rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground sm:inline">
            {fontFamily} · r:{borderRadius}px · {shadowStyle.toUpperCase()}
          </span>
        </div>

        <ToggleGroup
          type="single"
          value={viewport}
          onValueChange={(value) => {
            if (isPreviewViewport(value)) setViewport(value);
          }}
          className="h-7 rounded-md border border-border bg-background p-0.5"
        >
          <ToggleGroupItem value="desktop" aria-label="Desktop preview" className="h-6 w-7 p-0">
            <Monitor className="size-3.5" />
          </ToggleGroupItem>
          <ToggleGroupItem value="tablet" aria-label="Tablet preview" className="h-6 w-7 p-0">
            <Tablet className="size-3.5" />
          </ToggleGroupItem>
          <ToggleGroupItem value="mobile" aria-label="Mobile preview" className="h-6 w-7 p-0">
            <Smartphone className="size-3.5" />
          </ToggleGroupItem>
        </ToggleGroup>
      </div>

      {/* Live specimen stage */}
      <div className="flex min-h-0 flex-1 justify-center overflow-y-auto p-4">
        <div
          className={cn(
            "h-fit overflow-hidden border border-border transition-all duration-200",
            VIEWPORT_CONFIGS[viewport].widthClass,
          )}
          style={{
            ...surfaceStyle,
            borderRadius: `${Math.min(borderRadius + 6, 20)}px`,
            borderColor: palette.border,
          }}
        >
          {/* Mini Navbar */}
          <div
            className="flex items-center justify-between border-b px-5 py-3"
            style={{ borderColor: palette.border, backgroundColor: palette.card }}
          >
            <div className="flex items-center gap-2">
              <span
                className="flex size-6 items-center justify-center text-xs font-bold"
                style={{
                  backgroundColor: palette.primary,
                  color: palette.primaryForeground,
                  borderRadius: `${Math.max(borderRadius - 2, 4)}px`,
                }}
              >
                W
              </span>
              <span className="text-sm font-semibold" style={{ color: palette.foreground }}>
                Brand
              </span>
            </div>
            <div className="flex items-center gap-4 text-xs" style={{ color: palette.mutedForeground }}>
              <span>Products</span>
              <span>Pricing</span>
              <span
                className="px-2.5 py-1 text-xs font-medium"
                style={{
                  backgroundColor: palette.primary,
                  color: palette.primaryForeground,
                  borderRadius: buttonRadius,
                }}
              >
                Sign In
              </span>
            </div>
          </div>

          {/* Specimen Body */}
          <div className="flex flex-col p-5" style={{ gap: `${gapPx}px` }}>
            {/* Typography & Badges */}
            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className="inline-flex items-center px-2.5 py-0.5 text-[11px] font-medium"
                  style={{
                    backgroundColor: palette.secondary,
                    color: palette.secondaryForeground,
                    borderRadius: "9999px",
                  }}
                >
                  Secondary Badge
                </span>
                <span
                  className="inline-flex items-center px-2.5 py-0.5 text-[11px] font-medium"
                  style={{
                    backgroundColor: palette.accent,
                    color: palette.accentForeground,
                    borderRadius: "9999px",
                  }}
                >
                  Accent Tag
                </span>
              </div>
              <h2 className="text-2xl font-bold tracking-tight" style={{ color: palette.foreground }}>
                Design tokens in action
              </h2>
              <p className="text-sm leading-relaxed" style={{ color: palette.mutedForeground }}>
                Every button, card, border, and surface below updates live with your exact color,
                font, radius, and shadow tokens.
              </p>
            </div>

            {/* Button Variants */}
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                className="px-4 py-2 text-xs font-semibold"
                style={{
                  backgroundColor: palette.primary,
                  color: palette.primaryForeground,
                  borderRadius: buttonRadius,
                }}
              >
                Primary Action
              </button>
              <button
                type="button"
                className="px-4 py-2 text-xs font-semibold"
                style={{
                  backgroundColor: palette.secondary,
                  color: palette.secondaryForeground,
                  borderRadius: buttonRadius,
                }}
              >
                Secondary
              </button>
              <button
                type="button"
                className="border px-4 py-2 text-xs font-semibold"
                style={{
                  backgroundColor: palette.background,
                  color: palette.foreground,
                  borderColor: palette.border,
                  borderRadius: buttonRadius,
                }}
              >
                Outline
              </button>
              <button
                type="button"
                className="px-4 py-2 text-xs font-semibold"
                style={{
                  backgroundColor: palette.destructive,
                  color: palette.destructiveForeground,
                  borderRadius: buttonRadius,
                }}
              >
                Destructive
              </button>
            </div>

            {/* Cards Grid */}
            <div
              className={cn(
                "grid gap-3",
                viewport === "mobile" ? "grid-cols-1" : "grid-cols-2",
              )}
            >
              {/* Form / Input Card */}
              <div className="flex flex-col gap-3 border p-4" style={cardStyle}>
                <div className="text-xs font-semibold" style={{ color: palette.cardForeground }}>
                  Input & Surface
                </div>
                <div className="flex flex-col gap-1.5">
                  <span className="text-[11px] font-medium" style={{ color: palette.mutedForeground }}>
                    Email address
                  </span>
                  <div
                    className="border px-3 py-2 text-xs"
                    style={{
                      backgroundColor: palette.background,
                      borderColor: palette.border,
                      color: palette.foreground,
                      borderRadius: buttonRadius,
                    }}
                  >
                    alex@studio.co
                  </div>
                </div>
                <div
                  className="flex items-center gap-2 px-3 py-2 text-[11px]"
                  style={{
                    backgroundColor: palette.muted,
                    color: palette.mutedForeground,
                    borderRadius: buttonRadius,
                  }}
                >
                  <CheckCircle2 className="size-3.5 shrink-0" style={{ color: palette.primary }} />
                  <span>Muted container with semantic text</span>
                </div>
              </div>

              {/* Status & Feedback Card */}
              <div className="flex flex-col justify-between gap-3 border p-4" style={cardStyle}>
                <div className="flex flex-col gap-1">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold" style={{ color: palette.cardForeground }}>
                      Order #1042
                    </span>
                    <span className="text-sm font-bold tabular-nums" style={{ color: palette.primary }}>
                      $249.00
                    </span>
                  </div>
                  <span className="text-[11px]" style={{ color: palette.mutedForeground }}>
                    Studio Reference Monitor × 1
                  </span>
                </div>
                <div
                  className="flex items-center gap-2 border px-3 py-2 text-[11px]"
                  style={{
                    backgroundColor: palette.destructive,
                    color: palette.destructiveForeground,
                    borderColor: palette.destructive,
                    borderRadius: buttonRadius,
                  }}
                >
                  <AlertCircle className="size-3.5 shrink-0" />
                  <span>Destructive alert specimen</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
