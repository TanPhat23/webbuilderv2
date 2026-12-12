import {
  ALL_ELEMENT_TYPES,
  CONTAINER_ELEMENT_TYPES,
  EDITABLE_ELEMENT_TYPES,
  ELEMENT_SPECS,
  isContainerElement,
  isEditableElement,
  type ElementType,
} from "@webbuilder/site-runtime/types/elements";
import type { IconName } from "@/features/editor/utils/icons/iconMap";

export {
  ALL_ELEMENT_TYPES,
  CONTAINER_ELEMENT_TYPES,
  EDITABLE_ELEMENT_TYPES,
  isContainerElement,
  isEditableElement,
  type ElementType,
};

const ELEMENT_ICONS: Record<ElementType, IconName> = {
  Text: "Type",
  Span: "TextCursorInput",
  Heading: "Heading",
  Label: "Tag",
  Blockquote: "Quote",
  Code: "Code",
  Separator: "Minus",
  Icon: "Smile",
  Image: "Image",
  Video: "Video",
  Audio: "Volume2",
  IFrame: "Globe",
  Button: "MousePointerClick",
  Link: "Link",
  Input: "FormInput",
  Textarea: "AlignLeft",
  Checkbox: "CheckSquare",
  Radio: "Circle",
  Select: "TextSelection",
  Form: "ClipboardList",
  Progress: "BarChart3",
  Table: "Table",
  Frame: "Frame",
  Section: "RectangleHorizontal",
  Nav: "Navigation",
  Header: "PanelTop",
  Footer: "PanelBottom",
  Article: "FileText",
  Aside: "PanelRight",
  Dialog: "Frame",
  Drawer: "PanelRight",
  Popover: "Frame",
  Carousel: "SlidersHorizontal",
  List: "List",
  CMSContentList: "ListTree",
  CMSContentItem: "Database",
  CMSContentGrid: "LayoutGrid",
  Tabs: "FolderKanban",
  Accordion: "ListCollapse",
  Collapsible: "ChevronsUpDown",
  Badge: "BadgeCheck",
  Avatar: "UserCircle2",
  Alert: "AlertCircle",
  Breadcrumb: "ChevronRight",
  Skeleton: "Loader",
  Switch: "ToggleLeft",
  Slider: "SlidersHorizontal",
  Rating: "Star",
  FileUpload: "Upload",
  Chart: "PieChart",
  Marquee: "GalleryHorizontalEnd",
  Countdown: "Clock",
};

interface ElementHolder {
  readonly type: ElementType;
  readonly icon: IconName;
  readonly label: string;
}

export const elementHolders: readonly ElementHolder[] = ALL_ELEMENT_TYPES.map(
  (type) => ({
    type,
    icon: ELEMENT_ICONS[type],
    label: ELEMENT_SPECS[type].label,
  }),
);

export default elementHolders;
