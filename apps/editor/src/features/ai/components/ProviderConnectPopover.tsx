import { useCallback, useEffect, useState } from "react";
import type { ReactElement } from "react";
import { useAuth } from "@clerk/tanstack-react-start";
import {
  Check,
  Copy,
  KeyRound,
  Loader2,
  Plug,
  RefreshCw,
  Terminal,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { agentTokenService } from "@/features/agent/services/agentTokens.service";
import { cn } from "@webbuilder/site-runtime/lib/utils";
import {
  deleteApiProvider,
  listApiProviders,
  saveApiProvider,
  testApiProvider,
} from "../providers/apiKeyProvider";
import {
  type BridgePlatform,
  detectBridgePlatform,
  discoverBridgeProviders,
  getBridgeLaunchCommand,
} from "../providers/localBridgeProvider";
import { useProviderStore } from "../providers/providerStore";
import {
  API_PROVIDER_META,
  type ApiProviderSlug,
  type ProviderDescriptor,
} from "../providers/types";

interface ProviderConnectPopoverProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
}

function getSelectedProviderSummary(
  selectedProviderId: string | null,
  bridgeProviders: readonly ProviderDescriptor[],
  bridgeState: string,
  apiConfiguredCount: number,
): { readonly label: string; readonly dotClass: string } {
  if (!selectedProviderId) {
    return {
      label: "Connect provider",
      dotClass: "bg-muted-foreground/40",
    };
  }
  if (selectedProviderId.startsWith("api:")) {
    const slug = selectedProviderId.slice("api:".length);
    const meta = API_PROVIDER_META.find((m) => m.slug === slug);
    return {
      label: meta?.label ?? slug,
      dotClass: apiConfiguredCount > 0 ? "bg-emerald-500" : "bg-amber-500",
    };
  }
  const found = bridgeProviders.find((p) => p.id === selectedProviderId);
  if (found) {
    return {
      label: found.label.replace(/\s*\(.*\)$/, ""),
      dotClass:
        bridgeState === "connected" && found.available
          ? "bg-emerald-500"
          : "bg-amber-500",
    };
  }
  return {
    label: selectedProviderId.replace(/^bridge:/, ""),
    dotClass: bridgeState === "connected" ? "bg-emerald-500" : "bg-muted-foreground/40",
  };
}

