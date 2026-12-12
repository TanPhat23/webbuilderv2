import type { AuthVisibility } from "@webbuilder/site-runtime/lib/site-auth";
import type { ComponentSetting } from "@webbuilder/site-runtime/projects/components";
import type {
  AccordionSettings,
  AlertSettings,
  AudioSettings,
  AvatarSettings,
  BadgeSettings,
  BlockquoteSettings,
  BreadcrumbSettings,
  ButtonSettings,
  CarouselSettings,
  ChartSettings,
  CheckboxSettings,
  CMSContentSettings,
  CodeSettings,
  CollapsibleSettings,
  CountdownSettings,
  DialogSettings,
  DrawerSettings,
  FileUploadSettings,
  PopoverSettings,
  ElementEvents,
  FormSettings,
  HeadingSettings,
  IconSettings,
  IFrameSettings,
  ImageSettings,
  InputSettings,
  LabelSettings,
  MarqueeSettings,
  ProgressSettings,
  RadioSettings,
  RatingSettings,
  ResponsiveStyles,
  SelectSettings,
  SkeletonSettings,
  SliderSettings,
  SwitchSettings,
  TableSettings,
  TabsSettings,
  TextareaSettings,
  VideoSettings,
} from "@webbuilder/site-runtime/types/elements";
import type { EditorElement, ElementType } from "@webbuilder/site-runtime/types/global.type";

export type LooseRecord = Record<string, unknown>;

export type SettingsEnvelope<S extends object> =
  | (S & {
      component?: ComponentSetting;
      authVisibility?: AuthVisibility;
    })
  | null;

export interface BuiltElementFields {
  readonly id: string;
  readonly pageId: string;
  readonly parentId: string | undefined;
  readonly content: string;
  readonly name: string | undefined;
  readonly styles: ResponsiveStyles;
  readonly tailwindStyles: string | undefined;
  readonly hasTailwindKey: boolean;
  readonly href: string | undefined;
  readonly hasHrefKey: boolean;
  readonly src: string | undefined;
  readonly hasSrcKey: boolean;
  readonly order: number | undefined;
  readonly orderKey: string | undefined;
  readonly events: ElementEvents | undefined;
  readonly settings: LooseRecord | null;
  readonly elements: EditorElement[] | undefined;
}

/** Type guard for non-null plain object records. */
export function isPlainRecord(value: unknown): value is LooseRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Merges a typed settings seed with an optional raw settings record. */
export function wrapSettings<S extends object>(
  seed: S,
  raw: LooseRecord | null,
): SettingsEnvelope<S> {
  if (raw === null) return null;
  const target: S & { component?: ComponentSetting; authVisibility?: AuthVisibility } = {
    ...seed,
  };
  return Object.assign(target, raw);
}

