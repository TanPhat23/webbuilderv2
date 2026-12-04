import React from "react";
import type { InputElement } from "../../types/elements";
import { resolveInputDefaultValue } from "../../lib/site-auth";
import { useSiteNavigationOptional } from "../context/SiteNavigationContext";
import type { ViewProps } from "../view-props";

export default function InputView({
  element,
  rootProps,
  data,
  mode,
}: ViewProps<InputElement>) {
  const settings = element.settings || {};
  const siteNav = useSiteNavigationOptional();
  const defaultValue =
    mode === "preview"
      ? resolveInputDefaultValue(settings.defaultValue, data, siteNav?.user)
      : (settings.defaultValue ?? "");

  return (
    <input
      name={settings.name}
      type={settings.type || "text"}
      placeholder={settings.placeholder || element.content || "Input field"}
      defaultValue={defaultValue}
      min={settings.min}
      max={settings.max}
      step={settings.step}
      required={settings.required}
      pattern={settings.pattern}
      autoComplete={settings.autoComplete}
      {...rootProps}
    />
  );
}
