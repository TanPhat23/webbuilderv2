import { useEffect, useRef, useState, type ClipboardEvent, type FormEvent, type KeyboardEvent, type ReactElement } from "react";
import { z } from "zod";
import { AlertCircle, ArrowLeft, ArrowRight, CheckCircle2, Eye, EyeOff, Loader2, Lock, Mail, ShieldCheck } from "lucide-react";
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

interface ErrorDescriptor {
  readonly title: string;
  readonly message: string;
}

const ERROR_COPY: Readonly<Record<string, ErrorDescriptor>> = {
  identity_conflict: {
    title: "Account already linked",
    message:
      "This email is already tied to another sign-in method. Sign in with your original method or link Google in your account settings.",
  },
  email_unverified: {
    title: "Verify your email first",
    message:
      "Your email address must be verified before it can be linked to an existing WebBuilder account.",
  },
  email_required: {
    title: "Email address required",
    message: "Your identity provider did not share an email address for this account.",
  },
  email_exists: {
    title: "Account already exists",
    message: "An account with this email already exists. Try signing in instead.",
  },
  invalid_credentials: {
    title: "Invalid email or password",
    message: "Check your email and password and try again.",
  },
  invalid_password: {
    title: "Password doesn't meet requirements",
    message: "Use 8–69 characters with uppercase, lowercase, a number, and a symbol.",
  },
  invalid_code: {
    title: "Invalid or expired code",
    message: "Request a new code and try again.",
  },
  mfa_failed: {
    title: "Verification failed",
    message: "The 6-digit authenticator code was rejected or your session expired.",
  },
  oauth_error: {
    title: "Sign-in cancelled",
    message: "External sign-in was cancelled or denied. No changes were made.",
  },
  invalid_callback: {
    title: "Incomplete sign-in",
    message: "The sign-in callback was incomplete. Please try again.",
  },
  invalid_state: {
    title: "Session expired",
    message: "Your sign-in session expired before completion. Please try again.",
  },
  login_unavailable: {
    title: "Sign-in temporarily unavailable",
    message: "Authentication could not be reached right now. Please try again shortly.",
  },
  auth_failed: {
    title: "Could not complete sign-in",
    message: "Something went wrong during authentication. Please try again.",
  },
};

