import { Component } from "lucide-react";
import {
  Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { useSharedSectionControls } from "@/features/editor/hooks/useSharedSectionControls";
import { ConfigField, ConfigPanel } from "./_shared";
import { useTranslation } from "@/features/i18n";

export default function SharedSectionConfiguration() {
  const { t } = useTranslation();
  const {
    isRootSection, canEdit, value, available, linkedId, isLoading, isError, setSharedSection,
  } = useSharedSectionControls();
  if (!isRootSection) {
    return <p className="text-xs text-muted-foreground">{t("cfg.sharedSection.onlyRoot")}</p>;
  }

  return (
    <ConfigPanel value="shared-section" title={t("cfg.sharedSection.title")} icon={<Component className="size-3.5" />}>
      <ConfigField label={t("cfg.sharedSection.useAs")} htmlFor="section-sharing" vertical>
        <Select value={value} onValueChange={setSharedSection} disabled={!canEdit}>
          <SelectTrigger id="section-sharing" className="w-full"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectGroup>
              <SelectItem value="local">{t("cfg.sharedSection.local")}</SelectItem>
              <SelectItem value="header">{t("cfg.sharedSection.header")}</SelectItem>
              <SelectItem value="footer">{t("cfg.sharedSection.footer")}</SelectItem>
            </SelectGroup>
            {(linkedId || available.length > 0) && (
              <SelectGroup>
                <SelectLabel>{t("cfg.sharedSection.linkGroup")}</SelectLabel>
                {linkedId && !available.some(({ id }) => id === linkedId) && (
                  <SelectItem value={value} disabled>
                    {isLoading ? t("cfg.sharedSection.loading") : t("cfg.sharedSection.unavailable")}
                  </SelectItem>
                )}
                {available.map((source) => (
                  <SelectItem key={source.id} value={source.value}>{source.label}</SelectItem>
                ))}
              </SelectGroup>
            )}
          </SelectContent>
        </Select>
      </ConfigField>
      {isError ? (
        <p className="mt-2 text-xs text-destructive" role="status">{t("cfg.sharedSection.error")}</p>
      ) : (
        <p className="mt-2 text-xs text-muted-foreground">
          {linkedId
            ? t("cfg.sharedSection.linkedHint")
            : t("cfg.sharedSection.defaultHint")}
        </p>
      )}
    </ConfigPanel>
  );
}
