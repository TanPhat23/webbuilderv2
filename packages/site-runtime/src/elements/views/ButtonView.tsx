import React from "react";
import type { ButtonElement } from "../../types/elements";
import { resolveClientNextPath } from "../../lib/site-auth";
import { useSiteNavigationOptional } from "../context/SiteNavigationContext";
import { buildSiteHref } from "../../lib/site-routing";
import { previewLinkProps } from "../lib/link-props";
import { resolveViewContent } from "../lib/resolveContent";
import { sanitizeTextContent } from "./TextView";
import type { ViewProps } from "../view-props";

interface ButtonViewProps extends ViewProps<ButtonElement> {
  /** Props for the label span when the button also has child elements, so the editor can edit the label in place. */
  labelProps?: React.HTMLAttributes<HTMLElement>;
}

export default function ButtonView({ element, rootProps, children, data, labelProps, mode }: ButtonViewProps): React.JSX.Element {
  const siteNav = useSiteNavigationOptional();
  const authAction = element.settings?.authAction;
  const oauthProvider = element.settings?.oauthProvider;
  const isLogoutButton = mode === "preview" && authAction === "logout";
  const isOAuthButton =
    mode === "preview" && authAction === "oauth" && Boolean(oauthProvider);
  const link =
    isLogoutButton || isOAuthButton
      ? undefined
      : previewLinkProps(element, mode === "preview" ? siteNav : null, data);
  const resolvedText = resolveViewContent(element, data, children != null);
  // The placeholder keeps an empty button visible and selectable in the editor; the live site shows nothing.
  const label = resolvedText || (children == null && mode !== "preview" ? "Button" : "");
  const html = { __html: sanitizeTextContent(label) };

  if (link) {
    return children == null ? (
      <a {...rootProps} {...link} dangerouslySetInnerHTML={html} />
    ) : (
      <a {...rootProps} {...link}>
        {(html.__html || labelProps) && <span {...labelProps} dangerouslySetInnerHTML={html} />}
        {children}
      </a>
    );
  }

  const buttonType = element.settings?.buttonType ?? "button";
  const rawHref = element.href?.trim();
  const configuredTarget = rawHref
    ? siteNav
      ? buildSiteHref(siteNav.mode, rawHref)
      : rawHref
    : undefined;
  const defaultHome = siteNav ? buildSiteHref(siteNav.mode, "/") : "/";

  const handleAuthActionClick = isLogoutButton
    ? async (): Promise<void> => {
        const projectId = siteNav?.projectId;
        if (!projectId) return;
        try {
          await fetch("/api/site-auth/logout", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ projectId }),
          });
        } finally {
          window.location.assign(configuredTarget || defaultHome);
        }
      }
    : isOAuthButton && oauthProvider
      ? (): void => {
          const projectId = siteNav?.projectId;
          if (!projectId) return;
          const queryNext =
            typeof window !== "undefined"
              ? new URLSearchParams(window.location.search).get("next")
              : null;
          const params = new URLSearchParams({
            projectId,
            provider: oauthProvider,
          });
          if (queryNext || configuredTarget) {
            params.set(
              "next",
              resolveClientNextPath({
                queryNext,
                configuredRedirect: configuredTarget,
                defaultHome,
              }),
            );
          }
          if (siteNav?.mode.kind === "preview") {
            params.set("isPreview", "1");
          }
          window.location.assign(`/api/site-auth/oauth?${params.toString()}`);
        }
      : undefined;

  const onClick = handleAuthActionClick
    ? (e: React.MouseEvent<HTMLElement>): void => {
        rootProps.onClick?.(e);
        void handleAuthActionClick();
      }
    : rootProps.onClick;

  return children == null ? (
    <button
      {...rootProps}
      type={buttonType}
      onClick={onClick}
      dangerouslySetInnerHTML={html}
    />
  ) : (
    <button {...rootProps} type={buttonType} onClick={onClick}>
      {(html.__html || labelProps) && <span {...labelProps} dangerouslySetInnerHTML={html} />}
      {children}
    </button>
  );
}
