import { useEffect, useRef, useState, type ClipboardEvent, type FormEvent, type KeyboardEvent, type ReactElement } from "react";
import { z } from "zod";
import { AlertCircle, ArrowLeft, ArrowRight, CheckCircle2, Eye, EyeOff, Loader2, Lock, Mail, ShieldCheck } from "lucide-react";
import { useTranslation } from "@/features/i18n";
import { AuthShell, type AuthShellCopy } from "./AuthShell";

export type AuthPageMode = "signin" | "signup" | "forgot" | "reset" | "verify" | "mfa";

interface LoginIdpSummary {
  readonly id: string;
  readonly name: string;
  readonly type: string;
}

interface LoginContextPayload {
  readonly customLoginEnabled: boolean;
  readonly idps: readonly LoginIdpSummary[];
  readonly authRequest: {
    readonly id: string;
    readonly prompt: readonly string[];
    readonly loginHint?: string;
  } | null;
}

const LoginContextSchema = z.object({
  customLoginEnabled: z.boolean(),
  idps: z
    .array(
      z.object({
        id: z.string(),
        name: z.string(),
        type: z.string(),
      }),
    )
    .default([]),
  authRequest: z
    .object({
      id: z.string(),
      prompt: z.array(z.string()).default([]),
      loginHint: z.string().optional(),
    })
    .nullable()
    .default(null),
});

const ActionResponseSchema = z.object({
  status: z.string().optional(),
  redirectUrl: z.string().optional(),
  userId: z.string().optional(),
  email: z.string().optional(),
  code: z.string().optional(),
  error: z.string().optional(),
});

const ERROR_KEYS: Readonly<Record<string, { readonly titleKey: string; readonly messageKey: string }>> = {
  identity_conflict: {
    titleKey: "auth.error.identity_conflict.title",
    messageKey: "auth.error.identity_conflict.message",
  },
  email_unverified: {
    titleKey: "auth.error.email_unverified.title",
    messageKey: "auth.error.email_unverified.message",
  },
  email_required: {
    titleKey: "auth.error.email_required.title",
    messageKey: "auth.error.email_required.message",
  },
  email_exists: {
    titleKey: "auth.error.email_exists.title",
    messageKey: "auth.error.email_exists.message",
  },
  invalid_credentials: {
    titleKey: "auth.error.invalid_credentials.title",
    messageKey: "auth.error.invalid_credentials.message",
  },
  invalid_password: {
    titleKey: "auth.error.invalid_password.title",
    messageKey: "auth.error.invalid_password.message",
  },
  invalid_code: {
    titleKey: "auth.error.invalid_code.title",
    messageKey: "auth.error.invalid_code.message",
  },
  mfa_failed: {
    titleKey: "auth.error.mfa_failed.title",
    messageKey: "auth.error.mfa_failed.message",
  },
  oauth_error: {
    titleKey: "auth.error.oauth_error.title",
    messageKey: "auth.error.oauth_error.message",
  },
  invalid_callback: {
    titleKey: "auth.error.invalid_callback.title",
    messageKey: "auth.error.invalid_callback.message",
  },
  invalid_state: {
    titleKey: "auth.error.invalid_state.title",
    messageKey: "auth.error.invalid_state.message",
  },
  login_unavailable: {
    titleKey: "auth.error.login_unavailable.title",
    messageKey: "auth.error.login_unavailable.message",
  },
  auth_failed: {
    titleKey: "auth.error.auth_failed.title",
    messageKey: "auth.error.auth_failed.message",
  },
};

function getShellCopy(mode: AuthPageMode, t: (key: string) => string): AuthShellCopy {
  return {
    kicker: t(`auth.shell.${mode}.kicker`),
    headlinePrefix: t(`auth.shell.${mode}.headlinePrefix`),
    headlineAccent: t(`auth.shell.${mode}.headlineAccent`),
    subtitle: t(`auth.shell.${mode}.subtitle`),
  };
}

function sanitizeTarget(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith("/") && !trimmed.startsWith("//") && !trimmed.includes("\\")) {
    return trimmed;
  }
  try {
    const u = new URL(trimmed);
    if (u.protocol === "https:" || u.protocol === "http:") {
      return u.toString();
    }
  } catch {
    return "/dashboard";
  }
  return "/dashboard";
}

function GoogleIcon(): ReactElement {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" aria-hidden="true">
      <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z" />
      <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
      <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18A10.96 10.96 0 0 0 1 12c0 1.77.42 3.45 1.18 4.93l3.66-2.84z" />
      <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
    </svg>
  );
}