const SHELL_COPY: Readonly<Record<AuthPageMode, AuthShellCopy>> = {
  signin: {
    kicker: "Editor access",
    headlinePrefix: "Back to the",
    headlineAccent: "canvas.",
    subtitle: "Design visually with your team, keep every file live, and ship clean React with zero lock-in.",
  },
  signup: {
    kicker: "Free workspace",
    headlinePrefix: "One file.",
    headlineAccent: "Live.",
    subtitle: "Create an account in seconds with Google or email — start editing and exporting React right away.",
  },
  forgot: {
    kicker: "Account recovery",
    headlinePrefix: "Reset your",
    headlineAccent: "key.",
    subtitle: "Enter your email and we'll send a recovery link to set a new password.",
  },
  reset: {
    kicker: "Account recovery",
    headlinePrefix: "Pick a new",
    headlineAccent: "password.",
    subtitle: "Choose a strong password to secure your WebBuilder workspace.",
  },
  verify: {
    kicker: "Email confirmation",
    headlinePrefix: "Almost",
    headlineAccent: "inside.",
    subtitle: "Confirming your email protects your account and lets you safely link Google later.",
  },
  mfa: {
    kicker: "Extra protection",
    headlinePrefix: "Quick",
    headlineAccent: "check.",
    subtitle: "Verify with your authenticator app before opening your workspace.",
  },
};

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
          aria-label={`Digit ${i + 1}`}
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
  const rules = [
    { key: "len", label: "8+ chars", met: password.length >= 8 && password.length < 70 },
    { key: "case", label: "Upper & lower", met: /[a-z]/.test(password) && /[A-Z]/.test(password) },
    { key: "num", label: "Number", met: /\d/.test(password) },
    { key: "sym", label: "Symbol", met: /[^A-Za-z0-9]/.test(password) },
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
      ? "Email verified. You can sign in now."
      : resetSuccess
        ? "Password updated. Sign in with your new password."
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
        title: ERROR_COPY[activeErrorCode]?.title ?? ERROR_COPY.auth_failed.title,
        message:
          activeErrorMsg ??
          ERROR_COPY[activeErrorCode]?.message ??
          ERROR_COPY.auth_failed.message,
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
      setInfoNotice(`We sent a verification code to ${email}.`);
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
      setInfoNotice("If an account matches that email, a reset link is on its way.");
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
        setInfoNotice("A fresh verification code has been sent.");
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
    <AuthShell copy={SHELL_COPY[mode]}>
      {showModeTabs && (
        <div
          role="tablist"
          aria-label="Account mode"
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
            Sign in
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
            Create account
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
              code: {errorBanner.code}
            </span>
          </div>
        </div>
      )}

      {mode === "signin" && (
        <div>
          <h1 className="font-display m-0 text-[26px] leading-tight">Welcome back</h1>
          <p className="mt-2 text-[13.5px] leading-relaxed text-muted-foreground">
            Sign in to open your projects and live editor.
          </p>

          <button
            type="button"
            onClick={() => handleOAuthClick(googleIdp?.id)}
            className="mt-5 inline-flex h-[42px] w-full cursor-pointer items-center justify-center gap-2.5 border border-foreground/25 bg-card text-[13.5px] font-medium text-foreground transition-colors hover:border-foreground hover:bg-muted/40"
          >
            <GoogleIcon />
            Continue with Google
          </button>

          {showDirectForms && (
            <>
              <div className="font-mono-label my-5 flex items-center gap-3 text-muted-foreground/70">
                <span className="h-px flex-1 bg-border" />
                or email
                <span className="h-px flex-1 bg-border" />
              </div>

              <form onSubmit={handlePasswordSignIn} className="space-y-3.5">
                <div className="space-y-1.5">
                  <label htmlFor="wb-si-email" className="block text-[12.5px] font-medium">
                    Email
                  </label>
                  <input
                    id="wb-si-email"
                    type="email"
                    autoComplete="email"
                    placeholder="you@studio.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required={context.customLoginEnabled}
                    className="h-10 w-full border border-foreground/25 bg-card px-3 text-[13.5px] outline-none transition-colors placeholder:text-muted-foreground/60 focus:border-[var(--auth-signal)] focus:ring-2 focus:ring-[var(--auth-primary-soft)]"
                  />
                </div>
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label htmlFor="wb-si-pw" className="block text-[12.5px] font-medium">
                      Password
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
                      Forgot password?
                    </button>
                  </div>
                  <div className="relative flex items-center">
                    <input
                      id="wb-si-pw"
                      type={showPassword ? "text" : "password"}
                      autoComplete="current-password"
                      placeholder="Enter your password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required={context.customLoginEnabled}
                      className="h-10 w-full border border-foreground/25 bg-card pl-3 pr-10 text-[13.5px] outline-none transition-colors placeholder:text-muted-foreground/60 focus:border-[var(--auth-signal)] focus:ring-2 focus:ring-[var(--auth-primary-soft)]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? "Hide password" : "Show password"}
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
                  Sign in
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
              Continue with email
              <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />
            </button>
          )}
        </div>
      )}

      {mode === "signup" && (
        <div>
          <h1 className="font-display m-0 text-[26px] leading-tight">Create your account</h1>
          <p className="mt-2 text-[13.5px] leading-relaxed text-muted-foreground">
            Start building visually and export clean React.
          </p>

          <button
            type="button"
            onClick={() => handleOAuthClick(googleIdp?.id)}
            className="mt-5 inline-flex h-[42px] w-full cursor-pointer items-center justify-center gap-2.5 border border-foreground/25 bg-card text-[13.5px] font-medium text-foreground transition-colors hover:border-foreground hover:bg-muted/40"
          >
            <GoogleIcon />
            Sign up with Google
          </button>

          {showDirectForms && (
            <>
              <div className="font-mono-label my-5 flex items-center gap-3 text-muted-foreground/70">
                <span className="h-px flex-1 bg-border" />
                or create with email
                <span className="h-px flex-1 bg-border" />
              </div>

              <form onSubmit={handleSignUp} className="space-y-3.5">
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="space-y-1.5">
                    <label htmlFor="wb-su-first" className="block text-[12.5px] font-medium">
                      First name
                    </label>
                    <input
                      id="wb-su-first"
                      type="text"
                      autoComplete="given-name"
                      placeholder="Minh"
                      value={firstName}
                      onChange={(e) => setFirstName(e.target.value)}
                      required={context.customLoginEnabled}
                      className="h-10 w-full border border-foreground/25 bg-card px-3 text-[13.5px] outline-none transition-colors placeholder:text-muted-foreground/60 focus:border-[var(--auth-signal)] focus:ring-2 focus:ring-[var(--auth-primary-soft)]"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="wb-su-last" className="block text-[12.5px] font-medium">
                      Last name
                    </label>
                    <input
                      id="wb-su-last"
                      type="text"
                      autoComplete="family-name"
                      placeholder="Nguyen"
                      value={lastName}
                      onChange={(e) => setLastName(e.target.value)}
                      required={context.customLoginEnabled}
                      className="h-10 w-full border border-foreground/25 bg-card px-3 text-[13.5px] outline-none transition-colors placeholder:text-muted-foreground/60 focus:border-[var(--auth-signal)] focus:ring-2 focus:ring-[var(--auth-primary-soft)]"
                    />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="wb-su-email" className="block text-[12.5px] font-medium">
                    Work email
                  </label>
                  <input
                    id="wb-su-email"
                    type="email"
                    autoComplete="email"
                    placeholder="you@studio.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required={context.customLoginEnabled}
                    className="h-10 w-full border border-foreground/25 bg-card px-3 text-[13.5px] outline-none transition-colors placeholder:text-muted-foreground/60 focus:border-[var(--auth-signal)] focus:ring-2 focus:ring-[var(--auth-primary-soft)]"
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="wb-su-pw" className="block text-[12.5px] font-medium">
                    Password
                  </label>
                  <div className="relative flex items-center">
                    <input
                      id="wb-su-pw"
                      type={showPassword ? "text" : "password"}
                      autoComplete="new-password"
                      placeholder="At least 8 characters"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required={context.customLoginEnabled}
                      className="h-10 w-full border border-foreground/25 bg-card pl-3 pr-10 text-[13.5px] outline-none transition-colors placeholder:text-muted-foreground/60 focus:border-[var(--auth-signal)] focus:ring-2 focus:ring-[var(--auth-primary-soft)]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? "Hide password" : "Show password"}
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
                  Create account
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
              Continue with email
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
          <h1 className="font-display m-0 text-[26px] leading-tight">Reset your password</h1>
          <p className="mt-2 text-[13.5px] leading-relaxed text-muted-foreground">
            {resetSent
              ? "Check your email for a reset link or enter the code manually."
              : "Enter the email tied to your account and we'll send a reset link."}
          </p>
          <form onSubmit={handleForgotSubmit} className="mt-5 space-y-3.5">
            <div className="space-y-1.5">
              <label htmlFor="wb-fp-email" className="block text-[12.5px] font-medium">
                Email
              </label>
              <input
                id="wb-fp-email"
                type="email"
                autoComplete="email"
                placeholder="you@studio.com"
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
              Send reset link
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
              Back to sign in
            </button>
          </form>
        </div>
      )}

      {mode === "reset" && (
        <div>
          <div className="mb-4 grid size-11 place-items-center border border-[var(--auth-signal)] bg-[var(--auth-primary-soft)] text-[var(--auth-signal)]">
            <Lock className="size-5" aria-hidden />
          </div>
          <h1 className="font-display m-0 text-[26px] leading-tight">Choose a new password</h1>
          <p className="mt-2 text-[13.5px] leading-relaxed text-muted-foreground">
            Enter a strong password to finish resetting your account.
          </p>
          <form onSubmit={handleResetSubmit} className="mt-5 space-y-3.5">
            {!verifyCode && (
              <div className="space-y-1.5">
                <label htmlFor="wb-reset-code" className="block text-[12.5px] font-medium">
                  Reset code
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
                New password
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
              Update password
            </button>
          </form>
        </div>
      )}

      {mode === "verify" && (
        <div>
          <div className="mb-4 grid size-11 place-items-center border border-[var(--auth-signal)] bg-[var(--auth-primary-soft)] text-[var(--auth-signal)]">
            <Mail className="size-5" aria-hidden />
          </div>
          <h1 className="font-display m-0 text-[26px] leading-tight">Check your inbox</h1>
          <p className="mt-2 text-[13.5px] leading-relaxed text-muted-foreground">
            Enter the verification code sent to your email address.
          </p>
          <form onSubmit={handleVerifyEmail}>
            <OtpInputs value={otp} onChange={setOtp} label="Email verification code" />
            <button
              type="submit"
              disabled={submitting || otp.length < 4}
              className="inline-flex h-[42px] w-full cursor-pointer items-center justify-center gap-2 bg-[var(--auth-signal)] text-[13.5px] font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-60"
            >
              {submitting ? <Loader2 className="size-4 animate-spin" /> : null}
              Verify email
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={handleResendCode}
              className="mt-2.5 inline-flex h-9 w-full cursor-pointer items-center justify-center border border-border text-[12.5px] font-medium text-muted-foreground hover:border-foreground/40 hover:text-foreground disabled:opacity-50"
            >
              Resend code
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
              Back to sign in
            </button>
          </form>
        </div>
      )}

      {mode === "mfa" && (
        <div>
          <div className="mb-4 grid size-11 place-items-center border border-[var(--auth-signal)] bg-[var(--auth-primary-soft)] text-[var(--auth-signal)]">
            <ShieldCheck className="size-5" aria-hidden />
          </div>
          <h1 className="font-display m-0 text-[26px] leading-tight">Two-factor check</h1>
          <p className="mt-2 text-[13.5px] leading-relaxed text-muted-foreground">
            Enter the 6-digit code from your authenticator app to finish signing in.
          </p>
          <form onSubmit={handleMfaSubmit}>
            <OtpInputs value={otp} onChange={setOtp} label="Authenticator code" />
            <button
              type="submit"
              disabled={submitting || otp.length !== 6}
              className="inline-flex h-[42px] w-full cursor-pointer items-center justify-center gap-2 bg-[var(--auth-signal)] text-[13.5px] font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-60"
            >
              {submitting ? <Loader2 className="size-4 animate-spin" /> : null}
              Continue to dashboard
            </button>
            <button
              type="button"
              onClick={() => {
                clearFeedback();
                setMode("signin");
              }}
              className="mt-2.5 inline-flex h-9 w-full cursor-pointer items-center justify-center border border-border text-[12.5px] font-medium text-muted-foreground hover:border-foreground/40 hover:text-foreground"
            >
              Use a different account
            </button>
          </form>
        </div>
      )}
    </AuthShell>
  );
}
