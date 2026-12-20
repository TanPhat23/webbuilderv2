
import { useCallback, useRef, type PointerEvent as ReactPointerEvent, type ReactElement } from "react";
import EditorCodePanel from "@/features/editor/components/editor/EditorCodePanel";
import { useEditorChromeStore } from "@/features/editor/store/editor-chrome-store";

const MIN_CODE_OVERLAY_WIDTH = 360;
const MIN_CANVAS_PEEK_WIDTH = 240;

export interface FloatingCodeOverlayProps {
  /** Optional handler to close the code overlay and return to visual editing. */
  readonly onCloseCode?: () => void;
  /** Optional className to forward to the floating card container. */
  readonly className?: string;
}

/**
 * Floating, resizable code overlay card placed on top of the full-bleed
 * canvas stage so opening, closing, or resizing Code never shrinks or
 * reflows the site iframe.
 */
export function FloatingCodeOverlay({
  onCloseCode,
  className = "",
}: FloatingCodeOverlayProps): ReactElement {
  const codeOverlayWidth = useEditorChromeStore((s) => s.codeOverlayWidth);
  const setCodeOverlayWidth = useEditorChromeStore((s) => s.setCodeOverlayWidth);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{ startX: number; startWidth: number; maxWidth: number } | null>(null);

  const handlePointerDown = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>): void => {
      event.preventDefault();
      event.stopPropagation();
      const parentWidth = cardRef.current?.parentElement?.clientWidth ?? 1200;
      const maxWidth = Math.max(MIN_CODE_OVERLAY_WIDTH, parentWidth - MIN_CANVAS_PEEK_WIDTH);
      dragRef.current = {
        startX: event.clientX,
        startWidth: codeOverlayWidth,
        maxWidth,
      };
      event.currentTarget.setPointerCapture(event.pointerId);
    },
    [codeOverlayWidth],
  );

  const handlePointerMove = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>): void => {
      const drag = dragRef.current;
      if (!drag) return;
      const nextWidth = Math.round(
        Math.min(drag.maxWidth, Math.max(MIN_CODE_OVERLAY_WIDTH, drag.startWidth + (event.clientX - drag.startX))),
      );
      setCodeOverlayWidth(nextWidth);
    },
    [setCodeOverlayWidth],
  );

  const handlePointerUp = useCallback((event: ReactPointerEvent<HTMLDivElement>): void => {
    if (!dragRef.current) return;
    dragRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  }, []);

  return (
    <div
      ref={cardRef}
      style={{ width: codeOverlayWidth }}
      className={`absolute left-3 top-3 bottom-3 z-[1100] flex max-w-[calc(100%-24px)] overflow-hidden rounded-xl border border-zinc-700/80 bg-zinc-950/95 shadow-2xl backdrop-blur-sm ${className}`.trim()}
      onPointerDown={(event) => event.stopPropagation()}
    >
      <div className="min-w-0 flex-1 overflow-hidden">
        <EditorCodePanel onClose={onCloseCode} />
      </div>
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize code panel"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className="w-1.5 shrink-0 cursor-col-resize touch-none bg-transparent transition-colors hover:bg-primary/60 active:bg-primary"
      />
    </div>
  );
}

export type CodeSplitProps = FloatingCodeOverlayProps & {
  /** Preview element kept full-bleed underneath the floating code overlay. */
  readonly canvas: ReactElement;
};

export default function CodeSplit({
  canvas,
  onCloseCode,
  className = "",
}: CodeSplitProps): ReactElement {
  return (
    <div className={`relative h-full w-full overflow-hidden ${className}`.trim()}>
      <div className="h-full w-full">{canvas}</div>
      <FloatingCodeOverlay onCloseCode={onCloseCode} />
    </div>
  );
}