function OtpInputs({
  value,
  onChange,
  label,
}: {
  readonly value: string;
  readonly onChange: (next: string) => void;
  readonly label: string;
}): ReactElement {
  const { t } = useTranslation();
  const refs = useRef<Array<HTMLInputElement | null>>([]);
  const digits = Array.from({ length: 6 }, (_, i) => value[i] ?? "");

  const updateDigit = (index: number, raw: string): void => {
    const clean = raw.replace(/\D/g, "").slice(-1);
    const nextArr = [...digits];
    nextArr[index] = clean;
    onChange(nextArr.join(""));
    if (clean && index < 5) {
      refs.current[index + 1]?.focus();
    }
  };

  const handleKeyDown = (index: number, event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.key === "Backspace" && !digits[index] && index > 0) {
      refs.current[index - 1]?.focus();
    }
  };

  const handlePaste = (event: ClipboardEvent<HTMLInputElement>): void => {
    event.preventDefault();
    const pasted = event.clipboardData.getData("text").replace(/\D/g, "").slice(0, 6);
    if (!pasted) return;
    onChange(pasted);
    refs.current[Math.min(pasted.length, 5)]?.focus();
  };

  return (
    <div className="my-5 grid grid-cols-6 gap-2" aria-label={label}>
      {digits.map((digit, i) => (
        <input
          key={i}
          ref={(el) => {
            refs.current[i] = el;
          }}
          type="text"
          inputMode="numeric"
          maxLength={1}
          value={digit}
          aria-label={t("auth.otp.digitAria", { index: i + 1 })}
          onChange={(e) => updateDigit(i, e.target.value)}
          onKeyDown={(e) => handleKeyDown(i, e)}
          onPaste={handlePaste}
          className="font-mono h-12 w-full border border-foreground/25 bg-card text-center text-lg font-semibold text-foreground outline-none transition-colors focus:border-[var(--auth-signal)] focus:ring-2 focus:ring-[var(--auth-primary-soft)]"
        />
      ))}
    </div>
  );
}

function PasswordRules({ password }: { readonly password: string }): ReactElement {
  const { t } = useTranslation();
  const rules = [
    { key: "len", label: t("auth.password.ruleLen"), met: password.length >= 8 && password.length < 70 },
    { key: "case", label: t("auth.password.ruleCase"), met: /[a-z]/.test(password) && /[A-Z]/.test(password) },
    { key: "num", label: t("auth.password.ruleNum"), met: /\d/.test(password) },
    { key: "sym", label: t("auth.password.ruleSym"), met: /[^A-Za-z0-9]/.test(password) },
  ];
  const score = rules.filter((r) => r.met).length;
  const barColor =
    score <= 1 ? "bg-destructive" : score <= 3 ? "bg-[var(--auth-warn)]" : "bg-[var(--auth-ok)]";

  return (
    <div className="mt-1.5 space-y-1.5">
      <div className="grid grid-cols-4 gap-1" aria-hidden="true">
        {[0, 1, 2, 3].map((idx) => (
          <span
            key={idx}
            className={`h-[3px] transition-colors ${idx < score ? barColor : "bg-border"}`}
          />
        ))}
      </div>
      <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[11.5px]">
        {rules.map((rule) => (
          <span
            key={rule.key}
            className={rule.met ? "text-[var(--auth-ok)]" : "text-muted-foreground/75"}
          >
            {rule.met ? "✓" : "○"} {rule.label}
          </span>
        ))}
      </div>
    </div>
  );
}

export interface AuthPageProps {
  readonly initialMode: AuthPageMode;
  readonly authRequestId?: string;
  readonly errorCode?: string;
  readonly verified?: boolean;
  readonly resetSuccess?: boolean;
  readonly verifyUserId?: string;
  readonly verifyCode?: string;
  readonly redirect?: string;
}

