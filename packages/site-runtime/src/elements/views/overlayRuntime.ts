import { useEffect, useState } from "react";

export interface OverlayRuntimeProps {
  readonly open?: boolean;
  readonly onOpenChange?: (nextOpen: boolean) => void;
  readonly onClose?: () => void;
}

export function readOverlayRuntimeProps(
  rootProps: Readonly<Record<string, unknown>>,
): {
  readonly overlayProps: OverlayRuntimeProps;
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
    overlayProps: { open, onOpenChange, onClose },
    domProps,
  };
}

export function useOverlayPortalTarget(): {
  readonly setHostNode: (node: HTMLSpanElement | null) => void;
  readonly targetDoc: Document | null;
  readonly portalTarget: HTMLElement | null;
} {
  const [hostNode, setHostNode] = useState<HTMLSpanElement | null>(null);
  const targetDoc =
    hostNode?.ownerDocument ??
    (typeof document !== "undefined" ? document : null);
  const portalTarget = targetDoc
    ? (targetDoc.getElementById("wb-site-root") ?? targetDoc.body)
    : null;
  return { setHostNode, targetDoc, portalTarget };
}

export function useOverlayEffects(options: {
  readonly active: boolean;
  readonly lockScroll: boolean;
  readonly closeOnEscape: boolean;
  readonly targetDoc: Document | null;
  readonly onClose: () => void;
}): void {
  const { active, lockScroll, closeOnEscape, targetDoc, onClose } = options;

  useEffect(() => {
    if (!active || !targetDoc) return;
    const prevOverflow = lockScroll ? targetDoc.body.style.overflow : null;
    if (lockScroll) {
      targetDoc.body.style.overflow = "hidden";
    }
    const targetWin = targetDoc.defaultView;
    const onKeyDown = (event: KeyboardEvent): void => {
      if (closeOnEscape && event.key === "Escape") {
        onClose();
      }
    };
    targetWin?.addEventListener("keydown", onKeyDown);
    return () => {
      if (lockScroll && prevOverflow !== null) {
        targetDoc.body.style.overflow = prevOverflow;
      }
      targetWin?.removeEventListener("keydown", onKeyDown);
    };
  }, [active, lockScroll, closeOnEscape, targetDoc, onClose]);
}