/** Instantiates a strongly typed `EditorElement` union variant from normalized builder fields. */
export function instantiateElement(type: ElementType, f: BuiltElementFields): EditorElement {
  const common = {
    id: f.id,
    pageId: f.pageId,
    parentId: f.parentId,
    content: f.content,
    styles: f.styles,
    ...(f.name !== undefined ? { name: f.name } : {}),
    ...(f.hasTailwindKey ? { tailwindStyles: f.tailwindStyles } : {}),
    ...(f.hasHrefKey ? { href: f.href } : {}),
    ...(f.hasSrcKey ? { src: f.src } : {}),
    ...(f.order !== undefined ? { order: f.order } : {}),
    ...(f.orderKey !== undefined ? { orderKey: f.orderKey } : {}),
    ...(f.events !== undefined ? { events: f.events } : {}),
  };
  const children = f.elements ?? [];

  switch (type) {
    case "Text":
      return { ...common, type: "Text", settings: wrapSettings({}, f.settings) };
    case "Span":
      return { ...common, type: "Span", settings: wrapSettings({}, f.settings) };
    case "Heading": {
      const rawLvl = f.settings?.level;
      const level: HeadingSettings["level"] =
        rawLvl === 1 ||
        rawLvl === 2 ||
        rawLvl === 3 ||
        rawLvl === 4 ||
        rawLvl === 5 ||
        rawLvl === 6
          ? rawLvl
          : 2;
      const seed: HeadingSettings & {
        component?: ComponentSetting;
        authVisibility?: AuthVisibility;
      } = { level };
      return {
        ...common,
        type: "Heading",
        settings: Object.assign(seed, f.settings ?? {}, { level }),
      };
    }
    case "Label":
      return { ...common, type: "Label", settings: wrapSettings<LabelSettings>({}, f.settings) };
    case "Blockquote":
      return {
        ...common,
        type: "Blockquote",
        settings: wrapSettings<BlockquoteSettings>({}, f.settings),
      };
    case "Code":
      return { ...common, type: "Code", settings: wrapSettings<CodeSettings>({}, f.settings) };
    case "Separator":
      return { ...common, type: "Separator", settings: wrapSettings({}, f.settings) };
    case "Icon":
      return { ...common, type: "Icon", settings: wrapSettings<IconSettings>({}, f.settings) };
    case "Image":
      return { ...common, type: "Image", settings: wrapSettings<ImageSettings>({}, f.settings) };
    case "Video":
      return { ...common, type: "Video", settings: wrapSettings<VideoSettings>({}, f.settings) };
    case "Audio":
      return { ...common, type: "Audio", settings: wrapSettings<AudioSettings>({}, f.settings) };
    case "IFrame":
      return { ...common, type: "IFrame", settings: wrapSettings<IFrameSettings>({}, f.settings) };
    case "Button":
      return {
        ...common,
        type: "Button",
        settings: wrapSettings<ButtonSettings>({}, f.settings),
        ...(f.elements !== undefined ? { elements: f.elements } : {}),
      };
    case "Link":
      return {
        ...common,
        type: "Link",
        settings: wrapSettings({}, f.settings),
        ...(f.elements !== undefined ? { elements: f.elements } : {}),
      };
    case "Input":
      return { ...common, type: "Input", settings: wrapSettings<InputSettings>({}, f.settings) };
    case "Textarea":
      return {
        ...common,
        type: "Textarea",
        settings: wrapSettings<TextareaSettings>({}, f.settings),
      };
    case "Checkbox":
      return {
        ...common,
        type: "Checkbox",
        settings: wrapSettings<CheckboxSettings>({}, f.settings),
      };
    case "Radio":
      return { ...common, type: "Radio", settings: wrapSettings<RadioSettings>({}, f.settings) };
    case "Progress":
      return {
        ...common,
        type: "Progress",
        settings: wrapSettings<ProgressSettings>({}, f.settings),
      };
    case "List":
      return { ...common, type: "List", settings: wrapSettings({}, f.settings), elements: children };
    case "Select":
      return {
        ...common,
        type: "Select",
        settings: wrapSettings<SelectSettings>({}, f.settings),
        elements: children,
      };
    case "Form":
      return {
        ...common,
        type: "Form",
        settings: wrapSettings<FormSettings>({}, f.settings),
        elements: children,
      };
    case "Table":
      return {
        ...common,
        type: "Table",
        settings: wrapSettings<TableSettings>({}, f.settings),
        elements: children,
      };
    case "Frame":
      return { ...common, type: "Frame", settings: wrapSettings({}, f.settings), elements: children };
    case "Section":
      return {
        ...common,
        type: "Section",
        settings: wrapSettings({}, f.settings),
        elements: children,
      };
    case "Nav":
      return { ...common, type: "Nav", settings: wrapSettings({}, f.settings), elements: children };
    case "Header":
      return {
        ...common,
        type: "Header",
        settings: wrapSettings({}, f.settings),
        elements: children,
      };
    case "Footer":
      return {
        ...common,
        type: "Footer",
        settings: wrapSettings({}, f.settings),
        elements: children,
      };
    case "Article":
      return {
        ...common,
        type: "Article",
        settings: wrapSettings({}, f.settings),
        elements: children,
      };
    case "Aside":
      return { ...common, type: "Aside", settings: wrapSettings({}, f.settings), elements: children };
    case "CMSContentList":
      return {
        ...common,
        type: "CMSContentList",
        settings: wrapSettings<CMSContentSettings>({}, f.settings),
        elements: children,
      };
    case "CMSContentItem":
      return {
        ...common,
        type: "CMSContentItem",
        settings: wrapSettings<CMSContentSettings>({}, f.settings),
        elements: children,
      };
    case "CMSContentGrid":
      return {
        ...common,
        type: "CMSContentGrid",
        settings: wrapSettings<CMSContentSettings>({}, f.settings),
        elements: children,
      };
    case "Carousel":
      return {
        ...common,
        type: "Carousel",
        settings: wrapSettings<CarouselSettings>({}, f.settings),
        elements: children,
      };
    case "Dialog":
      return {
        ...common,
        type: "Dialog",
        settings: wrapSettings<DialogSettings>({}, f.settings),
        elements: children,
      };
    case "Drawer":
      return {
        ...common,
        type: "Drawer",
        settings: wrapSettings<DrawerSettings>({}, f.settings),
        elements: children,
      };
    case "Popover":
      return {
        ...common,
        type: "Popover",
        settings: wrapSettings<PopoverSettings>({}, f.settings),
        elements: children,
      };
    case "Tabs":
      return {
        ...common,
        type: "Tabs",
        settings: wrapSettings<TabsSettings>({}, f.settings),
        elements: children,
      };
    case "Accordion":
      return {
        ...common,
        type: "Accordion",
        settings: wrapSettings<AccordionSettings>({}, f.settings),
        elements: children,
      };
    case "Collapsible":
      return {
        ...common,
        type: "Collapsible",
        settings: wrapSettings<CollapsibleSettings>({}, f.settings),
        elements: children,
      };
    case "Badge":
      return { ...common, type: "Badge", settings: wrapSettings<BadgeSettings>({}, f.settings) };
    case "Avatar":
      return { ...common, type: "Avatar", settings: wrapSettings<AvatarSettings>({}, f.settings) };
    case "Alert":
      return { ...common, type: "Alert", settings: wrapSettings<AlertSettings>({}, f.settings) };
    case "Breadcrumb":
      return { ...common, type: "Breadcrumb", settings: wrapSettings<BreadcrumbSettings>({}, f.settings) };
    case "Skeleton":
      return { ...common, type: "Skeleton", settings: wrapSettings<SkeletonSettings>({}, f.settings) };
    case "Switch":
      return { ...common, type: "Switch", settings: wrapSettings<SwitchSettings>({}, f.settings) };
    case "Slider":
      return { ...common, type: "Slider", settings: wrapSettings<SliderSettings>({}, f.settings) };
    case "Rating":
      return { ...common, type: "Rating", settings: wrapSettings<RatingSettings>({}, f.settings) };
    case "FileUpload":
      return { ...common, type: "FileUpload", settings: wrapSettings<FileUploadSettings>({}, f.settings) };
    case "Chart":
      return { ...common, type: "Chart", settings: wrapSettings<ChartSettings>({}, f.settings) };
    case "Marquee":
      return {
        ...common,
        type: "Marquee",
        settings: wrapSettings<MarqueeSettings>({}, f.settings),
        elements: children,
      };
    case "Countdown":
      return { ...common, type: "Countdown", settings: wrapSettings<CountdownSettings>({}, f.settings) };
  }
}

/** Returns a cloned `EditorElement` with `settings` transformed by `updater`. */
export function updateElementSettings(
  el: EditorElement,
  updater: (prev: LooseRecord | null) => LooseRecord | null,
): EditorElement {
  const prevSettings = isPlainRecord(el.settings) ? el.settings : null;
  const nextSettings = updater(prevSettings);
  return instantiateElement(el.type, {
    id: el.id,
    pageId: el.pageId,
    parentId: el.parentId,
    content: el.content,
    name: el.name,
    styles: el.styles ?? {},
    tailwindStyles: el.tailwindStyles,
    hasTailwindKey: "tailwindStyles" in el,
    href: el.href,
    hasHrefKey: "href" in el,
    src: el.src,
    hasSrcKey: "src" in el,
    order: el.order,
    orderKey: el.orderKey,
    events: el.events,
    settings: nextSettings,
    elements: "elements" in el && Array.isArray(el.elements) ? el.elements : undefined,
  });
}
