import { Globe } from "lucide-react";
import { useTranslation } from "./context";
import type { Locale } from "./types";

interface LanguageSwitcherProps {
  readonly className?: string;
}

export function LanguageSwitcher({
  className = "",
}: LanguageSwitcherProps): React.ReactElement {
  const { locale, setLocale, t } = useTranslation();
  const nextLocale: Locale = locale === "en" ? "vi" : "en";
  const nextLanguageLabel =
    nextLocale === "vi" ? t("common.language.vi") : t("common.language.en");

  return (
    <button
      type="button"
      onClick={() => setLocale(nextLocale)}
      aria-label={t("common.language.switchTo", { language: nextLanguageLabel })}
      title={t("common.language.switchTo", { language: nextLanguageLabel })}
      className={`inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-2.5 py-1 text-xs font-medium text-foreground transition-colors hover:bg-accent hover:text-accent-foreground ${className}`.trim()}
    >
      <Globe className="h-3.5 w-3.5" aria-hidden="true" />
      <span>{locale === "en" ? "EN" : "VI"}</span>
    </button>
  );
}
