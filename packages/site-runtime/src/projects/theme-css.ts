/**
 * Compiles a project's `styles` design tokens into a sanitized `:root` CSS
 * block and base body variables so semantic Tailwind classes (`bg-primary`,
 * `text-foreground`, `bg-card`, `border-border`, etc.) and CSS variables
 * (`var(--primary)`, `var(--color-primary)`, etc.) resolve consistently across
 * the editor canvas iframe, preview, and published sites.
 */

export interface ProjectThemeColors {
  readonly primary: string;
  readonly primaryForeground: string;
  readonly secondary: string;
  readonly secondaryForeground: string;
  readonly accent: string;
  readonly accentForeground: string;
  readonly background: string;
  readonly foreground: string;
  readonly card: string;
  readonly cardForeground: string;
  readonly muted: string;
  readonly mutedForeground: string;
  readonly border: string;
  readonly destructive: string;
  readonly destructiveForeground: string;
}

export interface ResolvedProjectTheme {
  readonly colors: ProjectThemeColors;
  readonly fontFamily: string;
  readonly letterTracking: number;
  readonly borderRadius: number;
  readonly spacing: number;
  readonly shadowStyle: string;
}

export const DEFAULT_PROJECT_THEME_COLORS: ProjectThemeColors = {
  primary: "#3b82f6",
  primaryForeground: "#ffffff",
  secondary: "#e0e7ff",
  secondaryForeground: "#1e3a8a",
  accent: "#1e40af",
  accentForeground: "#ffffff",
  background: "#ffffff",
  foreground: "#0f172a",
  card: "#f8fafc",
  cardForeground: "#0f172a",
  muted: "#f1f5f9",
  mutedForeground: "#64748b",
  border: "#e2e8f0",
  destructive: "#ef4444",
  destructiveForeground: "#ffffff",
};

const COLOR_CSS_VARS: ReadonlyArray<
  readonly [keyof ProjectThemeColors, string]
> = [
  ["background", "--background"],
  ["foreground", "--foreground"],
  ["card", "--card"],
  ["cardForeground", "--card-foreground"],
  ["primary", "--primary"],
  ["primaryForeground", "--primary-foreground"],
  ["secondary", "--secondary"],
  ["secondaryForeground", "--secondary-foreground"],
  ["muted", "--muted"],
  ["mutedForeground", "--muted-foreground"],
  ["accent", "--accent"],
  ["accentForeground", "--accent-foreground"],
  ["destructive", "--destructive"],
  ["destructiveForeground", "--destructive-foreground"],
  ["border", "--border"],
];

