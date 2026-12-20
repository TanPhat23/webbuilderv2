import { useCallback, useEffect, useState, type ChangeEvent, type ReactElement } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Link2,
  Mail,
  RefreshCw,
  Unplug,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import {
  disconnectSupabase,
  getApiOrigin,
  getSupabaseEmailConfig,
  getSupabaseIntegrationStatus,
  linkSupabaseProject,
  listSupabaseProjects,
  startSupabaseOAuth,
  updateSupabaseEmailConfig,
  type SupabaseIntegrationStatus,
  type SupabaseProjectSummary,
} from "../../services/supabaseIntegration.service";

interface SupabaseConnectPanelProps {
  readonly projectId: string;
  readonly linkedSupabaseUrl?: string;
  readonly disabled: boolean;
  readonly onLinked: (supabaseUrl: string, supabaseAnonKey: string) => void;
}

function extractProjectRefFromUrl(rawUrl?: string): string {
  if (!rawUrl) return "";
  try {
    const parsed = new URL(rawUrl.trim());
    const host = parsed.hostname.toLowerCase();
    const dot = host.indexOf(".");
    return dot > 0 ? host.slice(0, dot) : "";
  } catch {
    return "";
  }
}

interface OAuthPopupMessage {
  readonly type: "webbuilder:supabase-oauth";
  readonly ok: boolean;
  readonly message?: string;
}

function readProp(obj: object, key: string): unknown {
  return Object.getOwnPropertyDescriptor(obj, key)?.value;
}

function isOAuthPopupMessage(value: unknown): value is OAuthPopupMessage {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  return readProp(value, "type") === "webbuilder:supabase-oauth" && typeof readProp(value, "ok") === "boolean";
}

function errorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message.trim().length > 0) return error.message;
  return fallback;
}

