
import React, { ChangeEvent } from "react";
import { Input } from "@/components/ui/input";
import { useUpdateElement } from "@/features/editor";
import { useSelectedElement } from "@/features/editor";
import {
  BlockquoteElement,
  BlockquoteSettings,
} from "@/features/editor";
import {
  ConfigField,
  ConfigPanel,
  ConfigSection,
  SectionDivider,
} from "./_shared";
import { cn } from "@webbuilder/site-runtime/lib/utils";
import { useTranslation } from "@/features/i18n";
import {
  Quote,
  ExternalLink,
  Link2,
  BookOpen,
} from "lucide-react";

export default function BlockquoteConfiguration() {
  const { t } = useTranslation();
  const updateElement = useUpdateElement();
  const selectedElement = useSelectedElement();

  if (!selectedElement || selectedElement.type !== "Blockquote") {
    return null;
  }

  const settings: BlockquoteSettings =
    (selectedElement as BlockquoteElement).settings ?? {};

  const handleCiteChange = (e: ChangeEvent<HTMLInputElement>) => {
    updateElement(selectedElement.id, {
      settings: { ...settings, cite: e.target.value || undefined },
    });
  };

  const hasCite = !!settings.cite && settings.cite.length > 0;
  const isExternalCite =
    hasCite &&
    (settings.cite!.startsWith("http://") ||
      settings.cite!.startsWith("https://"));

  return (
    <ConfigPanel
      value="blockquote-settings"
      icon={<Quote className="h-3.5 w-3.5" />}
      title={t("cfg.blockquote.title")}
      trailing={
        hasCite && (
          <span className="inline-flex items-center rounded-full bg-emerald-500/10 px-1.5 py-0.5 text-[9px] font-mono text-emerald-600 dark:text-emerald-400">
            {t("cfg.blockquote.cited")}
          </span>
        )
      }
    >
      <div className="flex flex-col gap-3">
        <ConfigSection
          title={t("cfg.blockquote.citation")}
          icon={<BookOpen className="h-3 w-3" />}
        >
          <ConfigField
            label={t("cfg.blockquote.sourceUrl")}
            htmlFor="blockquote-cite"
            hint="The URL of the source document or message that the quote is taken from. This is used by search engines and assistive technologies to attribute the quote. It does not render visually — use content text for visible attribution."
            vertical
          >
            <Input
              id="blockquote-cite"
              type="text"
              value={settings.cite ?? ""}
              onChange={handleCiteChange}
              placeholder="https://example.com/article"
              className="h-7 w-full px-2 text-[11px] font-mono rounded-md"
              autoComplete="off"
            />
          </ConfigField>

          {/* URL type indicator */}
          {hasCite && (
            <div className="flex items-center gap-1.5 pl-0.5 animate-in fade-in-0 slide-in-from-top-1 duration-150">
              <span
                className={cn(
                  "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium",
                  isExternalCite
                    ? "bg-blue-500/10 text-blue-600 dark:text-blue-400"
                    : "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
                )}
              >
                {isExternalCite ? (
                  <>
                    <ExternalLink className="h-2.5 w-2.5" />
                    External source
                  </>
                ) : (
                  <>
                    <Link2 className="h-2.5 w-2.5" />
                    Internal reference
                  </>
                )}
              </span>
            </div>
          )}

          <SectionDivider />

          {/* Semantic info */}
          <div className="flex items-center gap-1.5 pl-0.5 animate-in fade-in-0 duration-150">
            <Quote className="h-3 w-3 text-muted-foreground/40" />
            <span className="text-[10px] text-muted-foreground/50 leading-tight">
              {hasCite
                ? "The cite attribute provides machine-readable attribution — it is not displayed visually by the browser"
                : "Add a source URL to semantically attribute this quote for SEO and accessibility"}
            </span>
          </div>
        </ConfigSection>

        <SectionDivider />
        <div className="flex items-center gap-1.5 flex-wrap pl-0.5 animate-in fade-in-0 duration-150">
          <span className="inline-flex items-center gap-1 rounded-full bg-muted/60 px-1.5 py-0.5 text-[10px] font-mono text-muted-foreground">
            <Quote className="h-2.5 w-2.5" />
            &lt;blockquote&gt;
          </span>
          {hasCite && (
            <span className="inline-flex items-center gap-1 rounded-full bg-muted/60 px-1.5 py-0.5 text-[10px] font-mono text-muted-foreground">
              <Link2 className="h-2.5 w-2.5" />
              cite
            </span>
          )}
        </div>
      </div>
    </ConfigPanel>
  );
}
