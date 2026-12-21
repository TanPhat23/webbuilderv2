import { useRef, type PointerEvent, type ReactElement, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { Lock } from "lucide-react";
import ThemeSwitcher from "@/components/ThemeSwitcher";
import { LanguageSwitcher, useTranslation } from "@/features/i18n";
import "./auth.css";

export interface AuthShellCopy {
  readonly kicker: string;
  readonly headlinePrefix: string;
  readonly headlineAccent: string;
  readonly subtitle: string;
}

function Wordmark(): ReactElement {
  const { t } = useTranslation();
  return (
    <Link
      to="/"
      className="inline-flex items-baseline gap-1.5 text-foreground no-underline"
      aria-label={t("auth.shell.homeAria")}
    >
      <span
        aria-hidden
        className="inline-block size-2.5 -translate-y-px bg-[var(--auth-signal)]"
      />
      <span className="font-display text-[22px] leading-none">webbuilder</span>
    </Link>
  );
}

export function AuthShell({
  copy,
  children,
}: {
  readonly copy: AuthShellCopy;
  readonly children: ReactNode;
}): ReactElement {
  const { t } = useTranslation();
  const panelRef = useRef<HTMLElement>(null);

  const handlePointerMove = (event: PointerEvent<HTMLElement>): void => {
    const el = panelRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    el.style.setProperty("--mx", `${event.clientX - rect.left}px`);
    el.style.setProperty("--my", `${event.clientY - rect.top}px`);
  };

  return (
    <div className="wb-auth grid min-h-screen w-full min-w-0 flex-1 grid-cols-1 lg:grid-cols-[minmax(0,1.08fr)_minmax(420px,0.92fr)]">
      {/* Left: Editorial Blueprint Canvas */}
      <section
        ref={panelRef}
        onPointerMove={handlePointerMove}
        aria-label={t("auth.shell.overviewAria")}
        className="relative isolate hidden flex-col justify-between gap-8 overflow-hidden border-r border-border bg-[var(--auth-canvas-bg)] px-10 py-9 lg:flex"
      >
        <div aria-hidden className="auth-grid-faint pointer-events-none absolute inset-0 -z-20" />
        <div aria-hidden className="auth-grid-reveal pointer-events-none absolute inset-0 -z-10" />

        <div className="relative z-10 flex items-center justify-between">
          <Wordmark />
          <div className="flex items-center gap-2">
            <LanguageSwitcher />
            <ThemeSwitcher />
          </div>
        </div>

        <div className="relative z-10 max-w-[440px]">
          <div className="font-mono-label mb-3.5 inline-flex items-center gap-2 text-[var(--auth-signal)]">
            <span aria-hidden className="inline-block h-px w-4 bg-[var(--auth-signal)]" />
            {copy.kicker}
          </div>
          <h2 className="font-display m-0 text-[clamp(2.2rem,3.6vw,3.1rem)] leading-[0.96]">
            {copy.headlinePrefix}{" "}
            <span className="text-[var(--auth-signal)]">{copy.headlineAccent}</span>
          </h2>
          <p className="mt-3.5 max-w-[380px] text-sm leading-relaxed text-muted-foreground">
            {copy.subtitle}
          </p>

          {/* Mini interactive canvas preview echoing LandingPageHero */}
          <div
            aria-hidden
            className="auth-canvas-card relative mt-7 border border-foreground/25 bg-card p-4"
          >
            <div className="mb-3.5 flex items-center justify-between border-b border-border pb-3">
              <div className="font-mono text-[11px] text-muted-foreground">
                <span>home.tsx</span>
                <span className="mx-1.5 opacity-40">/</span>
                <span>HeroSection</span>
              </div>
              <div className="font-mono inline-flex items-center gap-1.5 text-[10px] uppercase tracking-[0.08em] text-[var(--auth-ok)]">
                <span className="size-1.5 rounded-full bg-[var(--auth-ok)] shadow-[0_0_0_3px_var(--auth-ok-soft)]" />
                {t("auth.shell.liveBadge")}
              </div>
            </div>

            <div className="relative border-[1.5px] border-[var(--auth-signal)] bg-[var(--auth-primary-soft)] p-4">
              <span className="font-mono absolute -left-[1.5px] -top-[19px] bg-[var(--auth-signal)] px-1.5 py-0.5 text-[9.5px] tracking-[0.05em] text-primary-foreground">
                &lt;Hero /&gt; · 100%
              </span>
              <span className="absolute -left-1 -top-1 size-[7px] border-[1.5px] border-[var(--auth-signal)] bg-white" />
              <span className="absolute -right-1 -top-1 size-[7px] border-[1.5px] border-[var(--auth-signal)] bg-white" />
              <span className="absolute -bottom-1 -left-1 size-[7px] border-[1.5px] border-[var(--auth-signal)] bg-white" />
              <span className="absolute -bottom-1 -right-1 size-[7px] border-[1.5px] border-[var(--auth-signal)] bg-white" />
              <div className="mb-2 h-2 w-[68%] bg-foreground/85" />
              <div className="mb-3 h-1.5 w-[48%] bg-foreground/30" />
              <div className="font-mono inline-flex items-center gap-1.5 bg-foreground px-2.5 py-1 text-[10px] font-semibold text-background">
                {t("auth.shell.previewCta")}
              </div>
            </div>

            <div className="auth-cursor-badge pointer-events-none absolute right-6 top-9 inline-flex items-center gap-1">
              <svg width="12" height="12" viewBox="0 0 16 16" fill="#2fb86e">
                <path d="M2 1l12 6.5-5.2 1.4L7.2 14z" />
              </svg>
              <span className="font-mono rounded-[3px] bg-[#2fb86e] px-1.5 py-0.5 text-[9.5px] font-semibold text-[#062111]">
                Minh
              </span>
            </div>

            <div className="auth-chip-float font-mono absolute -bottom-3.5 -right-3 border border-foreground bg-background px-2.5 py-1 text-[10px] text-foreground">
              onClick → ship()
            </div>
          </div>
        </div>

        <div className="font-mono-label relative z-10 flex flex-wrap gap-4 border-t border-border pt-4 text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden className="size-1 bg-foreground/40" />
            {t("auth.shell.badgeOidc")}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden className="size-1 bg-foreground/40" />
            {t("auth.shell.badgeExport")}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden className="size-1 bg-foreground/40" />
            {t("auth.shell.badgeNoLocalStorage")}
          </span>
        </div>
      </section>

      {/* Right: Auth Form Column */}
      <main className="flex flex-col justify-center bg-background px-6 py-10 sm:px-11">
        <div className="mb-8 flex items-center justify-between lg:hidden">
          <Wordmark />
          <div className="flex items-center gap-2">
            <LanguageSwitcher />
            <ThemeSwitcher />
          </div>
        </div>

        <div className="mx-auto w-full max-w-[368px]">
          {children}

          <footer className="mt-6 flex flex-col gap-2 border-t border-border pt-4 text-center text-xs text-muted-foreground">
            <div className="flex items-center justify-center gap-2.5">
              <Link to="/" className="hover:text-foreground hover:underline hover:underline-offset-4">
                {t("auth.shell.footerHome")}
              </Link>
              <span aria-hidden>·</span>
              <Link to="/helppage" className="hover:text-foreground hover:underline hover:underline-offset-4">
                {t("auth.shell.footerHelp")}
              </Link>
            </div>
            <div className="font-mono flex items-center justify-center gap-1.5 text-[10px] uppercase tracking-[0.06em] text-muted-foreground/80">
              <Lock className="size-3" aria-hidden />
              {t("auth.shell.securedBy")}
            </div>
          </footer>
        </div>
      </main>
    </div>
  );
}
