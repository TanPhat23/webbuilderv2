import React, { Suspense, useState } from "react";
import { ChevronRight } from "lucide-react";
import { cn } from "@webbuilder/site-runtime/lib/utils";
import TailwindClassesEditor from "./TailwindClassesEditor";
import { useTranslation } from "@/features/i18n";

const CssTextareaImporter = React.lazy(
  () => import("../../editor/CssTextareaImporter"),
);

/** Collapsed by default: raw Tailwind classes and the project CSS importer. */
export function AdvancedSection({ disabled }: { disabled?: boolean }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  return (
    <section className="px-3 py-2.5">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="flex h-5 w-full items-center gap-1 text-[11px] font-semibold text-muted-foreground hover:text-foreground"
      >
        <ChevronRight
          className={cn(
            "h-3.5 w-3.5 transition-transform",
            open && "rotate-90",
          )}
        />
        {t("editor.style.section.advanced")}
      </button>
      {open && (
        <div className="mt-2 flex flex-col gap-3">
          <div className="flex flex-col gap-1">
            <span className="text-[10px] font-medium text-muted-foreground">
              {t("editor.style.advanced.tailwindClasses")}
            </span>
            <TailwindClassesEditor disabled={disabled} />
          </div>
          <div className="flex flex-col gap-1">
            <span className="text-[10px] font-medium text-muted-foreground">
              {t("editor.style.advanced.importCss")}
            </span>
            <Suspense fallback={null}>
              <CssTextareaImporter />
            </Suspense>
          </div>
        </div>
      )}
    </section>
  );
}
