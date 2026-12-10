import React, { useCallback, useState } from "react";
import { createPortal } from "react-dom";
import type { DialogElement } from "../../types/elements";
import type { ViewProps } from "../view-props";
import { runtimeCn } from "../../preview/runtimeCn";
import {
  readOverlayRuntimeProps,
  useOverlayEffects,
  useOverlayPortalTarget,
} from "./overlayRuntime";

export default function DialogView({
  element,
  rootProps,
  children,
  mode,
}: ViewProps<DialogElement>): React.JSX.Element | null {
  const { overlayProps, domProps } = readOverlayRuntimeProps(rootProps);
  const initialOpen = Boolean(
    element.settings?.open ?? element.settings?.defaultOpen ?? false,
  );
  const [uncontrolledOpen, setUncontrolledOpen] = useState(initialOpen);
  const { setHostNode, targetDoc, portalTarget } = useOverlayPortalTarget();

  const isControlled = overlayProps.open !== undefined;
  const isOpen = isControlled ? overlayProps.open : uncontrolledOpen;
  const closeOnOverlayClick = element.settings?.closeOnOverlayClick !== false;
  const closeOnEscape = element.settings?.closeOnEscape !== false;

  const handleClose = useCallback((): void => {
    if (!isControlled) {
      setUncontrolledOpen(false);
    }
    overlayProps.onOpenChange?.(false);
    overlayProps.onClose?.();
  }, [isControlled, overlayProps]);

  useOverlayEffects({
    active: mode === "preview" && Boolean(isOpen),
    lockScroll: true,
    closeOnEscape,
    targetDoc,
    onClose: handleClose,
  });

  if (!isOpen) {
    return null;
  }

  const panelClassName = runtimeCn(
    "bg-card text-card-foreground rounded-xl border border-border shadow-xl w-full max-w-lg p-6 relative",
    typeof domProps.className === "string" ? domProps.className : undefined,
  );

  const classStr = typeof domProps.className === "string" ? domProps.className : "";
  const hasWidthClass = /\b(?:w-|max-w-)/.test(classStr);

  const content = (
    <div
      data-overlay-backdrop={element.id}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 9999,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: "rgba(0, 0, 0, 0.5)",
        padding: 16,
        backdropFilter: "blur(2px)",
      }}
      onClick={
        mode === "edit" || closeOnOverlayClick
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
        role="dialog"
        aria-modal="true"
        aria-label={element.settings?.title ?? element.name ?? "Dialog"}
        className={panelClassName}
        style={{
          position: "relative",
          ...(hasWidthClass ? {} : { width: "100%", maxWidth: "32rem" }),
          maxHeight: "90vh",
          overflowY: "auto",
          borderRadius: 12,
          backgroundColor: "var(--card, #ffffff)",
          color: "var(--card-foreground, #0f172a)",
          boxShadow: "0 20px 50px rgba(0, 0, 0, 0.25)",
          ...(domProps.style as React.CSSProperties | undefined),
        }}
        onClick={(event) => {
          event.stopPropagation();
          if (typeof domProps.onClick === "function") {
            (domProps.onClick as React.MouseEventHandler<HTMLDivElement>)(event);
          }
        }}
      >
        {children ?? (mode === "edit" ? (
          <div style={{ padding: 24, textAlign: "center", fontSize: 13, opacity: 0.6 }}>
            Empty Dialog — drag elements here to design it
          </div>
        ) : null)}
      </div>
    </div>
  );

  return (
    <>
      <span ref={setHostNode} style={{ display: "none" }} aria-hidden="true" />
      {portalTarget ? createPortal(content, portalTarget) : null}
    </>
  );
}
