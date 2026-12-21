import { useEffect, useRef, useState } from "react";
import type { ReactElement } from "react";
import {
  AlertCircle,
  Check,
  Copy,
  FileText,
  ImageIcon,
  Layers,
  LayoutTemplate,
  Monitor,
  Palette,
  PenLine,
  Plug,
  RotateCcw,
  ScanSearch,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Tablet,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { Spinner } from "@/components/ui/spinner";
import { useTranslation } from "@/features/i18n";
import type {
  AiCanvasContext,
  AiElementContext,
  AiMessage,
  AiPromptScope,
  AiStarterAction,
} from "../types";
import {
  ELEMENT_STARTER_ACTIONS,
  PAGE_STARTER_ACTIONS,
  formatFileSize,
  formatMessageTime,
} from "../utils/aiChatUtils";

interface AiChatThreadProps {
  readonly messages: readonly AiMessage[];
  readonly canvasContext: AiCanvasContext;
  readonly selectedElement?: AiElementContext;
  readonly isSending: boolean;
  readonly hasProvider: boolean;
  readonly onSelectStarter: (prompt: string, scope: AiPromptScope) => void;
  readonly onRetryMessage: (assistantMessageId: string) => void;
  readonly onOpenConnectTab: () => void;
  readonly onApplyHtml?: (html: string) => void;
}

function StarterIcon({
  icon,
}: {
  readonly icon: AiStarterAction["icon"];
}): ReactElement {
  switch (icon) {
    case "layout":
      return <SlidersHorizontal className="size-3.5" />;
    case "responsive":
      return <Smartphone className="size-3.5" />;
    case "copy":
      return <PenLine className="size-3.5" />;
    case "theme":
      return <Palette className="size-3.5" />;
    case "hero":
      return <LayoutTemplate className="size-3.5" />;
    case "audit":
      return <ScanSearch className="size-3.5" />;
    case "clone":
      return <ImageIcon className="size-3.5" />;
  }
}

function ViewportIcon({
  viewport,
}: {
  readonly viewport: AiCanvasContext["viewport"];
}): ReactElement {
  switch (viewport) {
    case "mobile":
      return <Smartphone className="size-3" />;
    case "tablet":
      return <Tablet className="size-3" />;
    case "desktop":
      return <Monitor className="size-3" />;
  }
}

function formatScopeLabel(scope: AiPromptScope): string {
  switch (scope) {
    case "element":
      return "Element";
    case "page":
      return "Page";
    case "theme":
      return "Theme";
  }
}

export function AiChatThread({
  messages,
  canvasContext,
  selectedElement,
  isSending,
  hasProvider,
  onSelectStarter,
  onRetryMessage,
  onOpenConnectTab,
  onApplyHtml,
}: AiChatThreadProps): ReactElement {
  const bottomRef = useRef<HTMLDivElement>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const { t } = useTranslation();

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages]);

  const handleCopy = async (id: string, text: string): Promise<void> => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      toast.success(t("ai.thread.copied"));
      window.setTimeout(() => {
        setCopiedId((current) => (current === id ? null : current));
      }, 1800);
    } catch {
      toast.error(t("ai.thread.copyFailed"));
    }
  };

  if (messages.length === 0) {
    const actions = selectedElement ? ELEMENT_STARTER_ACTIONS : PAGE_STARTER_ACTIONS;
    const targetName = selectedElement
      ? selectedElement.name || selectedElement.type
      : t(
          canvasContext.sectionCount === 1
            ? "ai.thread.sectionOne"
            : "ai.thread.sectionMany",
          { count: canvasContext.sectionCount },
        );

    return (
      <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden">
        <div className="flex min-h-full w-full min-w-0 flex-col gap-4 px-3.5 py-4">
          <div className="border-border/70 bg-muted/25 flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-[11px] text-muted-foreground">
            <span className="bg-emerald-500 size-1.5 shrink-0 rounded-full" />
            <span className="min-w-0 truncate">
              {selectedElement ? t("ai.thread.selectedPrefix") : t("ai.thread.pagePrefix")}
              <strong className="text-foreground font-medium">{targetName}</strong>
            </span>
            <span className="text-border">·</span>
            <span className="inline-flex shrink-0 items-center gap-1">
              <ViewportIcon viewport={canvasContext.viewport} />
              {t(`ai.thread.viewport.${canvasContext.viewport}`)}
            </span>
          </div>

          <div className="space-y-1">
            <h2 className="text-foreground text-[15px] font-semibold tracking-tight">
              {t("ai.thread.heading")}
            </h2>
            <p className="text-muted-foreground text-xs leading-relaxed">
              {selectedElement
                ? t("ai.thread.subheadingElement")
                : t("ai.thread.subheadingPage")}
            </p>
          </div>

          <div className="flex flex-col gap-1.5">
            {actions.map((action) => (
              <button
                key={action.id}
                type="button"
                onClick={() =>
                  onSelectStarter(action.buildPrompt(selectedElement), action.scope)
                }
                className="border-border/75 bg-background/50 hover:border-border hover:bg-muted/45 group flex w-full min-w-0 items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left transition-colors"
              >
                <span className="bg-muted text-primary flex size-7 shrink-0 items-center justify-center rounded-lg border border-border/60 transition-colors group-hover:bg-primary/10">
                  <StarterIcon icon={action.icon} />
                </span>
                <div className="min-w-0 flex-1">
                  <span className="text-foreground block truncate text-xs font-medium">
                    {t(`ai.starter.${action.icon}.label`)}
                  </span>
                  <span className="text-muted-foreground block truncate text-[11px]">
                    {t(`ai.starter.${action.icon}.description`)}
                  </span>
                </div>
              </button>
            ))}
          </div>

          {!hasProvider && (
            <div className="border-primary/40 bg-primary/5 mt-auto flex items-center justify-between gap-3 rounded-xl border p-3">
              <div className="min-w-0">
                <div className="text-foreground text-xs font-semibold">
                  {t("ai.thread.connectTitle")}
                </div>
                <div className="text-muted-foreground text-[11px]">
                  {t("ai.thread.connectDesc")}
                </div>
              </div>
              <Button
                type="button"
                size="sm"
                className="h-7 shrink-0 px-2.5 text-xs"
                onClick={onOpenConnectTab}
              >
                {t("ai.thread.setUp")}
              </Button>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden">
      <div className="flex w-full min-w-0 flex-col gap-4 px-3.5 py-4">
        {messages.map((message) => {
          if (message.role === "user") {
            return (
              <div key={message.id} className="flex flex-col items-end gap-1.5">
                {message.attachments && message.attachments.length > 0 && (
                  <div className="flex max-w-[92%] flex-wrap justify-end gap-1.5">
                    {message.attachments.map((file) => (
                      <div
                        key={file.id}
                        className="border-border bg-muted/60 flex items-center gap-1.5 rounded-md border px-2 py-1 text-[11px]"
                      >
                        {file.isImage && file.previewUrl ? (
                          <img
                            src={file.previewUrl}
                            alt={file.name}
                            className="size-4 rounded object-cover"
                          />
                        ) : (
                          <FileText className="text-muted-foreground size-3.5 shrink-0" />
                        )}
                        <span className="max-w-[120px] truncate">{file.name}</span>
                        <span className="text-muted-foreground">
                          {formatFileSize(file.size)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                <div className="bg-primary text-primary-foreground max-w-[90%] rounded-xl rounded-br-xs px-3 py-2 text-xs leading-relaxed whitespace-pre-wrap break-words">
                  {message.content}
                </div>
                <div className="text-muted-foreground flex items-center gap-1.5 px-0.5 text-[10px]">
                  {message.scope && <span>{formatScopeLabel(message.scope)}</span>}
                  {message.elementContext && (
                    <span className="inline-flex items-center gap-0.5">
                      <Layers className="size-2.5" />
                      <span className="max-w-[120px] truncate">
                        {message.elementContext.name || message.elementContext.type}
                      </span>
                    </span>
                  )}
                  <span>· {formatMessageTime(message.createdAt)}</span>
                </div>
              </div>
            );
          }

          return (
            <div key={message.id} className="flex min-w-0 flex-col gap-1.5">
              <div className="flex items-center gap-1.5">
                <Sparkles className="text-primary size-3 shrink-0" />
                <span className="text-foreground text-[11px] font-semibold">
                  {message.providerLabel || "Copilot"}
                </span>
                {message.stopped && (
                  <Badge variant="outline" className="h-4 px-1 font-mono text-[9px]">
                    Stopped
                  </Badge>
                )}
                <span className="text-muted-foreground text-[10px]">
                  · {formatMessageTime(message.createdAt)}
                </span>
              </div>

              <div className="border-primary/35 flex min-w-0 flex-col gap-2 border-l-2 pl-3">
                {message.status === "pending" && (
                  <div className="flex flex-col gap-1.5 py-0.5">
                    {message.content && (
                      <div className="text-foreground text-xs leading-relaxed whitespace-pre-wrap break-words">
                        {message.content}
                      </div>
                    )}
                    <div className="text-muted-foreground flex items-center gap-2 text-[11px]">
                      <Spinner className="size-3 shrink-0" />
                      <span className="truncate">
                        {message.toolStatus || "Thinking…"}
                      </span>
                    </div>
                  </div>
                )}

                {message.status === "error" && (
                  <div className="border-destructive/40 bg-destructive/5 flex flex-col gap-2 rounded-lg border p-2.5 text-xs">
                    <div className="text-destructive flex items-start gap-2">
                      <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
                      <div className="flex min-w-0 flex-col gap-1">
                        <span className="leading-relaxed">
                          {message.errorMessage ?? "Unable to reach the AI service."}
                        </span>
                        {message.errorHint && (
                          <span className="text-muted-foreground font-mono text-[10px] leading-snug">
                            {message.errorHint}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={isSending}
                        onClick={() => onRetryMessage(message.id)}
                        className="h-7 px-2 text-[11px]"
                      >
                        <RotateCcw data-icon="inline-start" />
                        Retry
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={onOpenConnectTab}
                        className="h-7 px-2 text-[11px]"
                      >
                        <Plug data-icon="inline-start" />
                        Connection settings
                      </Button>
                    </div>
                  </div>
                )}

                {message.status === "complete" && (
                  <>
                    <div className="text-foreground text-xs leading-relaxed whitespace-pre-wrap break-words">
                      {message.content}
                    </div>

                    {message.html && (
                      <div className="border-border bg-background overflow-hidden rounded-lg border">
                        <div className="border-border bg-muted/40 flex items-center justify-between gap-2 border-b px-2.5 py-1.5">
                          <span className="text-muted-foreground text-[11px] font-medium">
                            Ready to apply
                          </span>
                          <div className="flex items-center gap-1">
                            {onApplyHtml && (
                              <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                onClick={() => onApplyHtml(message.html ?? "")}
                                className="h-6 gap-1 px-2 text-[10px]"
                              >
                                <Sparkles className="size-3" />
                                Apply
                              </Button>
                            )}
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() =>
                                void handleCopy(`${message.id}-html`, message.html ?? "")
                              }
                              className="h-6 px-1.5 text-[10px]"
                            >
                              {copiedId === `${message.id}-html` ? (
                                <Check data-icon="inline-start" />
                              ) : (
                                <Copy data-icon="inline-start" />
                              )}
                              Copy
                            </Button>
                          </div>
                        </div>
                        <pre className="max-h-40 overflow-x-auto p-2.5 font-mono text-[11px] leading-snug">
                          <code>{message.html}</code>
                        </pre>
                      </div>
                    )}

                    <Separator className="opacity-50" />

                    <div className="flex items-center gap-1">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => void handleCopy(message.id, message.content)}
                        className="text-muted-foreground h-6 px-1.5 text-[11px]"
                      >
                        {copiedId === message.id ? (
                          <Check data-icon="inline-start" />
                        ) : (
                          <Copy data-icon="inline-start" />
                        )}
                        {copiedId === message.id ? "Copied" : "Copy"}
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={isSending}
                        onClick={() => onRetryMessage(message.id)}
                        className="text-muted-foreground h-6 px-1.5 text-[11px]"
                      >
                        <RotateCcw data-icon="inline-start" />
                        Regenerate
                      </Button>
                    </div>
                  </>
                )}
              </div>
            </div>
          );
        })}
        <div ref={bottomRef} />
      </div>
    </div>
  );
}
