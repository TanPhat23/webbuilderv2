import { useState, type ChangeEvent, type ReactElement } from "react";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Database,
  KeyRound,
  Lock,
  ShieldCheck,
} from "lucide-react";
import { cn } from "@webbuilder/site-runtime/lib/utils";
import { Badge } from "@/components/ui/badge";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import {
  OAUTH_PROVIDER_LABELS,
  OAUTH_PROVIDERS,
  validateSupabaseAnonKey,
  validateSupabaseUrl,
  type OAuthProvider,
} from "@webbuilder/site-runtime/auth";

import { SiteUsersManager } from "./SiteUsersManager";
import { SupabaseConnectPanel } from "./SupabaseConnectPanel";
import { SupabaseUsersManager } from "./SupabaseUsersManager";

interface AuthTabProps {
  readonly projectId: string;
  readonly authEnabled: boolean;
  readonly authProvider: "webbuilder" | "supabase";
  readonly supabaseUrl: string;
  readonly supabaseAnonKey: string;
  readonly loginPath: string;
  readonly afterLoginPath: string;
  readonly resetPasswordPath: string;
  readonly oauthProviders: readonly OAuthProvider[];
  readonly requireEmailConfirmation: boolean;
  readonly disabled: boolean;
  readonly canManageUsers?: boolean;
  readonly onAuthEnabledChange: (enabled: boolean) => void;
  readonly onAuthProviderChange: (provider: "webbuilder" | "supabase") => void;
  readonly onSupabaseUrlChange: (value: string) => void;
  readonly onSupabaseAnonKeyChange: (value: string) => void;
  readonly onLoginPathChange: (value: string) => void;
  readonly onAfterLoginPathChange: (value: string) => void;
  readonly onResetPasswordPathChange: (value: string) => void;
  readonly onOAuthProvidersChange: (providers: OAuthProvider[]) => void;
  readonly onRequireEmailConfirmationChange: (required: boolean) => void;
}

type TestResult =
  | { readonly status: "idle" }
  | { readonly status: "testing" }
  | { readonly status: "ok"; readonly message: string }
  | { readonly status: "error"; readonly message: string };

function readStringField(body: unknown, key: string): string | undefined {
  if (body === null || typeof body !== "object" || Array.isArray(body)) {
    return undefined;
  }
  const value = Object.getOwnPropertyDescriptor(body, key)?.value;
  return typeof value === "string" ? value : undefined;
}

function readBooleanField(body: unknown, key: string): boolean {
  if (body === null || typeof body !== "object" || Array.isArray(body)) {
    return false;
  }
  return Object.getOwnPropertyDescriptor(body, key)?.value === true;
}

function summarizeSupabaseHost(rawUrl: string): string {
  try {
    return new URL(rawUrl.trim()).hostname;
  } catch {
    return rawUrl.trim();
  }
}

