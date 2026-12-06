import React, { useState } from "react";
import type { FormElement } from "../../types/elements";
import { useSiteNavigationOptional } from "../context/SiteNavigationContext";
import { isSafeRedirectHref, resolveClientNextPath, sanitizeRedirectPath, type FormAuthAction } from "../../lib/site-auth";
import { buildSiteHref } from "../../lib/site-routing";
import type { ViewProps } from "../view-props";
import {
  extractFormPayload,
  submitFormToCollection,
} from "../utils/formSubmission";

type SubmitState =
  | { readonly status: "idle" }
  | { readonly status: "submitting" }
  | { readonly status: "success"; readonly message: string }
  | {
      readonly status: "error";
      readonly message: string;
      readonly fields?: Readonly<Record<string, string>>;
    };

function resolveApiBaseUrl(): string {
  const envUrl = import.meta.env.VITE_API_URL;
  return typeof envUrl === "string" && envUrl.length > 0
    ? envUrl
    : "http://localhost:8080";
}

function readStringField(
  payload: Readonly<Record<string, unknown>>,
  keys: readonly string[],
): string {
  for (const key of keys) {
    const value = payload[key];
    if (typeof value === "string" && value.trim().length > 0) {
      return value.trim();
    }
  }
  return "";
}

function readRawField(
  payload: Readonly<Record<string, unknown>>,
  keys: readonly string[],
): string | undefined {
  for (const key of keys) {
    const value = payload[key];
    if (typeof value === "string") {
      return value;
    }
  }
  return undefined;
}

function readRecordField(body: unknown, key: string): unknown {
  if (body === null || typeof body !== "object" || Array.isArray(body)) {
    return undefined;
  }
  return Object.getOwnPropertyDescriptor(body, key)?.value;
}

function readRecordString(body: unknown, key: string): string | undefined {
  const value = readRecordField(body, key);
  return typeof value === "string" && value.trim().length > 0
    ? value.trim()
    : undefined;
}

function readRecordBool(body: unknown, key: string): boolean {
  return readRecordField(body, key) === true;
}

function readRecordError(body: unknown, fallback: string): string {
  return readRecordString(body, "error") ?? fallback;
}

type PreparedClientAuthRequest =
  | {
      readonly ok: true;
      readonly endpoint: string;
      readonly body: Record<string, unknown>;
    }
  | { readonly ok: false; readonly error: string };

function buildClientAuthRequest(opts: {
  readonly authAction: FormAuthAction;
  readonly projectId: string;
  readonly payload: Readonly<Record<string, unknown>>;
  readonly nextPath: string;
  readonly configuredRedirect?: string;
  readonly isPreview: boolean;
}): PreparedClientAuthRequest {
  const {
    authAction,
    projectId,
    payload,
    nextPath,
    configuredRedirect,
    isPreview,
  } = opts;
  const email = readStringField(payload, ["email", "Email"]);
  const password = readRawField(payload, ["password", "Password"]) ?? "";
  const name = readStringField(payload, ["name", "fullName", "full_name", "Name"]);
  const confirmPassword = readRawField(payload, [
    "confirmPassword",
    "confirm_password",
    "ConfirmPassword",
  ]);

  switch (authAction) {
    case "logout":
      return {
        ok: true,
        endpoint: "/api/site-auth/logout",
        body: { projectId },
      };
    case "login":
      return {
        ok: true,
        endpoint: "/api/site-auth/login",
        body: { projectId, email, password, next: nextPath },
      };
    case "signup":
      return {
        ok: true,
        endpoint: "/api/site-auth/signup",
        body: {
          projectId,
          email,
          password,
          ...(name ? { name } : {}),
          next: nextPath,
        },
      };
    case "magic-link":
      return {
        ok: true,
        endpoint: "/api/site-auth/magic-link",
        body: { projectId, email, next: nextPath },
      };
    case "forgot-password":
      return {
        ok: true,
        endpoint: "/api/site-auth/forgot-password",
        body: {
          projectId,
          email,
          ...(configuredRedirect ? { next: configuredRedirect } : {}),
          ...(isPreview ? { isPreview: true } : {}),
        },
      };
    case "reset-password": {
      const nextPass =
        readRawField(payload, [
          "password",
          "newPassword",
          "new_password",
          "Password",
        ]) ?? "";
      if (confirmPassword !== undefined && nextPass !== confirmPassword) {
        return { ok: false, error: "Passwords do not match." };
      }
      return {
        ok: true,
        endpoint: "/api/site-auth/reset-password",
        body: {
          projectId,
          password: nextPass,
          ...(confirmPassword !== undefined ? { confirmPassword } : {}),
          ...(configuredRedirect ? { next: configuredRedirect } : {}),
        },
      };
    }
    case "update-profile": {
      const rawName = readRawField(payload, [
        "name",
        "fullName",
        "full_name",
        "Name",
      ]);
      const rawAvatar = readRawField(payload, ["avatarUrl", "avatar_url"]);
      const rawEmail = readRawField(payload, ["email", "Email"]);
      return {
        ok: true,
        endpoint: "/api/site-auth/update-profile",
        body: {
          projectId,
          ...(rawName !== undefined ? { name: rawName.trim() } : {}),
          ...(rawAvatar !== undefined ? { avatarUrl: rawAvatar.trim() } : {}),
          ...(rawEmail !== undefined ? { email: rawEmail.trim() } : {}),
          ...(configuredRedirect ? { next: configuredRedirect } : {}),
        },
      };
    }
    case "change-password": {
      const currentPassword =
        readRawField(payload, [
          "currentPassword",
          "current_password",
          "password",
          "Password",
        ]) ?? "";
      const newPassword =
        readRawField(payload, ["newPassword", "new_password"]) ?? "";
      if (confirmPassword !== undefined && newPassword !== confirmPassword) {
        return { ok: false, error: "New passwords do not match." };
      }
      return {
        ok: true,
        endpoint: "/api/site-auth/change-password",
        body: {
          projectId,
          currentPassword,
          newPassword,
          ...(confirmPassword !== undefined ? { confirmPassword } : {}),
        },
      };
    }
    default: {
      const exhaustive: never = authAction;
      return { ok: false, error: `Unsupported auth action: ${String(exhaustive)}` };
    }
  }
}

