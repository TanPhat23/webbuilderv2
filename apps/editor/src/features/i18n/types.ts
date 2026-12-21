export type Locale = "en" | "vi";

export type TranslationParams = Readonly<Record<string, string | number>>;

export type MessageDictionary = Readonly<Record<string, string>>;

export type TranslationFunction = (
  key: string,
  params?: TranslationParams,
) => string;

export interface I18nContextValue {
  readonly locale: Locale;
  readonly setLocale: (locale: Locale) => void;
  readonly t: TranslationFunction;
}

export const DEFAULT_LOCALE: Locale = "en";
export const LOCALE_STORAGE_KEY = "wb_locale";

export function isLocale(value: unknown): value is Locale {
  return value === "en" || value === "vi";
}
