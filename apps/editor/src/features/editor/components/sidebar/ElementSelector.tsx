import { useMemo } from "react";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command";
import elementHolders from "@/features/editor/constants/elements";
import { ELEMENT_CATEGORIES } from "@/features/editor/constants/elementCategories";
import ComponentHolder from "./ComponentHolder";
import { useTranslation } from "@/features/i18n";

interface CategorizedElements {
  id: string;
  label: string;
  elements: typeof elementHolders;
}

const CATEGORY_LABEL_KEYS: Readonly<Record<string, string>> = {
  structure: "editor.elements.cat.structure",
  overlays: "editor.elements.cat.overlays",
  interactive: "editor.elements.cat.interactive",
  ui: "editor.elements.cat.ui",
  typography: "editor.elements.cat.typography",
  media: "editor.elements.cat.media",
  forms: "editor.elements.cat.forms",
  data: "editor.elements.cat.data",
};

export function ElementSelector() {
  const { t } = useTranslation();
  const elementMap = useMemo(() => {
    return new Map<string, (typeof elementHolders)[number]>(
      elementHolders.map((el) => [el.type, el]),
    );
  }, []);

  const categorizedGroups = useMemo<CategorizedElements[]>(() => {
    return ELEMENT_CATEGORIES.map((cat) => {
      const items = cat.elements
        .map((type) => elementMap.get(type))
        .filter((item): item is (typeof elementHolders)[number] => Boolean(item));
      const labelKey = CATEGORY_LABEL_KEYS[cat.id];
      return {
        id: cat.id,
        label: labelKey ? t(labelKey) : cat.label,
        elements: items,
      };
    }).filter((group) => group.elements.length > 0);
  }, [elementMap, t]);

  return (
    <Command className="flex h-full w-full flex-col border-none bg-transparent shadow-none [&_[data-slot=command-input-wrapper]]:border-none [&_[data-slot=command-input-wrapper]]:bg-muted/40 [&_[data-slot=command-input-wrapper]]:mx-2.5 [&_[data-slot=command-input-wrapper]]:mt-2.5 [&_[data-slot=command-input-wrapper]]:h-8 [&_[data-slot=command-input-wrapper]]:rounded-lg [&_[data-slot=command-input-wrapper]]:transition-colors [&_[data-slot=command-input-wrapper]]:focus-within:bg-muted/60">
      <div className="shrink-0 pb-2">
        <CommandInput placeholder={t("editor.elements.searchPlaceholder")} className="h-8 text-xs" />
      </div>

      <CommandList className="min-h-0 flex-1 px-2.5 pb-4 scrollbar-none max-h-none overflow-y-auto">
        <CommandEmpty className="py-12 text-center text-xs text-muted-foreground">
          {t("editor.elements.noMatches")}
        </CommandEmpty>

        {categorizedGroups.map((group, groupIdx) => (
          <div key={group.id} className="mb-3">
            <div className="flex items-center justify-between px-1 py-1.5">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                {group.label}
              </span>
              <span className="text-[10px] text-muted-foreground/60 tabular-nums">
                {group.elements.length}
              </span>
            </div>
            <CommandGroup
              heading={group.label}
              className="p-0 [&_[cmdk-group-heading]]:sr-only"
            >
              <div className="grid grid-cols-2 gap-1.5">
                {group.elements.map((element) => (
                  <CommandItem
                    key={element.type}
                    value={`${element.label} ${element.type} ${group.label}`}
                    className="p-0 rounded-lg transition-all border-none bg-transparent hover:bg-transparent data-[selected=true]:bg-transparent cursor-pointer"
                  >
                    <ComponentHolder
                      icon={element.icon}
                      type={element.type}
                      label={element.label}
                      variant="card"
                    />
                  </CommandItem>
                ))}
              </div>
            </CommandGroup>
            {groupIdx < categorizedGroups.length - 1 && (
              <CommandSeparator className="my-2 opacity-40" />
            )}
          </div>
        ))}
      </CommandList>
    </Command>
  );
}
