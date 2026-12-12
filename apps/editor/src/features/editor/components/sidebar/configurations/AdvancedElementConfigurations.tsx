import React from "react";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useSelectedElement, useUpdateElement } from "@/features/editor";
import type {
  AccordionElement,
  AccordionItem,
  AlertElement,
  AlertVariant,
  AvatarElement,
  BadgeElement,
  BadgeVariant,
  BreadcrumbElement,
  BreadcrumbItem,
  ChartDataPoint,
  ChartElement,
  CollapsibleElement,
  CountdownElement,
  FileUploadElement,
  MarqueeElement,
  RatingElement,
  SkeletonElement,
  SliderElement,
  SwitchElement,
  TabItem,
  TabsElement,
} from "@webbuilder/site-runtime/types/elements";
import {
  ConfigField,
  ConfigPanel,
  ConfigSection,
  looseSettingUpdater,
  SectionDivider,
} from "./_shared";
import {
  AlertCircle,
  BadgeCheck,
  ChevronRight,
  ChevronsUpDown,
  Clock,
  FolderKanban,
  GalleryHorizontalEnd,
  ListCollapse,
  Loader,
  PieChart,
  Plus,
  SlidersHorizontal,
  Star,
  ToggleLeft,
  Trash2,
  Upload,
  UserCircle2,
} from "lucide-react";

function asNumber(raw: string): number | undefined {
  const n = Number(raw);
  return Number.isNaN(n) ? undefined : n;
}

