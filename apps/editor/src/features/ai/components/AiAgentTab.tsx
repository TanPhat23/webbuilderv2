import { useCallback, useEffect, useState, type ReactElement } from "react";
import { useAuth } from "@/features/auth/context/AuthContext";
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  KeyRound,
  RefreshCw,
  Terminal,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { useAgentActivity } from "@/features/agent/activity";
import {
  antigravityConfig,
  claudeCodeCommand,
  codexCommand,
  connectionStatus,
  openCodeConfig,
} from "@/features/agent/connectCommands";
import {
  agentTokenService,
  type AgentTokenInfo,
  type CreatedAgentToken,
} from "@/features/agent/services/agentTokens.service";
import { cn } from "@webbuilder/site-runtime/lib/utils";
import {
  deleteApiProvider,
  listApiProviders,
  saveApiProvider,
  testApiProvider,
} from "../providers/apiKeyProvider";
import {
  detectBridgePlatform,
  discoverBridgeProviders,
  getBridgeLaunchCommand,
  type BridgePlatform,
} from "../providers/localBridgeProvider";
import { useProviderStore } from "../providers/providerStore";
import {
  API_PROVIDER_META,
  type ApiProviderSlug,
} from "../providers/types";
import type { AiElementContext } from "../types";
import { buildElementContextSummary } from "../utils/aiChatUtils";

export type ConnectMode = "api" | "cli" | "mcp";

type McpClientId = "claude" | "codex" | "antigravity" | "opencode";

interface McpClientOption {
  readonly id: McpClientId;
  readonly shortLabel: string;
  readonly label: string;
  readonly hint: string;
  readonly multiline: boolean;
  readonly buildSnippet: (mcpUrl: string, token: string) => string;
}

const MCP_CLIENTS: readonly McpClientOption[] = [
  {
    id: "claude",
    shortLabel: "Claude",
    label: "Claude Code",
    hint: "Run in your terminal to register the MCP server.",
    multiline: false,
    buildSnippet: claudeCodeCommand,
  },
  {
    id: "codex",
    shortLabel: "Codex",
    label: "Codex",
    hint: "Run in your terminal, then start Codex in the same shell.",
    multiline: false,
    buildSnippet: codexCommand,
  },
  {
    id: "antigravity",
    shortLabel: "Antig.",
    label: "Antigravity",
    hint: "Add to ~/.gemini/config/mcp_config.json.",
    multiline: true,
    buildSnippet: antigravityConfig,
  },
  {
    id: "opencode",
    shortLabel: "OpenCode",
    label: "OpenCode",
    hint: "Add to opencode.json or ~/.config/opencode/opencode.json.",
    multiline: true,
    buildSnippet: openCodeConfig,
  },
];

const SHORT_API_LABELS: Readonly<Record<ApiProviderSlug, string>> = {
  anthropic: "Anthropic",
  openai: "OpenAI",
  gemini: "Gemini",
  openrouter: "OpenRouter",
  "openai-compat": "Custom API",
};

interface AiAgentTabProps {
  readonly selectedElement?: AiElementContext;
  readonly initialMode?: ConnectMode;
}

