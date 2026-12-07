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

const SIDE_CONTAINER_CLASS: Readonly<Record<DrawerSide, string>> = {
  left: "justify-start items-stretch",
  right: "justify-end items-stretch",
  bottom: "items-end justify-stretch",
  top: "items-start justify-stretch",
};

const SIDE_PANEL_CLASS: Readonly<Record<DrawerSide, string>> = {
  left: "h-full w-full max-w-sm border-r border-border",
  right: "h-full w-full max-w-sm border-l border-border",
  bottom: "w-full max-h-[85vh] rounded-t-2xl border-t border-border",
  top: "w-full max-h-[85vh] rounded-b-2xl border-b border-border",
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
    SIDE_PANEL_CLASS[side],
    typeof domProps.className === "string" ? domProps.className : undefined,
  );

  const overlay = (
    <div
      data-overlay-backdrop={element.id}
      className={runtimeCn(
        "fixed inset-0 z-50 flex bg-black/45 backdrop-blur-[1px]",
        SIDE_CONTAINER_CLASS[side],
      )}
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
        onClick={(event) => {
          event.stopPropagation();
          if (typeof domProps.onClick === "function") {
            (domProps.onClick as React.MouseEventHandler<HTMLDivElement>)(event);
          }
        }}
      >
        {children}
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
