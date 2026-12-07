import { PageLinkField } from "./_shared/PageLinkField";
import { isExternalLink } from "./_shared/externalUrl";

import React, { ChangeEvent } from "react";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useUpdateElement } from "@/features/editor";
import { useSelectedElement } from "@/features/editor";
import {
  OAUTH_PROVIDER_LABELS,
  OAUTH_PROVIDERS,
} from "@webbuilder/site-runtime/auth";
import {
  ConfigField,
  ConfigPanel,
  ConfigSection,
  SectionDivider,
} from "./_shared";
import { cn } from "@webbuilder/site-runtime/lib/utils";
import {
  MousePointerClick,
  Link2,
  ExternalLink,
  ArrowRight,
} from "lucide-react";

const TARGET_OPTIONS = [
  { value: "_self", label: "Same tab" },
  { value: "_blank", label: "New tab" },
  { value: "_parent", label: "Parent frame" },
  { value: "_top", label: "Top frame" },
] as const;

export default function ButtonConfiguration() {
  const updateElement = useUpdateElement();
  const selectedElement = useSelectedElement();

  if (!selectedElement || selectedElement.type !== "Button") {
    return null;
  }

  const href = selectedElement.href ?? "";

  const handleHrefChange = (e: ChangeEvent<HTMLInputElement>) => {
    updateElement(selectedElement.id, { href: e.target.value });
  };

  const updateSetting = (name: string, value: unknown): void => {
    updateElement(selectedElement.id, {
      settings: { ...(selectedElement.settings ?? {}), [name]: value },
    });
  };

  const updateSettingsPatch = (patch: Record<string, unknown>): void => {
    updateElement(selectedElement.id, {
      settings: { ...(selectedElement.settings ?? {}), ...patch },
    });
  };

  const hasHref = href.length > 0;
  const isExternalUrl =
    hasHref &&
    isExternalLink(href);
  const isMailto = hasHref && href.startsWith("mailto:");
  const isTel = hasHref && href.startsWith("tel:");
  const isAnchor = hasHref && href.startsWith("#");

  const target =
    typeof selectedElement.settings?.target === "string"
      ? selectedElement.settings.target
      : "_self";
  const buttonType =
    selectedElement.settings?.buttonType ?? "button";
  const buttonAuthAction = selectedElement.settings?.authAction ?? "__none__";
  const oauthProvider = selectedElement.settings?.oauthProvider ?? "google";

  const getLinkTypeLabel = () => {
    if (isMailto) return "Email link";
    if (isTel) return "Phone link";
    if (isAnchor) return "Anchor link";
    if (isExternalUrl) return "External link";
    if (hasHref) return "Internal link";
    return null;
  };

  const getLinkTypeColor = () => {
    if (isMailto || isTel)
      return "bg-purple-500/10 text-purple-600 dark:text-purple-400";
    if (isAnchor)
      return "bg-amber-500/10 text-amber-600 dark:text-amber-400";
    if (isExternalUrl)
      return "bg-blue-500/10 text-blue-600 dark:text-blue-400";
    return "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400";
  };

  const getLinkTypeIcon = () => {
    if (isExternalUrl) return <ExternalLink className="h-2.5 w-2.5" />;
    if (isAnchor) return <ArrowRight className="h-2.5 w-2.5" />;
    return <Link2 className="h-2.5 w-2.5" />;
  };

  return (
    <ConfigPanel
      value="button-settings"
      icon={<MousePointerClick className="h-3.5 w-3.5" />}
      title="Button Settings"
      trailing={
        hasHref && (
          <span
            className={cn(
              "inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[9px] font-medium",
              getLinkTypeColor(),
            )}
          >
            {getLinkTypeIcon()}
            {isExternalUrl ? "external" : "linked"}
          </span>
        )
      }
    >
      <div className="flex flex-col gap-3">
        {/* ── Link Destination ── */}
        <ConfigSection
          title="Link"
          icon={<Link2 className="h-3 w-3" />}
        >
          {/* Href */}
          <PageLinkField
            id="button-project-page"
            href={href}
            onChange={(href) => updateElement(selectedElement.id, { href })}
          />
          <ConfigField
            label="URL"
            htmlFor="button-href"
            hint="Optional URL the button navigates to when clicked. Leave empty for buttons that only trigger actions/events. Supports absolute URLs, relative paths, anchors (#section), mailto:, and tel: links."
            vertical
          >
            <Input
              id="button-href"
              name="href"
              type="text"
              value={href}
              onChange={handleHrefChange}
              placeholder="/page, https://..., #section, mailto:..."
              className="h-7 w-full px-2 text-[11px] font-mono rounded-md"
              autoComplete="off"
            />
          </ConfigField>

          {/* URL type indicator */}
          {hasHref && (
            <div className="flex items-center gap-1.5 pl-0.5 animate-in fade-in-0 slide-in-from-top-1 duration-150">
              <span
                className={cn(
                  "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium",
                  getLinkTypeColor(),
                )}
              >
                {getLinkTypeIcon()}
                {getLinkTypeLabel()}
              </span>
            </div>
          )}

          {!hasHref && (
            <div className="flex items-center gap-1.5 pl-0.5 animate-in fade-in-0 duration-150">
              <MousePointerClick className="h-3 w-3 text-muted-foreground/40" />
              <span className="text-[10px] text-muted-foreground/50 leading-tight">
                No link set — button will only trigger attached events or
                form actions
              </span>
            </div>
          )}
        </ConfigSection>

        {/* ── Target (only shown when href is set) ── */}
        {hasHref && (
          <>
            <SectionDivider />

            <ConfigSection
              title="Behavior"
              icon={<ExternalLink className="h-3 w-3" />}
            >
              {/* Target */}
              <ConfigField
                label="Target"
                htmlFor="button-target"
                hint="Where to open the linked URL. 'New tab' opens in a separate browser tab; 'Same tab' navigates in the current tab."
              >
                <Select
                  value={target}
                  onValueChange={(value) => updateSetting("target", value)}
                >
                  <SelectTrigger
                    id="button-target"
                    className="h-7 w-[120px] px-2 text-[11px] rounded-md"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {TARGET_OPTIONS.map((opt) => (
                      <SelectItem key={opt.value} value={opt.value}>
                        <div className="flex items-center gap-1.5">
                          {opt.value === "_blank" && (
                            <ExternalLink className="h-3 w-3 text-muted-foreground" />
                          )}
                          <span>{opt.label}</span>
                        </div>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </ConfigField>

              {/* Target hint */}
              {target === "_blank" && isExternalUrl && (
                <div className="flex items-center gap-1.5 pl-0.5 animate-in fade-in-0 duration-150">
                  <ExternalLink className="h-3 w-3 text-blue-500/60" />
                  <span className="text-[10px] text-blue-600/60 dark:text-blue-400/60 leading-tight">
                    Opens in a new tab with rel=&quot;noopener noreferrer&quot;
                    for security
                  </span>
                </div>
              )}
            </ConfigSection>
          </>
        )}

        {/* ── Summary ── */}
        <SectionDivider />
        <ConfigSection title="Form & Auth Action" icon={<MousePointerClick className="h-3 w-3" />}>
          <ConfigField
            label="Button Type"
            htmlFor="button-type"
            hint="Use Submit for buttons inside Login, Sign Up, or collection forms."
          >
            <Select
              value={buttonType}
              onValueChange={(value) => updateSetting("buttonType", value)}
            >
              <SelectTrigger
                id="button-type"
                className="h-7 w-[120px] px-2 text-[11px] rounded-md"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="button">Button</SelectItem>
                <SelectItem value="submit">Submit</SelectItem>
                <SelectItem value="reset">Reset</SelectItem>
              </SelectContent>
            </Select>
          </ConfigField>

          <ConfigField
            label="Auth Action"
            htmlFor="button-auth-action"
            hint="Turn this button into a 1-click Supabase Sign Out or Social OAuth Sign-In button."
          >
            <Select
              value={buttonAuthAction}
              onValueChange={(value) => {
                if (value === "__none__") {
                  updateSettingsPatch({
                    authAction: undefined,
                    oauthProvider: undefined,
                  });
                } else if (value === "oauth") {
                  updateSettingsPatch({
                    authAction: "oauth",
                    oauthProvider: selectedElement.settings?.oauthProvider ?? "google",
                  });
                } else {
                  updateSettingsPatch({
                    authAction: value,
                    oauthProvider: undefined,
                  });
                }
              }}
            >
              <SelectTrigger
                id="button-auth-action"
                className="h-7 w-[140px] px-2 text-[11px] rounded-md"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__none__">None</SelectItem>
                <SelectItem value="logout">Sign Out</SelectItem>
                <SelectItem value="oauth">OAuth / Social Sign-In</SelectItem>
              </SelectContent>
            </Select>
          </ConfigField>

          {buttonAuthAction === "oauth" && (
            <ConfigField
              label="OAuth Provider"
              htmlFor="button-oauth-provider"
              hint="Provider configured in Supabase Authentication → Providers."
            >
              <Select
                value={oauthProvider}
                onValueChange={(value) => updateSetting("oauthProvider", value)}
              >
                <SelectTrigger
                  id="button-oauth-provider"
                  className="h-7 w-[140px] px-2 text-[11px] rounded-md"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {OAUTH_PROVIDERS.map((provider) => (
                    <SelectItem key={provider} value={provider}>
                      {OAUTH_PROVIDER_LABELS[provider]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </ConfigField>
          )}
        </ConfigSection>

        <SectionDivider />
        <div className="flex items-center gap-1.5 flex-wrap pl-0.5 animate-in fade-in-0 duration-150">
          <span className="inline-flex items-center gap-1 rounded-full bg-muted/60 px-1.5 py-0.5 text-[10px] font-mono text-muted-foreground">
            <MousePointerClick className="h-2.5 w-2.5" />
            &lt;button&gt;
          </span>
          {hasHref && (
            <span className="inline-flex items-center gap-1 rounded-full bg-muted/60 px-1.5 py-0.5 text-[10px] font-mono text-muted-foreground">
              <Link2 className="h-2.5 w-2.5" />
              href
            </span>
          )}
          {hasHref && target === "_blank" && (
            <span className="inline-flex items-center gap-1 rounded-full bg-muted/60 px-1.5 py-0.5 text-[10px] font-mono text-muted-foreground">
              <ExternalLink className="h-2.5 w-2.5" />
              new tab
            </span>
          )}
          {!hasHref && (
            <span className="inline-flex items-center gap-1 rounded-full bg-muted/60 px-1.5 py-0.5 text-[10px] font-mono text-muted-foreground">
              action only
            </span>
          )}
        </div>
      </div>
    </ConfigPanel>
  );
}
