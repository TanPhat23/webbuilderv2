import React, { useEffect, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Database,
  FilePlus2,
  LayoutGrid,
  Plus,
  Sparkles,
  Table2,
  Terminal,
  Users,
  Webhook,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useTranslation } from "@/features/i18n";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { CMSEditorHost } from "../editor-host";
import { createPage } from "@/features/projects/api/page.api";
import { projectKeys } from "@/features/projects/hooks/useProjects";
import type { Page } from "@/features/pages/interfaces/page.interface";
import { newEntityId } from "@webbuilder/site-runtime/lib/entity-id";
import { buildCollectionSectionElement } from "../lib/cmsCanvasInsert";
import {
  CMS_COLLECTION_TEMPLATES,
  type CMSCollectionTemplate,
} from "../lib/cmsTemplates";
import { cmsKeys } from "../query-keys";
import { CMSProvider, useCMSContext } from "../provider/CMSProvider";
import { CMSAccessView } from "./CMSAccessView";
import {
  CMSItemEditorDrawer,
  type ItemDrawerState,
} from "./CMSItemEditorDrawer";
import { AppDataWorkspace } from "@/features/appdata";
import { CMSMcpView } from "./CMSMcpView";
import {
  CMSNavigationRail,
  type StudioSection,
} from "./CMSNavigationRail";
import { CMSSchemaView } from "./CMSSchemaView";
import { CMSSpreadsheetView } from "./CMSSpreadsheetView";
import { WebhooksTab } from "./WebhooksTab";

type WorkspaceTab = "spreadsheet" | "fields" | "access";

