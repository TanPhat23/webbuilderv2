import React, { useCallback, useState } from "react";
import { createPortal } from "react-dom";
import type { DrawerElement, DrawerSide } from "../../types/elements";
import type { ViewProps } from "../view-props";
import { runtimeCn } from "../../preview/runtimeCn";
import {
  readOverlayRuntimeProps,
  useOverlayEffects,
  useOverlayPortalTarget,
} from "./overlayRuntime";

const SIDE_CONTAINER_STYLE: Readonly<Record<DrawerSide, React.CSSProperties>> = {
  left: { justifyContent: "flex-start", alignItems: "stretch" },
  right: { justifyContent: "flex-end", alignItems: "stretch" },
  bottom: { alignItems: "flex-end", justifyContent: "stretch" },
  top: { alignItems: "flex-start", justifyContent: "stretch" },
};

const SIDE_PANEL_STYLE: Readonly<Record<DrawerSide, React.CSSProperties>> = {
  left: { height: "100%", width: "100%", maxWidth: "24rem" },
  right: { height: "100%", width: "100%", maxWidth: "24rem" },
  bottom: { width: "100%", maxHeight: "85vh", borderTopLeftRadius: 16, borderTopRightRadius: 16 },
  top: { width: "100%", maxHeight: "85vh", borderBottomLeftRadius: 16, borderBottomRightRadius: 16 },
};

export default function DrawerView({
  element,
  rootProps,
  children,
  mode,
}: ViewProps<DrawerElement>): React.JSX.Element | null {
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
  const side: DrawerSide = element.settings?.side ?? "right";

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
    "bg-card text-card-foreground shadow-2xl p-6 relative overflow-y-auto",
    typeof domProps.className === "string" ? domProps.className : undefined,
  );

  const overlay = (
    <div
      data-overlay-backdrop={element.id}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 9999,
        display: "flex",
        backgroundColor: "rgba(0, 0, 0, 0.45)",
        backdropFilter: "blur(2px)",
        ...SIDE_CONTAINER_STYLE[side],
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
        aria-label={element.settings?.title ?? element.name ?? "Drawer"}
        className={panelClassName}
        style={{
          position: "relative",
          overflowY: "auto",
          backgroundColor: "var(--card, #ffffff)",
          color: "var(--card-foreground, #0f172a)",
          boxShadow: "0 20px 50px rgba(0, 0, 0, 0.28)",
          padding: 24,
          ...SIDE_PANEL_STYLE[side],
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
            Empty Drawer — drag elements here to design it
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