const SHADOW_VAR_BLOCKS: Readonly<Record<string, readonly string[]>> = {
  sm: [
    "--shadow-sm: 0px 1px 2px 0px hsl(0 0% 0% / 0.05);",
    "--shadow: 0px 1px 3px 0px hsl(0 0% 0% / 0.1), 0px 1px 2px -1px hsl(0 0% 0% / 0.1);",
    "--shadow-md: 0px 2px 4px 0px hsl(0 0% 0% / 0.08), 0px 1px 2px -1px hsl(0 0% 0% / 0.08);",
    "--shadow-lg: 0px 4px 6px -1px hsl(0 0% 0% / 0.1), 0px 2px 4px -2px hsl(0 0% 0% / 0.1);",
    "--shadow-xl: 0px 10px 15px -3px hsl(0 0% 0% / 0.1), 0px 4px 6px -4px hsl(0 0% 0% / 0.1);",
    "--shadow-2xl: 0px 25px 50px -12px hsl(0 0% 0% / 0.25);",
  ],
  md: [
    "--shadow-sm: 0px 1px 2px 0px hsl(0 0% 0% / 0.05);",
    "--shadow: 0px 2px 4px 0px hsl(0 0% 0% / 0.1), 0px 1px 2px -1px hsl(0 0% 0% / 0.1);",
    "--shadow-md: 0px 4px 6px -1px hsl(0 0% 0% / 0.1), 0px 2px 4px -2px hsl(0 0% 0% / 0.1);",
    "--shadow-lg: 0px 6px 10px -1px hsl(0 0% 0% / 0.1), 0px 2px 4px -2px hsl(0 0% 0% / 0.1);",
    "--shadow-xl: 0px 10px 15px -3px hsl(0 0% 0% / 0.1), 0px 4px 6px -4px hsl(0 0% 0% / 0.1);",
    "--shadow-2xl: 0px 25px 50px -12px hsl(0 0% 0% / 0.25);",
  ],
  lg: [
    "--shadow-sm: 0px 1px 2px 0px hsl(0 0% 0% / 0.05);",
    "--shadow: 0px 4px 6px -1px hsl(0 0% 0% / 0.1), 0px 2px 4px -2px hsl(0 0% 0% / 0.1);",
    "--shadow-md: 0px 4px 6px -1px hsl(0 0% 0% / 0.1), 0px 2px 4px -2px hsl(0 0% 0% / 0.1);",
    "--shadow-lg: 0px 10px 15px -3px hsl(0 0% 0% / 0.12), 0px 4px 6px -4px hsl(0 0% 0% / 0.1);",
    "--shadow-xl: 0px 10px 15px -3px hsl(0 0% 0% / 0.14), 0px 4px 6px -4px hsl(0 0% 0% / 0.1);",
    "--shadow-2xl: 0px 25px 50px -12px hsl(0 0% 0% / 0.25);",
  ],
  xl: [
    "--shadow-sm: 0px 1px 2px 0px hsl(0 0% 0% / 0.05);",
    "--shadow: 0px 10px 15px -3px hsl(0 0% 0% / 0.12), 0px 4px 6px -4px hsl(0 0% 0% / 0.1);",
    "--shadow-md: 0px 10px 15px -3px hsl(0 0% 0% / 0.12), 0px 4px 6px -4px hsl(0 0% 0% / 0.1);",
    "--shadow-lg: 0px 14px 20px -3px hsl(0 0% 0% / 0.14), 0px 4px 6px -4px hsl(0 0% 0% / 0.1);",
    "--shadow-xl: 0px 18px 25px -5px hsl(0 0% 0% / 0.16), 0px 8px 10px -6px hsl(0 0% 0% / 0.1);",
    "--shadow-2xl: 0px 25px 50px -12px hsl(0 0% 0% / 0.25);",
  ],
  "2xl": [
    "--shadow-sm: 0px 1px 2px 0px hsl(0 0% 0% / 0.05);",
    "--shadow: 0px 25px 50px -12px hsl(0 0% 0% / 0.25);",
    "--shadow-md: 0px 12px 24px -6px hsl(0 0% 0% / 0.18);",
    "--shadow-lg: 0px 18px 32px -8px hsl(0 0% 0% / 0.2);",
    "--shadow-xl: 0px 22px 40px -10px hsl(0 0% 0% / 0.22);",
    "--shadow-2xl: 0px 25px 50px -12px hsl(0 0% 0% / 0.25);",
  ],
};