function CMSWorkspaceInner({ host }: { readonly host: CMSEditorHost }): React.ReactElement {
  const {
    projectId,
    pageId,
    setMode,
    setEditingMode,
    renderMcpConnectPanel,
    renderShopPagesAction,
    renderUsersView,
    addElement,
    setSelectedElement,
  } = host;
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { t } = useTranslation();

  const {
    contentTypes,
    contentFields,
    contentItems,
    selectedType,
    selectedTypeId,
    selectType,
    typesLoading,
    createTypeMutation,
    createFieldMutation,
    createItemMutation,
  } = useCMSContext();

  const [activeSection, setActiveSection] =
    useState<StudioSection>("collections");
  const [activeTab, setActiveTab] = useState<WorkspaceTab>("spreadsheet");
  const [isAddingType, setIsAddingType] = useState(false);
  const [isAddingField, setIsAddingField] = useState(false);
  const [drawerState, setDrawerState] = useState<ItemDrawerState | null>(null);
  const [creatingTemplateId, setCreatingTemplateId] = useState<string | null>(
    null,
  );
  const [creatingDetailPage, setCreatingDetailPage] = useState(false);

  useEffect(() => {
    setDrawerState(null);
    setIsAddingField(false);
  }, [selectedTypeId]);

  const handleRefreshItems = (): void => {
    if (!selectedTypeId) return;
    void queryClient.invalidateQueries({
      queryKey: cmsKeys.contentItems(selectedTypeId),
    });
  };

  const handleRefreshFields = (): void => {
    if (!selectedTypeId) return;
    void queryClient.invalidateQueries({
      queryKey: cmsKeys.contentFields(selectedTypeId),
    });
  };

  const handleCreateFromTemplate = async (
    template: CMSCollectionTemplate,
  ): Promise<void> => {
    setCreatingTemplateId(template.id);
    try {
      const created = await createTypeMutation.mutateAsync({
        name: template.name,
        description: template.description,
        kind: template.kind,
        accessPolicy: template.accessPolicy,
      });

      const createdFieldIds = new Map<string, string>();
      for (let i = 0; i < template.fields.length; i++) {
        const f = template.fields[i];
        if (!f) continue;
        const cf = await createFieldMutation.mutateAsync({
          contentTypeId: created.id,
          data: {
            name: f.name,
            type: f.type,
            required: f.required,
            position: i,
            config: f.config,
          },
        });
        createdFieldIds.set(f.name, cf.id);
      }

      for (const sample of template.sampleItems) {
        const fieldValues: Array<{ fieldId: string; value: string }> = [];
        for (const [key, val] of Object.entries(sample.data)) {
          const fid = createdFieldIds.get(key);
          if (fid && val !== undefined && val !== null) {
            fieldValues.push({
              fieldId: fid,
              value: Array.isArray(val) ? val.join(", ") : String(val),
            });
          }
        }
        await createItemMutation.mutateAsync({
          contentTypeId: created.id,
          data: {
            title: sample.title,
            slug: sample.slug,
            published: sample.published,
            status: sample.published ? "published" : "draft",
            data: sample.data,
            fieldValues,
          },
        });
      }

      selectType(created.id);
      setActiveSection("collections");
      setActiveTab("spreadsheet");
      toast.success(
        `Created "${created.name}" with ${template.fields.length} fields & ${template.sampleItems.length} sample items`,
      );
    } catch {
      toast.error(`Failed to create "${template.name}" template`);
    } finally {
      setCreatingTemplateId(null);
    }
  };

  const handleInsertOnPage = (): void => {
    if (!selectedType || !pageId) {
      toast.error("Open a page first to insert a collection grid");
      return;
    }
    const section = buildCollectionSectionElement(
      selectedType,
      contentFields,
      pageId,
    );
    addElement(section);
    setSelectedElement(section);
    setEditingMode("visual");
    setMode("editor");
    toast.success(`Inserted "${selectedType.name}" grid onto page`);
  };

  const handleCreateDetailPage = async (): Promise<void> => {
    if (!selectedType || !projectId) return;
    setCreatingDetailPage(true);
    try {
      const slugBase =
        selectedType.slug ||
        selectedType.name
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-|-$/g, "") ||
        "item";
      const created = (await createPage({
        data: {
          Id: newEntityId(),
          Name: `${selectedType.name} Detail`,
          Slug: `${slugBase}/[slug]`,
          ContentTypeId: selectedType.id,
          ProjectId: projectId,
          Styles: {},
          Type: "dp",
        },
      })) as Page;

      queryClient.setQueryData<Page[]>(projectKeys.pages(projectId), (pages) => [
        ...(pages ?? []),
        created,
      ]);
      setEditingMode("visual");
      setMode("editor");
      void navigate({ to: `/editor/${projectId}?page=${created.Id}` });
      toast.success(`Created dynamic detail page /${slugBase}/[slug]`);
    } catch {
      toast.error("Failed to create detail page");
    } finally {
      setCreatingDetailPage(false);
    }
  };

  const mcpConnectPanel = renderMcpConnectPanel?.();

  return (
    <div className="flex h-full w-full min-h-0 flex-row overflow-hidden bg-background text-foreground">
      <CMSNavigationRail
        activeSection={activeSection}
        onSelectCollections={() => setActiveSection("collections")}
        onSelectTables={() => setActiveSection("tables")}
        onSelectUsers={() => setActiveSection("users")}
        onSelectWebhooks={() => setActiveSection("webhooks")}
        onSelectMcp={() => setActiveSection("mcp")}
        isAdding={isAddingType}
        onAddingChange={setIsAddingType}
      />

      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {activeSection === "tables" ? (
          projectId ? (
            <AppDataWorkspace
              projectId={projectId}
              renderShopPagesAction={renderShopPagesAction}
              onManageUsers={() => setActiveSection("users")}
            />
          ) : (
            <p className="p-6 text-xs text-muted-foreground">No project selected.</p>
          )
        ) : activeSection === "users" ? (
          <div className="flex h-full min-h-0 flex-col">
            <header className="flex h-14 shrink-0 items-center gap-2.5 border-b border-border/60 px-6">
              <Users className="size-4 text-primary" />
              <h2 className="text-sm font-semibold">Users &amp; Roles</h2>
            </header>
            <div className="flex-1 overflow-y-auto p-6">
              {projectId && renderUsersView ? (
                renderUsersView()
              ) : (
                <p className="text-xs text-muted-foreground">
                  No project selected.
                </p>
              )}
            </div>
          </div>
        ) : activeSection === "webhooks" ? (
          <div className="flex h-full min-h-0 flex-col">
            <header className="flex h-14 shrink-0 items-center gap-2.5 border-b border-border/60 px-6">
              <Webhook className="size-4 text-primary" />
              <h2 className="text-sm font-semibold">Webhooks</h2>
            </header>
            <div className="flex-1 overflow-y-auto p-6">
              {projectId ? (
                <WebhooksTab projectId={projectId} />
              ) : (
                <p className="text-xs text-muted-foreground">
                  No project selected.
                </p>
              )}
            </div>
          </div>
        ) : activeSection === "mcp" ? (
          <div className="flex h-full min-h-0 flex-col">
            <header className="flex h-14 shrink-0 items-center gap-2.5 border-b border-border/60 px-6">
              <Terminal className="size-4 text-primary" />
              <h2 className="text-sm font-semibold">{t("cms.mcp.title")}</h2>
            </header>
            <div className="flex-1 overflow-y-auto p-6">
              <CMSMcpView
                projectId={projectId ?? undefined}
                mcpConnectPanel={mcpConnectPanel}
              />
            </div>
          </div>
        ) : selectedType ? (
          <div className="flex h-full min-h-0 flex-col">
            <header className="flex h-14 shrink-0 items-center justify-between gap-4 border-b border-border/60 px-5">
              <div className="flex min-w-0 items-center gap-3">
                <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                  <Table2 className="size-4" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h2 className="truncate text-sm font-semibold">
                      {selectedType.name}
                    </h2>
                    <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
                      /{selectedType.slug || selectedType.id}
                    </span>
                    <span className="text-[11px] text-muted-foreground">
                      {t("cms.stats.summary", {
                        items: contentItems.length,
                        fields: contentFields.length,
                      })}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <Tabs
                  value={activeTab}
                  onValueChange={(v) => setActiveTab(v as WorkspaceTab)}
                >
                  <TabsList className="h-8">
                    <TabsTrigger value="spreadsheet" className="h-7 text-xs">
                      {t("cms.tabs.spreadsheet")}
                    </TabsTrigger>
                    <TabsTrigger value="fields" className="h-7 text-xs">
                      {t("cms.tabs.schema", { count: contentFields.length })}
                    </TabsTrigger>
                    <TabsTrigger value="access" className="h-7 text-xs">
                      {t("cms.tabs.access")}
                    </TabsTrigger>
                  </TabsList>
                </Tabs>

                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleInsertOnPage}
                  className="h-8 gap-1.5 text-xs"
                >
                  <LayoutGrid className="size-3.5" />
                  {t("cms.actions.insertOnPage")}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={creatingDetailPage}
                  onClick={() => void handleCreateDetailPage()}
                  className="h-8 gap-1.5 text-xs"
                >
                  <FilePlus2 className="size-3.5" />
                  {t("cms.actions.createDetailPage")}
                </Button>
              </div>
            </header>

            <div className="min-h-0 flex-1 overflow-hidden">
              {activeTab === "spreadsheet" && (
                <CMSSpreadsheetView
                  onOpenDrawer={(item) =>
                    setDrawerState({ mode: "edit", item })
                  }
                  onRefreshItems={handleRefreshItems}
                  onRefreshFields={handleRefreshFields}
                />
              )}
              {activeTab === "fields" && (
                <div className="h-full overflow-y-auto p-6">
                  <CMSSchemaView
                    isAddingField={isAddingField}
                    onAddingFieldChange={setIsAddingField}
                  />
                </div>
              )}
              {activeTab === "access" && (
                <div className="h-full overflow-y-auto p-6">
                  <CMSAccessView />
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="flex h-full flex-col items-center justify-center overflow-y-auto p-8">
            <div className="w-full max-w-3xl space-y-6">
              <div className="space-y-2 text-center">
                <div className="mx-auto flex size-11 items-center justify-center rounded-xl bg-primary/10 text-primary">
                  <Database className="size-5" />
                </div>
                <h2 className="text-lg font-semibold tracking-tight">
                  {typesLoading
                    ? t("cms.empty.loading")
                    : contentTypes.length === 0
                      ? t("cms.empty.startWithTemplate")
                      : t("cms.empty.selectCollection")}
                </h2>
                <p className="text-xs text-muted-foreground">
                  {t("cms.empty.description")}
                </p>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {CMS_COLLECTION_TEMPLATES.map((tpl) => {
                  const busy = creatingTemplateId === tpl.id;
                  return (
                    <button
                      key={tpl.id}
                      type="button"
                      disabled={creatingTemplateId !== null}
                      onClick={() => void handleCreateFromTemplate(tpl)}
                      className="flex flex-col items-start gap-2 rounded-xl border border-border/70 bg-card p-4 text-left transition-all hover:border-primary/50 hover:shadow-sm disabled:opacity-50"
                    >
                      <div className="flex w-full items-center justify-between">
                        <span className="inline-flex items-center gap-1.5 text-sm font-semibold">
                          <Sparkles className="size-3.5 text-primary" />
                          {t(`cms.tpl.${tpl.id}.name`)}
                        </span>
                        <span className="text-[10px] text-muted-foreground">
                          {t("cms.template.fieldsCount", { count: tpl.fields.length })}
                        </span>
                      </div>
                      <p className="text-xs leading-relaxed text-muted-foreground">
                        {t(`cms.tpl.${tpl.id}.desc`)}
                      </p>
                      <span className="mt-auto pt-1 text-[11px] font-medium text-primary">
                        {busy
                          ? t("cms.actions.creating")
                          : t("cms.actions.createWithSamples", {
                              count: tpl.sampleItems.length,
                            })}
                      </span>
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => setIsAddingType(true)}
                  className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border p-4 text-center text-xs text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground"
                >
                  <Plus className="size-5" />
                  <span className="font-medium">{t("cms.actions.blankCollection")}</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {drawerState && (
        <CMSItemEditorDrawer
          drawerState={drawerState}
          onClose={() => setDrawerState(null)}
          onSwitchToSchema={() => {
            setDrawerState(null);
            setActiveTab("fields");
          }}
        />
      )}
    </div>
  );
}

export default function CMSWorkspace({ host }: { readonly host: CMSEditorHost }): React.ReactElement {
  return (
    <CMSProvider projectId={host.projectId ?? undefined}>
      <CMSWorkspaceInner host={host} />
    </CMSProvider>
  );
}
