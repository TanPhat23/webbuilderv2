import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ReactElement } from "react";
import { useAuth } from "@/features/auth/context/AuthContext";
import { useTranslation } from "@/features/i18n";
import {
  MessageSquare,
  PanelLeftClose,
  Plug,
  Sparkles,
  SquarePen,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAgentActivity } from "@/features/agent/activity";
import { connectionStatus } from "@/features/agent/connectCommands";
import { liveEditPlayer } from "@/features/agent/liveEditPlayer";
import { useAiChat } from "@/features/ai/context/AiChatContext";
import { aiContentService } from "@/features/ai/services/aicontent.service";
import { useElements, useSelectedElementWithSetter } from "@/features/editor";
import { formatFriendlyCodeText } from "@/features/editor/components/elements/shared/canvasCodeBindings";
import { useEditorContext } from "@/features/editor/context/EditorContext";
import { parseCode } from "@/features/editor/lib/code/parseCode";
import { ElementStore } from "@/features/editor/store/element-store";
import { elementUtils } from "@webbuilder/site-runtime/elements/lib/elementhelper";
import type { EditorElement } from "@webbuilder/site-runtime/types/global.type";
import { cn } from "@webbuilder/site-runtime/lib/utils";
import { streamApiProviderTurn } from "../providers/apiKeyProvider";
import { streamBridgeTurn } from "../providers/localBridgeProvider";
import { makeSessionKey, useProviderStore } from "../providers/providerStore";
import {
  API_PROVIDER_META,
  type ChatStreamEvent,
  type ChatTurnRequest,
} from "../providers/types";
import type {
  AiAttachment,
  AiCanvasContext,
  AiElementContext,
  AiMessage,
  AiPromptScope,
} from "../types";
import {
  buildGenerateContentRequest,
  countCanvasNodes,
  extractAiErrorMessage,
  validateAttachmentFile,
} from "../utils/aiChatUtils";
import { AiAgentTab, type ConnectMode } from "./AiAgentTab";
import { AiChatThread } from "./AiChatThread";
import { AiComposer } from "./AiComposer";

interface AiChatPanelProps {
  readonly onClose?: () => void;
}

