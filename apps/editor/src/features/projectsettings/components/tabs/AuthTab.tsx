import { useState, type ChangeEvent, type ReactElement } from "react";
import { AlertCircle, CheckCircle2, Lock, ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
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

  const urlValidation =
    authEnabled && supabaseUrl.trim().length > 0
      ? validateSupabaseUrl(supabaseUrl)
      : null;
  const keyValidation =
    authEnabled && supabaseAnonKey.trim().length > 0
      ? validateSupabaseAnonKey(supabaseAnonKey)
      : null;

  const canTest =
    !disabled &&
    authEnabled &&
    validateSupabaseUrl(supabaseUrl).valid &&
    validateSupabaseAnonKey(supabaseAnonKey).valid &&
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
          ? "Connected — Email/Password & Magic Link ready"
          : "Connected — Email login ready (sign-ups disabled in Supabase)",
      });
    } catch {
      setTestResult({
        status: "error",
        message: "Network error while testing Supabase connection",
      });
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-2">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <ShieldCheck className="size-4 text-primary" />
                Site Authentication
              </CardTitle>
              <CardDescription className="mt-1">
                Enable visitor login, sign-up, and role-protected pages using WebBuilder
                Built-in Auth (zero config) or your own Supabase project.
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
              aria-label="Enable Supabase Site Authentication"
            />
          </div>
        </CardHeader>

        {authEnabled && (
          <CardContent className="flex flex-col gap-4">
            <div className="flex flex-col gap-2">
              <Label>Authentication Provider</Label>
              <div className="grid grid-cols-2 gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant={authProvider === "webbuilder" ? "default" : "outline"}
                  disabled={disabled}
                  onClick={() => onAuthProviderChange("webbuilder")}
                >
                  WebBuilder Built-in
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={authProvider === "supabase" ? "default" : "outline"}
                  disabled={disabled}
                  onClick={() => onAuthProviderChange("supabase")}
                >
                  Supabase Auth
                </Button>
              </div>
              {authProvider === "webbuilder" && (
                <div className="flex flex-col gap-3">
                  <p className="text-[11px] text-muted-foreground">
                    Accounts and sessions are managed directly with zero external keys.
                  </p>
                  <div className="flex items-center justify-between gap-3 rounded-lg border border-border/70 bg-muted/20 p-3">
                    <div className="flex flex-col gap-0.5">
                      <Label
                        htmlFor="builtin-require-email-confirmation"
                        className="text-xs font-medium"
                      >
                        Require email confirmation
                      </Label>
                      <p className="text-[11px] text-muted-foreground">
                        Send a white-labeled confirmation email under your site&apos;s name before new visitors can sign in.
                      </p>
                    </div>
                    <Switch
                      id="builtin-require-email-confirmation"
                      checked={requireEmailConfirmation}
                      disabled={disabled}
                      onCheckedChange={onRequireEmailConfirmationChange}
                    />
                  </div>
                </div>
              )}
            </div>

            {authProvider === "supabase" && (
              <>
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

            <div className="flex flex-col gap-2">
              <Label htmlFor="supabase-url">Supabase Project URL</Label>
              <Input
                id="supabase-url"
                type="url"
                value={supabaseUrl}
                disabled={disabled}
                placeholder="https://your-project.supabase.co"
                className="font-mono text-xs"
                onChange={(event: ChangeEvent<HTMLInputElement>) => {
                  onSupabaseUrlChange(event.target.value);
                  setTestResult({ status: "idle" });
                }}
              />
              {urlValidation && !urlValidation.valid && (
                <p className="text-xs text-destructive">{urlValidation.error}</p>
              )}
            </div>

            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="supabase-anon-key">
                  Publishable / Anon Key
                </Label>
                <Badge variant="outline" className="font-mono text-[10px]">
                  Public key only
                </Badge>
              </div>
              <Input
                id="supabase-anon-key"
                type="text"
                value={supabaseAnonKey}
                disabled={disabled}
                placeholder="sb_publishable_... or eyJhbGci..."
                className="font-mono text-xs"
                autoComplete="off"
                onChange={(event: ChangeEvent<HTMLInputElement>) => {
                  onSupabaseAnonKeyChange(event.target.value);
                  setTestResult({ status: "idle" });
                }}
              />
              {keyValidation && !keyValidation.valid ? (
                <p className="text-xs text-destructive">{keyValidation.error}</p>
              ) : (
                <p className="text-[11px] text-muted-foreground">
                  Never paste your <code className="font-mono">service_role</code> or{" "}
                  <code className="font-mono">sb_secret_</code> key. Enable Row Level
                  Security (RLS) in Supabase.
                </p>
              )}
            </div>

            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={!canTest}
                onClick={() => void handleTestConnection()}
              >
                {testResult.status === "testing" && (
                  <Spinner data-icon="inline-start" />
                )}
                Test Connection
              </Button>
              {testResult.status === "ok" && (
                <span className="flex items-center gap-1.5 text-xs text-emerald-600 dark:text-emerald-400">
                  <CheckCircle2 className="size-3.5 shrink-0" />
                  {testResult.message}
                </span>
              )}
              {testResult.status === "error" && (
                <span className="flex items-center gap-1.5 text-xs text-destructive">
                  <AlertCircle className="size-3.5 shrink-0" />
                  {testResult.message}
                </span>
              )}
            </div>
              </>
            )}

            <Separator />

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="auth-login-path">Login Page Path</Label>
                <Input
                  id="auth-login-path"
                  value={loginPath}
                  disabled={disabled}
                  placeholder="/login"
                  className="font-mono text-xs"
                  onChange={(event: ChangeEvent<HTMLInputElement>) =>
                    onLoginPathChange(event.target.value)
                  }
                />
                <p className="text-[11px] text-muted-foreground">
                  Where unauthenticated visitors are redirected from locked pages.
                </p>
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="auth-after-login-path">After Login Path</Label>
                <Input
                  id="auth-after-login-path"
                  value={afterLoginPath}
                  disabled={disabled}
                  placeholder="/"
                  className="font-mono text-xs"
                  onChange={(event: ChangeEvent<HTMLInputElement>) =>
                    onAfterLoginPathChange(event.target.value)
                  }
                />
                <p className="text-[11px] text-muted-foreground">
                  Default landing page after sign-in when no <code className="font-mono">?next=</code> is set.
                </p>
              </div>
              <div className="flex flex-col gap-1.5 sm:col-span-2">
                <Label htmlFor="auth-reset-password-path">Reset Password Path</Label>
                <Input
                  id="auth-reset-password-path"
                  value={resetPasswordPath}
                  disabled={disabled}
                  placeholder="/reset-password"
                  className="font-mono text-xs"
                  onChange={(event: ChangeEvent<HTMLInputElement>) =>
                    onResetPasswordPathChange(event.target.value)
                  }
                />
                <p className="text-[11px] text-muted-foreground">
                  Where visitors land after clicking a password recovery email link.
                </p>
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <Label>OAuth / Social Login Providers</Label>
                <Badge variant="outline" className="text-[10px]">
                  Optional
                </Badge>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {OAUTH_PROVIDERS.map((provider) => {
                  const active = oauthProviders.includes(provider);
                  return (
                    <Button
                      key={provider}
                      type="button"
                      size="xs"
                      variant={active ? "default" : "outline"}
                      disabled={disabled}
                      onClick={() => {
                        const next = active
                          ? oauthProviders.filter((p) => p !== provider)
                          : [...oauthProviders, provider];
                        onOAuthProvidersChange(next);
                      }}
                    >
                      {OAUTH_PROVIDER_LABELS[provider]}
                    </Button>
                  );
                })}
              </div>
              <p className="text-[11px] text-muted-foreground">
                Leave all unselected to allow any provider configured in Supabase, or restrict to specific social buttons.
              </p>
            </div>

            <div className="rounded-lg border border-border bg-muted/40 p-3 text-[11px] text-muted-foreground space-y-1">
              <p className="font-medium text-foreground flex items-center gap-1.5">
                <Lock className="size-3.5" />
                Quick setup checklist
              </p>
              <p>
                1. Drop <strong>Login</strong>, <strong>Sign Up</strong>,{" "}
                <strong>Forgot Password</strong>, <strong>Reset Password</strong>,{" "}
                <strong>Update Profile</strong>, or <strong>OAuth</strong> buttons onto your pages.
              </p>
              <p>
                2. Toggle <strong>Require Login</strong> (and optional <strong>Allowed Roles</strong>) in Page Settings on any protected page.
              </p>
              <p>
                3. For Magic Links, Password Resets, Email Changes, and OAuth callbacks, add <code className="font-mono">https://&lt;your-site&gt;/api/site-auth/callback</code> to Supabase Redirect URLs.
              </p>
              <p>
                4. Bind signed-in user info anywhere with{" "}
                <code className="font-mono">{"{{user.email}}"}</code> or{" "}
                <code className="font-mono">{"{{user.name}}"}</code>.
              </p>
            </div>
          </CardContent>
        )}
      </Card>

      {authEnabled && authProvider === "webbuilder" && projectId && (
        <SiteUsersManager
          projectId={projectId}
          disabled={canManageUsers === undefined ? disabled : !canManageUsers}
        />
      )}

      {authEnabled && authProvider === "supabase" && projectId && (
        <SupabaseUsersManager
          projectId={projectId}
          supabaseUrl={supabaseUrl}
          disabled={disabled}
        />
      )}
    </div>
  );
}