export function AuthTab({
  projectId,
  authEnabled,
  authProvider,
  supabaseUrl,
  supabaseAnonKey,
  loginPath,
  afterLoginPath,
  resetPasswordPath,
  oauthProviders,
  requireEmailConfirmation,
  disabled,
  canManageUsers,
  onAuthEnabledChange,
  onAuthProviderChange,
  onSupabaseUrlChange,
  onSupabaseAnonKeyChange,
  onLoginPathChange,
  onAfterLoginPathChange,
  onResetPasswordPathChange,
  onOAuthProvidersChange,
  onRequireEmailConfirmationChange,
}: AuthTabProps): ReactElement {
  const [testResult, setTestResult] = useState<TestResult>({ status: "idle" });
  const [manualKeysOpen, setManualKeysOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);

  const hasValidUrl = validateSupabaseUrl(supabaseUrl).valid;
  const hasValidKey = validateSupabaseAnonKey(supabaseAnonKey).valid;
  const urlValidation =
    authEnabled && supabaseUrl.trim().length > 0
      ? validateSupabaseUrl(supabaseUrl)
      : null;
  const keyValidation =
    authEnabled && supabaseAnonKey.trim().length > 0
      ? validateSupabaseAnonKey(supabaseAnonKey)
      : null;

  const credentialsConfigured = hasValidUrl && hasValidKey;
  const showManualKeys = !credentialsConfigured || manualKeysOpen;

  const canTest =
    !disabled &&
    authEnabled &&
    credentialsConfigured &&
    testResult.status !== "testing";

  const handleTestConnection = async (): Promise<void> => {
    setTestResult({ status: "testing" });
    try {
      const response = await fetch("/api/site-auth/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          supabaseUrl: supabaseUrl.trim(),
          supabaseAnonKey: supabaseAnonKey.trim(),
        }),
      });
      const body: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        setTestResult({
          status: "error",
          message: readStringField(body, "error") ?? "Connection failed",
        });
        return;
      }
      const signupEnabled = readBooleanField(body, "signupEnabled");
      setTestResult({
        status: "ok",
        message: signupEnabled
          ? "Connected — sign-in and sign-up ready"
          : "Connected — sign-in ready (sign-ups disabled in Supabase)",
      });
    } catch {
      setTestResult({
        status: "error",
        message: "Network error while testing Supabase connection",
      });
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <Card>
        <CardHeader className="pb-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <ShieldCheck className="size-4 text-primary" />
                Site Authentication
              </CardTitle>
              <CardDescription className="mt-1">
                Let visitors sign in and lock pages or data by role.
              </CardDescription>
            </div>
            <Switch
              id="project-auth-enabled"
              checked={authEnabled}
              disabled={disabled}
              onCheckedChange={(checked) => {
                onAuthEnabledChange(checked);
                setTestResult({ status: "idle" });
              }}
              aria-label="Enable Site Authentication"
            />
          </div>
        </CardHeader>

        {authEnabled && (
          <CardContent className="flex flex-col gap-5">
            <div className="flex flex-col gap-2">
              <Label className="text-xs text-muted-foreground">Provider</Label>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => onAuthProviderChange("webbuilder")}
                  className={cn(
                    "flex items-start gap-2.5 rounded-xl border p-3 text-left transition-colors disabled:opacity-60",
                    authProvider === "webbuilder"
                      ? "border-primary bg-primary/5 ring-1 ring-primary/20"
                      : "border-border/80 bg-background hover:bg-muted/30",
                  )}
                >
                  <ShieldCheck
                    className={cn(
                      "mt-0.5 size-4 shrink-0",
                      authProvider === "webbuilder" ? "text-primary" : "text-muted-foreground",
                    )}
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-foreground">
                      WebBuilder Built-in
                    </div>
                    <div className="mt-0.5 text-[11px] text-muted-foreground">
                      Zero setup. Accounts managed directly here.
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => onAuthProviderChange("supabase")}
                  className={cn(
                    "flex items-start gap-2.5 rounded-xl border p-3 text-left transition-colors disabled:opacity-60",
                    authProvider === "supabase"
                      ? "border-primary bg-primary/5 ring-1 ring-primary/20"
                      : "border-border/80 bg-background hover:bg-muted/30",
                  )}
                >
                  <Database
                    className={cn(
                      "mt-0.5 size-4 shrink-0",
                      authProvider === "supabase" ? "text-primary" : "text-muted-foreground",
                    )}
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-foreground">
                      Supabase Auth
                    </div>
                    <div className="mt-0.5 text-[11px] text-muted-foreground">
                      Connect your own Supabase project.
                    </div>
                  </div>
                </button>
              </div>
            </div>

            {authProvider === "webbuilder" && (
              <div className="flex items-center justify-between gap-3 rounded-xl border border-border/70 bg-muted/20 px-4 py-3">
                <div className="flex flex-col gap-0.5">
                  <Label
                    htmlFor="builtin-require-email-confirmation"
                    className="text-xs font-medium"
                  >
                    Require email confirmation
                  </Label>
                  <p className="text-[11px] text-muted-foreground">
                    New visitors verify their email before signing in.
                  </p>
                </div>
                <Switch
                  id="builtin-require-email-confirmation"
                  checked={requireEmailConfirmation}
                  disabled={disabled}
                  onCheckedChange={onRequireEmailConfirmationChange}
                />
              </div>
            )}

            {authProvider === "supabase" && (
              <div className="flex flex-col gap-3">
                <SupabaseConnectPanel
                  projectId={projectId}
                  linkedSupabaseUrl={supabaseUrl}
                  disabled={disabled}
                  onLinked={(url, anonKey) => {
                    onSupabaseUrlChange(url);
                    onSupabaseAnonKeyChange(anonKey);
                    setTestResult({ status: "idle" });
                  }}
                />

                <div className="rounded-xl border border-border/70 bg-background">
                  <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
                    <button
                      type="button"
                      onClick={() => setManualKeysOpen((prev) => !prev)}
                      className="flex min-w-0 items-center gap-2 text-left text-xs font-medium text-foreground hover:text-primary"
                    >
                      <KeyRound className="size-3.5 shrink-0 text-muted-foreground" />
                      <span className="truncate">
                        {credentialsConfigured
                          ? summarizeSupabaseHost(supabaseUrl)
                          : "API credentials"}
                      </span>
                      {credentialsConfigured && (
                        <Badge
                          variant="secondary"
                          className="h-4 shrink-0 px-1.5 text-[10px] text-emerald-600 dark:text-emerald-400"
                        >
                          Key set
                        </Badge>
                      )}
                      {credentialsConfigured &&
                        (showManualKeys ? (
                          <ChevronUp className="size-3.5 text-muted-foreground" />
                        ) : (
                          <ChevronDown className="size-3.5 text-muted-foreground" />
                        ))}
                    </button>

                    <Button
                      type="button"
                      variant="outline"
                      size="xs"
                      className="h-7 gap-1 text-[11px]"
                      disabled={!canTest}
                      onClick={() => void handleTestConnection()}
                    >
                      {testResult.status === "testing" && <Spinner className="size-3" />}
                      Test connection
                    </Button>
                  </div>

                  {testResult.status === "ok" && (
                    <div className="flex items-center gap-1.5 border-t border-border/50 px-4 py-2 text-xs text-emerald-600 dark:text-emerald-400">
                      <CheckCircle2 className="size-3.5 shrink-0" />
                      {testResult.message}
                    </div>
                  )}
                  {testResult.status === "error" && (
                    <div className="flex items-center gap-1.5 border-t border-border/50 px-4 py-2 text-xs text-destructive">
                      <AlertCircle className="size-3.5 shrink-0" />
                      {testResult.message}
                    </div>
                  )}

                  {showManualKeys && (
                    <div className="grid gap-3 border-t border-border/50 px-4 py-3">
                      <div className="flex flex-col gap-1.5">
                        <Label htmlFor="supabase-url" className="text-xs">
                          Project URL
                        </Label>
                        <Input
                          id="supabase-url"
                          type="url"
                          value={supabaseUrl}
                          disabled={disabled}
                          placeholder="https://your-project.supabase.co"
                          className="h-8 font-mono text-xs"
                          onChange={(event: ChangeEvent<HTMLInputElement>) => {
                            onSupabaseUrlChange(event.target.value);
                            setTestResult({ status: "idle" });
                          }}
                        />
                        {urlValidation && !urlValidation.valid && (
                          <p className="text-[11px] text-destructive">{urlValidation.error}</p>
                        )}
                      </div>

                      <div className="flex flex-col gap-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <Label htmlFor="supabase-anon-key" className="text-xs">
                            Publishable / Anon key
                          </Label>
                          <Badge variant="outline" className="h-4 px-1.5 font-mono text-[10px]">
                            Public only
                          </Badge>
                        </div>
                        <Input
                          id="supabase-anon-key"
                          type="text"
                          value={supabaseAnonKey}
                          disabled={disabled}
                          placeholder="sb_publishable_… or eyJhbGci…"
                          className="h-8 font-mono text-xs"
                          autoComplete="off"
                          onChange={(event: ChangeEvent<HTMLInputElement>) => {
                            onSupabaseAnonKeyChange(event.target.value);
                            setTestResult({ status: "idle" });
                          }}
                        />
                        {keyValidation && !keyValidation.valid ? (
                          <p className="text-[11px] text-destructive">{keyValidation.error}</p>
                        ) : (
                          <p className="text-[11px] text-muted-foreground">
                            Never paste a <code className="font-mono">service_role</code> or{" "}
                            <code className="font-mono">sb_secret_</code> key here.
                          </p>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            <Separator />

            <div className="flex flex-col gap-2">
              <Label className="text-xs text-muted-foreground">Page routes</Label>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="flex flex-col gap-1">
                  <Label htmlFor="auth-login-path" className="text-xs">
                    Login page
                  </Label>
                  <Input
                    id="auth-login-path"
                    value={loginPath}
                    disabled={disabled}
                    placeholder="/login"
                    className="h-8 font-mono text-xs"
                    onChange={(event: ChangeEvent<HTMLInputElement>) =>
                      onLoginPathChange(event.target.value)
                    }
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <Label htmlFor="auth-after-login-path" className="text-xs">
                    After login
                  </Label>
                  <Input
                    id="auth-after-login-path"
                    value={afterLoginPath}
                    disabled={disabled}
                    placeholder="/"
                    className="h-8 font-mono text-xs"
                    onChange={(event: ChangeEvent<HTMLInputElement>) =>
                      onAfterLoginPathChange(event.target.value)
                    }
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <Label htmlFor="auth-reset-password-path" className="text-xs">
                    Reset password
                  </Label>
                  <Input
                    id="auth-reset-password-path"
                    value={resetPasswordPath}
                    disabled={disabled}
                    placeholder="/reset-password"
                    className="h-8 font-mono text-xs"
                    onChange={(event: ChangeEvent<HTMLInputElement>) =>
                      onResetPasswordPathChange(event.target.value)
                    }
                  />
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <Label className="text-xs text-muted-foreground">
                  Social login providers
                </Label>
                <span className="text-[11px] text-muted-foreground">Optional</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {OAUTH_PROVIDERS.map((provider) => {
                  const active = oauthProviders.includes(provider);
                  return (
                    <button
                      key={provider}
                      type="button"
                      disabled={disabled}
                      onClick={() => {
                        const next = active
                          ? oauthProviders.filter((p) => p !== provider)
                          : [...oauthProviders, provider];
                        onOAuthProvidersChange(next);
                      }}
                      className={cn(
                        "inline-flex h-7 items-center gap-1 rounded-md border px-2.5 text-xs font-medium transition-colors disabled:opacity-50",
                        active
                          ? "border-primary bg-primary/10 text-primary"
                          : "border-border/80 bg-background text-muted-foreground hover:border-border hover:text-foreground",
                      )}
                    >
                      {active && <Check className="size-3" />}
                      {OAUTH_PROVIDER_LABELS[provider]}
                    </button>
                  );
                })}
              </div>
            </div>

            <Collapsible open={guideOpen} onOpenChange={setGuideOpen}>
              <CollapsibleTrigger asChild>
                <button
                  type="button"
                  className="flex w-full items-center justify-between rounded-lg border border-border/60 bg-muted/20 px-3 py-2 text-left text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
                >
                  <span className="flex items-center gap-1.5">
                    <Lock className="size-3.5" />
                    Quick setup guide
                  </span>
                  {guideOpen ? (
                    <ChevronUp className="size-3.5" />
                  ) : (
                    <ChevronDown className="size-3.5" />
                  )}
                </button>
              </CollapsibleTrigger>
              <CollapsibleContent className="px-3 pt-2.5 text-[11px] leading-relaxed text-muted-foreground space-y-1">
                <p>
                  1. Drop <strong>Login</strong>, <strong>Sign Up</strong>,{" "}
                  <strong>Forgot Password</strong>, or <strong>OAuth</strong> blocks onto your pages.
                </p>
                <p>
                  2. Enable <strong>Require Login</strong> (and optional <strong>Allowed Roles</strong>) in Page Settings.
                </p>
                <p>
                  3. Add <code className="font-mono">https://&lt;your-site&gt;/api/site-auth/callback</code> to Supabase Redirect URLs for magic links and OAuth.
                </p>
                <p>
                  4. Display user info with{" "}
                  <code className="font-mono">{"{{user.email}}"}</code> or{" "}
                  <code className="font-mono">{"{{user.name}}"}</code>.
                </p>
              </CollapsibleContent>
            </Collapsible>
          </CardContent>
        )}
      </Card>

      {authEnabled && projectId && (
        <div className="border-t border-border/60 pt-5">
          {authProvider === "webbuilder" ? (
            <SiteUsersManager
              projectId={projectId}
              embedded
              disabled={canManageUsers === undefined ? disabled : !canManageUsers}
            />
          ) : (
            <SupabaseUsersManager
              projectId={projectId}
              supabaseUrl={supabaseUrl}
              embedded
              disabled={disabled}
            />
          )}
        </div>
      )}
    </div>
  );
}
