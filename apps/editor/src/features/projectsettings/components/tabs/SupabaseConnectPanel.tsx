import { useCallback, useEffect, useState, type ReactElement } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  Link2,
  RefreshCw,
  Unplug,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import {
  disconnectSupabase,
  getApiOrigin,
  getSupabaseIntegrationStatus,
  linkSupabaseProject,
  listSupabaseProjects,
  startSupabaseOAuth,
  type SupabaseIntegrationStatus,
  type SupabaseProjectSummary,
} from "../../services/supabaseIntegration.service";

interface SupabaseConnectPanelProps {
  readonly projectId: string;
  readonly disabled: boolean;
  readonly onLinked: (supabaseUrl: string, supabaseAnonKey: string) => void;
}

interface OAuthPopupMessage {
  readonly type: "webbuilder:supabase-oauth";
  readonly ok: boolean;
  readonly message?: string;
}

function isOAuthPopupMessage(value: unknown): value is OAuthPopupMessage {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const rec = value as Readonly<Record<string, unknown>>;
  return rec.type === "webbuilder:supabase-oauth" && typeof rec.ok === "boolean";
}

function errorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message.trim().length > 0) return error.message;
  return fallback;
}

export function SupabaseConnectPanel({
  projectId,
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

  const loadProjects = useCallback(async (): Promise<void> => {
    setLoadingProjects(true);
    try {
      const list = await listSupabaseProjects();
      setProjects(list);
      setSelectedRef((prev) => (prev && list.some((p) => p.id === prev) ? prev : (list[0]?.id ?? "")));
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
        setFeedback({ kind: "ok", text: "Supabase account connected. Pick a project below." });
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
          ? " and registered site auth redirect URLs."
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
      <div className="flex items-center gap-2 rounded-lg border border-border/70 bg-muted/30 p-3 text-xs text-muted-foreground">
        <Spinner className="size-3.5" />
        Checking Supabase account connection...
      </div>
    );
  }

  if (status && !status.available) {
    return (
      <div className="rounded-lg border border-dashed border-border/70 bg-muted/20 p-3 text-xs text-muted-foreground">
        1-click Supabase OAuth is not configured on this server yet. Paste your Supabase Project
        URL and Publishable / Anon Key manually below.
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-border/80 bg-muted/25 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-xs font-medium">Supabase Account</span>
          {status?.connected ? (
            <Badge variant="secondary" className="gap-1 text-[10px] text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 className="size-3" />
              {status.accountHandle || "Connected"}
            </Badge>
          ) : (
            <Badge variant="outline" className="text-[10px]">
              Not connected
            </Badge>
          )}
        </div>

        {status?.connected ? (
          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 px-2 text-xs"
              disabled={disabled || loadingProjects}
              onClick={() => void loadProjects()}
            >
              <RefreshCw className={`size-3 ${loadingProjects ? "animate-spin" : ""}`} />
              Refresh
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 px-2 text-xs"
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
            className="h-7 text-xs"
            disabled={disabled || connecting}
            onClick={() => void handleConnect()}
          >
            {connecting ? <Spinner className="size-3" /> : <ExternalLink className="size-3" />}
            Connect Supabase
          </Button>
        )}
      </div>

      {status?.connected && (
        <div className="flex flex-col gap-2">
          <Label htmlFor="supabase-project-picker" className="text-xs">
            Select a Supabase Project
          </Label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Select
              value={selectedRef}
              onValueChange={setSelectedRef}
              disabled={disabled || loadingProjects || projects.length === 0}
            >
              <SelectTrigger id="supabase-project-picker" className="h-8 flex-1 text-xs">
                <SelectValue
                  placeholder={
                    loadingProjects
                      ? "Loading projects..."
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
              className="h-8 text-xs"
              disabled={disabled || linking || !selectedRef}
              onClick={() => void handleLinkProject()}
            >
              {linking ? <Spinner className="size-3" /> : <Link2 className="size-3" />}
              Link Project
            </Button>
          </div>
          <p className="text-[11px] text-muted-foreground">
            Automatically fills your Project URL, public anon key, and Auth redirect URLs.
          </p>
        </div>
      )}

      {feedback && (
        <div
          className={`flex items-start gap-1.5 text-xs ${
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
  );
}
