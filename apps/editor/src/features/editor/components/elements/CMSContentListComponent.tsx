import CMSCollectionView from "@webbuilder/site-runtime/elements/views/CMSCollectionView";
import React from "react";
import { EditorComponentProps } from "@/features/editor";
import { CMSContentListElement } from "@/features/editor";
import { LayoutGroup } from "framer-motion";
import { ChildElements } from "../context/ChildElementLoaderContext";
import { getFieldValue } from "@/features/cms/hooks/useCMSContent";
import { useCanvasElement, CMSEmptyState, useCMSItems } from "./shared";
import { readRepeat } from "@webbuilder/site-runtime/elements/lib/repeat";

/** Values a `.map()` shows on the canvas when it has no collection items to show: its card, once. */
const ONE_SAMPLE: ReadonlyArray<Record<string, unknown>> = [{}];

const CMSContentListComponent = ({ element, data }: EditorComponentProps) => {
  const cmsElement = element as CMSContentListElement;
  const { rootProps } = useCanvasElement(cmsElement);
  const settings = cmsElement.settings || {};
  const {
    contentTypeId,
    limit = 10,
    sortBy = "createdAt",
    sortOrder = "desc",
  } = settings;

  const limitedItems = useCMSItems({
    data,
    contentTypeId,
    limit,
    sortBy,
    sortOrder,
  });

  const repeat = readRepeat(settings);
  if (repeat) {
    // Written as items.map(...) in page code: the cards sit directly in the parent's layout.
    // A collection the canvas cannot load (or an empty one) still shows its card once to edit.
    const samples: ReadonlyArray<Record<string, unknown>> = contentTypeId && limitedItems.length > 0
      ? (limitedItems as unknown as Record<string, unknown>[])
      : ONE_SAMPLE;
    return (
      <div {...rootProps} style={{ ...rootProps.style, display: "contents" }}>
        {samples.map((item, index) => (
          <ChildElements
            key={typeof item.id === "string" ? item.id : index}
            elements={cmsElement.elements ?? []}
            data={item}
          />
        ))}
      </div>
    );
  }

  if (!contentTypeId) {
    return (
      <CMSEmptyState
        {...rootProps}
        title="Collection List"
        description="Choose a collection in settings"
      />
    );
  }

  return (
    <LayoutGroup>
      <CMSCollectionView element={cmsElement} rootProps={rootProps} mode="edit">
        {limitedItems.map((item, index) => (
          <React.Fragment key={item.id || index}>
            {cmsElement.elements?.length ? (
              <ChildElements
                elements={cmsElement.elements}
                data={item as unknown as Record<string, unknown>}
              />
            ) : (
              <div className="border rounded-lg p-4 bg-white shadow-sm">
                <h3 className="font-semibold text-lg mb-2">
                  {getFieldValue(item, "title") || `Item ${index + 1}`}
                </h3>
                <p className="text-gray-600 text-sm">
                  {getFieldValue(item, "content") || "Sample content"}
                </p>
                <div className="text-xs text-gray-400 mt-2">
                  {getFieldValue(item, "createdAt")
                    ? new Date(
                        getFieldValue(item, "createdAt")!,
                      ).toLocaleDateString()
                    : ""}
                </div>
              </div>
            )}
          </React.Fragment>
        ))}
      </CMSCollectionView>
    </LayoutGroup>
  );
};

export default CMSContentListComponent;
