import React, { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import type { DialogElement } from "../../types/elements";
import type { ViewProps } from "../view-props";
import { runtimeCn } from "../../preview/runtimeCn";

interface DialogRuntimeProps {
  readonly open?: boolean;
  readonly onOpenChange?: (nextOpen: boolean) => void;
  readonly onClose?: () => void;
}

function readDialogRuntimeProps(
  rootProps: Readonly<Record<string, unknown>>,
): {
  readonly dialogProps: DialogRuntimeProps;
  readonly domProps: Record<string, unknown>;
} {
  const domProps: Record<string, unknown> = {};
  let open: boolean | undefined;
  let onOpenChange: ((nextOpen: boolean) => void) | undefined;
  let onClose: (() => void) | undefined;

  for (const [key, value] of Object.entries(rootProps)) {
    if (key === "open") {
      if (typeof value === "boolean") open = value;
      continue;
    }
    if (key === "onOpenChange") {
      if (typeof value === "function") {
        onOpenChange = value as (nextOpen: boolean) => void;
      }
      continue;
    }
    if (key === "onClose") {
      if (typeof value === "function") {
        onClose = value as () => void;
      }
      continue;
    }
    domProps[key] = value;
  }

  return {
    dialogProps: { open, onOpenChange, onClose },
    domProps,
  };
}

export default function DialogView({
  element,
  rootProps,
  children,
  mode,
}: ViewProps<DialogElement>): React.JSX.Element | null {
  const { dialogProps, domProps } = readDialogRuntimeProps(rootProps);
  const initialOpen = Boolean(
    element.settings?.open ?? element.settings?.defaultOpen ?? false,
  );
  const [uncontrolledOpen, setUncontrolledOpen] = useState(initialOpen);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const isControlled = dialogProps.open !== undefined;
  const isOpen = isControlled ? dialogProps.open : uncontrolledOpen;
  const closeOnOverlayClick = element.settings?.closeOnOverlayClick !== false;
  const closeOnEscape = element.settings?.closeOnEscape !== false;

  const handleClose = useCallback((): void => {
    if (!isControlled) {
      setUncontrolledOpen(false);
    }
    dialogProps.onOpenChange?.(false);
    dialogProps.onClose?.();
  }, [isControlled, dialogProps]);

  useEffect(() => {
    if (mode !== "preview" || !isOpen || typeof document === "undefined") {
      return;
    }
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const onKeyDown = (event: KeyboardEvent): void => {
      if (closeOnEscape && event.key === "Escape") {
        handleClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [mode, isOpen, closeOnEscape, handleClose]);

  const panelClassName = runtimeCn(
    "bg-card text-card-foreground rounded-xl border border-border shadow-xl w-full max-w-lg p-6 relative",
    typeof domProps.className === "string" ? domProps.className : undefined,
  );

  // In the visual editor canvas, render inline so designers can inspect and edit modal contents directly.
  if (mode === "edit") {
    return (
      <div
        {...(domProps as React.HTMLAttributes<HTMLDivElement>)}
        role="dialog"
        aria-label={element.settings?.title ?? element.name ?? "Dialog"}
        className={runtimeCn(
          "border border-dashed border-border/80 rounded-xl bg-card/95 p-4 shadow-sm",
          typeof domProps.className === "string" ? domProps.className : undefined,
        )}
      >
        {children}
      </div>
    );
  }

  if (!isOpen || !mounted || typeof document === "undefined") {
    return null;
  }

  const content = (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[1px]"
      onClick={closeOnOverlayClick ? handleClose : undefined}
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

  return createPortal(content, document.body);
}