function resolveAuthSuccessOutcome(opts: {
  readonly authAction: FormAuthAction;
  readonly body: unknown;
  readonly configuredRedirect?: string;
  readonly customMessage?: string;
  readonly defaultHome: string;
  readonly nextPath: string;
}):
  | { readonly kind: "redirect"; readonly location: string }
  | { readonly kind: "message"; readonly message: string; readonly resetForm: boolean } {
  const { authAction, body, configuredRedirect, customMessage, defaultHome, nextPath } = opts;

  if (authAction === "logout") {
    return { kind: "redirect", location: configuredRedirect || defaultHome };
  }
  if (authAction === "magic-link" || authAction === "forgot-password") {
    const defaultMsg =
      authAction === "magic-link"
        ? "Check your email for a sign-in link."
        : "If an account exists for that email, a password reset link has been sent.";
    return { kind: "message", message: customMessage || defaultMsg, resetForm: true };
  }
  if (
    authAction === "reset-password" ||
    authAction === "update-profile" ||
    authAction === "change-password"
  ) {
    if (configuredRedirect) {
      return { kind: "redirect", location: configuredRedirect };
    }
    const emailChangePending =
      authAction === "update-profile" &&
      readRecordBool(body, "emailChangePending");
    const defaultMessage =
      authAction === "reset-password"
        ? "Your password has been updated."
        : authAction === "change-password"
          ? "Your password has been changed."
          : emailChangePending
            ? "Profile updated. Check your new email inbox to confirm your email change."
            : "Your profile has been updated.";
    return {
      kind: "message",
      message: customMessage || defaultMessage,
      resetForm: authAction !== "update-profile",
    };
  }
  if (readRecordBool(body, "confirmationRequired")) {
    return {
      kind: "message",
      message: customMessage || "Check your email to confirm your account.",
      resetForm: true,
    };
  }
  const bodyRedirect = readRecordString(body, "redirectTo");
  const redirectTo = bodyRedirect
    ? sanitizeRedirectPath(bodyRedirect, defaultHome)
    : nextPath;
  return { kind: "redirect", location: redirectTo };
}

