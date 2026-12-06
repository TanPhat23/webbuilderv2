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
  const selectedElement = useSelectedElement();
  const updateElement = useUpdateElement();

  if (!selectedElement) return null;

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
      title="Auth Visibility"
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
        label="Show to"
        hint="Conditionally render this element based on the visitor's Supabase Auth session or roles."
        value={current}
        onValueChange={handleChange}
        options={[...AUTH_VISIBILITY_OPTIONS]}
        className="h-7 w-[140px] px-2 text-[11px] rounded-md"
      />
      {(current === "authenticated" || current === "roles") && (
        <ConfigTextInput
          id="element-auth-roles"
          name="authRoles"
          label="Allowed Roles"
          hint="Comma-separated roles from Supabase app_metadata. Leave blank for any signed-in visitor."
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
