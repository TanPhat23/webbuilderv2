import { useState, type ChangeEvent, type ReactElement, type ReactNode } from "react";
import {
  Braces,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  RotateCcw,
  Terminal,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  DEFAULT_THEME_TOKENS,
  parseImportedThemeJson,
  type ThemeTokens,
} from "../../constants/themePresets";
import { generateDesignSystemCSS } from "../../utils/designSystemUtils";
import type { ProjectSettingsState } from "../../utils/projectSettingsState";

interface TokensMcpTabProps {
  readonly projectId: string;
  readonly state: Readonly<ProjectSettingsState>;
  readonly disabled?: boolean;
  readonly mcpConnectPanel?: ReactNode;
  readonly onApplyThemeTokens: (tokens: ThemeTokens) => void;
  readonly onAutoCreateComponentsChange?: (enabled: boolean) => void;
}

function buildThemeJsonObject(state: Readonly<ProjectSettingsState>): Record<string, unknown> {
  return {
    ...state.selectedColors,
    fontFamily: state.fontFamily,
    letterTracking: state.letterTracking,
    borderRadius: state.borderRadius,
    spacing: state.spacing,
    shadowStyle: state.shadowStyle,
  };
}

function copyText(text: string, label: string, onCopied?: () => void): void {
  void navigator.clipboard.writeText(text).then(
    () => {
      toast.success(`${label} copied`);
      onCopied?.();
    },
    () => toast.error(`Could not copy ${label.toLowerCase()}`),
  );
}

