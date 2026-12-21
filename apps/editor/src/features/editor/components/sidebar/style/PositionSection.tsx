import { Section } from "./SectionHeader";
import { StyleField } from "./PropInput";
import { StyleSelect } from "./controls";
import type { StyleProps } from "./useStyleProps";
import { useTranslation } from "@/features/i18n";

export function PositionSection({ sp }: { sp: StyleProps }) {
  const { t } = useTranslation();
  const position = String(
    sp.values.position ?? sp.inherited.position ?? "static",
  );
  const positions = [
    { value: "static", label: t("editor.style.position.static") },
    { value: "relative", label: t("editor.style.position.relative") },
    { value: "absolute", label: t("editor.style.position.absolute") },
    { value: "fixed", label: t("editor.style.position.fixed") },
    { value: "sticky", label: t("editor.style.position.sticky") },
  ];
  return (
    <Section title={t("editor.style.section.position")}>
      <div className="grid grid-cols-2 gap-1.5">
        <StyleSelect
          sp={sp}
          k="position"
          label={t("editor.style.position.type")}
          options={positions}
          placeholder={t("editor.style.position.static")}
        />
        <StyleField
          sp={sp}
          k="zIndex"
          prefix="Z"
          label="Stack order (z-index)"
          defaultUnit=""
        />
      </div>
      {position !== "static" && (
        <div className="grid grid-cols-2 gap-2">
          <StyleField sp={sp} k="top" prefix="T" label="Top offset" />
          <StyleField sp={sp} k="right" prefix="R" label="Right offset" />
          <StyleField sp={sp} k="bottom" prefix="B" label="Bottom offset" />
          <StyleField sp={sp} k="left" prefix="L" label="Left offset" />
        </div>
      )}
    </Section>
  );
}