export function AuthPage({
  initialMode,
  authRequestId,
  errorCode,
  verified,
  resetSuccess,
  verifyUserId,
  verifyCode,
  redirect,
}: AuthPageProps): ReactElement {
  const { t } = useTranslation();
  const [mode, setMode] = useState<AuthPageMode>(initialMode);
  const [context, setContext] = useState<LoginContextPayload>({
    customLoginEnabled: false,
    idps: [],
    authRequest: null,
  });
  const [contextLoaded, setContextLoaded] = useState(false);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [otp, setOtp] = useState(verifyCode ?? "");
  const [activeVerifyUserId, setActiveVerifyUserId] = useState(verifyUserId ?? "");
  const [resetSent, setResetSent] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [activeErrorCode, setActiveErrorCode] = useState<string | null>(errorCode ?? null);
  const [activeErrorMsg, setActiveErrorMsg] = useState<string | null>(null);
  const [infoNotice, setInfoNotice] = useState<string | null>(
    verified
      ? t("auth.notice.verified")
      : resetSuccess
        ? t("auth.notice.resetSuccess")
        : null,
  );

  const safeRedirect = redirect?.startsWith("/") && !redirect.startsWith("//")
    ? redirect
    : "/dashboard";
  const oidcLoginHref =
    mode === "signup"
      ? `/api/auth/login?mode=signup&redirect=${encodeURIComponent(safeRedirect)}`
      : `/api/auth/login?redirect=${encodeURIComponent(safeRedirect)}`;

  useEffect(() => {
    let cancelled = false;
    const query = authRequestId
      ? `?authRequest=${encodeURIComponent(authRequestId)}`
      : "";
    fetch(`/api/auth/context${query}`, {
      method: "GET",
      credentials: "include",
      cache: "no-store",
    })
      .then(async (res) => {
        if (!res.ok) return;
        const raw: unknown = await res.json();
        const parsed = LoginContextSchema.safeParse(raw);
        if (!parsed.success || cancelled) return;
        setContext(parsed.data);
        if (
          parsed.data.customLoginEnabled &&
          !authRequestId &&
          !errorCode &&
          !verified &&
          !resetSuccess &&
          (initialMode === "signin" || initialMode === "signup")
        ) {
          const target =
            initialMode === "signup"
              ? `/api/auth/login?mode=signup&redirect=${encodeURIComponent(safeRedirect)}`
              : `/api/auth/login?redirect=${encodeURIComponent(safeRedirect)}`;
          window.location.replace(target);
          return;
        }
        if (parsed.data.authRequest?.loginHint) {
          setEmail((prev) => prev || parsed.data.authRequest?.loginHint || "");
        }
        if (
          parsed.data.authRequest?.prompt.some((p) => p.toUpperCase().includes("CREATE")) &&
          !errorCode
        ) {
          setMode("signup");
        }
      })
      .catch(() => {
        // Fallback mode stays active if context check fails.
      })
      .finally(() => {
        if (!cancelled) setContextLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, [authRequestId, errorCode]);

  const errorBanner = activeErrorCode
    ? {
        title: t(ERROR_KEYS[activeErrorCode]?.titleKey ?? ERROR_KEYS.auth_failed.titleKey),
        message:
          activeErrorMsg ??
          t(ERROR_KEYS[activeErrorCode]?.messageKey ?? ERROR_KEYS.auth_failed.messageKey),
        code: activeErrorCode,
      }
    : null;

  const clearFeedback = (): void => {
    setActiveErrorCode(null);
    setActiveErrorMsg(null);
    setInfoNotice(null);
  };

  const handleOAuthClick = (idpId?: string): void => {
    if (context.customLoginEnabled && idpId) {
      const qs = new URLSearchParams({ idpId });
      if (authRequestId) qs.set("authRequest", authRequestId);
      window.location.assign(`/api/auth/idp/start?${qs.toString()}`);
      return;
    }
    window.location.assign(oidcLoginHref);
  };

  const handlePasswordSignIn = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    clearFeedback();
    if (!context.customLoginEnabled) {
      window.location.assign(oidcLoginHref);
      return;
    }
    if (!authRequestId) {
      window.location.assign(oidcLoginHref);
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch("/api/auth/password-login", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password, authRequestId }),
      });
      const raw: unknown = await res.json();
      const parsed = ActionResponseSchema.safeParse(raw);
      if (!res.ok) {
        setActiveErrorCode(parsed.success && parsed.data.code ? parsed.data.code : "invalid_credentials");
        setActiveErrorMsg(parsed.success ? parsed.data.error ?? null : null);
        return;
      }
      if (parsed.success && parsed.data.status === "mfa_required") {
        setOtp("");
        setMode("mfa");
        return;
      }
      if (parsed.success && parsed.data.redirectUrl) {
        window.location.assign(sanitizeTarget(parsed.data.redirectUrl));
      }
    } catch {
      setActiveErrorCode("login_unavailable");
    } finally {
      setSubmitting(false);
    }
  };

  const handleSignUp = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    clearFeedback();
    if (!context.customLoginEnabled) {
      window.location.assign(oidcLoginHref);
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ firstName, lastName, email, password, authRequestId }),
      });
      const raw: unknown = await res.json();
      const parsed = ActionResponseSchema.safeParse(raw);
      if (!res.ok) {
        setActiveErrorCode(parsed.success && parsed.data.code ? parsed.data.code : "auth_failed");
        setActiveErrorMsg(parsed.success ? parsed.data.error ?? null : null);
        return;
      }
      setActiveVerifyUserId(parsed.success ? parsed.data.userId ?? "" : "");
      setOtp("");
      setMode("verify");
      setInfoNotice(t("auth.notice.codeSent", { email }));
    } catch {
      setActiveErrorCode("login_unavailable");
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgotSubmit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    clearFeedback();
    if (!context.customLoginEnabled) {
      window.location.assign(oidcLoginHref);
      return;
    }
    setSubmitting(true);
    try {
      await fetch("/api/auth/forgot-password", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      setResetSent(true);
      setInfoNotice(t("auth.notice.resetLinkSent"));
    } catch {
      setActiveErrorCode("login_unavailable");
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetSubmit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    clearFeedback();
    setSubmitting(true);
    try {
      const res = await fetch("/api/auth/reset-password", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: verifyUserId ?? "",
          code: verifyCode ?? otp,
          newPassword: password,
        }),
      });
      const raw: unknown = await res.json();
      const parsed = ActionResponseSchema.safeParse(raw);
      if (!res.ok) {
        setActiveErrorCode(parsed.success && parsed.data.code ? parsed.data.code : "invalid_code");
        setActiveErrorMsg(parsed.success ? parsed.data.error ?? null : null);
        return;
      }
      window.location.assign(sanitizeTarget(parsed.success && parsed.data.redirectUrl ? parsed.data.redirectUrl : "/sign-in?reset=1"));
    } catch {
      setActiveErrorCode("login_unavailable");
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyEmail = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    clearFeedback();
    setSubmitting(true);
    try {
      const res = await fetch("/api/auth/verify-email", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "verify",
          userId: activeVerifyUserId || undefined,
          code: otp,
        }),
      });
      const raw: unknown = await res.json();
      const parsed = ActionResponseSchema.safeParse(raw);
      if (!res.ok) {
        setActiveErrorCode(parsed.success && parsed.data.code ? parsed.data.code : "invalid_code");
        setActiveErrorMsg(parsed.success ? parsed.data.error ?? null : null);
        return;
      }
      window.location.assign(sanitizeTarget(parsed.success && parsed.data.redirectUrl ? parsed.data.redirectUrl : "/sign-in?verified=1"));
    } catch {
      setActiveErrorCode("login_unavailable");
    } finally {
      setSubmitting(false);
    }
  };

  const handleResendCode = async (): Promise<void> => {
    clearFeedback();
    setSubmitting(true);
    try {
      const res = await fetch("/api/auth/verify-email", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "resend", userId: activeVerifyUserId || undefined }),
      });
      if (res.ok) {
        setInfoNotice(t("auth.notice.codeResent"));
      } else {
        setActiveErrorCode("auth_failed");
      }
    } catch {
      setActiveErrorCode("login_unavailable");
    } finally {
      setSubmitting(false);
    }
  };

  const handleMfaSubmit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    clearFeedback();
    setSubmitting(true);
    try {
      const res = await fetch("/api/auth/mfa", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: otp }),
      });
      const raw: unknown = await res.json();
      const parsed = ActionResponseSchema.safeParse(raw);
      if (!res.ok) {
        setActiveErrorCode(parsed.success && parsed.data.code ? parsed.data.code : "mfa_failed");
        setActiveErrorMsg(parsed.success ? parsed.data.error ?? null : null);
        return;
      }
      if (parsed.success && parsed.data.redirectUrl) {
        window.location.assign(sanitizeTarget(parsed.data.redirectUrl));
      }
    } catch {
      setActiveErrorCode("login_unavailable");
    } finally {
      setSubmitting(false);
    }
  };

  const googleIdp = context.idps.find((i) => i.name.toLowerCase().includes("google") || i.type.toUpperCase().includes("GOOGLE"));
  const showModeTabs = mode === "signin" || mode === "signup";
  const showDirectForms = context.customLoginEnabled || !contextLoaded;

  return (
    <AuthShell copy={getShellCopy(mode, t)}>
      {showModeTabs && (
        <div
          role="tablist"
          aria-label={t("auth.tabs.aria")}
          className="mb-6 grid grid-cols-2 border border-border bg-muted/40 p-0.5"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === "signin"}
            onClick={() => {
              clearFeedback();
              setMode("signin");
            }}
            className={`cursor-pointer px-3 py-2 text-[13px] font-medium transition-colors ${
              mode === "signin"
                ? "bg-card text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {t("auth.tabs.signIn")}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "signup"}
            onClick={() => {
              clearFeedback();
              setMode("signup");
            }}
            className={`cursor-pointer px-3 py-2 text-[13px] font-medium transition-colors ${
              mode === "signup"
                ? "bg-card text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {t("auth.tabs.createAccount")}
          </button>
        </div>
      )}

      {infoNotice && (
        <div
          role="status"
          className="mb-4 flex items-start gap-2.5 border border-[var(--auth-ok)]/35 bg-[var(--auth-ok-soft)] px-3 py-2.5 text-[12.5px] leading-snug text-foreground"
        >
          <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-[var(--auth-ok)]" aria-hidden />
          <span>{infoNotice}</span>
        </div>
      )}

      {errorBanner && (
        <div
          role="alert"
          className="mb-4 flex items-start gap-2.5 border border-[var(--auth-danger-border)] bg-[var(--auth-danger-soft)] px-3 py-2.5 text-[12.5px] leading-snug text-destructive"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
          <div>
            <strong className="block font-semibold">{errorBanner.title}</strong>
            <span>{errorBanner.message}</span>
            <span className="font-mono mt-1 block text-[10px] opacity-80">
              {t("auth.error.codePrefix")} {errorBanner.code}
            </span>
          </div>
        </div>
      )}

      {mode === "signin" && (
        <div>
          <h1 className="font-display m-0 text-[26px] leading-tight">{t("auth.signin.title")}</h1>
          <p className="mt-2 text-[13.5px] leading-relaxed text-muted-foreground">
            {t("auth.signin.subtitle")}
          </p>

          <button
            type="button"
            onClick={() => handleOAuthClick(googleIdp?.id)}
            className="mt-5 inline-flex h-[42px] w-full cursor-pointer items-center justify-center gap-2.5 border border-foreground/25 bg-card text-[13.5px] font-medium text-foreground transition-colors hover:border-foreground hover:bg-muted/40"
          >
            <GoogleIcon />
            {t("auth.signin.google")}
          </button>

          {showDirectForms && (
            <>
              <div className="font-mono-label my-5 flex items-center gap-3 text-muted-foreground/70">
                <span className="h-px flex-1 bg-border" />
                {t("auth.signin.orEmail")}
                <span className="h-px flex-1 bg-border" />
              </div>

              <form onSubmit={handlePasswordSignIn} className="space-y-3.5">
                <div className="space-y-1.5">
                  <label htmlFor="wb-si-email" className="block text-[12.5px] font-medium">
                    {t("auth.signin.emailLabel")}
                  </label>
                  <input
                    id="wb-si-email"
                    type="email"
                    autoComplete="email"
                    placeholder={t("auth.signin.emailPlaceholder")}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required={context.customLoginEnabled}
                    className="h-10 w-full border border-foreground/25 bg-card px-3 text-[13.5px] outline-none transition-colors placeholder:text-muted-foreground/60 focus:border-[var(--auth-signal)] focus:ring-2 focus:ring-[var(--auth-primary-soft)]"
                  />
                </div>
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label htmlFor="wb-si-pw" className="block text-[12.5px] font-medium">
                      {t("auth.signin.passwordLabel")}
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        clearFeedback();
                        setResetSent(false);
                        setMode("forgot");
                      }}
                      className="cursor-pointer border-0 bg-transparent p-0 text-xs text-[var(--auth-signal)] hover:underline hover:underline-offset-4"
                    >
                      {t("auth.signin.forgotPassword")}
                    </button>
                  </div>
                  <div className="relative flex items-center">
                    <input
                      id="wb-si-pw"
                      type={showPassword ? "text" : "password"}
                      autoComplete="current-password"
                      placeholder={t("auth.signin.passwordPlaceholder")}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required={context.customLoginEnabled}
                      className="h-10 w-full border border-foreground/25 bg-card pl-3 pr-10 text-[13.5px] outline-none transition-colors placeholder:text-muted-foreground/60 focus:border-[var(--auth-signal)] focus:ring-2 focus:ring-[var(--auth-primary-soft)]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? t("auth.password.hide") : t("auth.password.show")}
                      className="absolute right-1.5 grid size-7 cursor-pointer place-items-center text-muted-foreground hover:text-foreground"
                    >
                      {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                    </button>
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={submitting}
                  className="group mt-1 inline-flex h-[42px] w-full cursor-pointer items-center justify-center gap-2 bg-[var(--auth-signal)] text-[13.5px] font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-60"
                >
                  {submitting ? <Loader2 className="size-4 animate-spin" /> : null}
                  {t("auth.signin.submit")}
                  {!submitting && <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />}
                </button>
              </form>
            </>
          )}

          {contextLoaded && !context.customLoginEnabled && (
            <button
              type="button"
              onClick={() => window.location.assign(oidcLoginHref)}
              className="group mt-3 inline-flex h-[42px] w-full cursor-pointer items-center justify-center gap-2 bg-[var(--auth-signal)] text-[13.5px] font-semibold text-primary-foreground transition-opacity hover:opacity-90"
            >
              {t("auth.signin.continueWithEmail")}
              <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />
            </button>
          )}
        </div>
      )}

      {mode === "signup" && (
        <div>
          <h1 className="font-display m-0 text-[26px] leading-tight">{t("auth.signup.title")}</h1>
          <p className="mt-2 text-[13.5px] leading-relaxed text-muted-foreground">
            {t("auth.signup.subtitle")}
          </p>

          <button
            type="button"
            onClick={() => handleOAuthClick(googleIdp?.id)}
            className="mt-5 inline-flex h-[42px] w-full cursor-pointer items-center justify-center gap-2.5 border border-foreground/25 bg-card text-[13.5px] font-medium text-foreground transition-colors hover:border-foreground hover:bg-muted/40"
          >
            <GoogleIcon />
            {t("auth.signup.google")}
          </button>

          {showDirectForms && (
            <>
              <div className="font-mono-label my-5 flex items-center gap-3 text-muted-foreground/70">
                <span className="h-px flex-1 bg-border" />
                {t("auth.signup.orEmail")}
                <span className="h-px flex-1 bg-border" />
              </div>

              <form onSubmit={handleSignUp} className="space-y-3.5">
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="space-y-1.5">
                    <label htmlFor="wb-su-first" className="block text-[12.5px] font-medium">
                      {t("auth.signup.firstNameLabel")}
                    </label>
                    <input
                      id="wb-su-first"
                      type="text"
                      autoComplete="given-name"
                      placeholder={t("auth.signup.firstNamePlaceholder")}
                      value={firstName}
                      onChange={(e) => setFirstName(e.target.value)}
                      required={context.customLoginEnabled}
                      className="h-10 w-full border border-foreground/25 bg-card px-3 text-[13.5px] outline-none transition-colors placeholder:text-muted-foreground/60 focus:border-[var(--auth-signal)] focus:ring-2 focus:ring-[var(--auth-primary-soft)]"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="wb-su-last" className="block text-[12.5px] font-medium">
                      {t("auth.signup.lastNameLabel")}
                    </label>
                    <input
                      id="wb-su-last"
                      type="text"
                      autoComplete="family-name"
                      placeholder={t("auth.signup.lastNamePlaceholder")}
                      value={lastName}
                      onChange={(e) => setLastName(e.target.value)}
                      required={context.customLoginEnabled}
                      className="h-10 w-full border border-foreground/25 bg-card px-3 text-[13.5px] outline-none transition-colors placeholder:text-muted-foreground/60 focus:border-[var(--auth-signal)] focus:ring-2 focus:ring-[var(--auth-primary-soft)]"
                    />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="wb-su-email" className="block text-[12.5px] font-medium">
                    {t("auth.signup.emailLabel")}
                  </label>
                  <input
                    id="wb-su-email"
                    type="email"
                    autoComplete="email"
                    placeholder={t("auth.signup.emailPlaceholder")}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required={context.customLoginEnabled}
                    className="h-10 w-full border border-foreground/25 bg-card px-3 text-[13.5px] outline-none transition-colors placeholder:text-muted-foreground/60 focus:border-[var(--auth-signal)] focus:ring-2 focus:ring-[var(--auth-primary-soft)]"
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="wb-su-pw" className="block text-[12.5px] font-medium">
                    {t("auth.signup.passwordLabel")}
                  </label>
                  <div className="relative flex items-center">
                    <input
                      id="wb-su-pw"
                      type={showPassword ? "text" : "password"}
                      autoComplete="new-password"
                      placeholder={t("auth.signup.passwordPlaceholder")}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required={context.customLoginEnabled}
                      className="h-10 w-full border border-foreground/25 bg-card pl-3 pr-10 text-[13.5px] outline-none transition-colors placeholder:text-muted-foreground/60 focus:border-[var(--auth-signal)] focus:ring-2 focus:ring-[var(--auth-primary-soft)]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? t("auth.password.hide") : t("auth.password.show")}
                      className="absolute right-1.5 grid size-7 cursor-pointer place-items-center text-muted-foreground hover:text-foreground"
                    >
                      {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                    </button>
                  </div>
                  <PasswordRules password={password} />
                </div>
                <button
                  type="submit"
                  disabled={submitting}
                  className="group mt-1 inline-flex h-[42px] w-full cursor-pointer items-center justify-center gap-2 bg-[var(--auth-signal)] text-[13.5px] font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-60"
                >
                  {submitting ? <Loader2 className="size-4 animate-spin" /> : null}
                  {t("auth.signup.submit")}
                  {!submitting && <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />}
                </button>
              </form>
            </>
          )}

          {contextLoaded && !context.customLoginEnabled && (
            <button
              type="button"
              onClick={() => window.location.assign(oidcLoginHref)}
              className="group mt-3 inline-flex h-[42px] w-full cursor-pointer items-center justify-center gap-2 bg-[var(--auth-signal)] text-[13.5px] font-semibold text-primary-foreground transition-opacity hover:opacity-90"
            >
              {t("auth.signup.continueWithEmail")}
              <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />
            </button>
          )}
        </div>
      )}

      {mode === "forgot" && (
        <div>
          <div className="mb-4 grid size-11 place-items-center border border-[var(--auth-signal)] bg-[var(--auth-primary-soft)] text-[var(--auth-signal)]">
            <Lock className="size-5" aria-hidden />
          </div>
          <h1 className="font-display m-0 text-[26px] leading-tight">{t("auth.forgot.title")}</h1>
          <p className="mt-2 text-[13.5px] leading-relaxed text-muted-foreground">
            {resetSent ? t("auth.forgot.subtitleSent") : t("auth.forgot.subtitle")}
          </p>
          <form onSubmit={handleForgotSubmit} className="mt-5 space-y-3.5">
            <div className="space-y-1.5">
              <label htmlFor="wb-fp-email" className="block text-[12.5px] font-medium">
                {t("auth.forgot.emailLabel")}
              </label>
              <input
                id="wb-fp-email"
                type="email"
                autoComplete="email"
                placeholder={t("auth.forgot.emailPlaceholder")}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                className="h-10 w-full border border-foreground/25 bg-card px-3 text-[13.5px] outline-none transition-colors placeholder:text-muted-foreground/60 focus:border-[var(--auth-signal)] focus:ring-2 focus:ring-[var(--auth-primary-soft)]"
              />
            </div>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex h-[42px] w-full cursor-pointer items-center justify-center gap-2 bg-[var(--auth-signal)] text-[13.5px] font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-60"
            >
              {submitting ? <Loader2 className="size-4 animate-spin" /> : null}
              {t("auth.forgot.submit")}
            </button>
            <button
              type="button"
              onClick={() => {
                clearFeedback();
                setMode("signin");
              }}
              className="inline-flex h-9 w-full cursor-pointer items-center justify-center gap-1.5 border border-border text-[12.5px] font-medium text-muted-foreground hover:border-foreground/40 hover:text-foreground"
            >
              <ArrowLeft className="size-3.5" aria-hidden />
              {t("auth.forgot.back")}
            </button>
          </form>
        </div>
      )}

      {mode === "reset" && (
        <div>
          <div className="mb-4 grid size-11 place-items-center border border-[var(--auth-signal)] bg-[var(--auth-primary-soft)] text-[var(--auth-signal)]">
            <Lock className="size-5" aria-hidden />
          </div>
          <h1 className="font-display m-0 text-[26px] leading-tight">{t("auth.reset.title")}</h1>
          <p className="mt-2 text-[13.5px] leading-relaxed text-muted-foreground">
            {t("auth.reset.subtitle")}
          </p>
          <form onSubmit={handleResetSubmit} className="mt-5 space-y-3.5">
            {!verifyCode && (
              <div className="space-y-1.5">
                <label htmlFor="wb-reset-code" className="block text-[12.5px] font-medium">
                  {t("auth.reset.codeLabel")}
                </label>
                <input
                  id="wb-reset-code"
                  type="text"
                  value={otp}
                  onChange={(e) => setOtp(e.target.value)}
                  required
                  className="font-mono h-10 w-full border border-foreground/25 bg-card px-3 text-[13.5px] outline-none focus:border-[var(--auth-signal)]"
                />
              </div>
            )}
            <div className="space-y-1.5">
              <label htmlFor="wb-reset-pw" className="block text-[12.5px] font-medium">
                {t("auth.reset.passwordLabel")}
              </label>
              <input
                id="wb-reset-pw"
                type={showPassword ? "text" : "password"}
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                className="h-10 w-full border border-foreground/25 bg-card px-3 text-[13.5px] outline-none focus:border-[var(--auth-signal)] focus:ring-2 focus:ring-[var(--auth-primary-soft)]"
              />
              <PasswordRules password={password} />
            </div>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex h-[42px] w-full cursor-pointer items-center justify-center gap-2 bg-[var(--auth-signal)] text-[13.5px] font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-60"
            >
              {submitting ? <Loader2 className="size-4 animate-spin" /> : null}
              {t("auth.reset.submit")}
            </button>
          </form>
        </div>
      )}

      {mode === "verify" && (
        <div>
          <div className="mb-4 grid size-11 place-items-center border border-[var(--auth-signal)] bg-[var(--auth-primary-soft)] text-[var(--auth-signal)]">
            <Mail className="size-5" aria-hidden />
          </div>
          <h1 className="font-display m-0 text-[26px] leading-tight">{t("auth.verify.title")}</h1>
          <p className="mt-2 text-[13.5px] leading-relaxed text-muted-foreground">
            {t("auth.verify.subtitle")}
          </p>
          <form onSubmit={handleVerifyEmail}>
            <OtpInputs value={otp} onChange={setOtp} label={t("auth.verify.otpAria")} />
            <button
              type="submit"
              disabled={submitting || otp.length < 4}
              className="inline-flex h-[42px] w-full cursor-pointer items-center justify-center gap-2 bg-[var(--auth-signal)] text-[13.5px] font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-60"
            >
              {submitting ? <Loader2 className="size-4 animate-spin" /> : null}
              {t("auth.verify.submit")}
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={handleResendCode}
              className="mt-2.5 inline-flex h-9 w-full cursor-pointer items-center justify-center border border-border text-[12.5px] font-medium text-muted-foreground hover:border-foreground/40 hover:text-foreground disabled:opacity-50"
            >
              {t("auth.verify.resend")}
            </button>
            <button
              type="button"
              onClick={() => {
                clearFeedback();
                setMode("signin");
              }}
              className="mt-2 inline-flex h-9 w-full cursor-pointer items-center justify-center gap-1.5 border border-border text-[12.5px] font-medium text-muted-foreground hover:border-foreground/40 hover:text-foreground"
            >
              <ArrowLeft className="size-3.5" aria-hidden />
              {t("auth.verify.back")}
            </button>
          </form>
        </div>
      )}

      {mode === "mfa" && (
        <div>
          <div className="mb-4 grid size-11 place-items-center border border-[var(--auth-signal)] bg-[var(--auth-primary-soft)] text-[var(--auth-signal)]">
            <ShieldCheck className="size-5" aria-hidden />
          </div>
          <h1 className="font-display m-0 text-[26px] leading-tight">{t("auth.mfa.title")}</h1>
          <p className="mt-2 text-[13.5px] leading-relaxed text-muted-foreground">
            {t("auth.mfa.subtitle")}
          </p>
          <form onSubmit={handleMfaSubmit}>
            <OtpInputs value={otp} onChange={setOtp} label={t("auth.mfa.otpAria")} />
            <button
              type="submit"
              disabled={submitting || otp.length !== 6}
              className="inline-flex h-[42px] w-full cursor-pointer items-center justify-center gap-2 bg-[var(--auth-signal)] text-[13.5px] font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-60"
            >
              {submitting ? <Loader2 className="size-4 animate-spin" /> : null}
              {t("auth.mfa.submit")}
            </button>
            <button
              type="button"
              onClick={() => {
                clearFeedback();
                setMode("signin");
              }}
              className="mt-2.5 inline-flex h-9 w-full cursor-pointer items-center justify-center border border-border text-[12.5px] font-medium text-muted-foreground hover:border-foreground/40 hover:text-foreground"
            >
              {t("auth.mfa.differentAccount")}
            </button>
          </form>
        </div>
      )}
    </AuthShell>
  );
}