export function TokensMcpTab({
  projectId,
  state,
  disabled = false,
  mcpConnectPanel,
  onApplyThemeTokens,
  onAutoCreateComponentsChange,
}: TokensMcpTabProps): ReactElement {
  const [importText, setImportText] = useState("");
  const [importOpen, setImportOpen] = useState(false);
  const [payloadOpen, setPayloadOpen] = useState(false);
  const [copiedKey, setCopiedKey] = useState<"json" | "css" | "mcp" | null>(null);

  const themeJson = JSON.stringify(buildThemeJsonObject(state), null, 2);
  const cssVariables = generateDesignSystemCSS({
    colors: state.selectedColors,
    fontFamily: state.fontFamily,
    letterTracking: state.letterTracking,
    borderRadius: state.borderRadius,
    spacing: state.spacing,
    shadowStyle: state.shadowStyle,
  });

  const mcpSnippet = JSON.stringify(
    {
      tool: "set_project_style",
      arguments: {
        projectId,
        theme: buildThemeJsonObject(state),
      },
    },
    null,
    2,
  );

  const markCopied = (key: "json" | "css" | "mcp"): void => {
    setCopiedKey(key);
    setTimeout(() => setCopiedKey((current) => (current === key ? null : current)), 1500);
  };

  const handleImport = (): void => {
    const trimmed = importText.trim();
    if (!trimmed) {
      toast.error("Paste theme JSON to import");
      return;
    }
    const result = parseImportedThemeJson(trimmed, {
      colors: state.selectedColors,
      fontFamily: state.fontFamily,
      letterTracking: state.letterTracking,
      borderRadius: state.borderRadius,
      spacing: state.spacing,
      shadowStyle: state.shadowStyle,
    });
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    onApplyThemeTokens(result.value);
    setImportText("");
    setImportOpen(false);
    toast.success("Theme tokens applied to draft");
  };

  const handleDownloadJson = (): void => {
    const blob = new Blob([themeJson], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${state.subdomain || "project"}-theme.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex flex-col gap-5">
      <Card>
        <CardHeader className="pb-4">
          <CardTitle className="flex items-center gap-2 text-base">
            <Terminal className="size-4 text-primary" />
            Agent &amp; MCP Access
          </CardTitle>
          <CardDescription>
            Connect Claude Code, Codex, Antigravity, or OpenCode to edit pages, CMS data, and theme tokens.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {mcpConnectPanel}

          {onAutoCreateComponentsChange && (
            <div className="flex items-center justify-between gap-4 rounded-xl border border-border/70 bg-muted/20 px-4 py-3">
              <div className="flex flex-col gap-0.5">
                <Label htmlFor="auto-create-components" className="text-xs font-medium">
                  Auto-create reusable components
                </Label>
                <p className="text-[11px] text-muted-foreground">
                  Turn local TSX helper components into shared project components automatically.
                </p>
              </div>
              <Switch
                id="auto-create-components"
                checked={state.autoCreateComponents ?? true}
                disabled={disabled}
                onCheckedChange={onAutoCreateComponentsChange}
              />
            </div>
          )}

          <Collapsible open={payloadOpen} onOpenChange={setPayloadOpen}>
            <CollapsibleTrigger asChild>
              <button
                type="button"
                className="flex w-full items-center justify-between rounded-lg border border-border/60 bg-muted/20 px-3 py-2 text-left text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
              >
                <span>
                  Advanced: View raw{" "}
                  <code className="font-mono text-foreground">set_project_style</code>{" "}
                  payload
                </span>
                {payloadOpen ? (
                  <ChevronUp className="size-3.5 shrink-0" />
                ) : (
                  <ChevronDown className="size-3.5 shrink-0" />
                )}
              </button>
            </CollapsibleTrigger>
            <CollapsibleContent className="mt-2 flex flex-col gap-2">
              <div className="flex justify-end">
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  onClick={() => copyText(mcpSnippet, "MCP payload", () => markCopied("mcp"))}
                  className="gap-1 text-[11px]"
                >
                  {copiedKey === "mcp" ? (
                    <Check className="size-3" />
                  ) : (
                    <Copy className="size-3" />
                  )}
                  Copy payload
                </Button>
              </div>
              <pre className="max-h-48 overflow-auto rounded-lg border border-border bg-muted/35 p-3 font-mono text-[11px] leading-relaxed text-foreground">
                {mcpSnippet}
              </pre>
            </CollapsibleContent>
          </Collapsible>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <Braces className="size-4 text-primary" />
                Theme Tokens
              </CardTitle>
              <CardDescription className="mt-1">
                Export or import design system colors, typography, radius, and spacing.
              </CardDescription>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={disabled}
              onClick={() => onApplyThemeTokens(DEFAULT_THEME_TOKENS)}
              className="h-7 gap-1 px-2 text-xs text-muted-foreground"
            >
              <RotateCcw className="size-3.5" />
              Reset
            </Button>
          </div>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => copyText(themeJson, "Theme JSON", () => markCopied("json"))}
            >
              {copiedKey === "json" ? (
                <Check data-icon="inline-start" />
              ) : (
                <Copy data-icon="inline-start" />
              )}
              Copy JSON
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => copyText(cssVariables.trim(), "CSS Variables", () => markCopied("css"))}
            >
              {copiedKey === "css" ? (
                <Check data-icon="inline-start" />
              ) : (
                <Copy data-icon="inline-start" />
              )}
              Copy CSS variables
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleDownloadJson}
            >
              <Download data-icon="inline-start" />
              Download JSON
            </Button>
            <Button
              type="button"
              variant={importOpen ? "secondary" : "ghost"}
              size="sm"
              onClick={() => setImportOpen((prev) => !prev)}
            >
              <Upload data-icon="inline-start" />
              Import JSON
            </Button>
          </div>

          {importOpen && (
            <div className="flex flex-col gap-2 border-t border-border/60 pt-3">
              <Label htmlFor="import-theme-json" className="text-xs">
                Paste theme JSON
              </Label>
              <Textarea
                id="import-theme-json"
                value={importText}
                disabled={disabled}
                onChange={(event: ChangeEvent<HTMLTextAreaElement>) =>
                  setImportText(event.target.value)
                }
                placeholder='{"primary":"#6366f1","fontFamily":"Inter","borderRadius":10}'
                spellCheck={false}
                className="min-h-24 font-mono text-xs"
              />
              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setImportOpen(false)}
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  size="sm"
                  disabled={disabled || importText.trim().length === 0}
                  onClick={handleImport}
                >
                  Apply theme JSON
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
