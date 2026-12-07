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

  const content = (
    <div
      data-overlay-backdrop={element.id}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[1px]"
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
      {portalTarget ? createPortal(content, portalTarget) : null}
    </>
  );
}
