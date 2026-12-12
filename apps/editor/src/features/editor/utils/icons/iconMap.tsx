import {
  AlignLeft,
  AlertCircle,
  BadgeCheck,
  BarChart3,
  CheckSquare,
  ChevronRight,
  ChevronsUpDown,
  Circle,
  ClipboardList,
  Clock,
  Code,
  Component,
  Database,
  FileText,
  FolderKanban,
  FormInput,
  Frame,
  GalleryHorizontalEnd,
  Globe,
  Heading,
  Image,
  LayoutGrid,
  Link,
  List,
  ListCollapse,
  ListTree,
  Loader,
  Minus,
  MousePointerClick,
  Navigation,
  PanelBottom,
  PanelRight,
  PanelTop,
  PieChart,
  Quote,
  RectangleHorizontal,
  SlidersHorizontal,
  Smile,
  Star,
  Table,
  Tag,
  TextCursorInput,
  TextSelection,
  ToggleLeft,
  Type,
  Upload,
  UserCircle2,
  Video,
  Volume2,
} from "lucide-react";
import React from "react";

type IconComponent = React.ComponentType<{ className?: string }>;

/**
 * Icons for the element picker. `ELEMENT_METADATA` in constants/elements.ts
 * is typed against `IconName`, so an unmapped icon is a compile error.
 */
const iconMap = {
  AlignLeft,
  AlertCircle,
  BadgeCheck,
  BarChart3,
  CheckSquare,
  ChevronRight,
  ChevronsUpDown,
  Circle,
  ClipboardList,
  Clock,
  Code,
  Database,
  FileText,
  FolderKanban,
  FormInput,
  Frame,
  GalleryHorizontalEnd,
  Globe,
  Heading,
  Image,
  LayoutGrid,
  Link,
  List,
  ListCollapse,
  ListTree,
  Loader,
  Minus,
  MousePointerClick,
  Navigation,
  PanelBottom,
  PanelRight,
  PanelTop,
  PieChart,
  Quote,
  RectangleHorizontal,
  SlidersHorizontal,
  Smile,
  Star,
  Table,
  Tag,
  TextCursorInput,
  TextSelection,
  ToggleLeft,
  Type,
  Upload,
  UserCircle2,
  Video,
  Volume2,
} satisfies Record<string, IconComponent>;

export type IconName = keyof typeof iconMap;

export function IconRenderer({
  name,
  className = "w-4 h-4",
}: {
  name: IconName;
  className?: string;
}): React.ReactNode {
  const IconComponent: IconComponent | undefined = iconMap[name];
  return IconComponent ? (
    <IconComponent className={className} />
  ) : (
    <Component className={className} />
  );
}

export default iconMap;
