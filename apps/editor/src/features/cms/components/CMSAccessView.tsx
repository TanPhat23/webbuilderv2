import React, { useState } from "react";
import { toast } from "sonner";
import { Check, Copy, Globe, Lock, Sparkles, Terminal } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { normalizeAllowedRoles } from "@webbuilder/site-runtime/auth";
import { cn } from "@webbuilder/site-runtime/lib/utils";
import { useCMSContext } from "../provider/CMSProvider";
import type {
  AccessMode,
  ContentAccessPolicy,
} from "../interfaces/cms.interface";
import { buildPublicCollectionEndpoint } from "../services/webhook.service";

const POLICY_OPS: ReadonlyArray<{
  readonly key: keyof ContentAccessPolicy;
  readonly label: string;
  readonly hint: string;
}> = [
  { key: "read", label: "Read", hint: "Who can list and view items" },
  { key: "create", label: "Create", hint: "Who can submit new items" },
  { key: "update", label: "Update", hint: "Who can edit existing items" },
  { key: "delete", label: "Delete", hint: "Who can remove items" },
];

const POLICY_MODES: ReadonlyArray<{
  readonly value: AccessMode;
  readonly label: string;
}> = [
  { value: "none", label: "Private (Editor only)" },
  { value: "public", label: "Public (Anyone)" },
  { value: "authenticated", label: "Signed-in users" },
  { value: "owner", label: "Record owner only" },
];

type McpPayloadMode = "list_items" | "upsert_items";

interface CMSAccessViewProps {
  readonly projectId?: string;
  readonly onOpenMcp?: () => void;
}

function resolveApiOrigin(): string {
  const envUrl = import.meta.env.VITE_API_URL;
  return typeof envUrl === "string" && envUrl.length > 0
    ? envUrl
    : "http://localhost:8080";
}

function sampleValueForFieldType(fieldType: string): string {
  switch (fieldType) {
    case "richtext":
      return "<p>Rich text content</p>";
    case "boolean":
      return "true";
    case "number":
      return "42";
    case "date":
      return "2026-11-25";
    case "email":
      return "hello@example.com";
    case "url":
      return "https://example.com";
    default:
      return "Sample value";
  }
}

