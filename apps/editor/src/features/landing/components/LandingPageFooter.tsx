import { Link } from "@tanstack/react-router";
import { useTranslation } from "@/features/i18n";
import KineticText from "./KineticText";

export default function LandingPageFooter() {
  const { t } = useTranslation();
  return (
    <footer className="overflow-hidden border-t border-border">
      <div className="container mx-auto flex flex-col gap-8 px-4 py-10 md:flex-row md:items-start md:justify-between lg:px-6">
        <p className="max-w-xs text-sm text-muted-foreground">{t("landing.footer.tagline")}</p>
        <nav aria-label={t("landing.footer.navAria")} className="flex flex-wrap gap-x-8 gap-y-3 text-sm">
          <a href="#build" className="text-muted-foreground transition-colors hover:text-foreground">
            {t("landing.footer.howItWorks")}
          </a>
          <a href="#pricing" className="text-muted-foreground transition-colors hover:text-foreground">
            {t("landing.footer.pricing")}
          </a>
          <Link to="/helppage" className="text-muted-foreground transition-colors hover:text-foreground">
            {t("landing.footer.help")}
          </Link>
          <Link to="/sign-in" className="text-muted-foreground transition-colors hover:text-foreground">
            {t("landing.footer.signIn")}
          </Link>
        </nav>
      </div>
      <div className="container mx-auto px-4 lg:px-6">
        <KineticText
          lines={[[{ text: "webbuilder", accent: false }]]}
          className="font-display -mb-[0.06em] text-[clamp(3.5rem,19vw,19rem)] leading-[0.85]"
        />
      </div>
      <div className="border-t border-border">
        <p className="font-label container mx-auto px-4 py-4 text-muted-foreground lg:px-6">
          © {new Date().getFullYear()} WebBuilder
        </p>
      </div>
    </footer>
  );
}