export default function FormView({
  element,
  rootProps,
  children,
  data,
  mode,
}: ViewProps<FormElement>): React.ReactElement {
  const siteNav = useSiteNavigationOptional();
  const settings = element.settings ?? {};
  const [submitState, setSubmitState] = useState<SubmitState>({
    status: "idle",
  });

  const authAction = settings.authAction;
  const collectionId = settings.collectionId?.trim();
  const dataProjectId =
    typeof data?.projectId === "string" ? data.projectId.trim() : undefined;
  const projectId =
    settings.projectId?.trim() || siteNav?.projectId || dataProjectId;
  const isAuthSubmit = mode === "preview" && Boolean(authAction);
  const isManagedSubmit =
    !isAuthSubmit &&
    mode === "preview" &&
    Boolean(collectionId) &&
    Boolean(projectId);

  const handleAuthSubmit = async (
    event: React.FormEvent<HTMLFormElement>,
  ): Promise<void> => {
    if (!authAction) return;
    event.preventDefault();
    if (!projectId) {
      setSubmitState({
        status: "error",
        message: "Site authentication is unavailable for this preview.",
      });
      return;
    }

    const formEl = event.currentTarget;
    const payload = extractFormPayload(formEl);
    setSubmitState({ status: "submitting" });

    const queryNext =
      typeof window !== "undefined"
        ? new URLSearchParams(window.location.search).get("next")
        : null;
    const configuredRedirect = settings.redirectUrl?.trim()
      ? siteNav
        ? buildSiteHref(siteNav.mode, settings.redirectUrl.trim())
        : settings.redirectUrl.trim()
      : undefined;
    const defaultHome = siteNav ? buildSiteHref(siteNav.mode, "/") : "/";
    const nextPath = resolveClientNextPath({
      queryNext,
      configuredRedirect,
      defaultHome,
    });

    try {
      const prepared = buildClientAuthRequest({
        authAction,
        projectId,
        payload,
        nextPath,
        configuredRedirect,
        isPreview: siteNav?.mode.kind === "preview",
      });
      if (!prepared.ok) {
        setSubmitState({ status: "error", message: prepared.error });
        return;
      }

      const res = await fetch(prepared.endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(prepared.body),
      });
      const body: unknown = await res.json().catch(() => null);
      if (!res.ok) {
        setSubmitState({
          status: "error",
          message: readRecordError(
            body,
            authAction === "logout"
              ? "Unable to sign out."
              : "Authentication failed.",
          ),
        });
        return;
      }

      const outcome = resolveAuthSuccessOutcome({
        authAction,
        body,
        configuredRedirect,
        customMessage: settings.successMessage?.trim(),
        defaultHome,
        nextPath,
      });
      if (outcome.kind === "redirect") {
        window.location.assign(outcome.location);
        return;
      }
      if (outcome.resetForm) {
        formEl.reset();
      }
      setSubmitState({ status: "success", message: outcome.message });
    } catch {
      setSubmitState({
        status: "error",
        message: "Network error. Please try again.",
      });
    }
  };

  const handleSubmit = async (
    event: React.FormEvent<HTMLFormElement>,
  ): Promise<void> => {
    if (isAuthSubmit) {
      await handleAuthSubmit(event);
      return;
    }
    if (!isManagedSubmit || !collectionId || !projectId) {
      return;
    }
    event.preventDefault();
    const formEl = event.currentTarget;
    setSubmitState({ status: "submitting" });

    const payload = extractFormPayload(formEl);
    const submitUrl = siteNav
      ? `/api/cms/${encodeURIComponent(collectionId)}/submit?projectId=${encodeURIComponent(projectId)}`
      : undefined;
    const result = await submitFormToCollection({
      apiBaseUrl: resolveApiBaseUrl(),
      projectId,
      collectionId,
      payload,
      submitUrl,
    });

    if (result.ok) {
      formEl.reset();
      const message =
        settings.successMessage?.trim() ||
        "Thanks! Your submission was received.";
      setSubmitState({ status: "success", message });
      const safeRedirect = settings.redirectUrl?.trim();
      if (safeRedirect && isSafeRedirectHref(safeRedirect)) {
        window.location.assign(safeRedirect);
      }
      return;
    }

    setSubmitState({
      status: "error",
      message: result.message,
      fields: result.kind === "validation" ? result.fields : undefined,
    });
  };

  const interceptSubmit = isAuthSubmit || isManagedSubmit;

  return (
    <form
      action={interceptSubmit ? undefined : settings.action}
      method={settings.method || "post"}
      target={settings.target}
      encType={settings.encType}
      acceptCharset={settings.acceptCharset}
      noValidate={settings.noValidate}
      onSubmit={interceptSubmit ? (e) => void handleSubmit(e) : undefined}
      aria-busy={submitState.status === "submitting"}
      {...rootProps}
    >
      {isManagedSubmit && (
        <input
          type="text"
          name="_hp"
          tabIndex={-1}
          autoComplete="off"
          aria-hidden="true"
          style={{
            position: "absolute",
            left: "-9999px",
            width: "1px",
            height: "1px",
            opacity: 0,
          }}
        />
      )}
      {children}
      {submitState.status === "success" && (
        <div
          role="status"
          className="mt-3 rounded-md border border-border bg-muted px-3 py-2 text-sm text-foreground"
        >
          {submitState.message}
        </div>
      )}
      {submitState.status === "error" && (
        <div
          role="alert"
          className="mt-3 flex flex-col gap-1 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive"
        >
          <span>{submitState.message}</span>
          {submitState.fields && Object.keys(submitState.fields).length > 0 && (
            <ul className="list-disc pl-4 text-xs">
              {Object.entries(submitState.fields).map(([field, err]) => (
                <li key={field}>
                  {field}: {err}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </form>
  );
}
