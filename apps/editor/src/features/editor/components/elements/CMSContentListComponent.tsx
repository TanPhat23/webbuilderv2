import CMSCollectionView from "@webbuilder/site-runtime/elements/views/CMSCollectionView";
import React from "react";
import { EditorComponentProps } from "@/features/editor";
import { CMSContentListElement } from "@/features/editor";
import { LayoutGroup } from "framer-motion";
import { ChildElements } from "../context/ChildElementLoaderContext";
import { getFieldValue, getFieldValues, useCMSContentTypes } from "@/features/cms/hooks/useCMSContent";
import { useEditorContext } from "@/features/editor/context/EditorContext";
import { coerceRecord } from "@webbuilder/site-runtime/preview/collectionSchema";
import { CmsItemScopeProvider, scopeForItem, useCmsItemScope } from "@webbuilder/site-runtime/preview/cmsItemScope";
import { contentTypesToSchemas } from "@/features/editor/lib/code/collectionTypes";
import type { ContentItem } from "@/features/cms/interfaces/cms.interface";
import { useCanvasElement, CMSEmptyState, useCMSItems } from "./shared";
import { RepeatScopesProvider, useResolvedCanvasBinding } from "./shared/canvasCodeBindings";
import { readRepeat } from "@webbuilder/site-runtime/elements/lib/repeat";
import { useApiDataSource } from "@webbuilder/site-runtime/preview/useApiItems";
import { useAppRows } from "@/features/appdata/hooks/useAppRows";

/** Values a `.map()` shows on the canvas when it has no collection items to show: its card, once. */
const ONE_SAMPLE: ReadonlyArray<unknown> = [{}];

function toRecord(value: unknown): Record<string, unknown> {
  if (typeof value === "object" && value !== null && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return {};
}

/** The collection's items as page code sees them: flat records with typed values. */
function useCodeRecords(contentTypeId: string | undefined, items: readonly ContentItem[]): Record<string, unknown>[] {
  const { projectId } = useEditorContext();
  const { data: types } = useCMSContentTypes(projectId ?? undefined);
  return React.useMemo(() => {
    const schema = contentTypesToSchemas(types).find((s) => s.id === contentTypeId || (s.slug !== "" && s.slug === contentTypeId)) ?? null;
    return items.map((item) => coerceRecord(getFieldValues(item), schema));
  }, [types, contentTypeId, items]);
}

const CMSContentListComponent = ({ element, data }: EditorComponentProps) => {
  const cmsElement = element as CMSContentListElement;
  const scope = useCmsItemScope();
  const binding = useResolvedCanvasBinding(cmsElement.id, data);
  const { rootProps } = useCanvasElement(cmsElement);
  const settings = cmsElement.settings || {};
  const {
    contentTypeId,
    limit = 10,
    sortBy = "createdAt",
    sortOrder = "desc",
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

  const { projectId } = useEditorContext();
  const repeat = readRepeat(settings);
  const appTable = typeof settings.appTable === "string" ? settings.appTable : undefined;
  const { rows: appRowsQuery } = useAppRows(
    projectId ?? "",
    repeat && !contentTypeId ? appTable : undefined,
    { limit },
  );
  const records = useCodeRecords(contentTypeId, repeat ? limitedItems : []);
  if (repeat) {
    // Written as items.map(...) in page code: the cards sit directly in the parent's layout, each
    // showing its item's values. Prefer the page program's evaluated `items` (handles filtered,
    // grouped, and nested arrays), then fall back to raw CMS/table rows or a single sample card.
    const boundItems = Array.isArray(binding?.props?.items) ? binding.props.items : [];
    const appRecords = (appRowsQuery.data?.rows ?? []) as ReadonlyArray<Record<string, unknown>>;
    const samples: ReadonlyArray<unknown> =
      boundItems.length > 0
        ? boundItems
        : contentTypeId && records.length > 0
          ? records
          : appTable && appRecords.length > 0
            ? appRecords
            : ONE_SAMPLE;
    const repeatScopes = samples.map((item, index) =>
      scopeForItem(scope, item, index, toRecord(item), repeat.params),
    );
    return (
      <div {...rootProps} style={{ ...rootProps.style, display: "contents" }}>
        {samples.map((item, index) => {
          const record = toRecord(item);
          const itemScope = repeatScopes[index] ?? scopeForItem(scope, item, index, record, repeat.params);
          const key =
            typeof record.id === "string" || typeof record.id === "number"
              ? record.id
              : index;
          return (
            <CmsItemScopeProvider key={key} value={itemScope}>
              <RepeatScopesProvider value={{ scopes: repeatScopes, index }}>
                <ChildElements elements={cmsElement.elements ?? []} data={record} />
              </RepeatScopesProvider>
            </CmsItemScopeProvider>
          );
        })}
      </div>
    );
  }

  if (isApiSource) {
    if (!settings.apiUrl?.trim()) {
      return (
        <CMSEmptyState
          {...rootProps}
          title="Data List"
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
        title="Data List"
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
            </CmsItemScopeProvider>
          );
        })}
      </CMSCollectionView>
    </LayoutGroup>
  );
};

export default CMSContentListComponent;