const SAFE_CSS_VALUE_PATTERN = /^[#a-zA-Z0-9(),.%_\s-]+$/;

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function sanitizeCssValue(value: unknown, fallback: string): string {
  if (typeof value !== "string") return fallback;
  const trimmed = value.trim();
  if (
    trimmed.length === 0 ||
    trimmed.length > 120 ||
    !SAFE_CSS_VALUE_PATTERN.test(trimmed)
  ) {
    return fallback;
  }
  return trimmed;
}

function readClampedNumber(
  value: unknown,
  fallback: number,
  min: number,
  max: number,
): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

/** Resolves and sanitizes a project's `styles` token map into complete defaults. */
export function resolveProjectTheme(theme: unknown): ResolvedProjectTheme {
  const record = isPlainRecord(theme) ? theme : {};
  const shadowCandidate = sanitizeCssValue(record.shadowStyle, "md");

  return {
    colors: {
      primary: sanitizeCssValue(record.primary, DEFAULT_PROJECT_THEME_COLORS.primary),
      primaryForeground: sanitizeCssValue(
        record.primaryForeground,
        DEFAULT_PROJECT_THEME_COLORS.primaryForeground,
      ),
      secondary: sanitizeCssValue(
        record.secondary,
        DEFAULT_PROJECT_THEME_COLORS.secondary,
      ),
      secondaryForeground: sanitizeCssValue(
        record.secondaryForeground,
        DEFAULT_PROJECT_THEME_COLORS.secondaryForeground,
      ),
      accent: sanitizeCssValue(record.accent, DEFAULT_PROJECT_THEME_COLORS.accent),
      accentForeground: sanitizeCssValue(
        record.accentForeground,
        DEFAULT_PROJECT_THEME_COLORS.accentForeground,
      ),
      background: sanitizeCssValue(
        record.background,
        DEFAULT_PROJECT_THEME_COLORS.background,
      ),
      foreground: sanitizeCssValue(
        record.foreground,
        DEFAULT_PROJECT_THEME_COLORS.foreground,
      ),
      card: sanitizeCssValue(record.card, DEFAULT_PROJECT_THEME_COLORS.card),
      cardForeground: sanitizeCssValue(
        record.cardForeground,
        DEFAULT_PROJECT_THEME_COLORS.cardForeground,
      ),
      muted: sanitizeCssValue(record.muted, DEFAULT_PROJECT_THEME_COLORS.muted),
      mutedForeground: sanitizeCssValue(
        record.mutedForeground,
        DEFAULT_PROJECT_THEME_COLORS.mutedForeground,
      ),
      border: sanitizeCssValue(record.border, DEFAULT_PROJECT_THEME_COLORS.border),
      destructive: sanitizeCssValue(
        record.destructive,
        DEFAULT_PROJECT_THEME_COLORS.destructive,
      ),
      destructiveForeground: sanitizeCssValue(
        record.destructiveForeground,
        DEFAULT_PROJECT_THEME_COLORS.destructiveForeground,
      ),
    },
    fontFamily: sanitizeCssValue(record.fontFamily, "Inter"),
    letterTracking: readClampedNumber(record.letterTracking, 0, -0.1, 0.25),
    borderRadius: readClampedNumber(record.borderRadius, 8, 0, 48),
    spacing: readClampedNumber(record.spacing, 4, 0, 32),
    shadowStyle: Object.hasOwn(SHADOW_VAR_BLOCKS, shadowCandidate)
      ? shadowCandidate
      : "md",
  };
}

/**
 * Generates sanitized `:root` CSS custom properties and base body styling from
 * `project.styles` so semantic utility classes and CSS variables work live.
 */
export function compileProjectThemeCss(theme: unknown): string {
  const resolved = resolveProjectTheme(theme);
  const shadowLines = SHADOW_VAR_BLOCKS[resolved.shadowStyle] ?? SHADOW_VAR_BLOCKS.md;

  const baseColorLines = COLOR_CSS_VARS.map(
    ([key, cssVar]) => `  ${cssVar}: ${resolved.colors[key]};`,
  );
  const derivedSurfaceLines = [
    "  --popover: var(--card);",
    "  --popover-foreground: var(--card-foreground);",
    "  --input: var(--border);",
    "  --ring: var(--primary);",
  ];
  const colorAliasLines = [
    ...COLOR_CSS_VARS.map(([, cssVar]) => `  --color-${cssVar.slice(2)}: var(${cssVar});`),
    "  --color-popover: var(--popover);",
    "  --color-popover-foreground: var(--popover-foreground);",
    "  --color-input: var(--input);",
    "  --color-ring: var(--ring);",
  ];

  const typographyAndLayoutLines = [
    `  --font-sans: "${resolved.fontFamily}", ui-sans-serif, system-ui, sans-serif;`,
    '  --font-mono: "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace;',
    `  --tracking-normal: ${resolved.letterTracking}em;`,
    `  --radius: ${resolved.borderRadius}px;`,
    "  --radius-sm: max(0px, calc(var(--radius) - 4px));",
    "  --radius-md: max(0px, calc(var(--radius) - 2px));",
    "  --radius-lg: var(--radius);",
    "  --radius-xl: calc(var(--radius) + 4px);",
    ...shadowLines.map((line) => `  ${line}`),
  ];

  return [
    ":root {",
    ...baseColorLines,
    ...derivedSurfaceLines,
    ...colorAliasLines,
    ...typographyAndLayoutLines,
    "}",
    "body {",
    "  background-color: var(--background);",
    "  color: var(--foreground);",
    "  font-family: var(--font-sans);",
    "  letter-spacing: var(--tracking-normal);",
    "}",
  ].join("\n");
}
