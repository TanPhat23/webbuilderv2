
import React from "react";
import { useUpdateElement } from "@/features/editor";
import { useSelectedElement } from "@/features/editor";
import {
  HeadingElement,
  HeadingSettings,
} from "@/features/editor";
import {
  ConfigField,
  ConfigPanel,
  ConfigSection,
  SectionDivider,
} from "./_shared";
import { cn } from "@webbuilder/site-runtime/lib/utils";
import { Heading, Type } from "lucide-react";
import { useTranslation } from "@/features/i18n";

interface HeadingLevelOption {
  value: 1 | 2 | 3 | 4 | 5 | 6;
  label: string;
  tag: string;
  description: string;
  fontSize: string;
}

const HEADING_LEVEL_OPTIONS: HeadingLevelOption[] = [
  {
    value: 1,
    label: "Heading 1",
    tag: "h1",
    description: "Page title — largest heading",
    fontSize: "2rem",
  },
  {
    value: 2,
    label: "Heading 2",
    tag: "h2",
    description: "Section heading",
    fontSize: "1.5rem",
  },
  {
    value: 3,
    label: "Heading 3",
    tag: "h3",
    description: "Sub-section heading",
    fontSize: "1.25rem",
  },
  {
    value: 4,
    label: "Heading 4",
    tag: "h4",
    description: "Minor heading",
    fontSize: "1.125rem",
  },
  {
    value: 5,
    label: "Heading 5",
    tag: "h5",
    description: "Small heading",
    fontSize: "1rem",
  },
  {
    value: 6,
    label: "Heading 6",
    tag: "h6",
    description: "Smallest heading",
    fontSize: "0.875rem",
  },
];

export default function HeadingConfiguration() {
  const { t } = useTranslation();
  const updateElement = useUpdateElement();
  const selectedElement = useSelectedElement();

  if (!selectedElement || selectedElement.type !== "Heading") {
    return null;
  }

  const settings: HeadingSettings =
    (selectedElement as HeadingElement).settings ?? { level: 2 };

  const currentLevel = settings.level ?? 2;
  const currentOption =
    HEADING_LEVEL_OPTIONS.find((opt) => opt.value === currentLevel) ??
    HEADING_LEVEL_OPTIONS[1];

  const handleLevelChange = (level: 1 | 2 | 3 | 4 | 5 | 6) => {
    updateElement(selectedElement.id, {
      settings: { ...settings, level },
    });
  };

  return (
    <ConfigPanel
      value="heading-settings"
      icon={<Heading className="h-3.5 w-3.5" />}
      title={t("editor.config.heading.title")}
      trailing={
        <span className="inline-flex items-center rounded-full bg-muted/60 px-1.5 py-0.5 text-[9px] font-mono text-muted-foreground uppercase">
          {currentOption.tag}
        </span>
      }
    >
      <div className="flex flex-col gap-3">
        <ConfigSection
          title={t("editor.config.heading.levelSection")}
          icon={<Type className="h-3 w-3" />}
        >
          <ConfigField
            label={t("editor.config.heading.levelLabel")}
            hint={t("editor.config.heading.levelHint")}
            vertical
          >
            <div className="grid grid-cols-6 gap-1 w-full">
              {HEADING_LEVEL_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => handleLevelChange(opt.value)}
                  className={cn(
                    "flex items-center justify-center rounded-md py-1.5 text-[11px] font-mono font-semibold transition-all duration-150",
                    "border border-border/50 hover:border-border",
                    currentLevel === opt.value
                      ? "bg-primary text-primary-foreground border-primary shadow-sm"
                      : "bg-background hover:bg-muted/50 text-muted-foreground hover:text-foreground",
                  )}
                  title={opt.description}
                >
                  H{opt.value}
                </button>
              ))}
            </div>
          </ConfigField>

          <SectionDivider />

          {/* Level info */}
          <div className="flex items-center gap-2 pl-0.5 animate-in fade-in-0 duration-150">
            <span
              className="font-bold text-foreground/70 leading-none"
              style={{ fontSize: currentOption.fontSize }}
            >
              Aa
            </span>
            <div className="flex flex-col gap-0.5">
              <span className="text-[10px] font-medium text-muted-foreground/70">
                {currentOption.label}
              </span>
              <span className="text-[10px] text-muted-foreground/50">
                {currentOption.description}
              </span>
            </div>
          </div>

          {/* SEO / a11y hint */}
          <div className="flex items-center gap-1.5 pl-0.5 pt-1 animate-in fade-in-0 duration-150">
            <Heading className="h-3 w-3 text-muted-foreground/40" />
            <span className="text-[10px] text-muted-foreground/50 leading-tight">
              {currentLevel === 1
                ? t("editor.config.heading.h1Hint")
                : t("editor.config.heading.rendersAs", { tag: currentOption.tag })}
            </span>
          </div>
        </ConfigSection>
      </div>
    </ConfigPanel>
  );
}
