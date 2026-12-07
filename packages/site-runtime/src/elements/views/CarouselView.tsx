import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import useEmblaCarousel, { type UseEmblaCarouselType } from "embla-carousel-react";
import { ArrowLeft, ArrowRight } from "lucide-react";
import type { CarouselElement } from "../../types/elements";
import { cn } from "../../lib/utils";
import type { ViewProps } from "../view-props";
import {
  SLIDES_VAR,
  autoplayDelay,
  carouselSlidesCss,
  emblaOptions,
  slideCount,
  startAutoplay,
} from "./carouselSettings";

type CarouselApi = UseEmblaCarouselType[1];

function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
}

/** A slide index from code, or undefined when the carousel is not controlled. */
function readIndex(value: unknown): number | undefined {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 ? value : undefined;
}

export default function CarouselView({
  element,
  rootProps: allRootProps,
  children,
  mode,
}: ViewProps<CarouselElement>): React.JSX.Element {
  // index and onIndexChange come from page code (index={i} onIndexChange={setI}); they are not DOM attributes.
  const { index: rawIndex, onIndexChange: rawOnIndexChange, ...rootProps } = allRootProps;
  const controlledIndex = readIndex(rawIndex);
  const onIndexChange = useRef<((index: number) => void) | undefined>(undefined);
  onIndexChange.current = typeof rawOnIndexChange === "function" ? (rawOnIndexChange as (index: number) => void) : undefined;
  const settings = element.settings ?? {};
  const options = useMemo(() => emblaOptions(element.settings), [element.settings]);
  const [carouselRef, api] = useEmblaCarousel(options);
  const slidesCss = useMemo(() => carouselSlidesCss(element.id, element.settings), [element.id, element.settings]);
  // The base count is the var() fallback, not an inline value on the root, so the breakpoint rules can override it.
  const slidesToShow = slideCount(settings.slidesToShow) ?? 1;
  const slideStyle = useMemo<React.CSSProperties>(
    () => ({ flex: `0 0 calc(100% / var(${SLIDES_VAR}, ${slidesToShow}))` }),
    [slidesToShow],
  );
  const interacting = useRef(false);
  const [canScrollPrev, setCanScrollPrev] = useState(false);
  const [canScrollNext, setCanScrollNext] = useState(false);

  const onSelect = useCallback((embla: CarouselApi): void => {
    if (!embla) return;
    setCanScrollPrev(embla.canScrollPrev());
    setCanScrollNext(embla.canScrollNext());
  }, []);

  useEffect(() => {
    if (!api) return;
    onSelect(api);
    api.on("reInit", onSelect);
    api.on("select", onSelect);
    return () => {
      api.off("reInit", onSelect);
      api.off("select", onSelect);
    };
  }, [api, onSelect]);

  // Follow the code's index, and tell the code when the visitor moves the carousel.
  const synced = useRef(false);
  useEffect(() => {
    if (!api || controlledIndex === undefined) return;
    const jump = !synced.current;
    synced.current = true;
    if (api.selectedScrollSnap() !== controlledIndex) api.scrollTo(controlledIndex, jump);
  }, [api, controlledIndex]);
  useEffect(() => {
    if (!api) return;
    const report = (): void => onIndexChange.current?.(api.selectedScrollSnap());
    api.on("select", report);
    return () => {
      api.off("select", report);
    };
  }, [api]);

  // Autoplay runs on the live site only, waits while the visitor hovers or focuses it, and respects reduced motion.
  const autoplay = mode === "preview" && settings.autoplay === true;
  const delay = autoplayDelay(settings.autoplaySpeed);
  useEffect(() => {
    if (!api || !autoplay || prefersReducedMotion()) return;
    return startAutoplay(api, delay, () => interacting.current || document.hidden);
  }, [api, autoplay, delay]);
  const pause = useCallback(() => { interacting.current = true; }, []);
  const resume = useCallback(() => { interacting.current = false; }, []);

  const scrollPrev = useCallback((): void => {
    api?.scrollPrev();
  }, [api]);

  const scrollNext = useCallback((): void => {
    api?.scrollNext();
  }, [api]);

  const handleKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLDivElement>): void => {
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        scrollPrev();
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        scrollNext();
      }
    },
    [scrollPrev, scrollNext],
  );

  if (!element.elements) {
    const { className: _className, style: _style, ...props } = rootProps;
    return <div {...props}>No carousel content available.</div>;
  }

  return (
    <div {...rootProps} data-wb-carousel={element.id}>
      {slidesCss ? <style>{slidesCss}</style> : null}
      <div
        onKeyDownCapture={handleKeyDown}
        onPointerEnter={autoplay ? pause : undefined}
        onPointerLeave={autoplay ? resume : undefined}
        onFocusCapture={autoplay ? pause : undefined}
        onBlurCapture={autoplay ? resume : undefined}
        className="relative"
        role="region"
        aria-roledescription="carousel"
        data-slot="carousel"
      >
        <div
          ref={carouselRef}
          className="overflow-hidden"
          data-slot="carousel-content"
        >
          <div className="-ml-4 flex">
            {React.Children.map(children, (child) => (
              <div
                role="group"
                aria-roledescription="slide"
                data-slot="carousel-item"
                className="min-w-0 pl-4"
                style={slideStyle}
              >
                {child}
              </div>
            ))}
          </div>
        </div>
        {(settings.withNavigation ?? true) && (
          <>
            <button
              type="button"
              data-slot="carousel-previous"
              disabled={!canScrollPrev}
              onClick={scrollPrev}
              className={cn(
                "absolute top-1/2 -left-12 inline-flex size-8 -translate-y-1/2 items-center justify-center rounded-full border border-zinc-200 bg-white text-zinc-900 shadow-xs transition-colors hover:bg-zinc-100 disabled:pointer-events-none disabled:opacity-50",
              )}
            >
              <ArrowLeft className="size-4" />
              <span className="sr-only">Previous slide</span>
            </button>
            <button
              type="button"
              data-slot="carousel-next"
              disabled={!canScrollNext}
              onClick={scrollNext}
              className={cn(
                "absolute top-1/2 -right-12 inline-flex size-8 -translate-y-1/2 items-center justify-center rounded-full border border-zinc-200 bg-white text-zinc-900 shadow-xs transition-colors hover:bg-zinc-100 disabled:pointer-events-none disabled:opacity-50",
              )}
            >
              <ArrowRight className="size-4" />
              <span className="sr-only">Next slide</span>
            </button>
          </>
        )}
      </div>
    </div>
  );
}
