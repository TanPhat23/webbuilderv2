import React, { useCallback, useEffect, useLayoutEffect, useState } from "react";
import { createPortal } from "react-dom";
import type {
  PopoverAlign,
  PopoverElement,
  PopoverSide,
} from "../../types/elements";
import type { ViewProps } from "../view-props";
import { runtimeCn } from "../../preview/runtimeCn";
import {
  readOverlayRuntimeProps,
  useOverlayEffects,
  useOverlayPortalTarget,
} from "./overlayRuntime";

interface AnchorPos {
  readonly top: number;
  readonly left: number;
}

function computeAnchorPos(
  rect: DOMRect,
  side: PopoverSide,
  align: PopoverAlign,
  viewportW: number,
): AnchorPos {
  const gap = 8;
  let top = rect.bottom + gap;
  let left = rect.left;

  if (side === "top") {
    top = Math.max(8, rect.top - gap);
  } else if (side === "left") {
    top = rect.top;
    left = Math.max(8, rect.left - gap);
  } else if (side === "right") {
    top = rect.top;
    left = rect.right + gap;
  }

  if (side === "bottom" || side === "top") {
    if (align === "center") left = rect.left + rect.width / 2;
    else if (align === "end") left = rect.right;
  }

  return {
    top: Math.max(8, top),
    left: Math.min(Math.max(8, left), Math.max(8, viewportW - 24)),
  };
}

