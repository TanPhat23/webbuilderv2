import type { EmblaOptionsType } from "embla-carousel";
import type { CarouselSettings } from "../../types/elements";

const EMBLA_KEYS = [
  "active", "align", "axis", "containScroll", "direction", "dragFree", "dragThreshold",
  "duration", "inViewThreshold", "loop", "skipSnaps", "startIndex",
  "watchDrag", "watchResize", "watchSlides",
] as const satisfies readonly (keyof EmblaOptionsType)[];

const MAX_SLIDES = 12;
const DEFAULT_AUTOPLAY_MS = 3000;
const MIN_AUTOPLAY_MS = 1000;
const MAX_AUTOPLAY_MS = 60_000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** A whole number of slides from 1 to 12, or undefined for anything else. */
export function slideCount(value: unknown): number | undefined {
  const n = typeof value === "string" ? Number(value) : value;
  if (typeof n !== "number" || !Number.isFinite(n)) return undefined;
  return Math.min(MAX_SLIDES, Math.max(1, Math.round(n)));
}

export function autoplayDelay(value: unknown): number {
  const n = typeof value === "string" ? Number(value) : value;
  if (typeof n !== "number" || !Number.isFinite(n) || n <= 0) return DEFAULT_AUTOPLAY_MS;
  return Math.min(MAX_AUTOPLAY_MS, Math.max(MIN_AUTOPLAY_MS, n));
}

export interface CarouselBreakpoint {
  readonly query: string;
  readonly settings: Readonly<Record<string, unknown>>;
}

/** A bare width such as "640" means "(min-width: 640px)"; anything else is kept as a media query. */
function toMediaQuery(key: string): string | undefined {
  const trimmed = key.trim();
  if (/^\d+(?:\.\d+)?(?:px)?$/.test(trimmed)) return `(min-width: ${parseFloat(trimmed)}px)`;
  if (!trimmed.startsWith("(") || /[{};<>]/.test(trimmed)) return undefined;
  return trimmed;
}

function widthOf(query: string, kind: "min" | "max"): number | undefined {
  const match = new RegExp(`^\\(${kind}-width:\\s*(\\d+(?:\\.\\d+)?)px\\)$`).exec(query);
  return match ? Number(match[1]) : undefined;
}

/**
 * Breakpoints in the order they should apply, the most specific last, so a
 * later one wins where several match: min-widths from small to large, then
 * max-widths from large to small.
 */
export function carouselBreakpoints(raw: unknown): CarouselBreakpoint[] {
  if (!isRecord(raw)) return [];
  const entries: CarouselBreakpoint[] = [];
  for (const [key, value] of Object.entries(raw)) {
    const query = toMediaQuery(key);
    if (query && isRecord(value)) entries.push({ query, settings: value });
  }
  const rank = (bp: CarouselBreakpoint): [number, number] => {
    const min = widthOf(bp.query, "min");
    if (min !== undefined) return [0, min];
    const max = widthOf(bp.query, "max");
    if (max !== undefined) return [2, -max];
    return [1, 0];
  };
  return entries
    .map((bp, index) => ({ bp, index, rank: rank(bp) }))
    .sort((a, b) => a.rank[0] - b.rank[0] || a.rank[1] - b.rank[1] || a.index - b.index)
    .map(({ bp }) => bp);
}

function pickEmbla(source: Readonly<Record<string, unknown>>): Partial<EmblaOptionsType> {
  const options: Record<string, unknown> = {};
  for (const key of EMBLA_KEYS) {
    if (source[key] !== undefined) options[key] = source[key];
  }
  const step = source.slidesToScroll === "auto" ? "auto" : slideCount(source.slidesToScroll);
  if (step !== undefined) options.slidesToScroll = step;
  return options as Partial<EmblaOptionsType>;
}

/** Embla options from the element's settings, dropping the keys only the view reads. */
export function emblaOptions(settings: CarouselSettings | null | undefined): EmblaOptionsType {
  const source = (settings ?? {}) as Record<string, unknown>;
  const breakpoints: Record<string, Partial<EmblaOptionsType>> = {};
  for (const bp of carouselBreakpoints(source.breakpoints)) {
    const options = pickEmbla(bp.settings);
    if (Object.keys(options).length > 0) breakpoints[bp.query] = options;
  }
  return {
    align: "start",
    loop: true,
    ...pickEmbla(source),
    ...(Object.keys(breakpoints).length > 0 ? { breakpoints } : {}),
  };
}

export const SLIDES_VAR = "--wb-carousel-slides";

/** Media rules that change how many slides one view shows, scoped to one carousel; empty when none do. */
export function carouselSlidesCss(scopeId: string, settings: CarouselSettings | null | undefined): string {
  // The id is quoted, and a "<" escaped, so it can't end the <style> element.
  const selector = `[data-wb-carousel=${JSON.stringify(scopeId).replace(/</g, "\\3c ")}]`;
  const rules: string[] = [];
  for (const bp of carouselBreakpoints(settings?.breakpoints)) {
    const count = slideCount(bp.settings.slidesToShow);
    if (count !== undefined) rules.push(`@media ${bp.query}{${selector}{${SLIDES_VAR}:${count}}}`);
  }
  return rules.join("");
}

export interface AutoplayTarget {
  canScrollNext(): boolean;
  scrollNext(): void;
  scrollTo(index: number): void;
}

/**
 * Advances the carousel every `delay` ms, wrapping to the first slide at the end,
 * and skips a tick while `paused()` holds. Returns a stop function.
 */
export function startAutoplay(
  target: AutoplayTarget,
  delay: number,
  paused: () => boolean,
  timers: Pick<typeof globalThis, "setInterval" | "clearInterval"> = globalThis,
): () => void {
  const id = timers.setInterval(() => {
    if (paused()) return;
    if (target.canScrollNext()) target.scrollNext();
    else target.scrollTo(0);
  }, delay);
  return () => timers.clearInterval(id);
}
