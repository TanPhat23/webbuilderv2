import { ElementType } from "@webbuilder/site-runtime/types/global.type";
import {
  AccordionElementCreateStrategy,
  AlertElementCreateStrategy,
  ArticleElementCreateStrategy,
  AsideElementCreateStrategy,
  AudioElementCreateStrategy,
  AvatarElementCreateStrategy,
  BadgeElementCreateStrategy,
  BlockquoteElementCreateStrategy,
  BreadcrumbElementCreateStrategy,
  ButtonElementCreateStrategy,
  IconElementCreateStrategy,
  CarouselElementCreateStrategy,
  ChartElementCreateStrategy,
  CheckboxElementCreateStrategy,
  CMSContentGridElementCreateStrategy,
  CMSContentItemElementCreateStrategy,
  CMSContentListElementCreateStrategy,
  CodeElementCreateStrategy,
  CollapsibleElementCreateStrategy,
  CountdownElementCreateStrategy,
  DialogElementCreateStrategy,
  DrawerElementCreateStrategy,
  ElementCreateStrategy,
  FileUploadElementCreateStrategy,
  FooterElementCreateStrategy,
  FormElementCreateStrategy,
  FrameElementCreateStrategy,
  HeaderElementCreateStrategy,
  HeadingElementCreateStrategy,
  IFrameElementCreateStrategy,
  ImageElementCreateStrategy,
  InputElementCreateStrategy,
  LabelElementCreateStrategy,
  ListElementCreateStrategy,
  LinkElementCreateStrategy,
  MarqueeElementCreateStrategy,
  NavElementCreateStrategy,
  PopoverElementCreateStrategy,
  ProgressElementCreateStrategy,
  RadioElementCreateStrategy,
  RatingElementCreateStrategy,
  SectionElementCreateStrategy,
  SelectElementCreateStrategy,
  SeparatorElementCreateStrategy,
  SkeletonElementCreateStrategy,
  SliderElementCreateStrategy,
  SpanElementCreateStrategy,
  SwitchElementCreateStrategy,
  TableElementCreateStrategy,
  TabsElementCreateStrategy,
  TextElementCreateStrategy,
  TextareaElementCreateStrategy,
  VideoElementCreateStrategy,
} from "./elementCreateStrategy";

export const ElementStrategyMap: Record<ElementType, ElementCreateStrategy> = {
    // Inline / Leaf
    Text: new TextElementCreateStrategy(),
    Span: new SpanElementCreateStrategy(),
    Heading: new HeadingElementCreateStrategy(),
    Label: new LabelElementCreateStrategy(),
    Blockquote: new BlockquoteElementCreateStrategy(),
    Code: new CodeElementCreateStrategy(),
    Separator: new SeparatorElementCreateStrategy(),
    Icon: new IconElementCreateStrategy(),
    // Media
    Image: new ImageElementCreateStrategy(),
    Video: new VideoElementCreateStrategy(),
    Audio: new AudioElementCreateStrategy(),
    IFrame: new IFrameElementCreateStrategy(),
    // Interactive
    Link: new LinkElementCreateStrategy(),
    Button: new ButtonElementCreateStrategy(),
    // Form
    Input: new InputElementCreateStrategy(),
    Textarea: new TextareaElementCreateStrategy(),
    Checkbox: new CheckboxElementCreateStrategy(),
    Radio: new RadioElementCreateStrategy(),
    Progress: new ProgressElementCreateStrategy(),
    List: new ListElementCreateStrategy(),
    Select: new SelectElementCreateStrategy(),
    Form: new FormElementCreateStrategy(),
    // Table
    Table: new TableElementCreateStrategy(),
    // Container / Layout
    Frame: new FrameElementCreateStrategy(),
    Section: new SectionElementCreateStrategy(),
    Nav: new NavElementCreateStrategy(),
    Header: new HeaderElementCreateStrategy(),
    Footer: new FooterElementCreateStrategy(),
    Article: new ArticleElementCreateStrategy(),
    Aside: new AsideElementCreateStrategy(),
    Dialog: new DialogElementCreateStrategy(),
    Drawer: new DrawerElementCreateStrategy(),
    Popover: new PopoverElementCreateStrategy(),
    // Carousel
    Carousel: new CarouselElementCreateStrategy(),
    // CMS
    CMSContentList: new CMSContentListElementCreateStrategy(),
    CMSContentItem: new CMSContentItemElementCreateStrategy(),
    CMSContentGrid: new CMSContentGridElementCreateStrategy(),
    // Interactive Containers
    Tabs: new TabsElementCreateStrategy(),
    Accordion: new AccordionElementCreateStrategy(),
    Collapsible: new CollapsibleElementCreateStrategy(),
    // Modern UI Primitives
    Badge: new BadgeElementCreateStrategy(),
    Avatar: new AvatarElementCreateStrategy(),
    Alert: new AlertElementCreateStrategy(),
    Breadcrumb: new BreadcrumbElementCreateStrategy(),
    Skeleton: new SkeletonElementCreateStrategy(),
    // Rich Form Controls
    Switch: new SwitchElementCreateStrategy(),
    Slider: new SliderElementCreateStrategy(),
    Rating: new RatingElementCreateStrategy(),
    FileUpload: new FileUploadElementCreateStrategy(),
    // Data Viz & Motion
    Chart: new ChartElementCreateStrategy(),
    Marquee: new MarqueeElementCreateStrategy(),
    Countdown: new CountdownElementCreateStrategy(),
  };

export const getElementStrategy = (
  type: ElementType,
): ElementCreateStrategy => {
  const strategy = Object.hasOwn(ElementStrategyMap, type)
    ? ElementStrategyMap[type]
    : undefined;
  if (!strategy) {
    throw new Error(`No strategy found for element type: ${type}`);
  }
  return strategy;
};
