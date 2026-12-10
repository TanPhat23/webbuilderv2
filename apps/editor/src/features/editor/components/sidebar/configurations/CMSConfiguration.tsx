import React, { useCallback, useContext } from "react";
import { EditorContext } from "@/features/editor/context/EditorContext";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  useSelectedElement,
  useUpdateElement,
  type CMSContentSettings,
} from "@/features/editor";
import {
  useCMSContent,
  useCMSContentTypes,
} from "@/features/cms/hooks/useCMSContent";
import { Database } from "lucide-react";
import { readCMSSettings } from "../../../lib/cmsConfig";
import { ConfigPanel, SectionDivider } from "./_shared";
import { CMSDataSourceSection, CMSItemSection } from "./CMSDataSourceSections";
import {
  CMSDisplaySection,
  CMSSortingSection,
  CMSVisibleFieldsSection,
} from "./CMSListSections";

const CMSConfiguration: React.FC = () => {
  const editorContext = useContext(EditorContext);
  const projectId = editorContext?.projectId ?? undefined;
  const selectedElement = useSelectedElement();
  const updateElement = useUpdateElement();

  const cmsElement =
    selectedElement?.type === "CMSContentList" ||
    selectedElement?.type === "CMSContentGrid" ||
    selectedElement?.type === "CMSContentItem"
      ? selectedElement
      : undefined;

  const settings = readCMSSettings(cmsElement?.settings);
  const isListOrGrid =
    cmsElement?.type === "CMSContentList" ||
    cmsElement?.type === "CMSContentGrid";
  const isItem = cmsElement?.type === "CMSContentItem";
  const isGrid = cmsElement?.type === "CMSContentGrid";

  const { data: contentTypes = [], isLoading: isLoadingTypes } =
    useCMSContentTypes(projectId);
  const { contentItems, isFetching: isLoadingItems } = useCMSContent({
    contentTypeId: settings.contentTypeId,
    enabled: !!settings.contentTypeId && isItem,
  });

  const updateSettings = useCallback(
    (patch: Partial<CMSContentSettings>) => {
      if (!cmsElement) return;
      updateElement(cmsElement.id, {
        settings: { ...(cmsElement.settings ?? {}), ...patch },
      });
    },
    [cmsElement, updateElement],
  );

  if (!cmsElement) return null;

  const selectedContentType = contentTypes.find(
    (ct) => ct.id === settings.contentTypeId,
  );
  const sourceType = settings.sourceType === "api" ? "api" : "collection";
  const hasContentType =
    sourceType === "api"
      ? Boolean(settings.apiUrl?.trim())
      : Boolean(settings.contentTypeId);

  return (
    <ConfigPanel
      value="cms-config"
      icon={<Database className="h-3.5 w-3.5" />}
      title="Data Source"
      trailing={
        sourceType === "api" ? (
          <Badge
            variant="secondary"
            className="h-4 px-1.5 text-[9px] font-medium"
          >
            API
          </Badge>
        ) : (
          selectedContentType && (
            <Badge
              variant="secondary"
              className="h-4 px-1.5 text-[9px] font-medium"
            >
              {selectedContentType.name}
            </Badge>
          )
        )
      }
    >
      <div className="flex flex-col gap-3">
        {isListOrGrid && (
          <div className="grid grid-cols-2 gap-1 rounded-md border border-border/60 bg-muted/40 p-0.5">
            {(["collection", "api"] as const).map((src) => (
              <button
                key={src}
                type="button"
                onClick={() => updateSettings({ sourceType: src })}
                className={
                  sourceType === src
                    ? "rounded bg-background py-1 text-[11px] font-medium text-foreground shadow-xs"
                    : "rounded py-1 text-[11px] font-medium text-muted-foreground hover:text-foreground"
                }
              >
                {src === "collection" ? "Collection" : "API URL"}
              </button>
            ))}
          </div>
        )}

        {sourceType === "api" && isListOrGrid ? (
          <div className="flex flex-col gap-2.5">
            <div className="space-y-1">
              <Label className="text-[11px] text-muted-foreground">
                Endpoint URL (JSON)
              </Label>
              <Input
                value={settings.apiUrl ?? ""}
                onChange={(e) => updateSettings({ apiUrl: e.target.value })}
                placeholder="https://api.example.com/products"
                className="h-8 text-xs font-mono"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-[11px] text-muted-foreground">
                Array path (optional)
              </Label>
              <Input
                value={settings.apiDataPath ?? ""}
                onChange={(e) =>
                  updateSettings({ apiDataPath: e.target.value })
                }
                placeholder="data.items (auto-detects root/items/data)"
                className="h-8 text-xs font-mono"
              />
            </div>
          </div>
        ) : (
          <CMSDataSourceSection
            contentTypeId={settings.contentTypeId || ""}
            selectedTypeName={selectedContentType?.name}
            contentTypes={contentTypes}
            isLoadingTypes={isLoadingTypes}
            onSelectType={(id) =>
              updateSettings(
                isItem && id !== settings.contentTypeId
                  ? { contentTypeId: id, itemSlug: "" }
                  : { contentTypeId: id },
              )
            }
          />
        )}

        {isItem && hasContentType && (
          <>
            <SectionDivider />
            <CMSItemSection
              contentTypeId={settings.contentTypeId}
              itemSlug={settings.itemSlug || ""}
              contentItems={contentItems}
              isLoadingItems={isLoadingItems}
              onSelectSlug={(slug) => updateSettings({ itemSlug: slug })}
            />
          </>
        )}

        {isListOrGrid && hasContentType && (
          <>
            <SectionDivider />
            <CMSDisplaySection
              key={cmsElement.id}
              limit={settings.limit}
              defaultLimit={isGrid ? 6 : 10}
              onUpdate={updateSettings}
            />
            <SectionDivider />
            <CMSSortingSection
              sortBy={settings.sortBy}
              sortOrder={settings.sortOrder}
              onUpdate={updateSettings}
            />
          </>
        )}

        {isGrid && hasContentType && (
          <>
            <SectionDivider />
            <CMSVisibleFieldsSection
              fieldsToShow={settings.fieldsToShow}
              onUpdate={updateSettings}
            />
          </>
        )}
      </div>
    </ConfigPanel>
  );
};

export default CMSConfiguration;
