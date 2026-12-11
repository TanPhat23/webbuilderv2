import { useEffect, useState, type ReactElement } from "react";
import {
  CheckCircle2,
  ChevronDown,
  Copy,
  ExternalLink,
  Globe,
  GlobeLock,
  History,
  Loader2,
  RotateCcw,
  ShieldCheck,
} from "lucide-react";
import { toast } from "sonner";
import { isValidSubdomainLabel } from "@webbuilder/site-runtime/routing";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Separator } from "@/components/ui/separator";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  useCurrentProject,
  usePublishProject,
  usePublishSnapshots,
  useRollbackPublishSnapshot,
  useUpdateCustomDomain,
  useUpdateProject,
  useVerifyCustomDomain,
} from "@/features/projects/hooks/useProjects";
import { useEditorPermissions } from "@/features/editor/hooks/useEditorPermissions";

interface PublishButtonProps {
  readonly projectId: string;
  readonly liveSiteUrl?: string | null;
}

/** Publish / Live popover with versioned snapshots, subdomain, and custom domain DNS verification. */
export default function PublishButton({
  projectId,
  liveSiteUrl,
}: PublishButtonProps): ReactElement | null {
  const { data: project } = useCurrentProject();
  const { canPublishProject } = useEditorPermissions(projectId);
  const publish = usePublishProject();
  const updateProject = useUpdateProject();
  const updateDomain = useUpdateCustomDomain();
  const verifyDomain = useVerifyCustomDomain();
  const rollback = useRollbackPublishSnapshot();

  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [subdomainDraft, setSubdomainDraft] = useState("");
  const [customDomainDraft, setCustomDomainDraft] = useState("");

  const snapshots = usePublishSnapshots(projectId, open);

  useEffect(() => {
    if (!project) return;
    setSubdomainDraft(project.subdomain ?? "");
    setCustomDomainDraft(project.customDomain ?? "");
  }, [project]);

  if (!project || !canPublishProject) return null;

  const published = project.published;
  const hasChanges = Boolean(project.hasUnpublishedChanges);
  const effectiveLiveUrl =
    project.customDomain && project.customDomainVerified
      ? `https://${project.customDomain}`
      : liveSiteUrl ?? null;

  const cleanSubdomain = subdomainDraft.trim().toLowerCase();
  const isSubdomainValid =
    cleanSubdomain.length === 0 || isValidSubdomainLabel(cleanSubdomain);
  const subdomainChanged = cleanSubdomain !== (project.subdomain ?? "");

  const cleanDomain = customDomainDraft.trim().toLowerCase();
  const domainChanged = cleanDomain !== (project.customDomain ?? "");

  const handlePublish = (): void => {
    publish.mutate(
      { projectId, publish: true, note: note.trim() || undefined },
      { onSuccess: () => setNote("") },
    );
  };

  const handleSaveSubdomain = (): void => {
    if (!isSubdomainValid) return;
    updateProject.mutate({
      projectId,
      updates: { subdomain: cleanSubdomain || null },
    });
  };

  const handleSaveDomain = (): void => {
    updateDomain.mutate({ projectId, customDomain: cleanDomain });
  };

  const copyText = (value: string, label: string): void => {
    if (typeof navigator === "undefined") return;
    void navigator.clipboard.writeText(value).then(() => {
      toast.success(`${label} copied`);
    });
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        {!published ? (
          <Button
            type="button"
            size="sm"
            disabled={publish.isPending}
            className="h-8 gap-1.5 px-3 text-xs font-medium"
          >
            {publish.isPending ? (
              <Loader2 data-icon="inline-start" className="animate-spin" />
            ) : (
              <Globe data-icon="inline-start" />
            )}
            Publish
          </Button>
        ) : (
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={publish.isPending}
            className="h-8 gap-2 px-2.5 text-xs font-medium"
          >
            {publish.isPending ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <span className="relative flex size-2">
                <span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                <span
                  className={`relative inline-flex size-2 rounded-full ${
                    hasChanges ? "bg-amber-500" : "bg-emerald-500"
                  }`}
                />
              </span>
            )}
            <span>Live</span>
            <ChevronDown className="size-3.5 opacity-60" />
          </Button>
        )}
      </PopoverTrigger>

      <PopoverContent align="end" className="w-96 p-0">
        <div className="flex items-center justify-between gap-2 px-4 py-3">
          <div className="flex items-center gap-2">
            <Badge variant={published ? "default" : "secondary"}>
              {published ? "Live" : "Draft"}
            </Badge>
            {hasChanges && (
              <Badge variant="outline" className="border-amber-500/40 text-amber-600 dark:text-amber-400">
                Unpublished changes
              </Badge>
            )}
          </div>

          {published && effectiveLiveUrl && (
            <div className="flex items-center gap-1">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-7"
                aria-label="Copy live URL"
                onClick={() => copyText(effectiveLiveUrl, "Live URL")}
              >
                <Copy className="size-3.5" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-7"
                asChild
                aria-label="Open live site"
              >
                <a href={effectiveLiveUrl} target="_blank" rel="noreferrer">
                  <ExternalLink className="size-3.5" />
                </a>
              </Button>
            </div>
          )}
        </div>

        <Separator />

        <Tabs defaultValue="publish" className="w-full">
          <TabsList className="grid w-full grid-cols-3 rounded-none border-b bg-transparent px-2">
            <TabsTrigger value="publish" className="text-xs">
              Publish
            </TabsTrigger>
            <TabsTrigger value="domains" className="text-xs">
              Domains
            </TabsTrigger>
            <TabsTrigger value="history" className="text-xs">
              History
            </TabsTrigger>
          </TabsList>

          <TabsContent value="publish" className="m-0 flex flex-col gap-3 p-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="publish-note" className="text-xs text-muted-foreground">
                Version note (optional)
              </Label>
              <Input
                id="publish-note"
                placeholder="e.g. Updated hero and pricing"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                maxLength={280}
                className="h-8 text-xs"
              />
            </div>

            <div className="flex items-center gap-2">
              <Button
                type="button"
                size="sm"
                className="flex-1 text-xs"
                disabled={publish.isPending}
                onClick={handlePublish}
              >
                {publish.isPending ? (
                  <Loader2 data-icon="inline-start" className="animate-spin" />
                ) : (
                  <Globe data-icon="inline-start" />
                )}
                {published ? (hasChanges ? "Publish changes" : "Republish snapshot") : "Publish site"}
              </Button>

              {published && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="text-xs text-destructive hover:text-destructive"
                  disabled={publish.isPending}
                  onClick={() => publish.mutate({ projectId, publish: false })}
                >
                  <GlobeLock data-icon="inline-start" />
                  Unpublish
                </Button>
              )}
            </div>
          </TabsContent>

          <TabsContent value="domains" className="m-0 flex flex-col gap-4 p-4">
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="publish-subdomain" className="text-xs">
                  Subdomain
                </Label>
                {!isSubdomainValid && (
                  <span className="text-[11px] text-destructive">Invalid subdomain</span>
                )}
              </div>
              <div className="flex gap-2">
                <Input
                  id="publish-subdomain"
                  placeholder="my-shop"
                  value={subdomainDraft}
                  onChange={(e) => setSubdomainDraft(e.target.value)}
                  className="h-8 text-xs"
                />
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  className="h-8 text-xs"
                  disabled={!subdomainChanged || !isSubdomainValid || updateProject.isPending}
                  onClick={handleSaveSubdomain}
                >
                  Save
                </Button>
              </div>
            </div>

            <Separator />

            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <Label htmlFor="publish-custom-domain" className="text-xs">
                  Custom Domain
                </Label>
                {project.customDomain && (
                  <Badge
                    variant={project.customDomainVerified ? "default" : "secondary"}
                    className="gap-1 text-[10px]"
                  >
                    {project.customDomainVerified ? (
                      <>
                        <CheckCircle2 className="size-3" />
                        Verified
                      </>
                    ) : (
                      "Pending DNS"
                    )}
                  </Badge>
                )}
              </div>

              <div className="flex gap-2">
                <Input
                  id="publish-custom-domain"
                  placeholder="shop.example.com"
                  value={customDomainDraft}
                  onChange={(e) => setCustomDomainDraft(e.target.value)}
                  className="h-8 text-xs"
                />
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  className="h-8 text-xs"
                  disabled={!domainChanged || updateDomain.isPending}
                  onClick={handleSaveDomain}
                >
                  Save
                </Button>
              </div>

              {project.customDomain && !project.customDomainVerified && project.customDomainToken && (
                <div className="flex flex-col gap-2 rounded-md border bg-muted/40 p-2.5 text-[11px]">
                  <p className="text-muted-foreground">
                    Add a <strong>TXT</strong> record for{" "}
                    <code className="font-mono text-foreground">
                      _webbuilder.{project.customDomain}
                    </code>
                    :
                  </p>
                  <div className="flex items-center justify-between gap-2 rounded bg-background px-2 py-1 font-mono text-[11px]">
                    <span className="truncate">{project.customDomainToken}</span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-6 shrink-0"
                      onClick={() => copyText(project.customDomainToken!, "TXT value")}
                    >
                      <Copy className="size-3" />
                    </Button>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    className="h-7 text-xs"
                    disabled={verifyDomain.isPending}
                    onClick={() => verifyDomain.mutate(projectId)}
                  >
                    {verifyDomain.isPending ? (
                      <Loader2 data-icon="inline-start" className="animate-spin" />
                    ) : (
                      <ShieldCheck data-icon="inline-start" />
                    )}
                    Verify DNS
                  </Button>
                </div>
              )}
            </div>
          </TabsContent>

          <TabsContent value="history" className="m-0 flex max-h-64 flex-col gap-2 overflow-y-auto p-3">
            {snapshots.isLoading ? (
              <div className="flex items-center justify-center py-6 text-xs text-muted-foreground">
                <Loader2 className="mr-2 size-3.5 animate-spin" />
                Loading versions...
              </div>
            ) : !snapshots.data || snapshots.data.length === 0 ? (
              <div className="flex flex-col items-center gap-1 py-6 text-center text-xs text-muted-foreground">
                <History className="size-4 opacity-60" />
                <span>No published snapshots yet.</span>
              </div>
            ) : (
              snapshots.data.map((snap) => (
                <div
                  key={snap.id}
                  className="flex items-center justify-between gap-2 rounded-md border px-2.5 py-2"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-medium">v{snap.version}</span>
                      {snap.isActive && (
                        <Badge variant="default" className="h-4 px-1.5 text-[10px]">
                          Active
                        </Badge>
                      )}
                    </div>
                    {snap.note && (
                      <p className="truncate text-[11px] text-muted-foreground">{snap.note}</p>
                    )}
                    <p className="text-[10px] text-muted-foreground">
                      {new Date(snap.createdAt).toLocaleString()}
                    </p>
                  </div>

                  {!snap.isActive && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-7 px-2 text-[11px]"
                      disabled={rollback.isPending}
                      onClick={() => rollback.mutate({ projectId, snapshotId: snap.id })}
                    >
                      <RotateCcw data-icon="inline-start" className="size-3" />
                      Rollback
                    </Button>
                  )}
                </div>
              ))
            )}
          </TabsContent>
        </Tabs>
      </PopoverContent>
    </Popover>
  );
}