export function AiAgentTab({
  selectedElement,
  initialMode = "api",
}: AiAgentTabProps): ReactElement {
  const { getToken } = useAuth();
  const {
    bridgeUrl,
    bridgeToken,
    rememberBridgeToken,
    bridgeState,
    bridgeError,
    bridgeProviders,
    apiProviders,
    selectedProviderId,
    modelOverrides,
    attachMcp,
    mcpToken,
    setBridgeUrl,
    setBridgeToken,
    setRememberBridgeToken,
    setBridgeStatus,
    setApiProviders,
    setSelectedProviderId,
    setModelOverride,
    setAttachMcp,
    setMcpCredentials,
  } = useProviderStore();

  const lastAt = useAgentActivity((s) => s.lastAt);
  const editing = useAgentActivity((s) => s.editing);
  const mcpStatus = connectionStatus(editing, lastAt);
  const mcpConnected = mcpStatus.label !== "Not connected";

  const [mode, setMode] = useState<ConnectMode>(initialMode);

  // API key state
  const [apiSlug, setApiSlug] = useState<ApiProviderSlug>("anthropic");
  const [apiKeyInput, setApiKeyInput] = useState("");
  const [apiBaseUrlInput, setApiBaseUrlInput] = useState("");
  const [apiModelInput, setApiModelInput] = useState("");
  const [advApiOpen, setAdvApiOpen] = useState(false);
  const [savingApi, setSavingApi] = useState(false);
  const [testingSlug, setTestingSlug] = useState<ApiProviderSlug | null>(null);

  // Local CLI bridge state
  const [platform, setPlatform] = useState<BridgePlatform>(() =>
    detectBridgePlatform(),
  );
  const [copiedLaunch, setCopiedLaunch] = useState(false);
  const [bridgeAdvOpen, setBridgeAdvOpen] = useState(false);
  const [mintingMcp, setMintingMcp] = useState(false);

  // External MCP agent state
  const [tokens, setTokens] = useState<readonly AgentTokenInfo[]>([]);
  const [tokenName, setTokenName] = useState("My laptop");
  const [creatingToken, setCreatingToken] = useState(false);
  const [createdToken, setCreatedToken] = useState<CreatedAgentToken | null>(null);
  const [clientId, setClientId] = useState<McpClientId>("claude");
  const [copiedSnippet, setCopiedSnippet] = useState(false);
  const [copiedContext, setCopiedContext] = useState(false);

  const selectedApiMeta =
    API_PROVIDER_META.find((m) => m.slug === apiSlug) ?? API_PROVIDER_META[0];
  const activeClient =
    MCP_CLIENTS.find((c) => c.id === clientId) ?? MCP_CLIENTS[0];
  const configuredApiProviders = apiProviders.filter((p) => p.configured);
  const launchCommand = getBridgeLaunchCommand(platform);
  const currentModelOverride = selectedProviderId
    ? modelOverrides[selectedProviderId] ?? ""
    : "";

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  const refreshApiProviders = useCallback(async (): Promise<void> => {
    try {
      const token = (await getToken()) ?? undefined;
      const list = await listApiProviders(token);
      setApiProviders(list);
    } catch {
      // Backend API key store may be unavailable in test/dev environments.
    }
  }, [getToken, setApiProviders]);

  const refreshTokens = useCallback(async (): Promise<void> => {
    try {
      const list = await agentTokenService.list((await getToken()) ?? undefined);
      setTokens(list);
    } catch {
      // Ignore silent load errors when unauthenticated.
    }
  }, [getToken]);

  useEffect(() => {
    if (mode === "api") void refreshApiProviders();
    if (mode === "mcp") void refreshTokens();
  }, [mode, refreshApiProviders, refreshTokens]);

  const copyWithFeedback = async (
    text: string,
    label: string,
    onDone: (val: boolean) => void,
  ): Promise<void> => {
    try {
      await navigator.clipboard.writeText(text);
      onDone(true);
      toast.success(label);
      window.setTimeout(() => onDone(false), 1600);
    } catch {
      toast.error("Could not copy to clipboard");
    }
  };

  const handleSaveApiKey = async (): Promise<void> => {
    if (!apiKeyInput.trim()) return;
    setSavingApi(true);
    try {
      const token = (await getToken()) ?? undefined;
      await saveApiProvider(
        apiSlug,
        {
          apiKey: apiKeyInput.trim(),
          baseUrl: selectedApiMeta.requiresBaseUrl
            ? apiBaseUrlInput.trim()
            : undefined,
          defaultModel: apiModelInput.trim() || selectedApiMeta.defaultModel,
        },
        token,
      );
      setApiKeyInput("");
      await refreshApiProviders();
      setSelectedProviderId(`api:${apiSlug}`);
      toast.success(`Saved & selected ${SHORT_API_LABELS[apiSlug]}`);
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : "Could not save API key",
      );
    } finally {
      setSavingApi(false);
    }
  };

  const handleTestApiKey = async (slug: ApiProviderSlug): Promise<void> => {
    setTestingSlug(slug);
    try {
      const token = (await getToken()) ?? undefined;
      const result = await testApiProvider(slug, token);
      if (result.ok) {
        toast.success(result.message);
      } else {
        toast.error(result.message);
      }
    } finally {
      setTestingSlug(null);
    }
  };

  const handleDeleteApiKey = async (slug: ApiProviderSlug): Promise<void> => {
    try {
      const token = (await getToken()) ?? undefined;
      await deleteApiProvider(slug, token);
      await refreshApiProviders();
      if (selectedProviderId === `api:${slug}`) {
        setSelectedProviderId(null);
      }
      toast.success("Removed API key");
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : "Could not remove API key",
      );
    }
  };

  const handleConnectBridge = async (): Promise<void> => {
    setBridgeStatus("connecting");
    const result = await discoverBridgeProviders(bridgeUrl, bridgeToken);
    if (result.ok) {
      setBridgeStatus("connected", result.providers, null);
      const readyCount = result.providers.filter((p) => p.available).length;
      toast.success(
        readyCount > 0
          ? `Connected — found ${readyCount} local CLI${readyCount === 1 ? "" : "s"}.`
          : "Bridge connected, but no supported CLIs were found.",
      );
    } else {
      setBridgeStatus("error", [], result.error ?? "Failed to connect.");
    }
  };

  const handleMintSessionMcp = async (): Promise<void> => {
    setMintingMcp(true);
    try {
      const authToken = (await getToken()) ?? undefined;
      const created = await agentTokenService.create(
        "Copilot Bridge",
        authToken,
      );
      setMcpCredentials(created.mcpUrl, created.token);
      setAttachMcp(true);
      toast.success("Session MCP token attached");
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : "Could not create MCP token",
      );
    } finally {
      setMintingMcp(false);
    }
  };

  const handleCreateMcpToken = async (): Promise<void> => {
    if (!tokenName.trim()) return;
    setCreatingToken(true);
    try {
      const created = await agentTokenService.create(
        tokenName.trim(),
        (await getToken()) ?? undefined,
      );
      setCreatedToken(created);
      await refreshTokens();
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : "Could not create token",
      );
    } finally {
      setCreatingToken(false);
    }
  };

  const handleRevokeToken = async (id: string): Promise<void> => {
    try {
      await agentTokenService.revoke(id, (await getToken()) ?? undefined);
      await refreshTokens();
      toast.success("Token revoked");
    } catch {
      toast.error("Could not revoke token");
    }
  };

  return (
    <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden">
      <div className="flex w-full min-w-0 flex-col gap-4 p-3.5">
        <div className="border-border bg-background grid grid-cols-3 gap-0.5 rounded-lg border p-0.5">
          {(
            [
              { id: "api", label: "API Key" },
              { id: "cli", label: "Local CLI" },
              { id: "mcp", label: "MCP Agent" },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setMode(item.id)}
              className={cn(
                "rounded-md py-1.5 text-[11px] font-medium transition-colors",
                mode === item.id
                  ? "bg-muted text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {item.label}
            </button>
          ))}
        </div>

        {mode === "api" && (
          <div className="flex flex-col gap-3.5">
            <p className="text-muted-foreground text-[11.5px] leading-relaxed">
              Fastest way to chat. Keys are encrypted at rest and never exposed in the browser.
            </p>

            <div className="flex flex-col gap-1.5">
              <Label className="text-[11px] text-muted-foreground">Provider</Label>
              <div className="grid grid-cols-2 gap-1.5">
                {API_PROVIDER_META.map((meta) => {
                  const active = meta.slug === apiSlug;
                  return (
                    <button
                      key={meta.slug}
                      type="button"
                      onClick={() => setApiSlug(meta.slug)}
                      className={cn(
                        "flex items-center justify-between gap-1.5 rounded-lg border px-2.5 py-2 text-left text-[11.5px] font-medium transition-colors",
                        active
                          ? "border-primary/60 bg-primary/10 text-foreground"
                          : "border-border/80 bg-background text-muted-foreground hover:bg-muted/40 hover:text-foreground",
                      )}
                    >
                      <span className="truncate">{SHORT_API_LABELS[meta.slug]}</span>
                      {active && <Check className="text-primary size-3 shrink-0" />}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="copilot-api-key" className="text-[11px] text-muted-foreground">
                API key
              </Label>
              <Input
                id="copilot-api-key"
                type="password"
                value={apiKeyInput}
                placeholder="Paste API key…"
                className="h-8 font-mono text-xs"
                onChange={(e) => setApiKeyInput(e.target.value)}
              />
            </div>

            <Collapsible
              open={advApiOpen || selectedApiMeta.requiresBaseUrl}
              onOpenChange={setAdvApiOpen}
            >
              <CollapsibleTrigger asChild>
                <button
                  type="button"
                  className="text-muted-foreground hover:text-foreground flex items-center gap-1 text-[11px]"
                >
                  {advApiOpen || selectedApiMeta.requiresBaseUrl ? (
                    <ChevronUp className="size-3" />
                  ) : (
                    <ChevronDown className="size-3" />
                  )}
                  Optional: custom model or base URL
                </button>
              </CollapsibleTrigger>
              <CollapsibleContent className="mt-2 flex flex-col gap-2">
                {selectedApiMeta.requiresBaseUrl && (
                  <Input
                    value={apiBaseUrlInput}
                    placeholder="https://api.example.com/v1"
                    aria-label="Base URL"
                    className="h-8 font-mono text-xs"
                    onChange={(e) => setApiBaseUrlInput(e.target.value)}
                  />
                )}
                <Input
                  value={apiModelInput}
                  placeholder={`Model (${selectedApiMeta.defaultModel})`}
                  aria-label="API model"
                  className="h-8 font-mono text-xs"
                  onChange={(e) => setApiModelInput(e.target.value)}
                />
              </CollapsibleContent>
            </Collapsible>

            <Button
              type="button"
              size="sm"
              className="h-8 w-full gap-1.5 text-xs"
              disabled={savingApi || !apiKeyInput.trim()}
              onClick={() => void handleSaveApiKey()}
            >
              {savingApi ? (
                <Spinner className="size-3.5" />
              ) : (
                <KeyRound className="size-3.5" />
              )}
              Save &amp; use {SHORT_API_LABELS[apiSlug]}
            </Button>

            {configuredApiProviders.length > 0 && (
              <div className="border-border/60 flex flex-col gap-1.5 border-t pt-3">
                <span className="text-muted-foreground text-[11px] font-medium">
                  Saved keys
                </span>
                {configuredApiProviders.map((provider) => {
                  const id = `api:${provider.provider}`;
                  const active = selectedProviderId === id;
                  return (
                    <div
                      key={provider.provider}
                      className={cn(
                        "flex items-center gap-1.5 rounded-lg border px-2.5 py-2 text-xs transition-colors",
                        active
                          ? "border-primary/60 bg-primary/10"
                          : "border-border/80 bg-background",
                      )}
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedProviderId(id)}
                        className="min-w-0 flex-1 text-left"
                      >
                        <div className="flex items-center gap-1.5 font-medium">
                          <span
                            className={cn(
                              "size-1.5 rounded-full",
                              active ? "bg-emerald-500" : "bg-muted-foreground/40",
                            )}
                          />
                          <span className="truncate">{provider.label}</span>
                        </div>
                        {provider.accountHandle && (
                          <p className="text-muted-foreground truncate font-mono text-[10px]">
                            {provider.accountHandle}
                          </p>
                        )}
                      </button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="xs"
                        className="h-6 px-2 text-[11px]"
                        disabled={testingSlug === provider.provider}
                        onClick={() => void handleTestApiKey(provider.provider)}
                      >
                        {testingSlug === provider.provider ? "…" : "Test"}
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="text-muted-foreground hover:text-destructive size-6 shrink-0"
                        aria-label={`Remove ${provider.label}`}
                        onClick={() => void handleDeleteApiKey(provider.provider)}
                      >
                        <Trash2 className="size-3" />
                      </Button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {mode === "cli" && (
          <div className="flex flex-col gap-3">
            <p className="text-muted-foreground text-[11.5px] leading-relaxed">
              Chat using your existing Claude Code, Codex, Antigravity, or OpenCode login.
            </p>

            <div className="border-border/80 bg-background flex flex-col gap-2.5 rounded-xl border p-3">
              <div className="flex items-center gap-2 text-xs font-semibold">
                <span className="bg-primary/15 text-primary flex size-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold">
                  1
                </span>
                Start the local bridge
              </div>
              <div className="flex items-center gap-1">
                {(
                  [
                    { id: "unix", label: "macOS / Linux" },
                    { id: "windows", label: "Windows" },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setPlatform(item.id)}
                    className={cn(
                      "rounded-md px-2 py-1 text-[10.5px] font-medium transition-colors",
                      platform === item.id
                        ? "bg-muted text-foreground"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
              <div className="border-border bg-muted/35 flex items-center gap-1.5 rounded-md border px-2 py-1.5">
                <code className="min-w-0 flex-1 overflow-x-auto whitespace-nowrap font-mono text-[10.5px]">
                  {launchCommand}
                </code>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-6 shrink-0"
                  aria-label="Copy launcher command"
                  onClick={() =>
                    void copyWithFeedback(
                      launchCommand,
                      "Copied launcher command",
                      setCopiedLaunch,
                    )
                  }
                >
                  {copiedLaunch ? (
                    <Check className="size-3" />
                  ) : (
                    <Copy className="size-3" />
                  )}
                </Button>
              </div>
            </div>

            <div className="border-border/80 bg-background flex flex-col gap-2.5 rounded-xl border p-3">
              <div className="flex items-center gap-2 text-xs font-semibold">
                <span className="bg-primary/15 text-primary flex size-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold">
                  2
                </span>
                Connect to Chat
              </div>
              <Input
                type="password"
                value={bridgeToken}
                onChange={(e) => setBridgeToken(e.target.value)}
                placeholder="Paste pairing token (wbb_…)"
                aria-label="Bridge pairing token"
                className="h-8 font-mono text-xs"
              />
              <Collapsible open={bridgeAdvOpen} onOpenChange={setBridgeAdvOpen}>
                <CollapsibleTrigger asChild>
                  <button
                    type="button"
                    className="text-muted-foreground hover:text-foreground flex items-center gap-1 text-[11px]"
                  >
                    {bridgeAdvOpen ? (
                      <ChevronUp className="size-3" />
                    ) : (
                      <ChevronDown className="size-3" />
                    )}
                    Bridge URL &amp; options
                  </button>
                </CollapsibleTrigger>
                <CollapsibleContent className="mt-2 flex flex-col gap-2">
                  <Input
                    value={bridgeUrl}
                    onChange={(e) => setBridgeUrl(e.target.value)}
                    placeholder="http://127.0.0.1:8091"
                    aria-label="Bridge URL"
                    className="h-8 font-mono text-xs"
                  />
                  <label className="text-muted-foreground flex cursor-pointer items-center gap-2 text-[11px]">
                    <input
                      type="checkbox"
                      checked={rememberBridgeToken}
                      onChange={(e) => setRememberBridgeToken(e.target.checked)}
                      className="size-3 rounded"
                    />
                    <span>Remember token in this browser</span>
                  </label>
                </CollapsibleContent>
              </Collapsible>

              <Button
                type="button"
                size="sm"
                className="h-8 w-full gap-1.5 text-xs"
                disabled={bridgeState === "connecting"}
                onClick={() => void handleConnectBridge()}
              >
                {bridgeState === "connecting" ? (
                  <Spinner className="size-3.5" />
                ) : (
                  <RefreshCw className="size-3.5" />
                )}
                {bridgeState === "connected" ? "Refresh CLIs" : "Connect & detect CLIs"}
              </Button>

              {bridgeError && (
                <p className="text-destructive bg-destructive/10 border-destructive/30 rounded-md border px-2.5 py-2 text-[11px] leading-snug">
                  {bridgeError}
                </p>
              )}
            </div>

            {bridgeProviders.length > 0 && (
              <div className="flex flex-col gap-1.5">
                <span className="text-muted-foreground text-[11px] font-medium">
                  Detected on this machine
                </span>
                {bridgeProviders.map((provider) => {
                  const active = selectedProviderId === provider.id;
                  return (
                    <button
                      key={provider.id}
                      type="button"
                      disabled={!provider.available}
                      onClick={() => setSelectedProviderId(provider.id)}
                      className={cn(
                        "flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-left text-xs transition-colors",
                        active
                          ? "border-primary/60 bg-primary/10 text-foreground"
                          : "border-border/80 bg-background hover:bg-muted/40",
                        !provider.available && "cursor-not-allowed opacity-50",
                      )}
                    >
                      <div className="min-w-0">
                        <div className="truncate font-medium">{provider.label}</div>
                        {!provider.available && provider.reason && (
                          <div className="text-muted-foreground truncate text-[10px]">
                            {provider.reason}
                          </div>
                        )}
                      </div>
                      <Badge
                        variant={active ? "secondary" : "outline"}
                        className="h-5 gap-1 px-1.5 text-[10px]"
                      >
                        <span
                          className={cn(
                            "size-1.5 rounded-full",
                            provider.available ? "bg-emerald-500" : "bg-muted-foreground/40",
                          )}
                        />
                        {active ? "Active" : provider.available ? "Ready" : "Missing"}
                      </Badge>
                    </button>
                  );
                })}
              </div>
            )}

            {selectedProviderId?.startsWith("bridge:") && (
              <div className="flex flex-col gap-2.5 border-t border-border/60 pt-3">
                <div className="border-border/80 bg-background flex items-center justify-between gap-3 rounded-lg border px-3 py-2.5">
                  <div className="min-w-0">
                    <div className="text-xs font-medium">Allow live canvas edits</div>
                    <div className="text-muted-foreground text-[10.5px]">
                      {attachMcp && mcpToken
                        ? "Temporary MCP token attached."
                        : "Attach a session MCP token for edits."}
                    </div>
                  </div>
                  <Switch
                    checked={attachMcp}
                    onCheckedChange={setAttachMcp}
                    aria-label="Allow live canvas edits"
                  />
                </div>
                {attachMcp && !mcpToken && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={mintingMcp}
                    onClick={() => void handleMintSessionMcp()}
                    className="h-8 w-full text-xs"
                  >
                    {mintingMcp ? "Creating token…" : "Create session MCP token"}
                  </Button>
                )}
                <Input
                  value={currentModelOverride}
                  onChange={(e) =>
                    setModelOverride(selectedProviderId, e.target.value)
                  }
                  placeholder="Optional model override"
                  aria-label="Model override"
                  className="h-8 font-mono text-xs"
                />
              </div>
            )}
          </div>
        )}

        {mode === "mcp" && (
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold">
                <Terminal className="text-primary size-3.5" />
                <span>Terminal MCP Access</span>
              </div>
              <Badge
                variant={mcpConnected ? "secondary" : "outline"}
                className="h-5 gap-1 px-2 text-[10px]"
              >
                <span className={cn("size-1.5 rounded-full", mcpStatus.dot)} />
                {mcpStatus.label}
              </Badge>
            </div>
            <p className="text-muted-foreground text-[11.5px] leading-relaxed">
              Let an external terminal agent edit this open page and CMS data directly.
            </p>

            <div className="border-border/80 bg-background flex flex-col gap-2.5 rounded-xl border p-3">
              {createdToken ? (
                <>
                  <p className="text-foreground text-[11px] font-medium">
                    Copy now — this token will not be shown again.
                  </p>
                  <div className="bg-muted/40 grid grid-cols-4 gap-0.5 rounded-md p-0.5">
                    {MCP_CLIENTS.map((client) => (
                      <button
                        key={client.id}
                        type="button"
                        onClick={() => setClientId(client.id)}
                        className={cn(
                          "rounded px-1 py-1 text-[10px] font-medium transition-colors",
                          client.id === activeClient.id
                            ? "bg-background text-foreground shadow-xs"
                            : "text-muted-foreground hover:text-foreground",
                        )}
                      >
                        {client.shortLabel}
                      </button>
                    ))}
                  </div>
                  <div className="border-border bg-muted/35 flex items-start gap-1.5 rounded-md border p-2">
                    {activeClient.multiline ? (
                      <pre className="min-w-0 flex-1 overflow-x-auto font-mono text-[10.5px] leading-snug">
                        <code>
                          {activeClient.buildSnippet(createdToken.mcpUrl, createdToken.token)}
                        </code>
                      </pre>
                    ) : (
                      <code className="min-w-0 flex-1 overflow-x-auto whitespace-nowrap font-mono text-[10.5px]">
                        {activeClient.buildSnippet(createdToken.mcpUrl, createdToken.token)}
                      </code>
                    )}
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-6 shrink-0"
                      aria-label={`Copy ${activeClient.label} command`}
                      onClick={() =>
                        void copyWithFeedback(
                          activeClient.buildSnippet(createdToken.mcpUrl, createdToken.token),
                          `Copied ${activeClient.label} command`,
                          setCopiedSnippet,
                        )
                      }
                    >
                      {copiedSnippet ? (
                        <Check className="size-3" />
                      ) : (
                        <Copy className="size-3" />
                      )}
                    </Button>
                  </div>
                  <p className="text-muted-foreground text-[10.5px] leading-snug">
                    {activeClient.hint}
                  </p>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-7 w-fit text-xs"
                    onClick={() => setCreatedToken(null)}
                  >
                    Done
                  </Button>
                </>
              ) : (
                <div className="flex gap-2">
                  <Input
                    value={tokenName}
                    onChange={(e) => setTokenName(e.target.value)}
                    maxLength={100}
                    placeholder="Token name"
                    aria-label="Token name"
                    className="h-8 text-xs"
                  />
                  <Button
                    type="button"
                    size="sm"
                    className="h-8 shrink-0 text-xs"
                    disabled={creatingToken || !tokenName.trim()}
                    onClick={() => void handleCreateMcpToken()}
                  >
                    {creatingToken ? <Spinner className="size-3.5" /> : "Create"}
                  </Button>
                </div>
              )}
            </div>

            <div className="flex flex-col gap-1.5">
              <span className="text-muted-foreground text-[11px] font-medium">
                Active tokens
              </span>
              {tokens.length === 0 ? (
                <p className="text-muted-foreground text-[11px]">No tokens yet.</p>
              ) : (
                tokens.map((t) => (
                  <div
                    key={t.id}
                    className="border-border/80 bg-background flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-medium">{t.name}</div>
                      <div className="text-muted-foreground truncate font-mono text-[10px]">
                        {t.prefix}…
                        {t.lastUsedAt
                          ? ` · used ${new Date(t.lastUsedAt).toLocaleDateString()}`
                          : " · unused"}
                      </div>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="xs"
                      className="text-muted-foreground hover:text-destructive h-6 px-2 text-[11px]"
                      onClick={() => void handleRevokeToken(t.id)}
                    >
                      Revoke
                    </Button>
                  </div>
                ))
              )}
            </div>

            <div className="border-border/60 border-t pt-3">
              {selectedElement ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    void copyWithFeedback(
                      buildElementContextSummary(selectedElement),
                      "Copied element reference",
                      setCopiedContext,
                    )
                  }
                  className="h-8 w-full gap-1.5 text-xs"
                >
                  {copiedContext ? (
                    <Check className="size-3.5" />
                  ) : (
                    <Copy className="size-3.5" />
                  )}
                  {copiedContext
                    ? "Copied element reference"
                    : "Copy selected element reference"}
                </Button>
              ) : (
                <p className="text-muted-foreground text-center text-[11px]">
                  Select an element on the canvas to copy its reference for your agent.
                </p>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
