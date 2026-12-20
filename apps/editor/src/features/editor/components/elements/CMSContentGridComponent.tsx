import CMSCollectionView from "@webbuilder/site-runtime/elements/views/CMSCollectionView";
import React from "react";

import { EditorComponentProps } from "@/features/editor";
import { CMSContentGridElement } from "@/features/editor";
import { ContentItem } from "@/features/cms";
import { LayoutGroup } from "framer-motion";
import { CmsItemScopeProvider, useCmsItemScope } from "@webbuilder/site-runtime/preview/cmsItemScope";
import { ChildElements } from "../context/ChildElementLoaderContext";
import { getFieldValue } from "@/features/cms/hooks/useCMSContent";
import { useCanvasElement, CMSEmptyState, useCMSItems } from "./shared";
import { useApiDataSource } from "@webbuilder/site-runtime/preview/useApiItems";

const CMSContentGridComponent = ({ element, data }: EditorComponentProps) => {
  const cmsElement = element as CMSContentGridElement;
  const scope = useCmsItemScope();
  const { rootProps } = useCanvasElement(cmsElement);

  const settings = cmsElement.settings || {};
  const {
    contentTypeId,
    limit = 6,
    sortBy = "createdAt",
    sortOrder = "desc",
    fieldsToShow = ["title", "content"],
  } = settings;

  const isApiSource = settings.sourceType === "api";
  const apiResult = useApiDataSource({
    enabled: isApiSource,
    url: settings.apiUrl,
    dataPath: settings.apiDataPath,
    limit,
  });

  const limitedItems = useCMSItems({
    data,
    contentTypeId: isApiSource ? undefined : contentTypeId,
    limit,
    sortBy,
    sortOrder,
  });

  if (isApiSource) {
    if (!settings.apiUrl?.trim()) {
      return (
        <CMSEmptyState
          {...rootProps}
          title="Data Grid"
          description="Enter an API URL in settings"
        />
      );
    }
    return (
      <LayoutGroup>
        <CMSCollectionView element={cmsElement} rootProps={rootProps} mode="edit">
          {apiResult.items.map((item, index) => (
            <React.Fragment key={String(item.id ?? index)}>
              {cmsElement.elements?.length ? (
                <ChildElements elements={cmsElement.elements} data={item} />
              ) : (
                <div className="border rounded-lg p-4 bg-white shadow-sm text-xs">
                  {String(item.title ?? item.name ?? `Item ${index + 1}`)}
                </div>
              )}
            </React.Fragment>
          ))}
        </CMSCollectionView>
      </LayoutGroup>
    );
  }

  if (!contentTypeId) {
    return (
      <CMSEmptyState
        {...rootProps}
        title="Data Grid"
        description="Choose a collection or API URL in settings"
      />
    );
  }

  return (
    <LayoutGroup>
      <CMSCollectionView element={cmsElement} rootProps={rootProps} mode="edit">
        {limitedItems.map((item, index) => {
          const itemRecord = item as unknown as Record<string, unknown>;
          return (
            <CmsItemScopeProvider
              key={item.id || index}
              value={{ ...scope, item: itemRecord }}
            >
              {cmsElement.elements?.length ? (
                <ChildElements
                  elements={cmsElement.elements}
                  data={itemRecord}
                />
              ) : (
                <DefaultItemCard
                  item={item}
                  index={index}
                  fieldsToShow={fieldsToShow}
                />
              )}
            </CmsItemScopeProvider>
          );
        })}
      </CMSCollectionView>
    </LayoutGroup>
  );
};

interface DefaultItemCardProps {
  item: ContentItem;
  index: number;
  fieldsToShow: string[];
}

function DefaultItemCard({ item, index, fieldsToShow }: DefaultItemCardProps) {
  const KNOWN_FIELDS = [
    "title",
    "excerpt",
    "content",
    "image",
    "author",
    "date",
    "status",
  ];

  return (
    <div className="bg-white border border-gray-200 rounded-lg shadow-sm hover:shadow-md transition-shadow duration-200 overflow-hidden">
      {fieldsToShow.includes("image") && getFieldValue(item, "image") && (
        <div className="aspect-video bg-gray-100 flex items-center justify-center">
          <img
            src={getFieldValue(item, "image")}
            alt={item.title}
            className="w-full h-full object-cover"
          />
        </div>
      )}

      <div className="p-4">
        {fieldsToShow.includes("title") && (
          <h3 className="font-semibold text-lg mb-2 line-clamp-2 group-hover:text-blue-600 transition-colors">
            {item.title || `Item ${index + 1}`}
          </h3>
        )}

        {fieldsToShow.includes("excerpt") && getFieldValue(item, "excerpt") && (
          <p className="text-gray-600 text-sm mb-3 line-clamp-3">
            {getFieldValue(item, "excerpt")}
          </p>
        )}

        {fieldsToShow.includes("content") &&
          getFieldValue(item, "content") &&
          !getFieldValue(item, "excerpt") && (
            <p className="text-gray-600 text-sm mb-3 line-clamp-3">
              {getFieldValue(item, "content")?.substring(0, 120)}...
            </p>
          )}

        {fieldsToShow.includes("author") && getFieldValue(item, "author") && (
          <p className="text-gray-600 text-sm mb-2">
            By {getFieldValue(item, "author")}
          </p>
        )}

        <div className="flex items-center justify-between text-xs text-gray-500">
          {fieldsToShow.includes("date") && (
            <span>
              {item.createdAt
                ? new Date(item.createdAt).toLocaleDateString()
                : ""}
            </span>
          )}
          {fieldsToShow.includes("status") && item.published && (
            <span className="bg-green-100 text-green-800 px-2 py-1 rounded-full">
              Published
            </span>
          )}
        </div>

        {fieldsToShow
          .filter((f) => !KNOWN_FIELDS.includes(f))
          .map((fieldName) => {
            const fieldValue = getFieldValue(item, fieldName);
            if (!fieldValue) return null;
            return (
              <div key={fieldName} className="mt-2">
                <span className="text-xs font-medium text-gray-500 capitalize">
                  {fieldName}:
                </span>
                <span className="text-sm text-gray-700 ml-1">
                  {typeof fieldValue === "boolean"
                    ? fieldValue
                      ? "Yes"
                      : "No"
                    : String(fieldValue)}
                </span>
              </div>
            );
          })}
      </div>
    </div>
  );
}

export default CMSContentGridComponent;
