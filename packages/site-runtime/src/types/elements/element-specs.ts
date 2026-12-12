import type { ElementType } from "./elements";

export type ElementSpecCategory =
  | "structure"
  | "overlays"
  | "interactive"
  | "ui"
  | "typography"
  | "media"
  | "forms"
  | "data";

export interface ElementSpecCategoryMeta {
  readonly id: ElementSpecCategory;
  readonly label: string;
}

export const ELEMENT_SPEC_CATEGORIES = [
  { id: "structure", label: "Structure" },
  { id: "overlays", label: "Overlays" },
  { id: "interactive", label: "Interactive" },
  { id: "ui", label: "UI Primitives" },
  { id: "typography", label: "Typography" },
  { id: "media", label: "Media & Embed" },
  { id: "forms", label: "Forms & Inputs" },
  { id: "data", label: "Data" },
] as const satisfies readonly ElementSpecCategoryMeta[];

export interface ElementSpec {
  readonly label: string;
  readonly category: ElementSpecCategory;
  readonly container: boolean;
  readonly overlay?: boolean;
  readonly editable?: boolean;
  readonly leaf?: boolean;
  readonly carriesSettings?: boolean;
  readonly titleIsSetting?: boolean;
}

/**
 * Single source of truth for element capabilities, categories, and code-parser
 * behavior shared between the editor and site runtime.
 */
