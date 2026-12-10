/**
 * Per-project Tailwind CSS, compiled from the classes the project's elements
 * actually use.
 *
 * The app's own stylesheet only contains classes Tailwind found in the app's
 * source at build time. Element classes live in the database (written by the
 * style panel, templates, the AI and the CLI), so any class the source does not
 * happen to contain would render unstyled. This compiles exactly the classes the
 * project uses, so every Tailwind class works in the canvas and the preview.
 */
import { compile } from "tailwindcss";

export interface TailwindSources {
  /** Contents of `tailwindcss/theme.css`. */
  theme: string;
  /** Contents of `tailwindcss/utilities.css`. */
  utilities: string;
  /** Optional contents of `tailwindcss/preflight.css` for isolated iframes. */
  preflight?: string;
}

/** The minimal shape of an editor element this module reads. */
export interface ClassNode {
  tailwindStyles?: string;
  settings?: { codeProps?: unknown; conditions?: { styleWhen?: unknown } } | null;
  elements?: unknown;
  children?: unknown;
}

function buildEntry(hasPreflight: boolean): string {
  return `
@layer theme, base, components, utilities;
@import "tailwindcss/theme.css" layer(theme);
${hasPreflight ? '@import "tailwindcss/preflight.css" layer(base);' : ""}
@import "tailwindcss/utilities.css" layer(utilities);
@custom-variant dark (&:is(.dark *));
@theme inline {
  --color-background: var(--background);
  --color-foreground: var(--foreground);
  --color-card: var(--card);
  --color-card-foreground: var(--card-foreground);
  --color-popover: var(--popover);
  --color-popover-foreground: var(--popover-foreground);
  --color-primary: var(--primary);
  --color-primary-foreground: var(--primary-foreground);
  --color-secondary: var(--secondary);
  --color-secondary-foreground: var(--secondary-foreground);
  --color-muted: var(--muted);
  --color-muted-foreground: var(--muted-foreground);
  --color-accent: var(--accent);
  --color-accent-foreground: var(--accent-foreground);
  --color-destructive: var(--destructive);
  --color-destructive-foreground: var(--destructive-foreground);
  --color-border: var(--border);
  --color-input: var(--input);
  --color-ring: var(--ring);
  --font-sans: var(--font-sans);
  --font-mono: var(--font-mono);
}
`;
}

const STRING_LITERAL_RE = /(["'`])((?:\\.|(?!\1)[^\\])*)\1/g;

/** Every distinct class used by the element tree, sorted. */
export function collectClasses(elements: unknown): string[] {
  const found = new Set<string>();
  const addTokens = (raw: string): void => {
    for (const cls of raw.split(/\s+/)) {
      if (cls) found.add(cls);
    }
  };
  const walk = (list: unknown): void => {
    if (!Array.isArray(list)) return;
    for (const node of list as ClassNode[]) {
      if (!node || typeof node !== "object") continue;
      if (typeof node.tailwindStyles === "string") {
        addTokens(node.tailwindStyles);
      }
      const codeProps = node.settings?.codeProps;
      if (Array.isArray(codeProps)) {
        for (const prop of codeProps) {
          if (typeof prop !== "string" || !prop.startsWith("className=")) continue;
          for (const match of prop.matchAll(STRING_LITERAL_RE)) {
            if (match[2]) addTokens(match[2]);
          }
        }
      }
      const styleWhen = node.settings?.conditions?.styleWhen;
      if (Array.isArray(styleWhen)) {
        for (const rule of styleWhen) {
          if (rule && typeof rule === "object" && "tailwindStyles" in rule && typeof rule.tailwindStyles === "string") {
            addTokens(rule.tailwindStyles);
          }
        }
      }
      walk(node.elements ?? node.children);
    }
  };
  walk(elements);
  return [...found].sort();
}

export type TailwindBuilder = (classes: readonly string[]) => string;

/**
 * Compile once, then build for any class list. Includes preflight when
 * `sources.preflight` is provided (e.g. for isolated editor iframes).
 */
export async function createTailwindBuilder(
  sources: TailwindSources,
): Promise<TailwindBuilder> {
  const hasPreflight = typeof sources.preflight === "string" && sources.preflight.length > 0;
  const compiler = await compile(buildEntry(hasPreflight), {
    loadStylesheet: async (id, base) => {
      if (id === "tailwindcss/theme.css") return { path: id, base, content: sources.theme };
      if (id === "tailwindcss/utilities.css") return { path: id, base, content: sources.utilities };
      if (id === "tailwindcss/preflight.css" && hasPreflight) {
        return { path: id, base, content: sources.preflight! };
      }
      throw new Error(`Unsupported stylesheet import: ${id}`);
    },
  });
  return (classes) => compiler.build([...classes]);
}