export function ProviderConnectPopover({
  open,
  onOpenChange,
}: ProviderConnectPopoverProps): ReactElement {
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

  const [tab, setTab] = useState<"bridge" | "api">("bridge");
  const [platform, setPlatform] = useState<BridgePlatform>(() =>
    detectBridgePlatform(),
  );
  const [mintingMcp, setMintingMcp] = useState(false);
  const [copiedCmd, setCopiedCmd] = useState(false);
  const [apiSlug, setApiSlug] = useState<ApiProviderSlug>("openai");
  const [apiKeyInput, setApiKeyInput] = useState("");
  const [apiBaseUrlInput, setApiBaseUrlInput] = useState("");
  const [apiModelInput, setApiModelInput] = useState("");
  const [savingApi, setSavingApi] = useState(false);
  const [testingSlug, setTestingSlug] = useState<ApiProviderSlug | null>(null);

  const selectedApiMeta =
    API_PROVIDER_META.find((m) => m.slug === apiSlug) ?? API_PROVIDER_META[0];

  const handleConnectBridge = useCallback(async (): Promise<void> => {
    setBridgeStatus("connecting");
    const result = await discoverBridgeProviders(bridgeUrl, bridgeToken);
    if (result.ok) {
      setBridgeStatus("connected", result.providers, null);
      const readyCount = result.providers.filter((p) => p.available).length;
      toast.success(
        readyCount > 0
          ? `Connected! Found ${readyCount} local CLI${readyCount === 1 ? "" : "s"}.`
          : "Bridge connected, but no supported CLIs were found in PATH.",
      );
    } else {
      setBridgeStatus("error", [], result.error ?? "Failed to connect.");
    }
  }, [bridgeToken, bridgeUrl, setBridgeStatus]);

  const refreshApiProviders = useCallback(async (): Promise<void> => {
    try {
      const token = (await getToken()) ?? undefined;
      const list = await listApiProviders(token);
      setApiProviders(list);
    } catch {
      // Backend may not have Milestone 2 enabled yet; keep quiet on auto-load.
    }
  }, [getToken, setApiProviders]);

  useEffect(() => {
    if (!open) return;
    void refreshApiProviders();
  }, [open, refreshApiProviders]);

  const launchCommand = getBridgeLaunchCommand(platform);

  const handleCopyStartCmd = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(launchCommand);
      setCopiedCmd(true);
      toast.success("Copied launcher command");
      window.setTimeout(() => setCopiedCmd(false), 1600);
    } catch {
      toast.error("Could not copy command");
    }
  };

  const handleCreateMcpToken = async (): Promise<void> => {
    setMintingMcp(true);
    try {
      const clerkToken = (await getToken()) ?? undefined;
      const created = await agentTokenService.create(
        "Canvas Copilot Bridge",
        clerkToken,
      );
      setMcpCredentials(created.mcpUrl, created.token);
      setAttachMcp(true);
      toast.success("MCP token created for this browser session");
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : "Could not create MCP token",
      );
    } finally {
      setMintingMcp(false);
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
      toast.success(`Saved ${selectedApiMeta.label} key`);
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : "Could not save API key",
      );
    } finally {
      setSavingApi(false);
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

  const configuredApiCount = apiProviders.filter((p) => p.configured).length;
  const summary = getSelectedProviderSummary(
    selectedProviderId,
    bridgeProviders,
    bridgeState,
    configuredApiCount,
  );
  const currentModelOverride = selectedProviderId
    ? modelOverrides[selectedProviderId] ?? ""
    : "";

  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="border-border/70 bg-muted/40 hover:bg-muted text-foreground flex h-7 max-w-[168px] min-w-0 items-center gap-1.5 rounded-md border px-2 text-[11px] font-medium transition-colors"
          title="Connect your own AI CLI or API key"
        >
          <span className={cn("size-1.5 shrink-0 rounded-full", summary.dotClass)} />
          <span className="truncate">{summary.label}</span>
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        side="top"
        sideOffset={8}
        className="w-[320px] p-0 shadow-lg"
      >
        <div className="border-border flex items-center justify-between border-b px-3 py-2">
          <div className="flex items-center gap-1.5">
            <Plug className="text-primary size-3.5" />
            <span className="text-xs font-semibold">Connect Provider</span>
          </div>
          <Badge variant="outline" className="h-4 px-1.5 font-mono text-[9px]">
            Your account
          </Badge>
        </div>

        <Tabs
          value={tab}
          onValueChange={(next) => {
            if (next === "bridge" || next === "api") setTab(next);
          }}
          className="gap-0"
        >
          <div className="border-border border-b px-3 py-1.5">
            <TabsList className="grid h-7 w-full grid-cols-2 p-0.5">
              <TabsTrigger value="bridge" className="gap-1 text-[11px]">
                <Terminal className="size-3" />
                Local CLI
              </TabsTrigger>
              <TabsTrigger value="api" className="gap-1 text-[11px]">
                <KeyRound className="size-3" />
                API Keys
              </TabsTrigger>
            </TabsList>
          </div>

          <TabsContent value="bridge" className="mt-0 flex flex-col gap-2.5 p-3">
            <p className="text-muted-foreground text-[11px] leading-relaxed">
              Paste this one-liner in your terminal to connect your own Antigravity,
              Claude Code, Codex, or OpenCode login directly to Chat.
            </p>

            <div className="flex flex-col gap-1.5">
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
                      "rounded px-1.5 py-0.5 text-[10px] font-medium transition-colors",
                      platform === item.id
                        ? "bg-primary/15 text-foreground"
                        : "text-muted-foreground hover:bg-muted/60 hover:text-foreground",
                    )}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
              <div className="bg-muted/40 flex items-center justify-between gap-2 rounded-md border px-2 py-1.5">
                <code className="min-w-0 flex-1 overflow-x-auto whitespace-nowrap font-mono text-[10px]">
                  {launchCommand}
                </code>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label="Copy launcher command"
                  onClick={() => void handleCopyStartCmd()}
                  className="size-6 shrink-0"
                >
                  {copiedCmd ? (
                    <Check className="size-3" />
                  ) : (
                    <Copy className="size-3" />
                  )}
                </Button>
              </div>
              <p className="text-muted-foreground text-[10px] leading-snug">
                Downloads, verifies SHA-256, and starts the bridge. Re-running skips
                the download when up to date.
              </p>
            </div>

            <div className="flex flex-col gap-1.5">
              <Input
                value={bridgeUrl}
                onChange={(e) => setBridgeUrl(e.target.value)}
                placeholder="http://127.0.0.1:8091"
                aria-label="Bridge URL"
                className="h-7 font-mono text-[11px]"
              />
              <Input
                type="password"
                value={bridgeToken}
                onChange={(e) => setBridgeToken(e.target.value)}
                placeholder="Pairing token (wbb_…)"
                aria-label="Bridge pairing token"
                className="h-7 font-mono text-[11px]"
              />
              <label className="text-muted-foreground flex cursor-pointer items-center gap-1.5 text-[11px]">
                <input
                  type="checkbox"
                  checked={rememberBridgeToken}
                  onChange={(e) => setRememberBridgeToken(e.target.checked)}
                  className="size-3 rounded"
                />
                <span>Remember pairing token on this browser</span>
              </label>
            </div>

            <Button
              type="button"
              size="sm"
              disabled={bridgeState === "connecting"}
              onClick={() => void handleConnectBridge()}
              className="h-7 w-full text-xs"
            >
              {bridgeState === "connecting" ? (
                <Loader2 className="mr-1 size-3 animate-spin" />
              ) : (
                <RefreshCw className="mr-1 size-3" />
              )}
              {bridgeState === "connected" ? "Refresh CLIs" : "Connect & detect CLIs"}
            </Button>

            {bridgeError && (
              <p className="text-destructive bg-destructive/5 rounded-md border border-destructive/30 px-2 py-1.5 text-[11px] leading-snug">
                {bridgeError}
              </p>
            )}

            {bridgeProviders.length > 0 && (
              <div className="flex flex-col gap-1">
                <span className="text-muted-foreground text-[10px] font-semibold uppercase tracking-wider">
                  Detected CLIs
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
                        "flex items-center justify-between gap-2 rounded-md border px-2 py-1.5 text-left text-[11px] transition-colors",
                        active
                          ? "border-primary bg-primary/10 text-foreground"
                          : "border-border hover:bg-muted/60",
                        !provider.available && "cursor-not-allowed opacity-50",
                      )}
                    >
                      <span className="min-w-0">
                        <span className="block truncate font-medium">
                          {provider.label}
                        </span>
                        {!provider.available && provider.reason && (
                          <span className="text-muted-foreground block truncate text-[10px]">
                            {provider.reason}
                          </span>
                        )}
                      </span>
                      <span
                        className={cn(
                          "size-2 shrink-0 rounded-full",
                          provider.available ? "bg-emerald-500" : "bg-muted-foreground/30",
                        )}
                      />
                    </button>
                  );
                })}
              </div>
            )}

            {selectedProviderId?.startsWith("bridge:") && (
              <div className="border-border/70 flex flex-col gap-2 border-t pt-2">
                <Input
                  value={currentModelOverride}
                  onChange={(e) =>
                    setModelOverride(selectedProviderId, e.target.value)
                  }
                  placeholder="Optional model override"
                  aria-label="Model override"
                  className="h-7 font-mono text-[11px]"
                />
                <div className="flex items-center justify-between gap-2">
                  <label className="text-foreground flex cursor-pointer items-center gap-1.5 text-[11px]">
                    <input
                      type="checkbox"
                      checked={attachMcp}
                      onChange={(e) => setAttachMcp(e.target.checked)}
                      className="size-3 rounded"
                    />
                    <span>Allow live canvas edits (MCP)</span>
                  </label>
                  {attachMcp && !mcpToken && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={mintingMcp}
                      onClick={() => void handleCreateMcpToken()}
                      className="h-6 px-2 text-[10px]"
                    >
                      {mintingMcp ? "…" : "Create token"}
                    </Button>
                  )}
                </div>
                {attachMcp && mcpToken && (
                  <p className="text-muted-foreground text-[10px]">
                    Session MCP token attached (cleared when tab closes).
                  </p>
                )}
              </div>
            )}
          </TabsContent>

          <TabsContent value="api" className="mt-0 flex flex-col gap-2.5 p-3">
            <p className="text-muted-foreground text-[11px] leading-relaxed">
              Use your own API key (encrypted at rest on our server). No local
              bridge needed.
            </p>

            <div className="flex flex-col gap-1.5">
              <select
                value={apiSlug}
                onChange={(e) => {
                  const found = API_PROVIDER_META.find(
                    (m) => m.slug === e.target.value,
                  );
                  if (found) setApiSlug(found.slug);
                }}
                aria-label="API provider"
                className="border-input bg-background h-7 rounded-md border px-2 text-[11px]"
              >
                {API_PROVIDER_META.map((m) => (
                  <option key={m.slug} value={m.slug}>
                    {m.label}
                  </option>
                ))}
              </select>

              {selectedApiMeta.requiresBaseUrl && (
                <Input
                  value={apiBaseUrlInput}
                  onChange={(e) => setApiBaseUrlInput(e.target.value)}
                  placeholder="https://api.example.com/v1"
                  aria-label="Base URL"
                  className="h-7 font-mono text-[11px]"
                />
              )}

              <Input
                value={apiModelInput}
                onChange={(e) => setApiModelInput(e.target.value)}
                placeholder={`Model (${selectedApiMeta.defaultModel})`}
                aria-label="API model"
                className="h-7 font-mono text-[11px]"
              />

              <Input
                type="password"
                value={apiKeyInput}
                onChange={(e) => setApiKeyInput(e.target.value)}
                placeholder="Paste API key…"
                aria-label="API key"
                className="h-7 font-mono text-[11px]"
              />

              <Button
                type="button"
                size="sm"
                disabled={savingApi || !apiKeyInput.trim()}
                onClick={() => void handleSaveApiKey()}
                className="h-7 w-full text-xs"
              >
                {savingApi ? "Saving…" : `Save ${selectedApiMeta.label} key`}
              </Button>
            </div>

            {apiProviders.filter((p) => p.configured).length > 0 && (
              <div className="border-border/70 flex flex-col gap-1 border-t pt-2">
                <span className="text-muted-foreground text-[10px] font-semibold uppercase tracking-wider">
                  Saved keys
                </span>
                {apiProviders
                  .filter((p) => p.configured)
                  .map((p) => {
                    const id = `api:${p.provider}`;
                    const active = selectedProviderId === id;
                    return (
                      <div
                        key={p.provider}
                        className={cn(
                          "flex items-center gap-1.5 rounded-md border px-2 py-1 text-[11px]",
                          active ? "border-primary bg-primary/10" : "border-border",
                        )}
                      >
                        <button
                          type="button"
                          onClick={() => setSelectedProviderId(id)}
                          className="min-w-0 flex-1 text-left"
                        >
                          <span className="block truncate font-medium">
                            {p.label}
                          </span>
                          {p.accountHandle && (
                            <span className="text-muted-foreground block truncate font-mono text-[10px]">
                              {p.accountHandle}
                            </span>
                          )}
                        </button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          disabled={testingSlug === p.provider}
                          onClick={() => void handleTestApiKey(p.provider)}
                          className="h-6 px-1.5 text-[10px]"
                        >
                          {testingSlug === p.provider ? "…" : "Test"}
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={`Remove ${p.label}`}
                          onClick={() => void handleDeleteApiKey(p.provider)}
                          className="size-6 shrink-0"
                        >
                          <Trash2 className="size-3" />
                        </Button>
                      </div>
                    );
                  })}
              </div>
            )}
          </TabsContent>
        </Tabs>
      </PopoverContent>
    </Popover>
  );
}
