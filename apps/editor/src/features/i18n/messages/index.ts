import type { Locale, MessageDictionary } from "../types";
import { authEn, authVi } from "./auth";
import { commonEn, commonVi } from "./common";
import { dashboardEn, dashboardVi } from "./dashboard";
import { editorEn, editorVi } from "./editor";
import { featuresEn, featuresVi } from "./features";

const enMessages: MessageDictionary = {
  ...commonEn,
  ...authEn,
  ...dashboardEn,
  ...editorEn,
  ...featuresEn,
};

const viMessages: MessageDictionary = {
  ...commonVi,
  ...authVi,
  ...dashboardVi,
  ...editorVi,
  ...featuresVi,
};

export const messages: Readonly<Record<Locale, MessageDictionary>> = {
  en: enMessages,
  vi: viMessages,
};

export function getMessages(locale: Locale): MessageDictionary {
  return messages[locale];
}