export function SupabaseConnectPanel({
  projectId,
  linkedSupabaseUrl,
  disabled,
  onLinked,
}: SupabaseConnectPanelProps): ReactElement {
  const [status, setStatus] = useState<SupabaseIntegrationStatus | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [projects, setProjects] = useState<readonly SupabaseProjectSummary[]>([]);
  const [loadingProjects, setLoadingProjects] = useState(false);
  const [selectedRef, setSelectedRef] = useState("");
  const [connecting, setConnecting] = useState(false);
  const [linking, setLinking] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const [feedback, setFeedback] = useState<
    | { readonly kind: "ok"; readonly text: string }
    | { readonly kind: "error"; readonly text: string }
    | null
  >(null);

  const [emailPanelOpen, setEmailPanelOpen] = useState(false);
  const [loadingEmailCfg, setLoadingEmailCfg] = useState(false);
  const [savingEmailCfg, setSavingEmailCfg] = useState(false);
  const [emailRequireConfirm, setEmailRequireConfirm] = useState(true);
  const [customSmtpConfigured, setCustomSmtpConfigured] = useState(false);
  const [smtpSenderName, setSmtpSenderName] = useState("");
  const [smtpAdminEmail, setSmtpAdminEmail] = useState("");
  const [smtpHost, setSmtpHost] = useState("");
  const [smtpPort, setSmtpPort] = useState("587");
  const [smtpUser, setSmtpUser] = useState("");
  const [smtpPass, setSmtpPass] = useState("");
  const [confirmationSubject, setConfirmationSubject] = useState("");
  const [emailFeedback, setEmailFeedback] = useState<
    | { readonly kind: "ok"; readonly text: string }
    | { readonly kind: "error"; readonly text: string }
    | null
  >(null);

  const activeProjectRef = extractProjectRefFromUrl(linkedSupabaseUrl) || selectedRef;

  const loadEmailConfig = useCallback(
    async (ref: string): Promise<void> => {
      if (!ref) return;
      setLoadingEmailCfg(true);
      setEmailFeedback(null);
      try {
        const cfg = await getSupabaseEmailConfig(projectId, ref);
        setEmailRequireConfirm(cfg.requireEmailConfirmation);
        setCustomSmtpConfigured(cfg.customSmtpConfigured);
        setSmtpSenderName(cfg.smtpSenderName);
        setSmtpAdminEmail(cfg.smtpAdminEmail);
        setSmtpHost(cfg.smtpHost);
        setSmtpPort(cfg.smtpPort || "587");
        setSmtpUser(cfg.smtpUser);
        setSmtpPass("");
        setConfirmationSubject(cfg.confirmationSubject);
      } catch (err: unknown) {
        setEmailFeedback({
          kind: "error",
          text: errorMessage(err, "Failed to load email settings from Supabase."),
        });
      } finally {
        setLoadingEmailCfg(false);
      }
    },
    [projectId],
  );

  const handleSaveEmailConfig = async (): Promise<void> => {
    if (!activeProjectRef) return;
    setSavingEmailCfg(true);
    setEmailFeedback(null);
    try {
      const updated = await updateSupabaseEmailConfig(projectId, {
        projectRef: activeProjectRef,
        requireEmailConfirmation: emailRequireConfirm,
        smtpHost: smtpHost.trim(),
        smtpPort: smtpPort.trim() || "587",
        smtpUser: smtpUser.trim(),
        ...(smtpPass ? { smtpPass } : {}),
        smtpAdminEmail: smtpAdminEmail.trim(),
        smtpSenderName: smtpSenderName.trim(),
        confirmationSubject: confirmationSubject.trim(),
        applyWhiteLabelTemplates: true,
      });
      setEmailRequireConfirm(updated.requireEmailConfirmation);
      setCustomSmtpConfigured(updated.customSmtpConfigured);
      setSmtpPass("");
      setEmailFeedback({
        kind: "ok",
        text: updated.customSmtpConfigured
          ? "Saved custom SMTP and unbranded email templates."
          : "Saved email confirmation settings. Add SMTP credentials to send from your own domain.",
      });
    } catch (err: unknown) {
      setEmailFeedback({
        kind: "error",
        text: errorMessage(err, "Failed to save email settings."),
      });
    } finally {
      setSavingEmailCfg(false);
    }
  };

  const loadProjects = useCallback(async (): Promise<void> => {
    setLoadingProjects(true);
    try {
      const list = await listSupabaseProjects();
      setProjects(list);
      setSelectedRef((prev) =>
        prev && list.some((p) => p.id === prev) ? prev : (list[0]?.id ?? ""),
      );
    } catch (err: unknown) {
      setFeedback({
        kind: "error",
        text: errorMessage(err, "Failed to load Supabase projects. Try reconnecting."),
      });
    } finally {
      setLoadingProjects(false);
    }
  }, []);

  const refreshStatus = useCallback(async (): Promise<void> => {
    setLoadingStatus(true);
    try {
      const next = await getSupabaseIntegrationStatus();
      setStatus(next);
      if (next.available && next.connected) {
        await loadProjects();
      } else {
        setProjects([]);
        setSelectedRef("");
      }
    } catch (err: unknown) {
      setFeedback({
        kind: "error",
        text: errorMessage(err, "Could not check Supabase connection status."),
      });
    } finally {
      setLoadingStatus(false);
    }
  }, [loadProjects]);

  useEffect(() => {
    void refreshStatus();
  }, [refreshStatus]);

  useEffect(() => {
    const expectedOrigin = getApiOrigin();
    const handleMessage = (event: MessageEvent<unknown>): void => {
      if (expectedOrigin && event.origin !== expectedOrigin) return;
      if (!isOAuthPopupMessage(event.data)) return;
      setConnecting(false);
      if (event.data.ok) {
        setFeedback({ kind: "ok", text: "Supabase account connected. Select a project below." });
        void refreshStatus();
      } else {
        setFeedback({
          kind: "error",
          text: event.data.message || "Supabase authorization did not complete.",
        });
      }
    };
    window.addEventListener("message", handleMessage);
    return () => window.removeEventListener("message", handleMessage);
  }, [refreshStatus]);

  const handleConnect = async (): Promise<void> => {
    setFeedback(null);
    setConnecting(true);
    try {
      const authorizeUrl = await startSupabaseOAuth(window.location.origin);
      const width = 600;
      const height = 720;
      const left = Math.max(0, Math.round(window.screenX + (window.outerWidth - width) / 2));
      const top = Math.max(0, Math.round(window.screenY + (window.outerHeight - height) / 2));
      const popup = window.open(
        authorizeUrl,
        "webbuilder-supabase-oauth",
        `width=${width},height=${height},left=${left},top=${top},noopener=no`,
      );
      if (!popup) {
        window.location.assign(authorizeUrl);
      }
    } catch (err: unknown) {
      setConnecting(false);
      setFeedback({
        kind: "error",
        text: errorMessage(err, "Could not start Supabase OAuth flow."),
      });
    }
  };

  const handleDisconnect = async (): Promise<void> => {
    setFeedback(null);
    setDisconnecting(true);
    try {
      await disconnectSupabase();
      setStatus((prev) => (prev ? { ...prev, connected: false, accountHandle: undefined } : prev));
      setProjects([]);
      setSelectedRef("");
      setFeedback({ kind: "ok", text: "Supabase account disconnected." });
    } catch (err: unknown) {
      setFeedback({
        kind: "error",
        text: errorMessage(err, "Failed to disconnect Supabase."),
      });
    } finally {
      setDisconnecting(false);
    }
  };

  const handleLinkProject = async (): Promise<void> => {
    if (!selectedRef) return;
    setFeedback(null);
    setLinking(true);
    try {
      const result = await linkSupabaseProject(projectId, selectedRef, true);
      onLinked(result.supabaseUrl, result.supabaseAnonKey);
      const suffix = result.redirectUrlWarning
        ? ` (${result.redirectUrlWarning})`
        : result.redirectUrlsConfigured?.length
          ? " and registered redirect URLs."
          : ".";
      setFeedback({
        kind: "ok",
        text: `Linked ${result.projectRef}${suffix} Click Save Changes to persist.`,
      });
    } catch (err: unknown) {
      setFeedback({
        kind: "error",
        text: errorMessage(err, "Failed to link Supabase project."),
      });
    } finally {
      setLinking(false);
    }
  };

  if (loadingStatus) {
    return (
      <div className="flex items-center gap-2 rounded-xl border border-border/70 bg-muted/20 px-4 py-3 text-xs text-muted-foreground">
        <Spinner className="size-3.5" />
        Checking Supabase connection…
      </div>
    );
  }

  if (status && !status.available) {
    return (
      <div className="rounded-xl border border-dashed border-border/70 bg-muted/15 px-4 py-3 text-xs text-muted-foreground">
        One-click Supabase OAuth is not configured on this server. Enter your Supabase
        Project URL and public key manually below.
      </div>
    );
  }

  return (
    <div className="divide-y divide-border/60 rounded-xl border border-border/80 bg-muted/15">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
        <div className="flex items-center gap-2">
          <span className="text-xs font-medium text-foreground">Supabase account</span>
          {status?.connected ? (
            <Badge
              variant="secondary"
              className="h-5 gap-1 px-1.5 text-[10px] text-emerald-600 dark:text-emerald-400"
            >
              <CheckCircle2 className="size-3" />
              {status.accountHandle || "Connected"}
            </Badge>
          ) : (
            <Badge variant="outline" className="h-5 px-1.5 text-[10px] text-muted-foreground">
              Not connected
            </Badge>
          )}
        </div>

        {status?.connected ? (
          <div className="flex items-center gap-1">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-7 text-muted-foreground hover:text-foreground"
              disabled={disabled || loadingProjects}
              aria-label="Refresh Supabase projects"
              title="Refresh projects"
              onClick={() => void loadProjects()}
            >
              <RefreshCw className={`size-3.5 ${loadingProjects ? "animate-spin" : ""}`} />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 gap-1 px-2 text-xs text-muted-foreground hover:text-foreground"
              disabled={disabled || disconnecting}
              onClick={() => void handleDisconnect()}
            >
              {disconnecting ? <Spinner className="size-3" /> : <Unplug className="size-3" />}
              Disconnect
            </Button>
          </div>
        ) : (
          <Button
            type="button"
            size="sm"
            className="h-8 gap-1.5 text-xs"
            disabled={disabled || connecting}
            onClick={() => void handleConnect()}
          >
            {connecting ? <Spinner className="size-3.5" /> : <ExternalLink className="size-3.5" />}
            Connect Supabase
          </Button>
        )}
      </div>

      {status?.connected && (
        <div className="flex flex-col gap-2 px-4 py-3">
          <Label htmlFor="supabase-project-picker" className="text-xs">
            Linked project
          </Label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Select
              value={selectedRef}
              onValueChange={setSelectedRef}
              disabled={disabled || loadingProjects || projects.length === 0}
            >
              <SelectTrigger id="supabase-project-picker" className="h-8 flex-1 bg-background text-xs">
                <SelectValue
                  placeholder={
                    loadingProjects
                      ? "Loading projects…"
                      : projects.length === 0
                        ? "No Supabase projects found"
                        : "Choose a project"
                  }
                />
              </SelectTrigger>
              <SelectContent>
                {projects.map((proj) => (
                  <SelectItem key={proj.id} value={proj.id} className="text-xs">
                    {proj.name} ({proj.region})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              type="button"
              size="sm"
              className="h-8 shrink-0 gap-1.5 text-xs"
              disabled={disabled || linking || !selectedRef}
              onClick={() => void handleLinkProject()}
            >
              {linking ? <Spinner className="size-3" /> : <Link2 className="size-3.5" />}
              Link project
            </Button>
          </div>
          {feedback && (
            <div
              className={`flex items-start gap-1.5 pt-0.5 text-xs ${
                feedback.kind === "ok"
                  ? "text-emerald-600 dark:text-emerald-400"
                  : "text-destructive"
              }`}
            >
              {feedback.kind === "ok" ? (
                <CheckCircle2 className="mt-0.5 size-3.5 shrink-0" />
              ) : (
                <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
              )}
              <span>{feedback.text}</span>
            </div>
          )}
        </div>
      )}

      {!status?.connected && feedback && (
        <div className="flex items-start gap-1.5 px-4 py-2.5 text-xs text-destructive">
          <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
          <span>{feedback.text}</span>
        </div>
      )}

      {status?.connected && activeProjectRef && (
        <Collapsible
          open={emailPanelOpen}
          onOpenChange={(nextOpen) => {
            setEmailPanelOpen(nextOpen);
            if (nextOpen) void loadEmailConfig(activeProjectRef);
          }}
        >
          <CollapsibleTrigger asChild>
            <button
              type="button"
              className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left text-xs font-medium text-foreground transition-colors hover:bg-muted/30"
            >
              <span className="flex items-center gap-2">
                <Mail className="size-3.5 text-muted-foreground" />
                Email confirmation &amp; custom SMTP
                {customSmtpConfigured && (
                  <Badge
                    variant="secondary"
                    className="h-4 px-1.5 text-[10px] text-emerald-600 dark:text-emerald-400"
                  >
                    Active
                  </Badge>
                )}
              </span>
              {emailPanelOpen ? (
                <ChevronUp className="size-3.5 text-muted-foreground" />
              ) : (
                <ChevronDown className="size-3.5 text-muted-foreground" />
              )}
            </button>
          </CollapsibleTrigger>
          <CollapsibleContent className="px-4 pb-4">
            {loadingEmailCfg ? (
              <div className="flex items-center gap-2 py-2 text-xs text-muted-foreground">
                <Spinner className="size-3.5" />
                Loading email settings…
              </div>
            ) : (
              <div className="flex flex-col gap-4 pt-1">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex flex-col gap-0.5">
                    <Label htmlFor="sb-require-confirm" className="text-xs">
                      Require email confirmation
                    </Label>
                    <span className="text-[11px] text-muted-foreground">
                      Visitors must confirm their email before signing in.
                    </span>
                  </div>
                  <Switch
                    id="sb-require-confirm"
                    checked={emailRequireConfirm}
                    disabled={disabled || savingEmailCfg}
                    onCheckedChange={setEmailRequireConfirm}
                  />
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="flex flex-col gap-1">
                    <Label htmlFor="sb-smtp-sender-name" className="text-[11px] text-muted-foreground">
                      Sender name
                    </Label>
                    <Input
                      id="sb-smtp-sender-name"
                      value={smtpSenderName}
                      disabled={disabled || savingEmailCfg}
                      placeholder="Your Store Name"
                      className="h-8 bg-background text-xs"
                      onChange={(e: ChangeEvent<HTMLInputElement>) =>
                        setSmtpSenderName(e.target.value)
                      }
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <Label htmlFor="sb-smtp-admin-email" className="text-[11px] text-muted-foreground">
                      Sender email
                    </Label>
                    <Input
                      id="sb-smtp-admin-email"
                      type="email"
                      value={smtpAdminEmail}
                      disabled={disabled || savingEmailCfg}
                      placeholder="noreply@yourdomain.com"
                      className="h-8 bg-background text-xs"
                      onChange={(e: ChangeEvent<HTMLInputElement>) =>
                        setSmtpAdminEmail(e.target.value)
                      }
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <Label htmlFor="sb-smtp-host" className="text-[11px] text-muted-foreground">
                      SMTP host
                    </Label>
                    <Input
                      id="sb-smtp-host"
                      value={smtpHost}
                      disabled={disabled || savingEmailCfg}
                      placeholder="smtp.resend.com"
                      className="h-8 bg-background font-mono text-xs"
                      onChange={(e: ChangeEvent<HTMLInputElement>) => setSmtpHost(e.target.value)}
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <Label htmlFor="sb-smtp-port" className="text-[11px] text-muted-foreground">
                      SMTP port
                    </Label>
                    <Input
                      id="sb-smtp-port"
                      value={smtpPort}
                      disabled={disabled || savingEmailCfg}
                      placeholder="587"
                      className="h-8 bg-background font-mono text-xs"
                      onChange={(e: ChangeEvent<HTMLInputElement>) => setSmtpPort(e.target.value)}
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <Label htmlFor="sb-smtp-user" className="text-[11px] text-muted-foreground">
                      SMTP username
                    </Label>
                    <Input
                      id="sb-smtp-user"
                      value={smtpUser}
                      disabled={disabled || savingEmailCfg}
                      placeholder="resend"
                      className="h-8 bg-background font-mono text-xs"
                      onChange={(e: ChangeEvent<HTMLInputElement>) => setSmtpUser(e.target.value)}
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <Label htmlFor="sb-smtp-pass" className="text-[11px] text-muted-foreground">
                      SMTP password / API key
                    </Label>
                    <Input
                      id="sb-smtp-pass"
                      type="password"
                      value={smtpPass}
                      disabled={disabled || savingEmailCfg}
                      placeholder={customSmtpConfigured ? "Leave blank to keep existing" : "re_…"}
                      autoComplete="new-password"
                      className="h-8 bg-background font-mono text-xs"
                      onChange={(e: ChangeEvent<HTMLInputElement>) => setSmtpPass(e.target.value)}
                    />
                  </div>
                  <div className="flex flex-col gap-1 sm:col-span-2">
                    <Label htmlFor="sb-confirm-subject" className="text-[11px] text-muted-foreground">
                      Confirmation email subject
                    </Label>
                    <Input
                      id="sb-confirm-subject"
                      value={confirmationSubject}
                      disabled={disabled || savingEmailCfg}
                      placeholder="Confirm your email"
                      className="h-8 bg-background text-xs"
                      onChange={(e: ChangeEvent<HTMLInputElement>) =>
                        setConfirmationSubject(e.target.value)
                      }
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] text-muted-foreground">
                    Applies clean, unbranded templates automatically.
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    className="h-8 gap-1.5 text-xs"
                    disabled={disabled || savingEmailCfg}
                    onClick={() => void handleSaveEmailConfig()}
                  >
                    {savingEmailCfg && <Spinner className="size-3" />}
                    Save email settings
                  </Button>
                </div>

                {emailFeedback && (
                  <div
                    className={`flex items-start gap-1.5 text-xs ${
                      emailFeedback.kind === "ok"
                        ? "text-emerald-600 dark:text-emerald-400"
                        : "text-destructive"
                    }`}
                  >
                    {emailFeedback.kind === "ok" ? (
                      <CheckCircle2 className="mt-0.5 size-3.5 shrink-0" />
                    ) : (
                      <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
                    )}
                    <span>{emailFeedback.text}</span>
                  </div>
                )}
              </div>
            )}
          </CollapsibleContent>
        </Collapsible>
      )}
    </div>
  );
}