export default function PopoverView({
  element,
  rootProps,
  children,
  mode,
}: ViewProps<PopoverElement>): React.JSX.Element | null {
  const { overlayProps, domProps } = readOverlayRuntimeProps(rootProps);
  const initialOpen = Boolean(
    element.settings?.open ?? element.settings?.defaultOpen ?? false,
  );
  const [uncontrolledOpen, setUncontrolledOpen] = useState(initialOpen);
  const { setHostNode, targetDoc, portalTarget } = useOverlayPortalTarget();
  const [anchorPos, setAnchorPos] = useState<AnchorPos | null>(null);

  const isControlled = overlayProps.open !== undefined;
  const isOpen = isControlled ? overlayProps.open : uncontrolledOpen;
  const closeOnOutsideClick = element.settings?.closeOnOutsideClick !== false;
  const closeOnEscape = element.settings?.closeOnEscape !== false;
  const side: PopoverSide = element.settings?.side ?? "bottom";
  const align: PopoverAlign = element.settings?.align ?? "start";
  const anchorId = element.settings?.anchorId;

  const handleClose = useCallback((): void => {
    if (!isControlled) {
      setUncontrolledOpen(false);
    }
    overlayProps.onOpenChange?.(false);
    overlayProps.onClose?.();
  }, [isControlled, overlayProps]);

  useOverlayEffects({
    active: mode === "preview" && Boolean(isOpen),
    lockScroll: false,
    closeOnEscape,
    targetDoc,
    onClose: handleClose,
  });

  useLayoutEffect(() => {
    if (!isOpen || !targetDoc || !anchorId) {
      setAnchorPos(null);
      return;
    }
    const anchorEl = targetDoc.querySelector<HTMLElement>(
      `[data-element-id="${anchorId}"]`,
    );
    if (!anchorEl) {
      setAnchorPos(null);
      return;
    }
    const update = (): void => {
      const rect = anchorEl.getBoundingClientRect();
      const vw = targetDoc.defaultView?.innerWidth ?? 1280;
      setAnchorPos(computeAnchorPos(rect, side, align, vw));
    };
    update();
    const win = targetDoc.defaultView;
    win?.addEventListener("scroll", update, true);
    win?.addEventListener("resize", update);
    return () => {
      win?.removeEventListener("scroll", update, true);
      win?.removeEventListener("resize", update);
    };
  }, [isOpen, targetDoc, anchorId, side, align]);

  const anchored = anchorPos !== null;

  // An anchored popover is non-modal: its backdrop lets clicks through, so
  // dismiss on a click that lands outside both the panel and the anchor.
  // Bubble phase, so a trigger's own toggle handler has already run.
  useEffect(() => {
    if (mode !== "preview" || !isOpen || !anchored || !closeOnOutsideClick) return;
    if (!targetDoc || !anchorId) return;
    const onClick = (event: MouseEvent): void => {
      const target = event.target as Node | null;
      const el = target?.nodeType === 1 ? (target as Element) : target?.parentElement;
      if (el?.closest(`[data-overlay-panel="${element.id}"]`)) return;
      if (el?.closest(`[data-element-id="${anchorId}"]`)) return;
      handleClose();
    };
    targetDoc.addEventListener("click", onClick);
    return () => targetDoc.removeEventListener("click", onClick);
  }, [mode, isOpen, anchored, closeOnOutsideClick, targetDoc, anchorId, element.id, handleClose]);

  if (!isOpen) {
    return null;
  }

  const panelClassName = runtimeCn(
    "bg-card text-card-foreground rounded-xl border border-border shadow-xl p-3 min-w-[200px] max-w-sm",
    typeof domProps.className === "string" ? domProps.className : undefined,
  );

  const positionedStyle: React.CSSProperties | undefined = anchorPos
    ? {
        position: "fixed",
        top: anchorPos.top,
        left: anchorPos.left,
        zIndex: 50,
        pointerEvents: "auto",
        transform:
          (side === "bottom" || side === "top") && align === "center"
            ? "translateX(-50%)"
            : (side === "bottom" || side === "top") && align === "end"
              ? "translateX(-100%)"
              : undefined,
      }
    : undefined;

  const classStr = typeof domProps.className === "string" ? domProps.className : "";
  const hasWidthClass = /\b(?:w-|max-w-)/.test(classStr);
  const hasPaddingClass = /\b(?:p-|px-|py-)/.test(classStr);

  const overlay = (
    <div
      data-overlay-backdrop={element.id}
      style={
        anchorPos
          ? {
              position: "fixed",
              inset: 0,
              zIndex: 9999,
              backgroundColor: "transparent",
              pointerEvents: "none",
            }
          : {
              position: "fixed",
              inset: 0,
              zIndex: 9999,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: "rgba(0, 0, 0, 0.25)",
              padding: 16,
            }
      }
      onClick={
        !anchored && (mode === "edit" || closeOnOutsideClick)
          ? (event) => {
              if (event.target === event.currentTarget) {
                handleClose();
              }
            }
          : undefined
      }
    >
      <div
        {...(domProps as React.HTMLAttributes<HTMLDivElement>)}
        data-overlay-panel={element.id}
        role="dialog"
        aria-label={element.settings?.title ?? element.name ?? "Popover"}
        className={panelClassName}
        style={{
          minWidth: 220,
          ...(hasWidthClass ? {} : { maxWidth: "24rem" }),
          borderRadius: 12,
          backgroundColor: "var(--card, #ffffff)",
          color: "var(--card-foreground, #0f172a)",
          border: "1px solid var(--border, #e2e8f0)",
          boxShadow: "0 16px 40px rgba(0, 0, 0, 0.2)",
          ...(hasPaddingClass ? {} : { padding: 12 }),
          ...(domProps.style as React.CSSProperties | undefined),
          ...positionedStyle,
        }}
        onClick={(event) => {
          event.stopPropagation();
          if (typeof domProps.onClick === "function") {
            (domProps.onClick as React.MouseEventHandler<HTMLDivElement>)(event);
          }
        }}
      >
        {children ?? (mode === "edit" ? (
          <div style={{ padding: 16, textAlign: "center", fontSize: 12, opacity: 0.6 }}>
            Empty Popover — drag elements here
          </div>
        ) : null)}
      </div>
    </div>
  );

  return (
    <>
      <span ref={setHostNode} style={{ display: "none" }} aria-hidden="true" />
      {portalTarget ? createPortal(overlay, portalTarget) : null}
    </>
  );
}
