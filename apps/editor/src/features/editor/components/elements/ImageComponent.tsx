
import React, { useEffect, useRef, useState } from "react";
import { EditorComponentProps } from "@/features/editor";
import { MediaDropOverlay } from "./shared/MediaDropOverlay";
import ImageView from "@webbuilder/site-runtime/elements/views/ImageView";
import {
  Empty,
  EmptyHeader,
  EmptyTitle,
  EmptyMedia,
  EmptyDescription,
} from "@/components/ui/empty";
import { Database, ImageIcon } from "lucide-react";
import { cn } from "@webbuilder/site-runtime/lib/utils";
import { mergeRuntimeElementProps } from "@webbuilder/site-runtime/preview/runtimeElementProps";
import { useSelectedElementId } from "@/features/editor/store/selectors/selection-selectors";
import {
  useCanvasElement,
  useMediaDrop,
  DropOverlay,
} from "./shared";
import {
  hasDynamicCodeProp,
  useResolvedCanvasBinding,
  useShouldHideCanvasElement,
} from "./shared/canvasCodeBindings";

/** Below this width the empty placeholder collapses to just its icon. */
const DETAILED_PLACEHOLDER_MIN_WIDTH = 160;

/**
 * Tracks whether the empty-image placeholder has room for its full message.
 * Starts compact so small slots (e.g. a navbar logo) never overflow onto
 * neighbouring elements, and expands only once the box is measured wide enough.
 */
function useRoomForDetails(enabled: boolean) {
  const ref = useRef<HTMLDivElement>(null);
  const [hasRoom, setHasRoom] = useState(false);

  useEffect(() => {
    const node = ref.current;
    if (!enabled || !node) return;
    const update = () =>
      setHasRoom(node.getBoundingClientRect().width >= DETAILED_PLACEHOLDER_MIN_WIDTH);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(node);
    return () => observer.disconnect();
  }, [enabled]);

  return { ref, hasRoom };
}

const ImageComponent: React.FC<EditorComponentProps> = ({ element, data }) => {
  const { rootProps, eventsActive } = useCanvasElement(element);
  const selectedElementId = useSelectedElementId();
  const binding = useResolvedCanvasBinding(element.id, data);
  const hidden = useShouldHideCanvasElement(element, binding, eventsActive, selectedElementId);
  const boundSrc =
    typeof binding?.props?.src === "string" && binding.props.src.trim().length > 0
      ? binding.props.src
      : undefined;
  const effectiveSrc = boundSrc ?? element.src;
  const isDynamicSrc = hasDynamicCodeProp(element.settings, "src");
  const { ref: placeholderRef, hasRoom } = useRoomForDetails(!effectiveSrc);
  const { isDragOver, dragTarget, handleDragOver, handleDragLeave, handleDrop } =
    useMediaDrop({
      element,
      mediaType: "image",
    });

  const dragHandlers = {
    onDragOver: handleDragOver,
    onDragLeave: handleDragLeave,
    onDrop: handleDrop,
  };

  const boundRootProps = binding?.props
    ? mergeRuntimeElementProps(rootProps, binding.props)
    : rootProps;
  const wrapperProps = { ...boundRootProps, ...dragHandlers };

  if (element.type !== "Image") return null;
  if (hidden) return null;
  if (effectiveSrc) {
    const resolvedElement =
      effectiveSrc === element.src ? element : { ...element, src: effectiveSrc };
    return (
      <>
        <ImageView element={resolvedElement} data={data} mode={eventsActive ? "preview" : "edit"} rootProps={{
          ...wrapperProps,
          className: cn(boundRootProps.className, isDragOver && "ring-2 ring-primary ring-offset-2"),
        }} />
        {dragTarget && <MediaDropOverlay target={dragTarget} label="Drop to replace image" />}
      </>
    );
  }

  return (
    <div
      {...wrapperProps}
      ref={placeholderRef}
      className={cn(
        boundRootProps.className,
        "overflow-hidden",
        isDragOver && "ring-2 ring-primary ring-offset-2",
      )}
    >
      {hasRoom ? (
        <Empty className="w-full h-full min-w-56 md:p-6">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              {isDynamicSrc ? <Database /> : <ImageIcon />}
            </EmptyMedia>
            <EmptyTitle>{isDynamicSrc ? "Dynamic image" : "No image selected"}</EmptyTitle>
            <EmptyDescription className="text-xs">
              {isDynamicSrc
                ? "Loads automatically from live data"
                : "Drag an image from the sidebar to add it here"}
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <Empty className="w-full h-full min-w-0 gap-0 p-1 md:p-1">
          <EmptyMedia variant="icon" className="mb-0 size-7">
            {isDynamicSrc ? (
              <Database className="size-4" aria-label="Dynamic image" />
            ) : (
              <ImageIcon className="size-4" aria-label="No image selected" />
            )}
          </EmptyMedia>
        </Empty>
      )}
      {isDragOver && <DropOverlay label="Drop to add image" />}
    </div>
  );
};

export default ImageComponent;