export function CMSAccessView({
  projectId,
  onOpenMcp,
}: CMSAccessViewProps): React.ReactElement | null {
  const { selectedType, contentFields, updateTypeMutation } = useCMSContext();
  const [copiedKey, setCopiedKey] = useState<"url" | "snippet" | "mcp" | null>(
    null,
  );
  const [mcpMode, setMcpMode] = useState<McpPayloadMode>("list_items");
  const copiedUrl = copiedKey === "url";
  const copiedSnippet = copiedKey === "snippet";
  const copiedMcpPayload = copiedKey === "mcp";

  if (!selectedType) {
    return null;
  }

  const publicRead = selectedType.publicRead ?? true;
  const publicCreate = selectedType.publicCreate ?? false;
  const defaultPublished = selectedType.defaultPublished ?? false;
  const authRead = selectedType.authRead ?? false;
  const authCreate = selectedType.authCreate ?? false;
  const ownerScoped = selectedType.ownerScoped ?? false;
  const allowedReadRoles = selectedType.allowedReadRoles ?? [];
  const allowedCreateRoles = selectedType.allowedCreateRoles ?? [];

  const effectiveProjectId = projectId ?? selectedType.projectId ?? "";
  const collectionRef = selectedType.slug || selectedType.id;
  const endpointUrl = effectiveProjectId
    ? buildPublicCollectionEndpoint(
        resolveApiOrigin(),
        effectiveProjectId,
        collectionRef,
      )
    : "";

  const snippet = endpointUrl
    ? `const response = await fetch("${endpointUrl}");\nconst { items } = await response.json();`
    : "";

  const sampleFields: Record<string, string> = Object.fromEntries(
    contentFields.map((field) => [
      field.name,
      sampleValueForFieldType(field.type),
    ]),
  );

  const mcpPayload = effectiveProjectId
    ? JSON.stringify(
        mcpMode === "list_items"
          ? {
              tool: "list_items",
              arguments: {
                projectId: effectiveProjectId,
                collection: collectionRef,
                publishedOnly: true,
                limit: 50,
              },
            }
          : {
              tool: "upsert_items",
              arguments: {
                projectId: effectiveProjectId,
                collection: collectionRef,
                items: [
                  {
                    title: "Example item",
                    slug: "example-item",
                    published: true,
                    fields: sampleFields,
                  },
                ],
              },
            },
        null,
        2,
      )
    : "";

  const handleToggle = (
    field:
      | "publicRead"
      | "publicCreate"
      | "defaultPublished"
      | "authRead"
      | "authCreate"
      | "ownerScoped",
    value: boolean,
  ): void => {
    const patch: Record<string, boolean> = { [field]: value };
    if ((field === "ownerScoped" || field === "authRead") && value && publicRead) {
      patch.publicRead = false;
    }
    updateTypeMutation.mutate(
      { id: selectedType.id, data: patch },
      {
        onSuccess: () => toast.success("Collection access policy updated"),
        onError: () => toast.error("Failed to update access policy"),
      },
    );
  };

  const handleRolesUpdate = (
    field: "allowedReadRoles" | "allowedCreateRoles",
    raw: string,
  ): void => {
    updateTypeMutation.mutate(
      { id: selectedType.id, data: { [field]: normalizeAllowedRoles(raw) } },
      {
        onSuccess: () => toast.success("Collection role policy updated"),
        onError: () => toast.error("Failed to update role policy"),
      },
    );
  };

  const copyToClipboard = async (
    key: "url" | "snippet" | "mcp",
    text: string,
    successMsg: string,
    errorMsg: string,
  ): Promise<void> => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      toast.success(successMsg);
      window.setTimeout(
        () => setCopiedKey((current) => (current === key ? null : current)),
        2000,
      );
    } catch {
      toast.error(errorMsg);
    }
  };

  const effectivePolicy: ContentAccessPolicy = selectedType.accessPolicy ?? {
    read: {
      mode: publicRead
        ? "public"
        : authRead && ownerScoped
          ? "owner"
          : authRead
            ? "authenticated"
            : "none",
    },
    create: {
      mode: publicCreate ? "public" : authCreate ? "authenticated" : "none",
    },
    update: { mode: ownerScoped ? "owner" : "none" },
    delete: { mode: ownerScoped ? "owner" : "none" },
  };

  const handlePolicyModeChange = (
    op: keyof ContentAccessPolicy,
    mode: AccessMode,
  ): void => {
    const nextPolicy: ContentAccessPolicy = {
      ...effectivePolicy,
      [op]: { mode },
    };
    updateTypeMutation.mutate(
      { id: selectedType.id, data: { accessPolicy: nextPolicy } },
      {
        onSuccess: () => toast.success(`Updated ${op} access policy`),
        onError: () => toast.error("Failed to update access policy"),
      },
    );
  };

  return (
    <div className="flex-1 overflow-y-auto p-6">
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
        <div className="flex flex-col gap-2">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <Lock className="size-4 text-muted-foreground" />
            4-Operation Access Matrix
          </h3>
          <div className="divide-y divide-border/50 rounded-xl border border-border/60 bg-card/40">
            {POLICY_OPS.map((op) => (
              <div
                key={op.key}
                className="flex items-center justify-between gap-4 px-4 py-3"
              >
                <div>
                  <div className="text-xs font-medium text-foreground">
                    {op.label}
                  </div>
                  <div className="text-[11px] text-muted-foreground">
                    {op.hint}
                  </div>
                </div>
                <select
                  aria-label={`${op.label} access mode`}
                  value={effectivePolicy[op.key].mode}
                  disabled={updateTypeMutation.isPending}
                  onChange={(e) =>
                    handlePolicyModeChange(op.key, e.target.value as AccessMode)
                  }
                  className="h-8 rounded-md border border-input bg-background px-2.5 text-xs outline-none focus:ring-1 focus:ring-ring"
                >
                  {POLICY_MODES.map((m) => (
                    <option key={m.value} value={m.value}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <Globe className="size-4 text-muted-foreground" />
            Advanced &amp; Legacy Flags
          </h3>
          <div className="divide-y divide-border/50 rounded-xl border border-border/60 bg-card/40">
            <div className="flex items-center justify-between gap-4 px-5 py-4">
              <div className="flex flex-col gap-0.5">
                <Label
                  htmlFor="cms-access-public-read"
                  className="text-sm font-medium"
                >
                  Public Read
                </Label>
                <span className="text-xs text-muted-foreground">
                  Allow published items in this collection to be fetched over
                  the public GET API.
                </span>
              </div>
              <Switch
                id="cms-access-public-read"
                checked={publicRead}
                onCheckedChange={(checked) =>
                  handleToggle("publicRead", checked)
                }
              />
            </div>

            <div className="flex items-center justify-between gap-4 px-5 py-4">
              <div className="flex flex-col gap-0.5">
                <Label
                  htmlFor="cms-access-public-create"
                  className="text-sm font-medium"
                >
                  Public Form Submit
                </Label>
                <span className="text-xs text-muted-foreground">
                  Accept unauthenticated POST submissions from published site
                  forms.
                </span>
              </div>
              <Switch
                id="cms-access-public-create"
                checked={publicCreate}
                onCheckedChange={(checked) =>
                  handleToggle("publicCreate", checked)
                }
              />
            </div>

            {(publicCreate || authCreate) && (
              <div className="flex items-center justify-between gap-4 px-5 py-4">
                <div className="flex flex-col gap-0.5">
                  <Label
                    htmlFor="cms-access-default-published"
                    className="text-sm font-medium"
                  >
                    Auto-Publish Submissions
                  </Label>
                  <span className="text-xs text-muted-foreground">
                    Immediately publish new form submissions instead of saving
                    them as drafts.
                  </span>
                </div>
                <Switch
                  id="cms-access-default-published"
                  checked={defaultPublished}
                  onCheckedChange={(checked) =>
                    handleToggle("defaultPublished", checked)
                  }
                />
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <Lock className="size-4 text-muted-foreground" />
            Site Visitor Auth &amp; User Scoping
          </h3>
          <div className="divide-y divide-border/50 rounded-xl border border-border/60 bg-card/40">
            <div className="flex items-center justify-between gap-4 px-5 py-4">
              <div className="flex flex-col gap-0.5">
                <Label
                  htmlFor="cms-access-auth-read"
                  className="text-sm font-medium"
                >
                  Signed-In Visitor Read
                </Label>
                <span className="text-xs text-muted-foreground">
                  Allow authenticated Supabase site visitors to read items even
                  when Public Read is off.
                </span>
              </div>
              <Switch
                id="cms-access-auth-read"
                checked={authRead}
                onCheckedChange={(checked) => handleToggle("authRead", checked)}
              />
            </div>

            {authRead && (
              <div className="flex flex-col gap-1.5 px-5 py-3">
                <Label
                  htmlFor="cms-access-read-roles"
                  className="text-xs font-medium"
                >
                  Allowed Read Roles (optional)
                </Label>
                <Input
                  key={`read-roles-${selectedType.id}-${allowedReadRoles.join(",")}`}
                  id="cms-access-read-roles"
                  defaultValue={allowedReadRoles.join(", ")}
                  placeholder="member, vip, admin"
                  className="h-8 font-mono text-xs"
                  onBlur={(event) => {
                    const next = normalizeAllowedRoles(event.target.value);
                    if (next.join(",") !== allowedReadRoles.join(",")) {
                      handleRolesUpdate("allowedReadRoles", event.target.value);
                    }
                  }}
                />
                <span className="text-[11px] text-muted-foreground">
                  Comma-separated roles from Supabase app_metadata. Leave empty
                  for any signed-in visitor.
                </span>
              </div>
            )}

            <div className="flex items-center justify-between gap-4 px-5 py-4">
              <div className="flex flex-col gap-0.5">
                <Label
                  htmlFor="cms-access-auth-create"
                  className="text-sm font-medium"
                >
                  Signed-In Visitor Submit
                </Label>
                <span className="text-xs text-muted-foreground">
                  Require a signed-in site visitor to submit forms to this
                  collection and record their user ID.
                </span>
              </div>
              <Switch
                id="cms-access-auth-create"
                checked={authCreate}
                onCheckedChange={(checked) =>
                  handleToggle("authCreate", checked)
                }
              />
            </div>

            {authCreate && (
              <div className="flex flex-col gap-1.5 px-5 py-3">
                <Label
                  htmlFor="cms-access-create-roles"
                  className="text-xs font-medium"
                >
                  Allowed Submit Roles (optional)
                </Label>
                <Input
                  key={`create-roles-${selectedType.id}-${allowedCreateRoles.join(",")}`}
                  id="cms-access-create-roles"
                  defaultValue={allowedCreateRoles.join(", ")}
                  placeholder="member, vip"
                  className="h-8 font-mono text-xs"
                  onBlur={(event) => {
                    const next = normalizeAllowedRoles(event.target.value);
                    if (next.join(",") !== allowedCreateRoles.join(",")) {
                      handleRolesUpdate("allowedCreateRoles", event.target.value);
                    }
                  }}
                />
              </div>
            )}

            <div className="flex items-center justify-between gap-4 px-5 py-4">
              <div className="flex flex-col gap-0.5">
                <Label
                  htmlFor="cms-access-owner-scoped"
                  className="text-sm font-medium"
                >
                  Owner-Only Items (User-Scoped)
                </Label>
                <span className="text-xs text-muted-foreground">
                  Restrict reads and deletes to items submitted by the currently
                  signed-in visitor.
                </span>
              </div>
              <Switch
                id="cms-access-owner-scoped"
                checked={ownerScoped}
                onCheckedChange={(checked) =>
                  handleToggle("ownerScoped", checked)
                }
              />
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <Terminal className="size-4 text-muted-foreground" />
            Public API Endpoint
          </h3>
          <div className="flex flex-col gap-4 rounded-xl border border-border/60 bg-card/40 p-5">
            {endpointUrl ? (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  {publicRead && (
                    <Badge variant="secondary" className="font-mono text-[10px]">
                      GET
                    </Badge>
                  )}
                  {authRead && (
                    <Badge variant="secondary" className="font-mono text-[10px]">
                      AUTH GET
                    </Badge>
                  )}
                  {publicCreate && (
                    <Badge variant="secondary" className="font-mono text-[10px]">
                      POST
                    </Badge>
                  )}
                  {authCreate && (
                    <Badge variant="secondary" className="font-mono text-[10px]">
                      AUTH POST
                    </Badge>
                  )}
                  {ownerScoped && (
                    <Badge variant="outline" className="font-mono text-[10px]">
                      OWNER SCOPED
                    </Badge>
                  )}
                  {!publicRead && !publicCreate && !authRead && !authCreate && (
                    <Badge variant="outline" className="text-[10px]">
                      Private
                    </Badge>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <code className="flex-1 truncate rounded-lg border border-border/60 bg-background px-3 py-2 font-mono text-xs text-foreground">
                    {endpointUrl}
                  </code>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="shrink-0 gap-1.5"
                    onClick={() =>
                      void copyToClipboard(
                        "url",
                        endpointUrl,
                        "Public API URL copied",
                        "Could not copy API URL",
                      )
                    }
                  >
                    {copiedUrl ? (
                      <Check className="size-3.5" />
                    ) : (
                      <Copy className="size-3.5" />
                    )}
                    {copiedUrl ? "Copied" : "Copy"}
                  </Button>
                </div>

                <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-muted-foreground">
                      Quick fetch example
                    </span>
                    <Button
                      type="button"
                      size="xs"
                      variant="ghost"
                      className="gap-1 text-muted-foreground hover:text-foreground"
                      onClick={() =>
                        void copyToClipboard(
                          "snippet",
                          snippet,
                          "Fetch snippet copied",
                          "Could not copy snippet",
                        )
                      }
                    >
                      {copiedSnippet ? (
                        <Check className="size-3" />
                      ) : (
                        <Copy className="size-3" />
                      )}
                      {copiedSnippet ? "Copied" : "Copy code"}
                    </Button>
                  </div>
                  <pre className="overflow-x-auto rounded-lg border border-border/60 bg-background p-3 font-mono text-xs leading-relaxed text-foreground">
                    <code>{snippet}</code>
                  </pre>
                </div>
              </>
            ) : (
              <p className="text-xs text-muted-foreground">
                Save or open this collection inside a project to view its public
                API endpoint.
              </p>
            )}
          </div>
        </div>

        {effectiveProjectId && (
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-foreground">
                <Sparkles className="size-4 text-muted-foreground" />
                MCP Tool Payloads
              </h3>
              {onOpenMcp && (
                <Button
                  type="button"
                  size="xs"
                  variant="ghost"
                  className="gap-1.5 text-muted-foreground hover:text-foreground"
                  onClick={onOpenMcp}
                >
                  <Terminal className="size-3" />
                  Connect MCP
                </Button>
              )}
            </div>
            <div className="flex flex-col gap-3 rounded-xl border border-border/60 bg-card/40 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex items-center gap-1 rounded-lg bg-muted/60 p-1">
                  <button
                    type="button"
                    onClick={() => setMcpMode("list_items")}
                    className={cn(
                      "rounded-md px-2.5 py-1 font-mono text-[11px] font-medium transition-colors",
                      mcpMode === "list_items"
                        ? "bg-background text-foreground shadow-xs"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    list_items
                  </button>
                  <button
                    type="button"
                    onClick={() => setMcpMode("upsert_items")}
                    className={cn(
                      "rounded-md px-2.5 py-1 font-mono text-[11px] font-medium transition-colors",
                      mcpMode === "upsert_items"
                        ? "bg-background text-foreground shadow-xs"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    upsert_items
                  </button>
                </div>

                <Button
                  type="button"
                  size="xs"
                  variant="ghost"
                  className="gap-1 text-muted-foreground hover:text-foreground"
                  onClick={() =>
                    void copyToClipboard(
                      "mcp",
                      mcpPayload,
                      "MCP payload copied",
                      "Could not copy MCP payload",
                    )
                  }
                >
                  {copiedMcpPayload ? (
                    <Check className="size-3" />
                  ) : (
                    <Copy className="size-3" />
                  )}
                  {copiedMcpPayload ? "Copied" : "Copy payload"}
                </Button>
              </div>

              <pre className="overflow-x-auto rounded-lg border border-border/60 bg-background p-3 font-mono text-xs leading-relaxed text-foreground">
                <code>{mcpPayload}</code>
              </pre>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