export default function AdvancedElementConfigurations(): React.JSX.Element | null {
  const selected = useSelectedElement();
  const updateElement = useUpdateElement();

  if (!selected) return null;

  switch (selected.type) {
    case "Tabs": {
      const el = selected as TabsElement;
      const settings = el.settings ?? {};
      const update = looseSettingUpdater(updateElement, el.id, settings);
      const items: TabItem[] = settings.items ?? [
        { id: "overview", label: "Overview", content: "Overview content." },
        { id: "specs", label: "Specifications", content: "Details." },
      ];

      const updateItem = (idx: number, patch: Partial<TabItem>): void => {
        const next = items.map((it, i) => (i === idx ? { ...it, ...patch } : it));
        update("items", next);
      };

      const addItem = (): void => {
        const id = `tab-${Date.now().toString(36)}`;
        update("items", [...items, { id, label: `Tab ${items.length + 1}`, content: "Tab content." }]);
      };

      const removeItem = (idx: number): void => {
        if (items.length <= 1) return;
        update("items", items.filter((_, i) => i !== idx));
      };

      return (
        <ConfigPanel value="tabs-settings" icon={<FolderKanban className="h-3.5 w-3.5" />} title="Tabs Settings">
          <div className="flex flex-col gap-3">
            <ConfigSection title="Appearance">
              <ConfigField label="Variant">
                <Select value={settings.variant ?? "underline"} onValueChange={(v) => update("variant", v)}>
                  <SelectTrigger className="h-7 text-xs w-28"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="underline">Underline</SelectItem>
                    <SelectItem value="pills">Pills</SelectItem>
                    <SelectItem value="enclosed">Enclosed</SelectItem>
                  </SelectContent>
                </Select>
              </ConfigField>
              <ConfigField label="Orientation">
                <Select value={settings.orientation ?? "horizontal"} onValueChange={(v) => update("orientation", v)}>
                  <SelectTrigger className="h-7 text-xs w-28"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="horizontal">Horizontal</SelectItem>
                    <SelectItem value="vertical">Vertical</SelectItem>
                  </SelectContent>
                </Select>
              </ConfigField>
            </ConfigSection>
            <SectionDivider />
            <ConfigSection title="Tab Items">
              <div className="flex flex-col gap-2">
                {items.map((item, idx) => (
                  <div key={item.id} className="rounded-md border border-border/60 p-2 flex flex-col gap-1.5">
                    <div className="flex items-center gap-1.5">
                      <Input
                        value={item.label}
                        onChange={(e) => updateItem(idx, { label: e.target.value })}
                        placeholder="Tab label"
                        className="h-7 text-xs flex-1"
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7 shrink-0"
                        disabled={items.length <= 1}
                        onClick={() => removeItem(idx)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                    <Input
                      value={item.content ?? ""}
                      onChange={(e) => updateItem(idx, { content: e.target.value })}
                      placeholder="Default panel text"
                      className="h-7 text-xs"
                    />
                  </div>
                ))}
                <Button type="button" variant="outline" size="sm" className="h-7 text-xs gap-1" onClick={addItem}>
                  <Plus className="h-3 w-3" /> Add Tab
                </Button>
              </div>
            </ConfigSection>
          </div>
        </ConfigPanel>
      );
    }

    case "Accordion": {
      const el = selected as AccordionElement;
      const settings = el.settings ?? {};
      const update = looseSettingUpdater(updateElement, el.id, settings);
      const items: AccordionItem[] = settings.items ?? [
        { id: "acc-1", title: "Question 1", content: "Answer 1." },
      ];

      const updateItem = (idx: number, patch: Partial<AccordionItem>): void => {
        update("items", items.map((it, i) => (i === idx ? { ...it, ...patch } : it)));
      };

      return (
        <ConfigPanel value="accordion-settings" icon={<ListCollapse className="h-3.5 w-3.5" />} title="Accordion Settings">
          <div className="flex flex-col gap-3">
            <ConfigSection title="Behavior">
              <ConfigField label="Style">
                <Select value={settings.variant ?? "bordered"} onValueChange={(v) => update("variant", v)}>
                  <SelectTrigger className="h-7 text-xs w-28"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="bordered">Bordered</SelectItem>
                    <SelectItem value="separated">Separated</SelectItem>
                    <SelectItem value="flush">Flush</SelectItem>
                  </SelectContent>
                </Select>
              </ConfigField>
              <ConfigField label="Allow Multiple">
                <Switch
                  checked={Boolean(settings.allowMultiple)}
                  onCheckedChange={(v) => update("allowMultiple", Boolean(v))}
                  className="scale-75 origin-right"
                />
              </ConfigField>
            </ConfigSection>
            <SectionDivider />
            <ConfigSection title="Items">
              <div className="flex flex-col gap-2">
                {items.map((item, idx) => (
                  <div key={item.id} className="rounded-md border border-border/60 p-2 flex flex-col gap-1.5">
                    <div className="flex items-center gap-1.5">
                      <Input
                        value={item.title}
                        onChange={(e) => updateItem(idx, { title: e.target.value })}
                        placeholder="Heading"
                        className="h-7 text-xs flex-1"
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7 shrink-0"
                        disabled={items.length <= 1}
                        onClick={() => update("items", items.filter((_, i) => i !== idx))}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                    <Input
                      value={item.content}
                      onChange={(e) => updateItem(idx, { content: e.target.value })}
                      placeholder="Content"
                      className="h-7 text-xs"
                    />
                  </div>
                ))}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 text-xs gap-1"
                  onClick={() =>
                    update("items", [
                      ...items,
                      { id: `acc-${Date.now().toString(36)}`, title: "New Question", content: "Answer details." },
                    ])
                  }
                >
                  <Plus className="h-3 w-3" /> Add Item
                </Button>
              </div>
            </ConfigSection>
          </div>
        </ConfigPanel>
      );
    }

    case "Collapsible": {
      const el = selected as CollapsibleElement;
      const settings = el.settings ?? {};
      const update = looseSettingUpdater(updateElement, el.id, settings);
      return (
        <ConfigPanel value="collapsible-settings" icon={<ChevronsUpDown className="h-3.5 w-3.5" />} title="Collapsible Settings">
          <ConfigSection title="Trigger">
            <ConfigField label="Title">
              <Input
                value={settings.title ?? ""}
                onChange={(e) => update("title", e.target.value)}
                placeholder="Show details"
                className="h-7 text-xs w-36"
              />
            </ConfigField>
            <ConfigField label="Default Open">
              <Switch
                checked={settings.defaultOpen !== false}
                onCheckedChange={(v) => update("defaultOpen", Boolean(v))}
                className="scale-75 origin-right"
              />
            </ConfigField>
            <ConfigField label="Disabled">
              <Switch
                checked={Boolean(settings.disabled)}
                onCheckedChange={(v) => update("disabled", Boolean(v))}
                className="scale-75 origin-right"
              />
            </ConfigField>
          </ConfigSection>
        </ConfigPanel>
      );
    }

    case "Badge": {
      const el = selected as BadgeElement;
      const settings = el.settings ?? {};
      const update = looseSettingUpdater(updateElement, el.id, settings);
      return (
        <ConfigPanel value="badge-settings" icon={<BadgeCheck className="h-3.5 w-3.5" />} title="Badge Settings">
          <ConfigSection title="Appearance">
            <ConfigField label="Variant">
              <Select value={settings.variant ?? "default"} onValueChange={(v) => update("variant", v as BadgeVariant)}>
                <SelectTrigger className="h-7 text-xs w-28"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="default">Default</SelectItem>
                  <SelectItem value="secondary">Secondary</SelectItem>
                  <SelectItem value="outline">Outline</SelectItem>
                  <SelectItem value="success">Success</SelectItem>
                  <SelectItem value="warning">Warning</SelectItem>
                  <SelectItem value="destructive">Destructive</SelectItem>
                </SelectContent>
              </Select>
            </ConfigField>
            <ConfigField label="Size">
              <Select value={settings.size ?? "md"} onValueChange={(v) => update("size", v)}>
                <SelectTrigger className="h-7 text-xs w-28"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="sm">Small</SelectItem>
                  <SelectItem value="md">Medium</SelectItem>
                  <SelectItem value="lg">Large</SelectItem>
                </SelectContent>
              </Select>
            </ConfigField>
            <ConfigField label="Status Dot">
              <Switch
                checked={Boolean(settings.dot)}
                onCheckedChange={(v) => update("dot", Boolean(v))}
                className="scale-75 origin-right"
              />
            </ConfigField>
          </ConfigSection>
        </ConfigPanel>
      );
    }

    case "Avatar": {
      const el = selected as AvatarElement;
      const settings = el.settings ?? {};
      const update = looseSettingUpdater(updateElement, el.id, settings);
      return (
        <ConfigPanel value="avatar-settings" icon={<UserCircle2 className="h-3.5 w-3.5" />} title="Avatar Settings">
          <ConfigSection title="Profile">
            <ConfigField label="Image URL">
              <Input
                value={el.src ?? ""}
                onChange={(e) => updateElement(el.id, { src: e.target.value || undefined })}
                placeholder="https://..."
                className="h-7 text-xs w-36"
              />
            </ConfigField>
            <ConfigField label="Initials">
              <Input
                value={settings.initials ?? "JD"}
                onChange={(e) => update("initials", e.target.value)}
                maxLength={3}
                className="h-7 text-xs w-20"
              />
            </ConfigField>
            <ConfigField label="Size">
              <Select value={settings.size ?? "md"} onValueChange={(v) => update("size", v)}>
                <SelectTrigger className="h-7 text-xs w-24"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="xs">XS</SelectItem>
                  <SelectItem value="sm">SM</SelectItem>
                  <SelectItem value="md">MD</SelectItem>
                  <SelectItem value="lg">LG</SelectItem>
                  <SelectItem value="xl">XL</SelectItem>
                </SelectContent>
              </Select>
            </ConfigField>
            <ConfigField label="Shape">
              <Select value={settings.shape ?? "circle"} onValueChange={(v) => update("shape", v)}>
                <SelectTrigger className="h-7 text-xs w-24"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="circle">Circle</SelectItem>
                  <SelectItem value="rounded">Rounded</SelectItem>
                  <SelectItem value="square">Square</SelectItem>
                </SelectContent>
              </Select>
            </ConfigField>
            <ConfigField label="Status">
              <Select value={settings.status ?? "none"} onValueChange={(v) => update("status", v)}>
                <SelectTrigger className="h-7 text-xs w-24"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">None</SelectItem>
                  <SelectItem value="online">Online</SelectItem>
                  <SelectItem value="away">Away</SelectItem>
                  <SelectItem value="busy">Busy</SelectItem>
                  <SelectItem value="offline">Offline</SelectItem>
                </SelectContent>
              </Select>
            </ConfigField>
          </ConfigSection>
        </ConfigPanel>
      );
    }

    case "Alert": {
      const el = selected as AlertElement;
      const settings = el.settings ?? {};
      const update = looseSettingUpdater(updateElement, el.id, settings);
      return (
        <ConfigPanel value="alert-settings" icon={<AlertCircle className="h-3.5 w-3.5" />} title="Alert Settings">
          <ConfigSection title="Callout">
            <ConfigField label="Variant">
              <Select value={settings.variant ?? "info"} onValueChange={(v) => update("variant", v as AlertVariant)}>
                <SelectTrigger className="h-7 text-xs w-28"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="info">Info</SelectItem>
                  <SelectItem value="success">Success</SelectItem>
                  <SelectItem value="warning">Warning</SelectItem>
                  <SelectItem value="destructive">Destructive</SelectItem>
                </SelectContent>
              </Select>
            </ConfigField>
            <ConfigField label="Title">
              <Input
                value={settings.title ?? ""}
                onChange={(e) => update("title", e.target.value)}
                className="h-7 text-xs w-36"
              />
            </ConfigField>
            <ConfigField label="Show Icon">
              <Switch
                checked={settings.showIcon !== false}
                onCheckedChange={(v) => update("showIcon", Boolean(v))}
                className="scale-75 origin-right"
              />
            </ConfigField>
            <ConfigField label="Dismissible">
              <Switch
                checked={Boolean(settings.dismissible)}
                onCheckedChange={(v) => update("dismissible", Boolean(v))}
                className="scale-75 origin-right"
              />
            </ConfigField>
          </ConfigSection>
        </ConfigPanel>
      );
    }

    case "Breadcrumb": {
      const el = selected as BreadcrumbElement;
      const settings = el.settings ?? {};
      const update = looseSettingUpdater(updateElement, el.id, settings);
      const items: BreadcrumbItem[] = settings.items ?? [
        { id: "c1", label: "Home", href: "/" },
        { id: "c2", label: "Current" },
      ];

      return (
        <ConfigPanel value="breadcrumb-settings" icon={<ChevronRight className="h-3.5 w-3.5" />} title="Breadcrumb Settings">
          <div className="flex flex-col gap-3">
            <ConfigSection title="Style">
              <ConfigField label="Separator">
                <Select value={settings.separator ?? "/"} onValueChange={(v) => update("separator", v)}>
                  <SelectTrigger className="h-7 text-xs w-20"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="/">/</SelectItem>
                    <SelectItem value=">">&gt;</SelectItem>
                    <SelectItem value="›">›</SelectItem>
                    <SelectItem value="•">•</SelectItem>
                  </SelectContent>
                </Select>
              </ConfigField>
            </ConfigSection>
            <SectionDivider />
            <ConfigSection title="Path Items">
              <div className="flex flex-col gap-2">
                {items.map((item, idx) => (
                  <div key={item.id} className="flex items-center gap-1">
                    <Input
                      value={item.label}
                      onChange={(e) =>
                        update("items", items.map((it, i) => (i === idx ? { ...it, label: e.target.value } : it)))
                      }
                      placeholder="Label"
                      className="h-7 text-xs flex-1"
                    />
                    <Input
                      value={item.href ?? ""}
                      onChange={(e) =>
                        update("items", items.map((it, i) => (i === idx ? { ...it, href: e.target.value || undefined } : it)))
                      }
                      placeholder="/path"
                      className="h-7 text-xs w-20"
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7 shrink-0"
                      disabled={items.length <= 1}
                      onClick={() => update("items", items.filter((_, i) => i !== idx))}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                ))}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 text-xs gap-1"
                  onClick={() =>
                    update("items", [...items, { id: `c-${Date.now().toString(36)}`, label: "Page", href: "/" }])
                  }
                >
                  <Plus className="h-3 w-3" /> Add Crumb
                </Button>
              </div>
            </ConfigSection>
          </div>
        </ConfigPanel>
      );
    }

    case "Skeleton": {
      const el = selected as SkeletonElement;
      const settings = el.settings ?? {};
      const update = looseSettingUpdater(updateElement, el.id, settings);
      return (
        <ConfigPanel value="skeleton-settings" icon={<Loader className="h-3.5 w-3.5" />} title="Skeleton Settings">
          <ConfigSection title="Placeholder">
            <ConfigField label="Variant">
              <Select value={settings.variant ?? "rect"} onValueChange={(v) => update("variant", v)}>
                <SelectTrigger className="h-7 text-xs w-24"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="rect">Rectangle</SelectItem>
                  <SelectItem value="text">Text Lines</SelectItem>
                  <SelectItem value="circle">Circle</SelectItem>
                  <SelectItem value="card">Card</SelectItem>
                </SelectContent>
              </Select>
            </ConfigField>
            {settings.variant === "text" && (
              <ConfigField label="Lines">
                <Input
                  type="number"
                  min={1}
                  max={10}
                  value={settings.lines ?? 3}
                  onChange={(e) => update("lines", asNumber(e.target.value))}
                  className="h-7 text-xs w-20"
                />
              </ConfigField>
            )}
            <ConfigField label="Animated">
              <Switch
                checked={settings.animated !== false}
                onCheckedChange={(v) => update("animated", Boolean(v))}
                className="scale-75 origin-right"
              />
            </ConfigField>
          </ConfigSection>
        </ConfigPanel>
      );
    }

    case "Switch": {
      const el = selected as SwitchElement;
      const settings = el.settings ?? {};
      const update = looseSettingUpdater(updateElement, el.id, settings);
      return (
        <ConfigPanel value="switch-settings" icon={<ToggleLeft className="h-3.5 w-3.5" />} title="Switch Settings">
          <ConfigSection title="Control">
            <ConfigField label="Label">
              <Input value={settings.label ?? ""} onChange={(e) => update("label", e.target.value)} className="h-7 text-xs w-36" />
            </ConfigField>
            <ConfigField label="Field Name">
              <Input value={settings.name ?? ""} onChange={(e) => update("name", e.target.value)} className="h-7 text-xs w-32" />
            </ConfigField>
            <ConfigField label="Size">
              <Select value={settings.size ?? "md"} onValueChange={(v) => update("size", v)}>
                <SelectTrigger className="h-7 text-xs w-24"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="sm">Small</SelectItem>
                  <SelectItem value="md">Medium</SelectItem>
                  <SelectItem value="lg">Large</SelectItem>
                </SelectContent>
              </Select>
            </ConfigField>
            <ConfigField label="Default On">
              <Switch
                checked={Boolean(settings.defaultChecked)}
                onCheckedChange={(v) => update("defaultChecked", Boolean(v))}
                className="scale-75 origin-right"
              />
            </ConfigField>
            <ConfigField label="Disabled">
              <Switch
                checked={Boolean(settings.disabled)}
                onCheckedChange={(v) => update("disabled", Boolean(v))}
                className="scale-75 origin-right"
              />
            </ConfigField>
          </ConfigSection>
        </ConfigPanel>
      );
    }

    case "Slider": {
      const el = selected as SliderElement;
      const settings = el.settings ?? {};
      const update = looseSettingUpdater(updateElement, el.id, settings);
      return (
        <ConfigPanel value="slider-settings" icon={<SlidersHorizontal className="h-3.5 w-3.5" />} title="Slider Settings">
          <ConfigSection title="Range">
            <ConfigField label="Label">
              <Input value={settings.label ?? ""} onChange={(e) => update("label", e.target.value)} className="h-7 text-xs w-36" />
            </ConfigField>
            <ConfigField label="Min">
              <Input type="number" value={settings.min ?? 0} onChange={(e) => update("min", asNumber(e.target.value))} className="h-7 text-xs w-20" />
            </ConfigField>
            <ConfigField label="Max">
              <Input type="number" value={settings.max ?? 100} onChange={(e) => update("max", asNumber(e.target.value))} className="h-7 text-xs w-20" />
            </ConfigField>
            <ConfigField label="Step">
              <Input type="number" value={settings.step ?? 1} onChange={(e) => update("step", asNumber(e.target.value))} className="h-7 text-xs w-20" />
            </ConfigField>
            <ConfigField label="Default">
              <Input type="number" value={settings.defaultValue ?? 50} onChange={(e) => update("defaultValue", asNumber(e.target.value))} className="h-7 text-xs w-20" />
            </ConfigField>
            <ConfigField label="Unit">
              <Input value={settings.unit ?? ""} onChange={(e) => update("unit", e.target.value)} placeholder="%, px, $" className="h-7 text-xs w-20" />
            </ConfigField>
            <ConfigField label="Show Value">
              <Switch
                checked={settings.showValue !== false}
                onCheckedChange={(v) => update("showValue", Boolean(v))}
                className="scale-75 origin-right"
              />
            </ConfigField>
          </ConfigSection>
        </ConfigPanel>
      );
    }

    case "Rating": {
      const el = selected as RatingElement;
      const settings = el.settings ?? {};
      const update = looseSettingUpdater(updateElement, el.id, settings);
      return (
        <ConfigPanel value="rating-settings" icon={<Star className="h-3.5 w-3.5" />} title="Rating Settings">
          <ConfigSection title="Stars">
            <ConfigField label="Value">
              <Input type="number" min={0} max={settings.max ?? 5} value={settings.value ?? 4} onChange={(e) => update("value", asNumber(e.target.value))} className="h-7 text-xs w-20" />
            </ConfigField>
            <ConfigField label="Max Stars">
              <Input type="number" min={1} max={10} value={settings.max ?? 5} onChange={(e) => update("max", asNumber(e.target.value))} className="h-7 text-xs w-20" />
            </ConfigField>
            <ConfigField label="Size">
              <Select value={settings.size ?? "md"} onValueChange={(v) => update("size", v)}>
                <SelectTrigger className="h-7 text-xs w-24"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="sm">Small</SelectItem>
                  <SelectItem value="md">Medium</SelectItem>
                  <SelectItem value="lg">Large</SelectItem>
                </SelectContent>
              </Select>
            </ConfigField>
            <ConfigField label="Read Only">
              <Switch checked={Boolean(settings.readonly)} onCheckedChange={(v) => update("readonly", Boolean(v))} className="scale-75 origin-right" />
            </ConfigField>
            <ConfigField label="Show Numeric">
              <Switch checked={Boolean(settings.showValue)} onCheckedChange={(v) => update("showValue", Boolean(v))} className="scale-75 origin-right" />
            </ConfigField>
          </ConfigSection>
        </ConfigPanel>
      );
    }

    case "FileUpload": {
      const el = selected as FileUploadElement;
      const settings = el.settings ?? {};
      const update = looseSettingUpdater(updateElement, el.id, settings);
      return (
        <ConfigPanel value="fileupload-settings" icon={<Upload className="h-3.5 w-3.5" />} title="File Upload Settings">
          <ConfigSection title="Dropzone">
            <ConfigField label="Label">
              <Input value={settings.label ?? ""} onChange={(e) => update("label", e.target.value)} className="h-7 text-xs w-36" />
            </ConfigField>
            <ConfigField label="Description">
              <Input value={settings.description ?? ""} onChange={(e) => update("description", e.target.value)} className="h-7 text-xs w-36" />
            </ConfigField>
            <ConfigField label="Accept">
              <Input value={settings.accept ?? ""} onChange={(e) => update("accept", e.target.value)} placeholder="image/*,.pdf" className="h-7 text-xs w-32" />
            </ConfigField>
            <ConfigField label="Multiple">
              <Switch checked={Boolean(settings.multiple)} onCheckedChange={(v) => update("multiple", Boolean(v))} className="scale-75 origin-right" />
            </ConfigField>
          </ConfigSection>
        </ConfigPanel>
      );
    }

    case "Chart": {
      const el = selected as ChartElement;
      const settings = el.settings ?? {};
      const update = looseSettingUpdater(updateElement, el.id, settings);
      const data: ChartDataPoint[] = settings.data ?? [
        { label: "Jan", value: 42 },
        { label: "Feb", value: 58 },
        { label: "Mar", value: 74 },
      ];

      return (
        <ConfigPanel value="chart-settings" icon={<PieChart className="h-3.5 w-3.5" />} title="Chart Settings">
          <div className="flex flex-col gap-3">
            <ConfigSection title="Visualization">
              <ConfigField label="Chart Type">
                <Select value={settings.chartType ?? "bar"} onValueChange={(v) => update("chartType", v)}>
                  <SelectTrigger className="h-7 text-xs w-28"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="bar">Bar</SelectItem>
                    <SelectItem value="line">Line</SelectItem>
                    <SelectItem value="area">Area</SelectItem>
                    <SelectItem value="donut">Donut</SelectItem>
                  </SelectContent>
                </Select>
              </ConfigField>
              <ConfigField label="Title">
                <Input value={settings.title ?? ""} onChange={(e) => update("title", e.target.value)} className="h-7 text-xs w-36" />
              </ConfigField>
              <ConfigField label="Height (px)">
                <Input type="number" min={120} max={600} value={settings.height ?? 220} onChange={(e) => update("height", asNumber(e.target.value))} className="h-7 text-xs w-20" />
              </ConfigField>
              <ConfigField label="Show Values">
                <Switch checked={settings.showValues !== false} onCheckedChange={(v) => update("showValues", Boolean(v))} className="scale-75 origin-right" />
              </ConfigField>
              <ConfigField label="Show Grid">
                <Switch checked={settings.showGrid !== false} onCheckedChange={(v) => update("showGrid", Boolean(v))} className="scale-75 origin-right" />
              </ConfigField>
              <ConfigField label="Show Legend">
                <Switch checked={Boolean(settings.showLegend)} onCheckedChange={(v) => update("showLegend", Boolean(v))} className="scale-75 origin-right" />
              </ConfigField>
            </ConfigSection>
            <SectionDivider />
            <ConfigSection title="Data Points">
              <div className="flex flex-col gap-1.5">
                {data.map((pt, idx) => (
                  <div key={`${pt.label}-${idx}`} className="flex items-center gap-1.5">
                    <Input
                      value={pt.label}
                      onChange={(e) =>
                        update("data", data.map((d, i) => (i === idx ? { ...d, label: e.target.value } : d)))
                      }
                      placeholder="Label"
                      className="h-7 text-xs flex-1"
                    />
                    <Input
                      type="number"
                      value={pt.value}
                      onChange={(e) =>
                        update("data", data.map((d, i) => (i === idx ? { ...d, value: Number(e.target.value) || 0 } : d)))
                      }
                      className="h-7 text-xs w-20"
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7 shrink-0"
                      disabled={data.length <= 1}
                      onClick={() => update("data", data.filter((_, i) => i !== idx))}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                ))}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 text-xs gap-1"
                  onClick={() => update("data", [...data, { label: `P${data.length + 1}`, value: 50 }])}
                >
                  <Plus className="h-3 w-3" /> Add Point
                </Button>
              </div>
            </ConfigSection>
          </div>
        </ConfigPanel>
      );
    }

    case "Marquee": {
      const el = selected as MarqueeElement;
      const settings = el.settings ?? {};
      const update = looseSettingUpdater(updateElement, el.id, settings);
      return (
        <ConfigPanel value="marquee-settings" icon={<GalleryHorizontalEnd className="h-3.5 w-3.5" />} title="Marquee Settings">
          <ConfigSection title="Motion">
            <ConfigField label="Speed (sec)">
              <Input type="number" min={4} max={120} value={settings.speed ?? 25} onChange={(e) => update("speed", asNumber(e.target.value))} className="h-7 text-xs w-20" />
            </ConfigField>
            <ConfigField label="Direction">
              <Select value={settings.direction ?? "left"} onValueChange={(v) => update("direction", v)}>
                <SelectTrigger className="h-7 text-xs w-24"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="left">Left</SelectItem>
                  <SelectItem value="right">Right</SelectItem>
                </SelectContent>
              </Select>
            </ConfigField>
            <ConfigField label="Gap (px)">
              <Input type="number" min={0} max={96} value={settings.gap ?? 24} onChange={(e) => update("gap", asNumber(e.target.value))} className="h-7 text-xs w-20" />
            </ConfigField>
            <ConfigField label="Pause on Hover">
              <Switch checked={settings.pauseOnHover !== false} onCheckedChange={(v) => update("pauseOnHover", Boolean(v))} className="scale-75 origin-right" />
            </ConfigField>
          </ConfigSection>
        </ConfigPanel>
      );
    }

    case "Countdown": {
      const el = selected as CountdownElement;
      const settings = el.settings ?? {};
      const update = looseSettingUpdater(updateElement, el.id, settings);
      return (
        <ConfigPanel value="countdown-settings" icon={<Clock className="h-3.5 w-3.5" />} title="Countdown Settings">
          <ConfigSection title="Timer">
            <ConfigField label="Label">
              <Input value={settings.label ?? ""} onChange={(e) => update("label", e.target.value)} className="h-7 text-xs w-36" />
            </ConfigField>
            <ConfigField label="Target (ISO)">
              <Input
                value={settings.targetDate ?? ""}
                onChange={(e) => update("targetDate", e.target.value)}
                placeholder="2027-01-01T00:00:00Z"
                className="h-7 text-xs w-36"
              />
            </ConfigField>
            <ConfigField label="Variant">
              <Select value={settings.variant ?? "boxes"} onValueChange={(v) => update("variant", v)}>
                <SelectTrigger className="h-7 text-xs w-24"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="boxes">Boxes</SelectItem>
                  <SelectItem value="inline">Inline</SelectItem>
                  <SelectItem value="minimal">Minimal</SelectItem>
                </SelectContent>
              </Select>
            </ConfigField>
            <ConfigField label="Show Days">
              <Switch checked={settings.showDays !== false} onCheckedChange={(v) => update("showDays", Boolean(v))} className="scale-75 origin-right" />
            </ConfigField>
            <ConfigField label="Show Seconds">
              <Switch checked={settings.showSeconds !== false} onCheckedChange={(v) => update("showSeconds", Boolean(v))} className="scale-75 origin-right" />
            </ConfigField>
            <ConfigField label="Done Text">
              <Input value={settings.completedText ?? ""} onChange={(e) => update("completedText", e.target.value)} className="h-7 text-xs w-36" />
            </ConfigField>
          </ConfigSection>
        </ConfigPanel>
      );
    }

    default:
      return null;
  }
}