function createId(prefix: string): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export default function AiChatPanel({
  onClose,
}: AiChatPanelProps = {}): ReactElement {
  const { getToken } = useAuth();
  const { t } = useTranslation();
  const { pendingRequest, consumePendingRequest } = useAiChat();
  const { selectedElement, setSelectedElement } = useSelectedElementWithSetter();
  const elements = useElements();
  const { editor, mode } = useEditorContext();
  const agentLastAt = useAgentActivity((s) => s.lastAt);
  const agentEditing = useAgentActivity((s) => s.editing);
  const selectedProviderId = useProviderStore((s) => s.selectedProviderId);
  const bridgeProviders = useProviderStore((s) => s.bridgeProviders);
  const bridgeState = useProviderStore((s) => s.bridgeState);
  const apiProviders = useProviderStore((s) => s.apiProviders);

  const [activeTab, setActiveTab] = useState<"chat" | "agent">("chat");
  const [connectMode, setConnectMode] = useState<ConnectMode>("api");
  const [conversationId, setConversationId] = useState<string>(() => createId("conv"));
  const [messages, setMessages] = useState<readonly AiMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [attachments, setAttachments] = useState<readonly AiAttachment[]>([]);
  const [preferredScope, setPreferredScope] = useState<AiPromptScope | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [focusComposer, setFocusComposer] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!pendingRequest) return;
    setActiveTab("chat");
    setDraft(pendingRequest.prompt);
    setPreferredScope(pendingRequest.scope);
    setFocusComposer(true);
    consumePendingRequest(pendingRequest.nonce);
  }, [pendingRequest, consumePendingRequest]);

  const previewUrlsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const urls = previewUrlsRef.current;
    return () => {
      for (const url of urls) {
        URL.revokeObjectURL(url);
      }
      urls.clear();
    };
  }, []);

  const elementContext: AiElementContext | undefined = useMemo(() => {
    if (!selectedElement) return undefined;
    const friendly = formatFriendlyCodeText(selectedElement.settings);
    const rawContent =
      typeof selectedElement.content === "string"
        ? selectedElement.content
        : undefined;
    return {
      id: selectedElement.id,
      type: selectedElement.type,
      name: selectedElement.name,
      content: rawContent,
      friendlyLabel: friendly,
      tailwindStyles:
        typeof selectedElement.tailwindStyles === "string"
          ? selectedElement.tailwindStyles
          : undefined,
    };
  }, [selectedElement]);

  const effectiveScope: AiPromptScope = useMemo(() => {
    if (preferredScope === "element" && !elementContext) {
      return "page";
    }
    if (preferredScope) {
      return preferredScope;
    }
    return elementContext ? "element" : "page";
  }, [elementContext, preferredScope]);

  const canvasContext: AiCanvasContext = useMemo(() => {
    const counts = countCanvasNodes(elements);
    return {
      viewport: editor.currentView,
      mode,
      sectionCount: counts.sectionCount,
      totalNodeCount: counts.totalNodeCount,
    };
  }, [editor.currentView, elements, mode]);

  const mcpStatus = connectionStatus(agentEditing, agentLastAt);
  const mcpConnected = mcpStatus.label !== "Not connected";
  const defaultServerConfigured = Boolean(import.meta.env?.VITE_AI_SERVER_URL);
  const configuredApiCount = apiProviders.filter((p) => p.configured).length;
  const hasChatProvider = Boolean(selectedProviderId) || defaultServerConfigured;
  const anyConnected = hasChatProvider || mcpConnected;

  const openConnectTab = useCallback((nextMode: ConnectMode = "api"): void => {
    setConnectMode(nextMode);
    setActiveTab("agent");
  }, []);

  const handleAddFiles = useCallback(
    (files: readonly File[]): void => {
      const next: AiAttachment[] = [];
      let count = attachments.length;

      for (const file of files) {
        const validation = validateAttachmentFile(file, count);
        if (!validation.ok) {
          toast.error(validation.reason);
          break;
        }
        const isImage = file.type.startsWith("image/");
        const previewUrl = isImage ? URL.createObjectURL(file) : undefined;
        if (previewUrl) {
          previewUrlsRef.current.add(previewUrl);
        }
        next.push({
          id: createId("att"),
          name: file.name,
          size: file.size,
          mimeType: file.type,
          isImage,
          previewUrl,
        });
        count += 1;
      }

      if (next.length > 0) {
        setAttachments((prev) => [...prev, ...next]);
      }
    },
    [attachments.length],
  );

  const handleRemoveAttachment = useCallback((id: string): void => {
    setAttachments((prev) => {
      const target = prev.find((item) => item.id === id);
      if (target?.previewUrl) {
        URL.revokeObjectURL(target.previewUrl);
        previewUrlsRef.current.delete(target.previewUrl);
      }
      return prev.filter((item) => item.id !== id);
    });
  }, []);

  const activeProviderLabel = useMemo((): string => {
    if (!selectedProviderId) {
      return defaultServerConfigured ? "Copilot" : t("ai.panel.notConnected");
    }
    if (selectedProviderId.startsWith("api:")) {
      const slug = selectedProviderId.slice("api:".length);
      return API_PROVIDER_META.find((m) => m.slug === slug)?.label.replace(/\s*\(.*\)$/, "") ?? slug;
    }
    return (
      bridgeProviders.find((p) => p.id === selectedProviderId)?.label.replace(/\s*\(.*\)$/, "") ??
      selectedProviderId.replace(/^bridge:/, "")
    );
  }, [bridgeProviders, defaultServerConfigured, selectedProviderId]);

  const providerDotClass = useMemo((): string => {
    if (!selectedProviderId) {
      return defaultServerConfigured ? "bg-emerald-500" : "bg-amber-500";
    }
    if (selectedProviderId.startsWith("api:")) {
      return configuredApiCount > 0 ? "bg-emerald-500" : "bg-amber-500";
    }
    return bridgeState === "connected" ? "bg-emerald-500" : "bg-amber-500";
  }, [bridgeState, configuredApiCount, defaultServerConfigured, selectedProviderId]);

  const handleStop = useCallback((): void => {
    abortRef.current?.abort();
  }, []);

  const dispatchGeneration = useCallback(
    async (
      assistantId: string,
      prompt: string,
      scope: AiPromptScope,
      contextElement?: AiElementContext,
      turnAttachments?: readonly AiAttachment[],
    ): Promise<void> => {
      const requestPayload = buildGenerateContentRequest({
        prompt,
        scope,
        canvasContext,
        elementContext: scope === "element" ? contextElement : undefined,
        attachments: turnAttachments,
      });
      const store = useProviderStore.getState();
      const providerId = store.selectedProviderId;
      const controller = new AbortController();
      abortRef.current = controller;
      setIsSending(true);

      const handleEvent = (ev: ChatStreamEvent, sessionKey: string): void => {
        switch (ev.type) {
          case "session":
            store.setSessionId(sessionKey, ev.sessionId);
            return;
          case "text_delta":
            setMessages((prev) =>
              prev.map((msg) =>
                msg.id === assistantId
                  ? { ...msg, content: msg.content + ev.text, toolStatus: undefined }
                  : msg,
              ),
            );
            return;
          case "tool_status":
            setMessages((prev) =>
              prev.map((msg) =>
                msg.id === assistantId ? { ...msg, toolStatus: ev.label } : msg,
              ),
            );
            return;
          case "done":
            if (ev.sessionId) store.setSessionId(sessionKey, ev.sessionId);
            setMessages((prev) =>
              prev.map((msg) =>
                msg.id === assistantId
                  ? {
                      ...msg,
                      status: "complete",
                      toolStatus: undefined,
                      content: msg.content.trim() || "Done.",
                    }
                  : msg,
              ),
            );
            return;
          case "error":
            if (ev.hint === "reset_session") {
              store.setSessionId(sessionKey, null);
            }
            if (ev.code === "cancelled") {
              setMessages((prev) =>
                prev.map((msg) =>
                  msg.id === assistantId
                    ? {
                        ...msg,
                        status: "complete",
                        toolStatus: undefined,
                        stopped: true,
                        content: msg.content || "Stopped.",
                      }
                    : msg,
                ),
              );
              return;
            }
            setMessages((prev) =>
              prev.map((msg) =>
                msg.id === assistantId
                  ? {
                      ...msg,
                      status: "error",
                      toolStatus: undefined,
                      errorMessage: ev.message,
                      errorHint: ev.hint === "reset_session" ? undefined : ev.hint,
                    }
                  : msg,
              ),
            );
            return;
        }
      };

      try {
        if (providerId?.startsWith("bridge:")) {
          const sessionKey = makeSessionKey(conversationId, providerId);
          const turnReq: ChatTurnRequest = {
            conversationId,
            providerId,
            prompt: requestPayload.prompt,
            systemContext: requestPayload.context,
            sessionId: store.sessionIds[sessionKey],
            model: store.modelOverrides[providerId],
            mcp:
              store.attachMcp && store.mcpToken && store.mcpUrl
                ? { url: store.mcpUrl, token: store.mcpToken }
                : undefined,
            signal: controller.signal,
          };
          await streamBridgeTurn(
            store.bridgeUrl,
            store.bridgeToken,
            turnReq,
            (ev) => handleEvent(ev, sessionKey),
          );
          return;
        }

        if (providerId?.startsWith("api:")) {
          const sessionKey = makeSessionKey(conversationId, providerId);
          const authToken = (await getToken()) ?? undefined;
          const turnReq: ChatTurnRequest = {
            conversationId,
            providerId,
            prompt: requestPayload.prompt,
            systemContext: requestPayload.context,
            model: store.modelOverrides[providerId],
            signal: controller.signal,
          };
          await streamApiProviderTurn(
            turnReq,
            authToken,
            (ev) => handleEvent(ev, sessionKey),
          );
          return;
        }

        const response = await aiContentService.generateContent(requestPayload);
        const text =
          response.content?.trim() ||
          (response.html ? "Generated HTML snippet below." : "Done.");

        setMessages((prev) =>
          prev.map((msg) =>
            msg.id === assistantId
              ? {
                  ...msg,
                  content: text,
                  html: response.html,
                  status: "complete",
                  errorMessage: undefined,
                }
              : msg,
          ),
        );
      } catch (error: unknown) {
        const errorMessage = extractAiErrorMessage(error);
        setMessages((prev) =>
          prev.map((msg) =>
            msg.id === assistantId
              ? {
                  ...msg,
                  status: "error",
                  toolStatus: undefined,
                  errorMessage,
                }
              : msg,
          ),
        );
      } finally {
        if (abortRef.current === controller) {
          abortRef.current = null;
        }
        setIsSending(false);
      }
    },
    [canvasContext, conversationId, getToken],
  );

  const handleSend = useCallback((): void => {
    const trimmed = draft.trim();
    if (!trimmed || isSending) return;
    if (!useProviderStore.getState().selectedProviderId && !defaultServerConfigured) {
      openConnectTab("api");
      toast.info("Connect an API key or local CLI to start chatting");
      return;
    }

    const activeContext =
      effectiveScope === "element" ? elementContext : undefined;
    const turnAttachments = attachments;
    const now = Date.now();
    const userMessage: AiMessage = {
      id: createId("user"),
      role: "user",
      content: trimmed,
      status: "complete",
      createdAt: now,
      scope: effectiveScope,
      elementContext: activeContext,
      attachments: turnAttachments.length > 0 ? turnAttachments : undefined,
    };
    const assistantId = createId("assistant");
    const pendingAssistant: AiMessage = {
      id: assistantId,
      role: "assistant",
      content: "",
      status: "pending",
      providerLabel: activeProviderLabel,
      createdAt: now + 1,
    };

    setMessages((prev) => [...prev, userMessage, pendingAssistant]);
    setDraft("");
    setAttachments([]);

    void dispatchGeneration(
      assistantId,
      trimmed,
      effectiveScope,
      activeContext,
      turnAttachments,
    );
  }, [
    activeProviderLabel,
    attachments,
    defaultServerConfigured,
    dispatchGeneration,
    draft,
    effectiveScope,
    elementContext,
    isSending,
    openConnectTab,
  ]);

  const handleRetryMessage = useCallback(
    (assistantMessageId: string): void => {
      if (isSending) return;
      const targetIndex = messages.findIndex((msg) => msg.id === assistantMessageId);
      if (targetIndex <= 0) return;

      const precedingUser = [...messages.slice(0, targetIndex)]
        .reverse()
        .find((msg) => msg.role === "user");
      if (!precedingUser) return;

      setMessages((prev) =>
        prev.map((msg) =>
          msg.id === assistantMessageId
            ? {
                ...msg,
                status: "pending",
                content: "",
                html: undefined,
                errorMessage: undefined,
              }
            : msg,
        ),
      );

      void dispatchGeneration(
        assistantMessageId,
        precedingUser.content,
        precedingUser.scope ?? "page",
        precedingUser.elementContext,
        precedingUser.attachments,
      );
    },
    [dispatchGeneration, isSending, messages],
  );

  const handleNewChat = useCallback((): void => {
    abortRef.current?.abort();
    for (const url of previewUrlsRef.current) {
      URL.revokeObjectURL(url);
    }
    previewUrlsRef.current.clear();
    setConversationId(createId("conv"));
    setMessages([]);
    setDraft("");
    setAttachments([]);
  }, []);

  const handleApplyHtml = useCallback(
    (html: string): void => {
      const trimmed = html.trim();
      if (!trimmed) return;

      liveEditPlayer.flush();
      const store = ElementStore.getState();
      const beforeTree = store.elements;
      const pageId = store.activePage?.pageId ?? "";

      const parsed = parseCode(trimmed, beforeTree, pageId);
      if (!parsed.ok) {
        toast.error(parsed.diagnostic.message);
        return;
      }
      if (parsed.elements.length === 0) {
        toast.error("No canvas elements were found in that HTML snippet.");
        return;
      }

      let afterTree: EditorElement[];
      if (beforeTree.length === 0) {
        afterTree = parsed.elements;
      } else if (
        effectiveScope === "element" &&
        selectedElement &&
        parsed.elements.length === 1
      ) {
        const replacement = parsed.elements[0];
        if (!replacement) return;
        afterTree = elementUtils.mapUpdateById(
          beforeTree,
          selectedElement.id,
          () => ({
            ...replacement,
            parentId: selectedElement.parentId,
            order: selectedElement.order,
          }),
        );
      } else {
        const appended: EditorElement[] = parsed.elements.map((el, idx) => ({
          ...el,
          parentId: undefined,
          order: beforeTree.length + idx,
        }));
        afterTree = [...beforeTree, ...appended];
      }

      liveEditPlayer.play({
        beforeTree,
        afterTree,
        agentName: "Copilot",
        summary: "Copilot updated the page",
        onComplete: () => {
          toast("Copilot updated the page", {
            action: {
              label: "Undo",
              onClick: () => ElementStore.getState().undo(),
            },
          });
        },
      });
    },
    [effectiveScope, selectedElement],
  );

  const handleClose = useCallback((): void => {
    onClose?.();
  }, [onClose]);

  return (
    <div className="bg-card text-card-foreground flex h-full w-full flex-col overflow-hidden">
      <div className="border-border flex h-10 shrink-0 items-center justify-between gap-2 border-b pr-1.5 pl-3">
        <div className="flex min-w-0 items-center gap-2">
          <Sparkles className="text-primary size-3.5 shrink-0" />
          <span className="truncate text-xs font-semibold">{t("ai.panel.title")}</span>
          {agentEditing && (
            <Badge
              variant="secondary"
              className="h-4 gap-1 px-1.5 font-mono text-[9px] font-normal"
            >
              <span className="bg-primary size-1.5 animate-pulse rounded-full" />
              {t("ai.panel.editing")}
            </Badge>
          )}
        </div>

        <div className="flex items-center gap-0.5">
          {messages.length > 0 && activeTab === "chat" && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={t("ai.panel.newConversation")}
              title={t("ai.panel.newConversation")}
              disabled={isSending}
              onClick={handleNewChat}
              className="text-muted-foreground hover:text-foreground size-6"
            >
              <SquarePen className="size-3.5" />
            </Button>
          )}
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={t("ai.panel.close")}
            title={t("ai.panel.collapse")}
            onClick={handleClose}
            className="text-muted-foreground hover:text-foreground size-6"
          >
            <PanelLeftClose className="size-3.5" />
          </Button>
        </div>
      </div>

      <Tabs
        value={activeTab}
        onValueChange={(next) => {
          if (next === "chat" || next === "agent") {
            setActiveTab(next);
          }
        }}
        className="flex min-h-0 flex-1 flex-col gap-0"
      >
        <div className="border-border shrink-0 border-b px-3 py-1.5">
          <TabsList className="grid h-7 w-full grid-cols-2 p-0.5">
            <TabsTrigger value="chat" className="gap-1.5 text-[11px]">
              <MessageSquare className="size-3" />
              <span>{t("ai.panel.tabChat")}</span>
              {messages.length > 0 && (
                <Badge
                  variant="secondary"
                  className="h-4 min-w-4 px-1 text-[10px] font-normal"
                >
                  {messages.length}
                </Badge>
              )}
            </TabsTrigger>
            <TabsTrigger value="agent" className="gap-1.5 text-[11px]">
              <span
                className={cn(
                  "size-1.5 shrink-0 rounded-full",
                  anyConnected ? "bg-emerald-500" : "bg-amber-500",
                )}
              />
              <Plug className="size-3" />
              <span>{t("ai.panel.tabConnect")}</span>
            </TabsTrigger>
          </TabsList>
        </div>

        <TabsContent
          value="chat"
          className="mt-0 flex min-h-0 flex-1 flex-col overflow-hidden"
        >
          <AiChatThread
            messages={messages}
            canvasContext={canvasContext}
            selectedElement={elementContext}
            isSending={isSending}
            hasProvider={hasChatProvider}
            onSelectStarter={(prompt, scope) => {
              setDraft(prompt);
              setPreferredScope(scope);
            }}
            onRetryMessage={handleRetryMessage}
            onOpenConnectTab={() => openConnectTab("api")}
            onApplyHtml={handleApplyHtml}
          />
          <AiComposer
            value={draft}
            onChange={setDraft}
            scope={effectiveScope}
            onScopeChange={setPreferredScope}
            attachments={attachments}
            onAddFiles={handleAddFiles}
            onRemoveAttachment={handleRemoveAttachment}
            selectedElement={elementContext}
            onClearSelectedElement={() => {
              setSelectedElement(undefined);
              if (preferredScope === "element") {
                setPreferredScope("page");
              }
            }}
            isSending={isSending}
            onSend={handleSend}
            onStop={handleStop}
            providerSlot={
              <button
                type="button"
                onClick={() => openConnectTab(selectedProviderId?.startsWith("bridge:") ? "cli" : "api")}
                className="border-border/70 bg-muted/40 hover:bg-muted text-foreground flex h-7 max-w-[152px] min-w-0 items-center gap-1.5 rounded-md border px-2 text-[11px] font-medium transition-colors"
                title={t("ai.panel.manageConnection")}
              >
                <span className={cn("size-1.5 shrink-0 rounded-full", providerDotClass)} />
                <span className="truncate">{activeProviderLabel}</span>
              </button>
            }
            shouldFocus={focusComposer}
            onFocused={() => setFocusComposer(false)}
          />
        </TabsContent>

        <TabsContent
          value="agent"
          className="mt-0 flex min-h-0 flex-1 flex-col overflow-hidden"
        >
          <AiAgentTab
            selectedElement={elementContext}
            initialMode={connectMode}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}
