import React from "react";
import { Shield } from "lucide-react";
import { useSelectedElement, useUpdateElement } from "@/features/editor";
import {
  normalizeAllowedRoles,
  readElementAuthRoles,
  readElementAuthVisibility,
  type AuthVisibility,
} from "@webbuilder/site-runtime/auth";
import { ConfigPanel } from "./_shared";
import { ConfigSelectInput, ConfigTextInput } from "./_shared/ConfigInputs";
import { useTranslation } from "@/features/i18n";

const AUTH_VISIBILITY_OPTIONS: ReadonlyArray<{
  readonly value: AuthVisibility;
  readonly label: string;
}> = [
  { value: "always", label: "Always visible" },
  { value: "authenticated", label: "Signed-in only" },
  { value: "roles", label: "Specific roles" },
  { value: "guest", label: "Guests only" },
];

function cloneSettingsRecord(settings: unknown): Record<string, unknown> {
  if (settings === null || typeof settings !== "object" || Array.isArray(settings)) {
    return {};
  }
  return Object.fromEntries(Object.entries(settings));
}

export default function AuthVisibilityConfiguration(): React.JSX.Element | null {
  const { t } = useTranslation();
  const selectedElement = useSelectedElement();
  const updateElement = useUpdateElement();

  if (!selectedElement) return null;

  const authOptions = AUTH_VISIBILITY_OPTIONS.map((opt) => ({
    value: opt.value,
    label:
      opt.value === "always"
        ? t("editor.config.auth.always")
        : opt.value === "authenticated"
          ? t("editor.config.auth.authenticated")
          : opt.value === "roles"
            ? t("editor.config.auth.roles")
            : t("editor.config.auth.guest"),
  }));

  const current: AuthVisibility =
    readElementAuthVisibility(selectedElement.settings) ?? "always";
  const currentRoles = readElementAuthRoles(selectedElement.settings);

  const handleChange = (value: string): void => {
    const nextSettings = cloneSettingsRecord(selectedElement.settings);
    if (
      value === "authenticated" ||
      value === "guest" ||
      value === "roles"
    ) {
      nextSettings.authVisibility = value;
      if (value === "guest") {
        delete nextSettings.authRoles;
      }
    } else {
      delete nextSettings.authVisibility;
      delete nextSettings.authRoles;
    }
    updateElement(selectedElement.id, { settings: nextSettings });
  };

  const handleRolesChange = (rawValue: string): void => {
    const nextSettings = cloneSettingsRecord(selectedElement.settings);
    const parsed = normalizeAllowedRoles(rawValue);
    if (parsed.length > 0) {
      nextSettings.authRoles = parsed;
    } else {
      delete nextSettings.authRoles;
    }
    updateElement(selectedElement.id, { settings: nextSettings });
  };

  return (
    <ConfigPanel
      value="auth-visibility"
      icon={<Shield className="h-3.5 w-3.5" />}
      title={t("editor.config.auth.title")}
      trailing={
        current !== "always" && (
          <span className="rounded-full bg-primary/10 px-1.5 py-0.5 text-[9px] font-medium text-primary">
            {current === "roles"
              ? currentRoles.join(", ") || "roles"
              : current === "authenticated"
                ? "signed-in"
                : "guests"}
          </span>
        )
      }
    >
      <ConfigSelectInput
        id="element-auth-visibility"
        label={t("editor.config.auth.showTo")}
        hint={t("editor.config.auth.showToHint")}
        value={current}
        onValueChange={handleChange}
        options={authOptions}
        className="h-7 w-[140px] px-2 text-[11px] rounded-md"
      />
      {(current === "authenticated" || current === "roles") && (
        <ConfigTextInput
          id="element-auth-roles"
          name="authRoles"
          label={t("editor.config.auth.allowedRoles")}
          hint={t("editor.config.auth.allowedRolesHint")}
          vertical
          value={currentRoles.join(", ")}
          onValueChange={handleRolesChange}
          placeholder="admin, vip"
          className="h-7 w-full px-2 text-[11px] font-mono rounded-md"
        />
      )}
    </ConfigPanel>
  );
}
