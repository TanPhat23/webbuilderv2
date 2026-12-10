import { ElementType } from "@webbuilder/site-runtime/types/global.type";
import {
  ArticleElementCreateStrategy,
  AsideElementCreateStrategy,
  AudioElementCreateStrategy,
  BlockquoteElementCreateStrategy,
  ButtonElementCreateStrategy,
  IconElementCreateStrategy,
  CarouselElementCreateStrategy,
  CheckboxElementCreateStrategy,
  CMSContentGridElementCreateStrategy,
  CMSContentItemElementCreateStrategy,
  CMSContentListElementCreateStrategy,
  CodeElementCreateStrategy,
  DialogElementCreateStrategy,
  DrawerElementCreateStrategy,
  ElementCreateStrategy,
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
  NavElementCreateStrategy,
  PopoverElementCreateStrategy,
  ProgressElementCreateStrategy,
  RadioElementCreateStrategy,
  SectionElementCreateStrategy,
  SelectElementCreateStrategy,
  SeparatorElementCreateStrategy,
  SpanElementCreateStrategy,
  TableElementCreateStrategy,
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
