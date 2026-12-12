import * as t from "@babel/types";
import {
  buildContainerChildren,
  classNameAttr,
  codePropNames,
  elementTextChildren,
  jsxEl,
  selfClosingJsxEl,
  settingsToAttributes,
} from "./shared";
import type { ElementCodec } from "./types";

function containerComponentCodec<
  T extends "Tabs" | "Accordion" | "Collapsible" | "Marquee",
>(type: T): ElementCodec<T> {
  return {
    type,
    generate(element, ctx) {
      const settings = "settings" in element ? element.settings : undefined;
      const attrs = [
        classNameAttr(element),
        ...settingsToAttributes(settings),
      ];
      return jsxEl(type, attrs, buildContainerChildren(element, ctx));
    },
  };
}

function textComponentCodec<T extends "Badge" | "Alert">(
  type: T,
): ElementCodec<T> {
  return {
    type,
    generate(element) {
      const settings = "settings" in element ? element.settings : undefined;
      const attrs = [
        classNameAttr(element),
        ...settingsToAttributes(settings),
      ];
      return jsxEl(type, attrs, elementTextChildren(element));
    },
  };
}

function leafComponentCodec<
  T extends
    | "Breadcrumb"
    | "Skeleton"
    | "Switch"
    | "Slider"
    | "Rating"
    | "FileUpload"
    | "Chart"
    | "Countdown",
>(type: T): ElementCodec<T> {
  return {
    type,
    generate(element) {
      const settings = "settings" in element ? element.settings : undefined;
      const attrs = [
        classNameAttr(element),
        ...settingsToAttributes(settings),
      ];
      return selfClosingJsxEl(type, attrs);
    },
  };
}

export const tabsCodec: ElementCodec<"Tabs"> = containerComponentCodec("Tabs");
export const accordionCodec: ElementCodec<"Accordion"> =
  containerComponentCodec("Accordion");
export const collapsibleCodec: ElementCodec<"Collapsible"> =
  containerComponentCodec("Collapsible");
export const marqueeCodec: ElementCodec<"Marquee"> =
  containerComponentCodec("Marquee");

export const badgeCodec: ElementCodec<"Badge"> = textComponentCodec("Badge");
export const alertCodec: ElementCodec<"Alert"> = textComponentCodec("Alert");

export const avatarCodec: ElementCodec<"Avatar"> = {
  type: "Avatar",
  generate(element) {
    const overridden = codePropNames(element.settings);
    const attrs: t.JSXAttribute[] = [classNameAttr(element)];
    if (element.src && !overridden.has("src")) {
      attrs.push(
        t.jsxAttribute(t.jsxIdentifier("src"), t.stringLiteral(element.src)),
      );
    }
    attrs.push(...settingsToAttributes(element.settings));
    return selfClosingJsxEl("Avatar", attrs);
  },
};

export const breadcrumbCodec: ElementCodec<"Breadcrumb"> =
  leafComponentCodec("Breadcrumb");
export const skeletonCodec: ElementCodec<"Skeleton"> =
  leafComponentCodec("Skeleton");
export const switchCodec: ElementCodec<"Switch"> = leafComponentCodec("Switch");
export const sliderCodec: ElementCodec<"Slider"> = leafComponentCodec("Slider");
export const ratingCodec: ElementCodec<"Rating"> = leafComponentCodec("Rating");
export const fileUploadCodec: ElementCodec<"FileUpload"> =
  leafComponentCodec("FileUpload");
export const chartCodec: ElementCodec<"Chart"> = leafComponentCodec("Chart");
export const countdownCodec: ElementCodec<"Countdown"> =
  leafComponentCodec("Countdown");
