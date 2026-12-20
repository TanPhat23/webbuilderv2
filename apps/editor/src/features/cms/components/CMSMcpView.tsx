import React, { useState } from "react";
import { toast } from "sonner";
import { Check, ChevronDown, ChevronUp, Copy, Plug } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";

interface CMSMcpViewProps {
  readonly projectId?: string;
  readonly mcpConnectPanel?: React.ReactNode;
}

type McpToolCategory = "Data" | "Webhooks";

interface McpToolDoc {
  readonly name: string;
  readonly category: McpToolCategory;
  readonly description: string;
}

const CMS_MCP_TOOLS: readonly McpToolDoc[] = [
  {
    name: "list_collections",
    category: "Data",
    description: "List all collections and their schemas in this project.",
  },
  {
    name: "create_collection",
    category: "Data",
    description: "Create a new collection with typed fields and access rules.",
  },
  {
    name: "list_items",
    category: "Data",
    description: "Query items in a collection with flattened field values.",
  },
  {
    name: "upsert_items",
    category: "Data",
    description: "Create or update collection items by id or slug.",
  },
  {
    name: "create_webhook",
    category: "Webhooks",
    description: "Register a signed HMAC-SHA256 webhook for collection events.",
  },
  {
    name: "list_webhook_deliveries",
    category: "Webhooks",
    description: "Inspect recent webhook delivery attempts and HTTP statuses.",
  },
];

function buildStarterCall(projectId?: string): string {
  return JSON.stringify(
    {
      tool: "list_collections",
      arguments: {
        projectId: projectId ?? "<project-id>",
      },
    },
    null,
    2,
  );
}

export function CMSMcpView({
  projectId,
  mcpConnectPanel,
}: CMSMcpViewProps): React.ReactElement {
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [copiedStarter, setCopiedStarter] = useState(false);

  const starterCall = buildStarterCall(projectId);

  const handleCopyStarter = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(starterCall);
      setCopiedStarter(true);
      toast.success("Starter call copied");
      window.setTimeout(() => setCopiedStarter(false), 2000);
    } catch {
      toast.error("Could not copy starter call");
    }
  };

  return (
    <div className="flex-1 overflow-y-auto p-6">
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-5">
        <div className="overflow-hidden rounded-xl border border-border/80 bg-card">
          <div className="border-b border-border/60 px-5 py-4">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <Plug className="size-4 text-primary" />
              Agent &amp; MCP Access
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
              Connect Claude Code, Codex, Antigravity, or OpenCode to inspect collections,
              update CMS items, and manage webhooks directly.
            </p>
          </div>
          <div className="p-5">
            {mcpConnectPanel ?? (
              <p className="text-xs text-muted-foreground">
                Open this project in the editor to generate or manage personal MCP tokens.
              </p>
            )}
          </div>
        </div>

        <Collapsible
          open={advancedOpen}
          onOpenChange={setAdvancedOpen}
          className="overflow-hidden rounded-xl border border-border/70 bg-muted/15"
        >
          <CollapsibleTrigger asChild>
            <button
              type="button"
              className="flex w-full items-center justify-between gap-2 px-5 py-3 text-left text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
            >
              <span>Advanced: Tool reference &amp; starter payload</span>
              {advancedOpen ? (
                <ChevronUp className="size-3.5 shrink-0" />
              ) : (
                <ChevronDown className="size-3.5 shrink-0" />
              )}
            </button>
          </CollapsibleTrigger>
          <CollapsibleContent className="border-t border-border/60">
            <div className="divide-y divide-border/50">
              {CMS_MCP_TOOLS.map((tool) => (
                <div
                  key={tool.name}
                  className="flex flex-col gap-1 px-5 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4"
                >
                  <div className="flex items-center gap-2">
                    <Badge
                      variant="secondary"
                      className="font-mono text-[11px] font-medium"
                    >
                      {tool.name}
                    </Badge>
                    <Badge variant="outline" className="text-[10px]">
                      {tool.category}
                    </Badge>
                  </div>
                  <p className="text-xs text-muted-foreground sm:text-right">
                    {tool.description}
                  </p>
                </div>
              ))}
            </div>

            <div className="flex flex-col gap-2 border-t border-border/60 p-5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">
                  Starter tool call
                </span>
                <Button
                  type="button"
                  size="xs"
                  variant="ghost"
                  className="gap-1 text-muted-foreground hover:text-foreground"
                  onClick={() => void handleCopyStarter()}
                >
                  {copiedStarter ? (
                    <Check className="size-3" />
                  ) : (
                    <Copy className="size-3" />
                  )}
                  {copiedStarter ? "Copied" : "Copy call"}
                </Button>
              </div>
              <pre className="overflow-x-auto rounded-lg border border-border/60 bg-background p-3 font-mono text-xs leading-relaxed text-foreground">
                <code>{starterCall}</code>
              </pre>
            </div>
          </CollapsibleContent>
        </Collapsible>
      </div>
    </div>
  );
}