export const ELEMENT_SPECS: Readonly<Record<ElementType, ElementSpec>> = {
  // Structure
  Frame: { label: "Frame", category: "structure", container: true },
  Section: { label: "Section", category: "structure", container: true },
  Article: { label: "Article", category: "structure", container: true },
  Aside: { label: "Aside", category: "structure", container: true },
  Header: { label: "Header", category: "structure", container: true },
  Footer: { label: "Footer", category: "structure", container: true },
  Nav: { label: "Nav", category: "structure", container: true },

  // Overlays
  Dialog: {
    label: "Dialog",
    category: "overlays",
    container: true,
    overlay: true,
    carriesSettings: true,
    titleIsSetting: true,
  },
  Drawer: {
    label: "Drawer",
    category: "overlays",
    container: true,
    overlay: true,
    carriesSettings: true,
    titleIsSetting: true,
  },
  Popover: {
    label: "Popover",
    category: "overlays",
    container: true,
    overlay: true,
    carriesSettings: true,
    titleIsSetting: true,
  },

  // Interactive Containers & Motion
  Tabs: {
    label: "Tabs",
    category: "interactive",
    container: true,
    carriesSettings: true,
  },
  Accordion: {
    label: "Accordion",
    category: "interactive",
    container: true,
    carriesSettings: true,
  },
  Collapsible: {
    label: "Collapsible",
    category: "interactive",
    container: true,
    carriesSettings: true,
    titleIsSetting: true,
  },
  Marquee: {
    label: "Marquee",
    category: "interactive",
    container: true,
    carriesSettings: true,
  },
  Countdown: {
    label: "Countdown",
    category: "interactive",
    container: false,
    leaf: true,
    carriesSettings: true,
  },

  // UI Primitives
  Badge: {
    label: "Badge",
    category: "ui",
    container: false,
    editable: true,
    leaf: true,
    carriesSettings: true,
  },
  Avatar: {
    label: "Avatar",
    category: "ui",
    container: false,
    leaf: true,
    carriesSettings: true,
  },
  Alert: {
    label: "Alert",
    category: "ui",
    container: false,
    editable: true,
    leaf: true,
    carriesSettings: true,
    titleIsSetting: true,
  },
  Breadcrumb: {
    label: "Breadcrumb",
    category: "ui",
    container: false,
    leaf: true,
    carriesSettings: true,
  },
  Skeleton: {
    label: "Skeleton",
    category: "ui",
    container: false,
    leaf: true,
    carriesSettings: true,
  },

  // Typography
  Heading: {
    label: "Heading",
    category: "typography",
    container: false,
    editable: true,
    leaf: true,
    carriesSettings: true,
  },
  Text: {
    label: "Text",
    category: "typography",
    container: false,
    editable: true,
    leaf: true,
  },
  Span: {
    label: "Span",
    category: "typography",
    container: false,
    editable: true,
    leaf: true,
  },
  Label: {
    label: "Label",
    category: "typography",
    container: false,
    editable: true,
    leaf: true,
    carriesSettings: true,
  },
  Blockquote: {
    label: "Blockquote",
    category: "typography",
    container: false,
    editable: true,
    leaf: true,
    carriesSettings: true,
  },
  Code: {
    label: "Code",
    category: "typography",
    container: false,
    editable: true,
    leaf: true,
    carriesSettings: true,
  },
  Link: {
    label: "Link",
    category: "typography",
    container: false,
    editable: true,
  },

  // Media & Embed
  Image: {
    label: "Image",
    category: "media",
    container: false,
    leaf: true,
    carriesSettings: true,
  },
  Video: {
    label: "Video",
    category: "media",
    container: false,
    leaf: true,
    carriesSettings: true,
  },
  Audio: {
    label: "Audio",
    category: "media",
    container: false,
    leaf: true,
    carriesSettings: true,
  },
  Icon: {
    label: "Icon",
    category: "media",
    container: false,
    leaf: true,
    carriesSettings: true,
  },
  IFrame: {
    label: "IFrame",
    category: "media",
    container: false,
    leaf: true,
    carriesSettings: true,
  },
  Separator: {
    label: "Separator",
    category: "media",
    container: false,
    leaf: true,
  },

  // Forms & Inputs
  Button: {
    label: "Button",
    category: "forms",
    container: false,
    editable: true,
    carriesSettings: true,
  },
  Input: {
    label: "Input",
    category: "forms",
    container: false,
    editable: true,
    leaf: true,
    carriesSettings: true,
  },
  Textarea: {
    label: "Textarea",
    category: "forms",
    container: false,
    editable: true,
    leaf: true,
    carriesSettings: true,
  },
  Select: {
    label: "Select",
    category: "forms",
    container: false,
    editable: true,
    carriesSettings: true,
  },
  Form: {
    label: "Form",
    category: "forms",
    container: true,
    carriesSettings: true,
  },
  Checkbox: {
    label: "Checkbox",
    category: "forms",
    container: false,
    leaf: true,
    carriesSettings: true,
  },
  Radio: {
    label: "Radio",
    category: "forms",
    container: false,
    leaf: true,
    carriesSettings: true,
  },
  Switch: {
    label: "Switch",
    category: "forms",
    container: false,
    leaf: true,
    carriesSettings: true,
  },
  Slider: {
    label: "Slider",
    category: "forms",
    container: false,
    leaf: true,
    carriesSettings: true,
  },
  Rating: {
    label: "Rating",
    category: "forms",
    container: false,
    leaf: true,
    carriesSettings: true,
  },
  FileUpload: {
    label: "File Upload",
    category: "forms",
    container: false,
    leaf: true,
    carriesSettings: true,
  },
  Progress: {
    label: "Progress",
    category: "forms",
    container: false,
    leaf: true,
    carriesSettings: true,
  },

  // Data
  Chart: {
    label: "Chart",
    category: "data",
    container: false,
    leaf: true,
    carriesSettings: true,
    titleIsSetting: true,
  },
  Table: {
    label: "Table",
    category: "data",
    container: true,
    carriesSettings: true,
  },
  List: {
    label: "List",
    category: "data",
    container: true,
  },
  Carousel: {
    label: "Carousel",
    category: "data",
    container: true,
    carriesSettings: true,
  },
  CMSContentList: {
    label: "Data List",
    category: "data",
    container: true,
    carriesSettings: true,
  },
  CMSContentItem: {
    label: "Data Item",
    category: "data",
    container: true,
    carriesSettings: true,
  },
  CMSContentGrid: {
    label: "Data Grid",
    category: "data",
    container: true,
    carriesSettings: true,
  },
};

export function getElementSpec(type: ElementType): ElementSpec {
  return ELEMENT_SPECS[type];
}

const ALL_SPEC_ENTRIES = Object.entries(ELEMENT_SPECS) as readonly [
  ElementType,
  ElementSpec,
][];

export const LEAF_ELEMENT_TYPES: ReadonlySet<ElementType> = new Set(
  ALL_SPEC_ENTRIES.filter(([, spec]) => spec.leaf).map(([type]) => type),
);

export const SETTINGS_CARRYING_ELEMENT_TYPES: ReadonlySet<ElementType> = new Set(
  ALL_SPEC_ENTRIES.filter(([, spec]) => spec.carriesSettings).map(([type]) => type),
);

export const TITLE_SETTING_ELEMENT_TYPES: ReadonlySet<ElementType> = new Set(
  ALL_SPEC_ENTRIES.filter(([, spec]) => spec.titleIsSetting).map(([type]) => type),
);

export function getElementTypesByCategory(
  category: ElementSpecCategory,
): readonly ElementType[] {
  return ALL_SPEC_ENTRIES.filter(([, spec]) => spec.category === category).map(
    ([type]) => type,
  );
}
