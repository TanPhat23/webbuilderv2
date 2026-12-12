import * as t from "@babel/types";
import { generate } from "@babel/generator";
import { isEqual } from "lodash-es";
import { newEntityId } from "@webbuilder/site-runtime/lib/entity-id";
import { componentSetting } from "@webbuilder/site-runtime/projects/components";
import {
  LEAF_ELEMENT_TYPES,
  SETTINGS_CARRYING_ELEMENT_TYPES,
  TITLE_SETTING_ELEMENT_TYPES,
  type FrameElement,
  type TableColumnDefinition,
  type TextElement,
} from "@webbuilder/site-runtime/types/elements";
import type { EditorElement, ElementType } from "@webbuilder/site-runtime/types/global.type";
import {
  attributeName,
  attributeValue,
  cleanJsxText,
  CodeError,
  isTag,
  printJsxAttribute,
  splitChildren,
  stringAttribute,
  stringAttributeValue,
  tagName,
  type SplitChildrenOptions,
  unparen,
} from "./astLiterals";
import {
  EMPTY_COMPONENT_CATALOG,
  type ComponentCatalog,
  type PendingComponentInstance,
} from "./catalog";
import { splitClasses, styleClasses } from "./classNames";
import {
  matchPropExpression,
  parseComponentInstance,
  type ComponentPropSlots,
  type ParamPropInfo,
} from "./codecs/componentCodec";
import { TAG_CANDIDATES } from "./codecs/registry";
import {
  type CodeTextSegment,
  HIDDEN_SETTINGS,
  readCodeText,
  readCodeVisible,
} from "./customCode";
import { instantiateElement, isPlainRecord, type LooseRecord } from "./elementBuilder";
import { generateStrategies } from "./generatestrategies";
import {
  evaluateStaticExpression,
  type StaticValue,
} from "./normalize/staticEval";
import { findUnboundIdentifier } from "./normalize/unboundIdentifiers";

const SETTINGS_ATTRIBUTE_TYPES: ReadonlySet<ElementType> =
  SETTINGS_CARRYING_ELEMENT_TYPES;

const LEAF_TYPES: ReadonlySet<ElementType> = LEAF_ELEMENT_TYPES;

const TABLE_MODELED_ATTRIBUTES: readonly string[] = [
  "data-bordered",
  "bordered",
  "data-striped",
  "striped",
  "data-hoverable",
  "hoverable",
  "data-compact",
  "compact",
];

const SUPPORTED_TAGS = Object.keys(TAG_CANDIDATES).join(", ");
const HIDDEN_SETTINGS_SET: ReadonlySet<string> = new Set(HIDDEN_SETTINGS);

const WRAPPED_CHILDREN: Readonly<
  Record<string, { wrapperTag: string; error: (childTag: string) => string }>
> = {
  ul: {
    wrapperTag: "li",
    error: (childTag) => `<${childTag}> can't be a direct child of a list; use <li>.`,
  },
  ol: {
    wrapperTag: "li",
    error: (childTag) => `<${childTag}> can't be a direct child of a list; use <li>.`,
  },
  Carousel: {
    wrapperTag: "div",
    error: () => "A carousel's children must be slide <div>s.",
  },
};

export interface ParseContext {
  readonly byId: ReadonlyMap<string, EditorElement>;
  readonly pageId: string | undefined;
  readonly claimed: Set<string>;
  readonly lucideImports?: ReadonlyMap<string, string>;
  readonly catalog?: ComponentCatalog;
  readonly uiImports?: ReadonlySet<string>;
  readonly projectImportAliases?: ReadonlyMap<string, string>;
  readonly pendingComponentNames?: ReadonlySet<string>;
  readonly pendingInstances?: PendingComponentInstance[];
  readonly componentPropSlots?: ComponentPropSlots;
  readonly boundIdentifiers?: ReadonlySet<string>;
  readonly initialStateValues?: ReadonlyMap<string, string>;
  readonly staticConsts?: ReadonlyMap<string, StaticValue>;
  /** Variables holding `useCollection("<id>")` records, to their collection id. */
  readonly collectionSources?: ReadonlyMap<string, string>;
  readonly tableSources?: ReadonlyMap<string, string>;
}

const EMPTY_BOUND: ReadonlySet<string> = new Set();
const EMPTY_CONSTS: ReadonlyMap<string, StaticValue> = new Map();
const NO_DYNAMIC_TEXT_TAGS: ReadonlySet<string> = new Set([
  "img",
  "video",
  "audio",
  "iframe",
  "input",
  "hr",
  "progress",
  "select",
  "table",
  "ul",
  "ol",
  "Carousel",
]);

function boundSet(ctx: ParseContext): ReadonlySet<string> {
  return ctx.boundIdentifiers ?? EMPTY_BOUND;
}

function constsMap(ctx: ParseContext): ReadonlyMap<string, StaticValue> {
  return ctx.staticConsts ?? EMPTY_CONSTS;
}

function splitOpts(ctx: ParseContext, allowDynamicText: boolean): SplitChildrenOptions {
  return {
    boundIdentifiers: boundSet(ctx),
    initialStateValues: ctx.initialStateValues,
    staticConsts: constsMap(ctx),
    allowDynamicText,
  };
}

function assertAttributesScoped(
  node: t.JSXElement,
  bound: ReadonlySet<string>,
  staticConsts: ReadonlyMap<string, StaticValue>,
): void {
  for (const attr of node.openingElement.attributes) {
    if (t.isJSXSpreadAttribute(attr)) {
      const bad = findUnboundIdentifier(attr.argument, bound);
      if (bad) {
        throw new CodeError(
          `'${bad.name}' is not defined in this component.`,
          bad.loc ?? attr.loc,
        );
      }
      continue;
    }
    if (
      t.isJSXAttribute(attr) &&
      t.isJSXExpressionContainer(attr.value) &&
      !t.isJSXEmptyExpression(attr.value.expression)
    ) {
      if (evaluateStaticExpression(attr.value.expression, staticConsts).ok) {
        continue;
      }
      const bad = findUnboundIdentifier(attr.value.expression, bound);
      if (bad) {
        throw new CodeError(
          `'${bad.name}' is not defined in this component.`,
          bad.loc ?? attr.loc,
        );
      }
    }
  }
}

function isDynamicBoundAttr(
  attr: t.JSXAttribute | undefined,
  staticConsts: ReadonlyMap<string, StaticValue>,
): boolean {
  if (!attr || !t.isJSXExpressionContainer(attr.value)) return false;
  if (t.isJSXEmptyExpression(attr.value.expression)) return false;
  return !evaluateStaticExpression(attr.value.expression, staticConsts).ok;
}

function hasGenerateStrategy(type: string): boolean {
  return Object.hasOwn(generateStrategies, type) && Boolean(generateStrategies[type]);
}

function stripUndefined(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stripUndefined);
  if (!isPlainRecord(value)) return value;
  const out: LooseRecord = {};
  for (const [k, v] of Object.entries(value)) {
    if (v !== undefined) out[k] = stripUndefined(v);
  }
  return out;
}

function childrenOf(el: EditorElement): EditorElement[] {
  return "elements" in el && Array.isArray(el.elements) ? el.elements : [];
}

export function indexById(
  tree: readonly EditorElement[],
  into = new Map<string, EditorElement>(),
): Map<string, EditorElement> {
  for (const el of tree) {
    if (!hasGenerateStrategy(el.type)) continue;
    into.set(el.id, el);
    indexById(childrenOf(el), into);
  }
  return into;
}

function readAttributes(node: t.JSXElement): Map<string, t.JSXAttribute> {
  const attrs = new Map<string, t.JSXAttribute>();
  for (const attr of node.openingElement.attributes) {
    if (!t.isJSXSpreadAttribute(attr)) attrs.set(attributeName(attr), attr);
  }
  return attrs;
}

function claimExisting(
  attrs: ReadonlyMap<string, t.JSXAttribute>,
  candidates: readonly ElementType[],
  ctx: ParseContext,
): EditorElement | undefined {
  const wantedId = stringAttributeValue(attrs, "data-element-id");
  const found = wantedId ? ctx.byId.get(wantedId) : undefined;
  const existing =
    found && candidates.includes(found.type) && !ctx.claimed.has(found.id)
      ? found
      : undefined;
  if (existing) ctx.claimed.add(existing.id);
  return existing;
}

function modeledAttributesFor(type: ElementType, tag: string): ReadonlySet<string> {
  if (tag === "img") return new Set(["src", "alt"]);
  if (tag === "a") return new Set(["href"]);
  if (tag === "video" || tag === "audio" || tag === "iframe" || type === "Avatar") return new Set(["src"]);
  if (tag === "button") return new Set(["data-href"]);
  if (type === "Checkbox" || type === "Radio") return new Set(["type"]);
  if (type === "Heading") return new Set(["level"]);
  if (type === "Code") return new Set(["data-language", "language", "preformatted"]);
  if (type === "Icon") return new Set(["iconName"]);
  if (type === "Table") return new Set(TABLE_MODELED_ATTRIBUTES);
  return new Set();
}

function attributeRenameMapFor(type: ElementType): Readonly<Record<string, string>> | undefined {
  if (type === "Video" || type === "Audio") return { autoPlay: "autoplay" };
  if (type === "Button") return { type: "buttonType" };
  if (type === "Checkbox" || type === "Radio" || type === "Progress") {
    return { "data-label": "label" };
  }
  return undefined;
}

function resolveElementType(
  tag: string,
  candidates: readonly ElementType[],
  existing: EditorElement | undefined,
  attrs: ReadonlyMap<string, t.JSXAttribute>,
  childNodes: readonly t.JSXElement[],
  text: string,
  node: t.JSXElement,
  isLucideIcon: boolean,
  ctx: ParseContext,
): ElementType {
  let type: ElementType;
  if (isLucideIcon) {
    type = "Icon";
  } else if (tag === "input") {
    const rawType = stringAttributeValue(attrs, "type", false, constsMap(ctx))?.toLowerCase();
    if (rawType === "checkbox") type = "Checkbox";
    else if (rawType === "radio") type = "Radio";
    else type = "Input";
  } else if (tag === "div") {
    type = existing?.type ?? (!childNodes.length && text ? "Text" : candidates[0]!);
    if (type === "Text" && childNodes.length) type = "Frame";
  } else {
    type = existing?.type ?? candidates[0]!;
  }

  if (type === "Code" && tag === "pre") {
    if (childNodes.length > 1 || (childNodes.length === 1 && !isTag(childNodes[0]!, "code"))) {
      throw new CodeError(
        "<pre> (Code) can only wrap a single <code> element.",
        childNodes[0]?.loc ?? node.loc,
      );
    }
    if (childNodes.length === 1) {
      const inner = splitChildren(childNodes[0]!, splitOpts(ctx, true));
      if (inner.elements.length > 0) {
        throw new CodeError(
          "<pre><code> (Code) can't contain other elements.",
          inner.elements[0]?.loc ?? childNodes[0]!.loc,
        );
      }
    }
    return type;
  }

  if ((type === "Video" || type === "Audio") && childNodes.length > 0) {
    const invalid = childNodes.find((c) => !isTag(c, "source") && !isTag(c, "track"));
    if (invalid) {
      throw new CodeError(
        `<${tag}> (${type}) can't contain <${tagName(invalid)}>.`,
        invalid.loc ?? node.loc,
      );
    }
    return type;
  }

  if (LEAF_TYPES.has(type) && childNodes.length) {
    throw new CodeError(
      `<${tag}> (${type}) can't contain other elements.`,
      childNodes[0]?.loc ?? node.loc,
    );
  }
  return type;
}

function staticStringValue(node: t.Node | null | undefined): string | undefined {
  if (!node) return undefined;
  if (t.isStringLiteral(node)) return node.value;
  if (t.isTemplateLiteral(node) && node.expressions.length === 0) {
    return node.quasis.map((q) => q.value.cooked ?? q.value.raw).join("");
  }
  return undefined;
}

/**
 * Extracts a safe static fallback class string for the visual editor canvas
 * when `className` is a dynamic expression (e.g. a `useState` ternary).
 * Keeps common layout/shape classes visible on canvas while Preview's
 * `CodeBindingsProvider` applies the live branch via `runtimeCn`.
 */
function extractStaticFallbackClasses(attr: t.JSXAttribute | undefined): string | undefined {
  if (!attr?.value || !t.isJSXExpressionContainer(attr.value)) return undefined;
  const expr = attr.value.expression;
  if (t.isConditionalExpression(expr)) {
    const left = staticStringValue(expr.consequent)?.trim();
    const right = staticStringValue(expr.alternate)?.trim();
    if (left && (!right || right === "hidden")) return left;
    if (right && (!left || left === "hidden")) return right;
    if (left && right) {
      const rightSet = new Set(splitClasses(right));
      const shared = splitClasses(left).filter((cls) => rightSet.has(cls));
      return shared.length > 0 ? shared.join(" ") : right;
    }
    return left ?? right;
  }
  if (t.isTemplateLiteral(expr)) {
    const tokens: string[] = [];
    for (const q of expr.quasis) {
      tokens.push(...splitClasses(q.value.cooked ?? q.value.raw));
    }
    return tokens.length > 0 ? tokens.join(" ") : undefined;
  }
  return undefined;
}

function ownClasses(
  written: readonly string[],
  existing: EditorElement | undefined,
): string | undefined {
  const derived = new Set(existing ? styleClasses(existing) : []);
  const own = written.filter((cls) => !derived.has(cls));
  const before = existing?.tailwindStyles;
  if (isEqual(own, splitClasses(before))) return before;
  return own.join(" ");
}

/** Overlays read settings.title as their accessible name, so title stays a setting on them. */
const TITLE_SETTING_TYPES: ReadonlySet<string> = TITLE_SETTING_ELEMENT_TYPES;

/**
 * Plain HTML attributes no view reads from settings. They stay code props on every
 * element type, so the runtime puts them on the DOM node instead of dropping them.
 */
function isPassthroughAttribute(name: string, type: ElementType | undefined): boolean {
  if (name === "data-element-id") return false;
  if (name.startsWith("aria-") || name.startsWith("data-") || name === "role") return true;
  return name === "title" && !(type !== undefined && TITLE_SETTING_TYPES.has(type));
}

function settingsFromAttributes(
  attrs: ReadonlyMap<string, t.JSXAttribute>,
  existing: EditorElement | undefined,
  modeled: ReadonlySet<string>,
  renameMap?: Readonly<Record<string, string>>,
  staticConsts?: ReadonlyMap<string, StaticValue>,
  type?: ElementType,
): LooseRecord | null {
  const before = isPlainRecord(existing?.settings) ? existing.settings : null;
  const next: LooseRecord = {};
  for (const key of HIDDEN_SETTINGS) {
    if (before && key in before) next[key] = before[key];
  }
  for (const [name, attr] of attrs) {
    if (
      name === "className" ||
      name === "data-element-id" ||
      HIDDEN_SETTINGS_SET.has(name) ||
      modeled.has(name) ||
      isPassthroughAttribute(name, type)
    ) {
      continue;
    }
    const v = attributeValue(attr, staticConsts);
    if (v.ok && v.value !== undefined) {
      const targetKey = renameMap && Object.hasOwn(renameMap, name) ? renameMap[name]! : name;
      next[targetKey] = v.value;
    }
  }
  if (isEqual(stripUndefined(before ?? {}), stripUndefined(next))) return before;
  return next;
}

function collectCodeProps(
  node: t.JSXElement,
  type: ElementType,
  tag: string,
  staticConsts?: ReadonlyMap<string, StaticValue>,
  skipCodePropAttrs?: ReadonlySet<string>,
): string[] {
  const modeled = modeledAttributesFor(type, tag);
  const props: string[] = [];
  for (const attr of node.openingElement.attributes) {
    if (t.isJSXAttribute(attr)) {
      const name = attributeName(attr);
      if (name === "data-element-id" || skipCodePropAttrs?.has(name)) {
        continue;
      }
      const v = attributeValue(attr, staticConsts);
      if (name === "className") {
        if (v.ok) continue;
      } else if (modeled.has(name)) {
        if (v.ok) continue;
      } else if (SETTINGS_ATTRIBUTE_TYPES.has(type) && v.ok && !isPassthroughAttribute(name, type)) {
        continue;
      }
    }
    props.push(printJsxAttribute(attr));
  }
  return props;
}

function applyCodeSettings(
  settings: LooseRecord | null | undefined,
  node: t.JSXElement,
  type: ElementType,
  tag: string,
  attrs: ReadonlyMap<string, t.JSXAttribute>,
  codeText: readonly CodeTextSegment[] | undefined,
  codeVisible: string | undefined,
  staticConsts?: ReadonlyMap<string, StaticValue>,
  skipCodePropAttrs?: ReadonlySet<string>,
): LooseRecord | null {
  const props = collectCodeProps(node, type, tag, staticConsts, skipCodePropAttrs);
  const before = settings ?? null;
  const beforeProps = Array.isArray(before?.codeProps) ? before.codeProps : [];
  const beforeText = readCodeText(before);
  const beforeVisible = readCodeVisible(before);
  const hasOnSubmit = tag === "form" && attrs.has("onSubmit");

  const propsChanged = !isEqual(beforeProps, props);
  const textChanged = !isEqual(beforeText, codeText);
  const visibleChanged = beforeVisible !== codeVisible;
  const submitChanged = hasOnSubmit && before?.customSubmit !== true;

  if (!propsChanged && !textChanged && !visibleChanged && !submitChanged) {
    return before;
  }

  const next: LooseRecord = { ...before };
  if (props.length > 0) next.codeProps = props;
  else delete next.codeProps;

  if (codeText && codeText.length > 0) next.codeText = codeText;
  else delete next.codeText;

  if (codeVisible) next.codeVisible = codeVisible;
  else delete next.codeVisible;

  if (hasOnSubmit) next.customSubmit = true;

  return Object.keys(next).length > 0 ? next : null;
}

function headingLevelFromTag(tag: string): 1 | 2 | 3 | 4 | 5 | 6 {
  switch (tag) {
    case "h1":
      return 1;
    case "h2":
      return 2;
    case "h3":
      return 3;
    case "h4":
      return 4;
    case "h5":
      return 5;
    case "h6":
      return 6;
    default:
      return 2;
  }
}

function mergeStabilizedSettings(
  next: LooseRecord,
  existing: EditorElement | undefined,
): LooseRecord | null {
  const before = isPlainRecord(existing?.settings) ? existing.settings : null;
  if (isEqual(stripUndefined(before ?? {}), stripUndefined(next))) return before;
  return Object.keys(next).length > 0 ? next : before ? {} : null;
}

function resolveSettings(
  node: t.JSXElement,
  type: ElementType,
  tag: string,
  attrs: ReadonlyMap<string, t.JSXAttribute>,
  existing: EditorElement | undefined,
  lucideIconName: string | undefined,
  codeText: readonly CodeTextSegment[] | undefined,
  codeVisible: string | undefined,
  staticConsts: ReadonlyMap<string, StaticValue>,
  skipCodePropAttrs?: ReadonlySet<string>,
): LooseRecord | null {
  const modeled = modeledAttributesFor(type, tag);
  const renameMap = attributeRenameMapFor(type);
  let settings: LooseRecord | null | undefined = isPlainRecord(existing?.settings)
    ? existing.settings
    : null;

  if (type === "Heading") {
    const base = settingsFromAttributes(attrs, existing, modeled, renameMap, staticConsts, type) ?? {};
    settings = mergeStabilizedSettings({ ...base, level: headingLevelFromTag(tag) }, existing);
  } else if (type === "Code") {
    const base = settingsFromAttributes(attrs, existing, modeled, renameMap, staticConsts, type) ?? {};
    const next: LooseRecord = { ...base };
    const lang =
      stringAttributeValue(attrs, "data-language", false, staticConsts) ??
      stringAttributeValue(attrs, "language", false, staticConsts);
    if (lang !== undefined) next.language = lang;
    if (tag === "pre") {
      next.preformatted = true;
    } else if (isPlainRecord(existing?.settings) && "preformatted" in existing.settings) {
      next.preformatted = false;
    }
    settings = mergeStabilizedSettings(next, existing);
  } else if (type === "Icon") {
    const base = settingsFromAttributes(attrs, existing, modeled, renameMap, staticConsts, type) ?? {};
    const iconName =
      lucideIconName ?? stringAttributeValue(attrs, "iconName", false, staticConsts) ?? "star";
    settings = mergeStabilizedSettings({ ...base, iconName }, existing);
  } else if (SETTINGS_ATTRIBUTE_TYPES.has(type) && type !== "Table") {
    settings = settingsFromAttributes(attrs, existing, modeled, renameMap, staticConsts, type);
  } else if (tag === "ol" || tag === "ul") {
    if (tag === "ol" && !settings?.ordered) settings = { ...settings, ordered: true };
    else if (tag === "ul" && settings?.ordered) settings = { ...settings, ordered: false };
  }
  return applyCodeSettings(
    settings,
    node,
    type,
    tag,
    attrs,
    codeText,
    codeVisible,
    staticConsts,
    skipCodePropAttrs,
  );
}

function createTextElement(
  pageId: string | undefined,
  parentId: string,
  content: string,
  loc?: t.SourceLocation | null,
  tailwindStyles?: string,
  codeText?: readonly CodeTextSegment[],
  codeVisible?: string,
  codeProps?: readonly string[],
): TextElement {
  if (!pageId) throw new CodeError("There's no active page to add elements to.", loc);
  const extraSettings: LooseRecord = {};
  if (codeText && codeText.length > 0) extraSettings.codeText = codeText;
  if (codeVisible) extraSettings.codeVisible = codeVisible;
  if (codeProps && codeProps.length > 0) extraSettings.codeProps = codeProps;
  return {
    id: newEntityId(),
    type: "Text",
    pageId,
    parentId,
    content,
    styles: {},
    settings: Object.keys(extraSettings).length > 0 ? extraSettings : null,
    ...(tailwindStyles ? { tailwindStyles } : {}),
  };
}

function convertChildren(
  node: t.JSXElement,
  tag: string,
  parentId: string,
  ctx: ParseContext,
  elements: readonly t.JSXElement[],
  visibilityByElement: ReadonlyMap<t.JSXElement, string>,
  looseText: string,
): EditorElement[] {
  const wrapper = WRAPPED_CHILDREN[tag];
  if (wrapper && looseText.trim() !== "") {
    throw new CodeError(wrapper.error("#text"), node.loc);
  }
  const out: EditorElement[] = [];

  for (const child of elements) {
    const childCodeVisible = visibilityByElement.get(child);
    if (wrapper && REPEATS.has(child)) {
      throw new CodeError(
        `.map() over data that changes can't render the children of <${tag}> yet; render the items in a <div>.`,
        child.loc ?? node.loc,
      );
    }
    if (wrapper) {
      assertAttributesScoped(child, boundSet(ctx), constsMap(ctx));
      if (!isTag(child, wrapper.wrapperTag)) {
        throw new CodeError(wrapper.error(tagName(child)), child.loc);
      }
      const inner = splitChildren(child, splitOpts(ctx, true));
      if (inner.text.trim() !== "") {
        out.push(
          createTextElement(
            ctx.pageId,
            parentId,
            inner.text,
            child.loc,
            undefined,
            inner.codeText,
            childCodeVisible,
          ),
        );
      }
      for (const el of inner.elements) {
        const nestedVisible = inner.visibilityByElement.get(el) ?? childCodeVisible;
        out.push(convertElement(el, parentId, ctx, nestedVisible));
      }
    } else {
      out.push(convertElement(child, parentId, ctx, childCodeVisible));
    }
  }
  return out;
}

/**
 * Each <option>'s own value and label in settings.selectOptions, so a value that
 * differs from its label survives. Option child elements hold only one string.
 */
function withSelectOptions(
  settings: LooseRecord | null,
  node: t.JSXElement,
  options: readonly EditorElement[],
  ctx: ParseContext,
): LooseRecord | null {
  const optionNodes = splitChildren(node, splitOpts(ctx, false)).elements;
  if (optionNodes.length === 0) return settings;
  const selectOptions = optionNodes.map((option, i) => {
    const label = splitChildren(option, splitOpts(ctx, false)).text.trim();
    const value = stringAttributeValue(readAttributes(option), "value", false, constsMap(ctx));
    return { id: options[i]?.id ?? newEntityId(), label, value: value ?? label };
  });
  // Options whose values all equal their labels stay plain child elements, as before.
  const needed = Array.isArray(settings?.selectOptions) || selectOptions.some((o) => o.value !== o.label);
  if (!needed || isEqual(settings?.selectOptions, selectOptions)) return settings;
  return { ...settings, selectOptions };
}

function resolveOptionContent(
  text: string,
  value: string | undefined,
  old: EditorElement | undefined,
): string {
  if (!old) return value !== undefined && value !== "" ? value : text;
  const previous = old.content ?? "";
  if (value === undefined || (text !== "" && text !== previous && value === previous)) {
    return text;
  }
  return value;
}

function convertOptions(
  node: t.JSXElement,
  existing: EditorElement | undefined,
  parentId: string,
  ctx: ParseContext,
): EditorElement[] {
  const before = existing ? childrenOf(existing) : [];
  const { text: selectText, elements: optionNodes } = splitChildren(node, splitOpts(ctx, false));
  if (selectText.trim() !== "") {
    throw new CodeError("Text inside <select> must be placed inside <option>.", node.loc);
  }

  return optionNodes.map((option, i) => {
    assertAttributesScoped(option, boundSet(ctx), constsMap(ctx));
    if (!isTag(option, "option")) {
      throw new CodeError(
        `<${tagName(option)}> can't be inside a <select>; use <option>.`,
        option.loc,
      );
    }
    const { text } = splitChildren(option, splitOpts(ctx, false));
    const optionAttrs = readAttributes(option);
    const value = stringAttributeValue(optionAttrs, "value", false, constsMap(ctx));
    const old = before[i];
    const content = resolveOptionContent(text, value, old);

    if (old) {
      if (old.content === content && old.parentId === parentId) return old;
      return { ...old, parentId, content };
    }
    return createTextElement(ctx.pageId, parentId, content, option.loc);
  });
}

function readBooleanAttr(
  attrs: ReadonlyMap<string, t.JSXAttribute>,
  primary: string,
  fallback: string,
  staticConsts?: ReadonlyMap<string, StaticValue>,
): boolean | undefined {
  const attr = attrs.get(primary) ?? attrs.get(fallback);
  if (!attr) return undefined;
  const val = attributeValue(attr, staticConsts);
  return val.ok && typeof val.value === "boolean" ? val.value : undefined;
}

function parseTableColumn(
  th: t.JSXElement,
  index: number,
  existingCol: TableColumnDefinition | undefined,
  ctx: ParseContext,
): TableColumnDefinition {
  assertAttributesScoped(th, boundSet(ctx), constsMap(ctx));
  const thAttrs = readAttributes(th);
  const consts = constsMap(ctx);
  const id =
    stringAttributeValue(thAttrs, "data-col-id", false, consts) ??
    existingCol?.id ??
    `col_${index + 1}`;
  const header = splitChildren(th, splitOpts(ctx, false)).text;

  let align: "left" | "center" | "right" | undefined;
  let width: number | string | undefined;

  const styleAttr = thAttrs.get("style");
  if (styleAttr) {
    const styleVal = attributeValue(styleAttr, consts);
    if (styleVal.ok && isPlainRecord(styleVal.value)) {
      const ta = styleVal.value.textAlign;
      if (ta === "left" || ta === "center" || ta === "right") align = ta;
      const w = styleVal.value.width;
      if (typeof w === "number" || typeof w === "string") width = w;
    }
  }
  const attrAlign =
    stringAttributeValue(thAttrs, "data-align", false, consts) ??
    stringAttributeValue(thAttrs, "align", false, consts);
  if (attrAlign === "left" || attrAlign === "center" || attrAlign === "right") {
    align = attrAlign;
  }
  const widthAttr = thAttrs.get("data-width") ?? thAttrs.get("width");
  if (width === undefined && widthAttr) {
    const wVal = attributeValue(widthAttr, consts);
    if (wVal.ok && (typeof wVal.value === "number" || typeof wVal.value === "string")) {
      width = wVal.value;
    }
  }

  const accessor =
    stringAttributeValue(thAttrs, "data-accessor", false, consts) ?? existingCol?.accessor;
  const sortableAttr = thAttrs.get("data-sortable");
  let sortable = existingCol?.sortable;
  if (sortableAttr) {
    const sVal = attributeValue(sortableAttr, consts);
    if (sVal.ok && typeof sVal.value === "boolean") sortable = sVal.value;
  }

  return {
    id,
    header,
    ...(accessor !== undefined ? { accessor } : {}),
    ...(width !== undefined ? { width } : {}),
    ...(align !== undefined ? { align } : {}),
    ...(sortable !== undefined ? { sortable } : {}),
  };
}

function convertHtmlTableRow(
  tr: t.JSXElement,
  pageId: string,
  tableId: string,
  ctx: ParseContext,
  codeVisible?: string,
): FrameElement {
  assertAttributesScoped(tr, boundSet(ctx), constsMap(ctx));
  const rowId = newEntityId();
  const trAttrs = readAttributes(tr);
  const consts = constsMap(ctx);
  const dynamicRowClass = isDynamicBoundAttr(trAttrs.get("className"), consts);
  const rowClasses = dynamicRowClass
    ? ""
    : splitClasses(
        stringAttributeValue(trAttrs, "className", true, consts) ?? "",
      ).join(" ");
  const rowCodeProps = collectCodeProps(tr, "Frame", "tr", consts);
  const { elements: cellNodes } = splitChildren(tr, splitOpts(ctx, false));

  const cells: EditorElement[] = cellNodes
    .filter((cell) => isTag(cell, "td") || isTag(cell, "th"))
    .map((cell) => {
      assertAttributesScoped(cell, boundSet(ctx), constsMap(ctx));
      const cellSplit = splitChildren(cell, splitOpts(ctx, true));
      const cellAttrs = readAttributes(cell);
      const cellTag = tagName(cell);
      const dynamicCellClass = isDynamicBoundAttr(cellAttrs.get("className"), consts);
      const cellTw = dynamicCellClass
        ? ""
        : splitClasses(
            stringAttributeValue(cellAttrs, "className", true, consts) ?? "",
          ).join(" ");
      if (cellSplit.elements.length === 0) {
        const cellCodeProps = collectCodeProps(cell, "Text", cellTag, consts);
        return createTextElement(
          pageId,
          rowId,
          cellSplit.text,
          cell.loc,
          cellTw || undefined,
          cellSplit.codeText,
          undefined,
          cellCodeProps,
        );
      }
      const cellId = newEntityId();
      const nestedChildren = cellSplit.elements.map((el) =>
        convertElement(el, cellId, ctx, cellSplit.visibilityByElement.get(el)),
      );
      const cellCodeProps = collectCodeProps(cell, "Frame", cellTag, consts);
      const cellSettings: LooseRecord = {};
      if (cellSplit.codeText && cellSplit.codeText.length > 0) {
        cellSettings.codeText = cellSplit.codeText;
      }
      if (cellCodeProps.length > 0) {
        cellSettings.codeProps = cellCodeProps;
      }
      const frameCell: FrameElement = {
        id: cellId,
        type: "Frame",
        pageId,
        parentId: rowId,
        content: cellSplit.text,
        styles: {},
        settings: Object.keys(cellSettings).length > 0 ? cellSettings : null,
        ...(cellTw ? { tailwindStyles: cellTw } : {}),
        elements: nestedChildren,
      };
      return frameCell;
    });

  const rowSettings: LooseRecord = {};
  if (codeVisible) rowSettings.codeVisible = codeVisible;
  if (rowCodeProps.length > 0) rowSettings.codeProps = rowCodeProps;

  return {
    id: rowId,
    type: "Frame",
    pageId,
    parentId: tableId,
    content: "",
    styles: {},
    settings: Object.keys(rowSettings).length > 0 ? rowSettings : null,
    ...(rowClasses ? { tailwindStyles: rowClasses } : {}),
    elements: cells,
  };
}

function parseTableStructure(
  node: t.JSXElement,
  pageId: string,
  tableId: string,
  attrs: ReadonlyMap<string, t.JSXAttribute>,
  existing: EditorElement | undefined,
  ctx: ParseContext,
  codeVisible?: string,
): { settings: LooseRecord | null; elements: EditorElement[] } {
  const consts = constsMap(ctx);
  const modeled = modeledAttributesFor("Table", "table");
  const base = settingsFromAttributes(attrs, existing, modeled, undefined, consts) ?? {};
  const nextSettings: LooseRecord = { ...base };

  const bordered = readBooleanAttr(attrs, "data-bordered", "bordered", consts);
  const striped = readBooleanAttr(attrs, "data-striped", "striped", consts);
  const hoverable = readBooleanAttr(attrs, "data-hoverable", "hoverable", consts);
  const compact = readBooleanAttr(attrs, "data-compact", "compact", consts);
  if (bordered !== undefined) nextSettings.bordered = bordered;
  if (striped !== undefined) nextSettings.striped = striped;
  if (hoverable !== undefined) nextSettings.hoverable = hoverable;
  if (compact !== undefined) nextSettings.compact = compact;

  const existingColumns: readonly TableColumnDefinition[] =
    existing?.type === "Table" && Array.isArray(existing.settings?.columns)
      ? existing.settings.columns
      : [];

  const { text: looseText, elements: tableChildren } = splitChildren(node, splitOpts(ctx, false));
  if (looseText.trim() !== "") {
    throw new CodeError(
      "Text inside <table> must sit inside <caption>, <th>, or <td>.",
      node.loc,
    );
  }

  let caption: string | undefined;
  const headerCells: t.JSXElement[] = [];
  const bodyRows: Array<{ row: t.JSXElement; codeVisible?: string }> = [];

  for (const child of tableChildren) {
    assertAttributesScoped(child, boundSet(ctx), constsMap(ctx));
    const childTag = tagName(child);
    if (childTag === "caption") {
      caption = splitChildren(child, splitOpts(ctx, false)).text;
    } else if (childTag === "thead") {
      const headSplit = splitChildren(child, splitOpts(ctx, false));
      for (const rowOrCell of headSplit.elements) {
        assertAttributesScoped(rowOrCell, boundSet(ctx), constsMap(ctx));
        if (isTag(rowOrCell, "tr")) {
          for (const cell of splitChildren(rowOrCell, splitOpts(ctx, false)).elements) {
            if (isTag(cell, "th") || isTag(cell, "td")) headerCells.push(cell);
          }
        } else if (isTag(rowOrCell, "th")) {
          headerCells.push(rowOrCell);
        }
      }
    } else if (childTag === "tbody" || childTag === "tfoot") {
      const bodySplit = splitChildren(child, splitOpts(ctx, false));
      for (const row of bodySplit.elements) {
        if (isTag(row, "tr")) {
          bodyRows.push({ row, codeVisible: bodySplit.visibilityByElement.get(row) });
        }
      }
    } else if (childTag === "tr") {
      bodyRows.push({ row: child });
    }
  }

  if (caption !== undefined) {
    nextSettings.caption = caption;
  }
  if (headerCells.length > 0) {
    nextSettings.columns = headerCells.map((th, idx) =>
      parseTableColumn(th, idx, existingColumns[idx], ctx),
    );
  }

  let bodyElements: EditorElement[] = [];
  if (bodyRows.length === 1) {
    const singleRowCells = splitChildren(bodyRows[0]!.row, splitOpts(ctx, false)).elements.filter(
      (c) => isTag(c, "td") || isTag(c, "th"),
    );
    if (singleRowCells.length === 1) {
      const onlyCell = singleRowCells[0]!;
      const cellAttrs = readAttributes(onlyCell);
      const cellSplit = splitChildren(onlyCell, splitOpts(ctx, false));
      const isSlot =
        cellAttrs.has("data-wb-slot") ||
        (cellAttrs.has("colSpan") && cellSplit.text.trim() === "");
      if (isSlot) {
        bodyElements = cellSplit.elements.map((el) =>
          convertElement(el, tableId, ctx, cellSplit.visibilityByElement.get(el)),
        );
        const stabilized = mergeStabilizedSettings(nextSettings, existing);
        return {
          settings: applyCodeSettings(
            stabilized,
            node,
            "Table",
            "table",
            attrs,
            undefined,
            codeVisible,
            consts,
          ),
          elements: existing
            ? keepUnsupported(bodyElements, childrenOf(existing))
            : bodyElements,
        };
      }
    }
  }

  bodyElements = bodyRows.map(({ row, codeVisible: rowVisible }) =>
    convertHtmlTableRow(row, pageId, tableId, ctx, rowVisible),
  );
  const stabilized = mergeStabilizedSettings(nextSettings, existing);
  return {
    settings: applyCodeSettings(
      stabilized,
      node,
      "Table",
      "table",
      attrs,
      undefined,
      codeVisible,
      consts,
    ),
    elements: existing ? keepUnsupported(bodyElements, childrenOf(existing)) : bodyElements,
  };
}

export function keepUnsupported(
  next: readonly EditorElement[],
  before: readonly EditorElement[],
): EditorElement[] {
  const out = [...next];
  before.forEach((el, i) => {
    if (hasGenerateStrategy(el.type)) return;
    out.splice(Math.min(i, out.length), 0, el);
  });
  return out;
}

function toComponentInstance(
  existing: EditorElement,
  parentId: string | undefined,
  childNodes: readonly t.JSXElement[],
  node: t.JSXElement,
): EditorElement {
  if (childNodes.length) {
    throw new CodeError(
      "Edit the component master to change its children.",
      childNodes[0]?.loc ?? node.loc,
    );
  }
  return { ...existing, parentId };
}

const ICON_CANDIDATES: readonly ElementType[] = ["Icon"];

const TEXT_OVERRIDE_TYPES: ReadonlySet<ElementType> = new Set([
  "Text",
  "Span",
  "Heading",
  "Label",
  "Blockquote",
  "Code",
  "Link",
  "Button",
]);

function matchSinglePropTextChild(
  node: t.JSXElement,
  slots: ComponentPropSlots | undefined,
): ParamPropInfo | null {
  if (!slots) return null;
  let exprMatch: ParamPropInfo | null = null;
  for (const child of node.children) {
    if (t.isJSXText(child)) {
      if (child.value.trim() !== "") return null;
      continue;
    }
    if (t.isJSXElement(child)) continue;
    if (t.isJSXExpressionContainer(child)) {
      if (t.isJSXEmptyExpression(child.expression)) continue;
      if (exprMatch) return null;
      const matched = matchPropExpression(child.expression, slots);
      if (!matched) return null;
      exprMatch = matched;
      continue;
    }
    return null;
  }
  return exprMatch;
}

function matchPropAttr(
  attr: t.JSXAttribute | undefined,
  slots: ComponentPropSlots | undefined,
): ParamPropInfo | null {
  if (!slots || !attr || !t.isJSXExpressionContainer(attr.value)) return null;
  if (t.isJSXEmptyExpression(attr.value.expression)) return null;
  return matchPropExpression(attr.value.expression, slots);
}

function recordPropSlotBinding(
  slots: ComponentPropSlots | undefined,
  info: ParamPropInfo,
  nodeId: string,
  field: "text" | "src" | "alt" | "href",
): void {
  if (!slots || slots.bindings.has(info.propName)) return;
  slots.bindings.set(info.propName, {
    nodeId,
    field,
    defaultValue: info.defaultValue,
  });
}

/** Tags whose children follow their own rules, so loose text is left for them to reject or keep. */
const OWN_CHILD_RULES: ReadonlySet<string> = new Set([
  "select", "option", "table", "thead", "tbody", "tfoot", "tr", "td", "th", "pre", "code", "video", "audio",
]);
/** Elements that render their text as a label before their children. */
const LABEL_FIRST_TAGS: ReadonlySet<string> = new Set(["button", "a"]);

type ChildKind = "element" | "text" | "blank";

function childKind(child: t.JSXElement["children"][number]): ChildKind {
  if (t.isJSXElement(child)) return "element";
  if (t.isJSXText(child)) return cleanJsxText(child.value).trim() === "" ? "blank" : "text";
  if (t.isJSXExpressionContainer(child)) {
    if (t.isJSXEmptyExpression(child.expression)) return "blank";
    const expr = unparen(child.expression);
    if (expr && t.isLogicalExpression(expr) && expr.operator === "&&" && t.isJSXElement(unparen(expr.right))) {
      return "element";
    }
    return "text";
  }
  return "element";
}

/**
 * An element keeps one text value next to its children, so text written between
 * child elements would be dropped or moved. Each run of such text becomes a <span>
 * in its place. Button and Link keep text that comes before all their children,
 * since they render it as a label first.
 */
function wrapLooseTextRuns(
  node: t.JSXElement,
  tag: string,
  candidates: readonly ElementType[],
): t.JSXElement {
  if (OWN_CHILD_RULES.has(tag) || Object.hasOwn(WRAPPED_CHILDREN, tag)) return node;
  if (candidates.every((type) => LEAF_TYPES.has(type))) return node;
  const kinds = node.children.map(childKind);
  const firstElement = kinds.indexOf("element");
  const lastText = kinds.lastIndexOf("text");
  if (firstElement === -1 || lastText === -1) return node;
  if (LABEL_FIRST_TAGS.has(tag) && lastText < firstElement) return node;

  const children: t.JSXElement["children"] = [];
  let run: t.JSXElement["children"] = [];
  let runHasText = false;
  const flush = (): void => {
    if (runHasText) {
      const span = t.jsxElement(
        t.jsxOpeningElement(t.jsxIdentifier("span"), []),
        t.jsxClosingElement(t.jsxIdentifier("span")),
        run,
      );
      span.loc = run.find((c) => c.loc)?.loc ?? node.loc;
      children.push(span);
    } else {
      children.push(...run);
    }
    run = [];
    runHasText = false;
  };
  node.children.forEach((child, i) => {
    if (kinds[i] === "element") {
      flush();
      children.push(child);
    } else {
      run.push(child);
      if (kinds[i] === "text") runHasText = true;
    }
  });
  flush();
  const wrapped = t.jsxElement(node.openingElement, node.closingElement, children, node.selfClosing);
  wrapped.loc = node.loc;
  return wrapped;
}


/** A `{items.map((item, index) => <El />)}` in JSX over data that changes at runtime. */
interface RepeatSource {
  readonly items: t.Expression;
  readonly params: readonly string[];
  readonly body: readonly { readonly element: t.JSXElement; readonly visible: string | undefined }[];
  readonly visible: string | undefined;
}

/** Placeholder elements standing for lifted `.map()` calls, read back by convertElement. */
const REPEATS = new WeakMap<t.JSXElement, RepeatSource>();

const COLLECTION_HOOK = "useCollection";

function sourceOf(node: t.Node): string {
  return generate(node).code;
}

/** `cond && <El />` as its element and condition, or a plain element with none. */
function readConditionalElement(node: t.Node): { element: t.JSXElement; visible: string | undefined } | null {
  const expr = t.isExpression(node) ? unparen(node) : node;
  if (t.isJSXElement(expr)) return { element: expr, visible: undefined };
  if (expr && t.isLogicalExpression(expr) && expr.operator === "&&") {
    const right = unparen(expr.right);
    if (right && t.isJSXElement(right)) return { element: right, visible: sourceOf(expr.left) };
  }
  return null;
}

function withoutKey(node: t.JSXElement): t.JSXElement {
  const attributes = node.openingElement.attributes.filter(
    (attr) => !(t.isJSXAttribute(attr) && attributeName(attr) === "key"),
  );
  if (attributes.length === node.openingElement.attributes.length) return node;
  const opening = t.jsxOpeningElement(node.openingElement.name, attributes, node.openingElement.selfClosing);
  opening.loc = node.openingElement.loc;
  const out = t.jsxElement(opening, node.closingElement, node.children, node.selfClosing);
  out.loc = node.loc;
  return out;
}

/** The elements a `.map()` callback returns: one element, a fragment of them, or `cond && <El />`. */
function readCallbackBody(fn: t.ArrowFunctionExpression | t.FunctionExpression): RepeatSource["body"] | null {
  let returned: t.Node | null | undefined = fn.body;
  if (t.isBlockStatement(fn.body)) {
    if (fn.body.body.length !== 1 || !t.isReturnStatement(fn.body.body[0])) {
      const hasJsx = fn.body.body.some(
        (stmt) =>
          t.isReturnStatement(stmt) &&
          stmt.argument !== null &&
          stmt.argument !== undefined &&
          (t.isJSXElement(unparen(stmt.argument)) || t.isJSXFragment(unparen(stmt.argument))),
      );
      if (hasJsx || fn.body.body.length > 1) {
        throw new CodeError(
          "A .map() callback in JSX must return a single element, fragment, or {cond && <El />} directly — do not use a { ...; return ... } block body with local variables.",
          fn.body.loc,
        );
      }
      return null;
    }
    returned = fn.body.body[0].argument;
  }
  if (!returned || !t.isExpression(returned)) return null;
  const expr = unparen(returned);
  if (!expr) return null;
  if (t.isJSXFragment(expr)) {
    const body: { element: t.JSXElement; visible: string | undefined }[] = [];
    for (const child of expr.children) {
      if (t.isJSXText(child) && cleanJsxText(child.value).trim() === "") continue;
      if (t.isJSXExpressionContainer(child) && t.isJSXEmptyExpression(child.expression)) continue;
      const read = t.isJSXElement(child)
        ? { element: child, visible: undefined }
        : t.isJSXExpressionContainer(child) ? readConditionalElement(child.expression) : null;
      if (!read) {
        throw new CodeError(
          "A fragment returned from .map() can only hold elements and {condition && <Element />}.",
          child.loc ?? expr.loc,
        );
      }
      body.push({ element: withoutKey(read.element), visible: read.visible });
    }
    return body.length > 0 ? body : null;
  }
  const read = readConditionalElement(expr);
  return read ? [{ element: withoutKey(read.element), visible: read.visible }] : null;
}

/** `items.map((item, index) => JSX)` as a repeat, or null for anything else. */
function readMapCall(node: t.Node): Omit<RepeatSource, "visible"> | null {
  const expr = t.isExpression(node) ? unparen(node) : null;
  if (!expr || !(t.isCallExpression(expr) || t.isOptionalCallExpression(expr))) return null;
  const callee = expr.callee;
  if (
    !(t.isMemberExpression(callee) || t.isOptionalMemberExpression(callee)) ||
    callee.computed ||
    !t.isIdentifier(callee.property, { name: "map" })
  ) {
    return null;
  }
  const callback = expr.arguments[0];
  if (!callback || !(t.isArrowFunctionExpression(callback) || t.isFunctionExpression(callback))) return null;
  const body = readCallbackBody(callback);
  if (!body) return null;
  const params: string[] = [];
  for (const param of callback.params.slice(0, 2)) {
    if (!t.isIdentifier(param)) {
      throw new CodeError(
        "Name the .map() callback's parameters, as in items.map((item, index) => ...), instead of destructuring them.",
        param.loc ?? expr.loc,
      );
    }
    params.push(param.name);
  }
  return { items: callee.object, params, body };
}

function isEmptyJsxBranch(expr: t.Expression): boolean {
  const u = unparen(expr);
  return (
    t.isNullLiteral(u) ||
    (t.isBooleanLiteral(u) && u.value === false) ||
    t.isIdentifier(u, { name: "undefined" })
  );
}

function hasJsxOrMapBranch(expr: t.Expression): boolean {
  const u = unparen(expr);
  if (t.isJSXElement(u) || t.isJSXFragment(u)) return true;
  if (t.isConditionalExpression(u)) {
    return hasJsxOrMapBranch(u.consequent) || hasJsxOrMapBranch(u.alternate);
  }
  if (t.isLogicalExpression(u) && u.operator === "&&") {
    return hasJsxOrMapBranch(u.right);
  }
  return Boolean(readMapCall(u));
}

function negateCondition(cond: t.Expression): t.Expression {
  const u = unparen(cond);
  if (t.isUnaryExpression(u) && u.operator === "!") return u.argument;
  return t.unaryExpression("!", t.parenthesizedExpression(u));
}

function andConditions(a: t.Expression | null, b: t.Expression): t.Expression {
  return a ? t.logicalExpression("&&", a, b) : b;
}

function flattenConditionalBranch(
  expr: t.Expression,
  cond: t.Expression,
  loc: t.SourceLocation | null | undefined,
  out: t.JSXElement["children"],
): void {
  const u = unparen(expr);
  if (isEmptyJsxBranch(u)) return;
  if (t.isConditionalExpression(u)) {
    flattenConditionalBranch(u.consequent, andConditions(cond, u.test), loc, out);
    flattenConditionalBranch(u.alternate, andConditions(cond, negateCondition(u.test)), loc, out);
    return;
  }
  if (t.isJSXElement(u) || readMapCall(u)) {
    out.push(t.jsxExpressionContainer(t.logicalExpression("&&", cond, u)));
    return;
  }
  if (t.isJSXFragment(u)) {
    for (const child of u.children) {
      if (t.isJSXText(child) && cleanJsxText(child.value).trim() === "") continue;
      if (t.isJSXExpressionContainer(child) && t.isJSXEmptyExpression(child.expression)) continue;
      if (t.isJSXElement(child)) {
        out.push(t.jsxExpressionContainer(t.logicalExpression("&&", cond, child)));
        continue;
      }
      if (t.isJSXExpressionContainer(child) && !t.isJSXEmptyExpression(child.expression)) {
        flattenConditionalBranch(child.expression, cond, child.loc ?? loc, out);
        continue;
      }
      throw new CodeError(
        'Ternaries in JSX cannot return text fragments like <>...</>. Use {cond ? "textA" : "textB"} for text or {cond && <El />} for elements.',
        child.loc ?? loc,
      );
    }
    return;
  }
  throw new CodeError(
    "A ternary in JSX cannot mix elements and text. Use separate {cond && <El />} branches instead.",
    u.loc ?? loc,
  );
}

/**
 * Desugars `{cond ? <A /> : <B />}` (including nested ternaries and `.map()` branches) into
 * `{cond && <A />}` / `{!(cond) && <B />}` children so they compile to visual elements instead
 * of falling back to raw code text. Text-only ternaries like `{ok ? "Yes" : "No"}` are untouched.
 */
function desugarConditionalJsx(node: t.JSXElement): t.JSXElement {
  let changed = false;
  const children: t.JSXElement["children"] = [];
  for (const child of node.children) {
    if (!t.isJSXExpressionContainer(child) || t.isJSXEmptyExpression(child.expression)) {
      children.push(child);
      continue;
    }
    const expr = unparen(child.expression);
    if (expr && t.isConditionalExpression(expr) && hasJsxOrMapBranch(expr)) {
      changed = true;
      flattenConditionalBranch(expr.consequent, expr.test, child.loc, children);
      flattenConditionalBranch(expr.alternate, negateCondition(expr.test), child.loc, children);
      continue;
    }
    if (expr && t.isLogicalExpression(expr) && expr.operator === "&&" && t.isJSXFragment(unparen(expr.right))) {
      changed = true;
      flattenConditionalBranch(expr.right, expr.left, child.loc, children);
      continue;
    }
    children.push(child);
  }
  if (!changed) return node;
  const out = t.jsxElement(node.openingElement, node.closingElement, children, node.selfClosing);
  out.loc = node.loc;
  return out;
}

/**
 * Replaces each `{items.map((item) => <El />)}` child (or `{cond && items.map(...)}`) over data
 * that changes at runtime with a placeholder element; convertElement turns it into a list that
 * renders its children once per value. Static arrays were already unrolled.
 */
function liftDynamicMaps(node: t.JSXElement): t.JSXElement {
  let changed = false;
  const children = node.children.map((child) => {
    if (!t.isJSXExpressionContainer(child) || t.isJSXEmptyExpression(child.expression)) return child;
    const expr = unparen(child.expression);
    if (!expr) return child;
    let visible: string | undefined;
    let call: t.Node = expr;
    if (t.isLogicalExpression(expr) && expr.operator === "&&") {
      visible = sourceOf(expr.left);
      call = expr.right;
    }
    const map = readMapCall(call);
    if (!map) return child;
    const placeholder = t.jsxElement(
      t.jsxOpeningElement(t.jsxIdentifier("CMSContentList"), [], true),
      null,
      [],
      true,
    );
    placeholder.loc = child.loc;
    REPEATS.set(placeholder, { ...map, visible });
    changed = true;
    return placeholder;
  });
  if (!changed) return node;
  const out = t.jsxElement(node.openingElement, node.closingElement, children, node.selfClosing);
  out.loc = node.loc;
  return out;
}

/** Unwraps calls/member chains on `items` to its root variable name, if any. */
function rootIdentifierName(items: t.Expression): string | undefined {
  let node: t.Node = items;
  for (;;) {
    if (t.isCallExpression(node) || t.isOptionalCallExpression(node)) node = node.callee;
    else if (t.isMemberExpression(node) || t.isOptionalMemberExpression(node)) node = node.object;
    else if (t.isTSNonNullExpression(node) || t.isTSAsExpression(node) || t.isParenthesizedExpression(node)) node = node.expression;
    else break;
  }
  return t.isIdentifier(node) ? node.name : undefined;
}

/** The collection id behind `items` when it comes from `const items = useCollection("<id>", ...)`. */
function collectionIdOf(items: t.Expression, ctx: ParseContext): string | undefined {
  const name = rootIdentifierName(items);
  return name ? ctx.collectionSources?.get(name) : undefined;
}

/** The App Data table name behind `items` when it comes from `useTable("<table>", ...)`. */
function tableNameOf(items: t.Expression, ctx: ParseContext): string | undefined {
  const name = rootIdentifierName(items);
  return name ? ctx.tableSources?.get(name) : undefined;
}

/** The App Data tables a component's `const x = useTable("<table>", ...)` (and derived vars) read. */
export function tableSourcesOf(fn: t.Function | null | undefined): ReadonlyMap<string, string> {
  const out = new Map<string, string>();
  if (!fn || !t.isBlockStatement(fn.body)) return out;
  for (const statement of fn.body.body) {
    if (!t.isVariableDeclaration(statement)) continue;
    for (const declarator of statement.declarations) {
      const init = declarator.init;
      if (
        t.isIdentifier(declarator.id) &&
        init &&
        t.isCallExpression(init) &&
        t.isIdentifier(init.callee, { name: "useTable" }) &&
        t.isStringLiteral(init.arguments[0])
      ) {
        out.set(declarator.id.name, init.arguments[0].value);
      }
    }
  }
  if (out.size === 0) return out;
  for (const statement of fn.body.body) {
    if (!t.isVariableDeclaration(statement)) continue;
    for (const declarator of statement.declarations) {
      if (!t.isIdentifier(declarator.id) || !declarator.init || out.has(declarator.id.name)) continue;
      let matched: string | undefined;
      t.traverseFast(declarator.init, (n) => {
        if (!matched && t.isIdentifier(n)) {
          matched = out.get(n.name);
        }
      });
      if (matched) out.set(declarator.id.name, matched);
    }
  }
  return out;
}

/** The collections a component's `const x = useCollection("<id>", ...)` declarations read, by variable. */
export function collectionSourcesOf(fn: t.Function | null | undefined): ReadonlyMap<string, string> {
  const out = new Map<string, string>();
  if (!fn || !t.isBlockStatement(fn.body)) return out;
  for (const statement of fn.body.body) {
    if (!t.isVariableDeclaration(statement)) continue;
    for (const declarator of statement.declarations) {
      const init = declarator.init;
      if (
        t.isIdentifier(declarator.id) &&
        init &&
        t.isCallExpression(init) &&
        t.isIdentifier(init.callee, { name: COLLECTION_HOOK }) &&
        t.isStringLiteral(init.arguments[0])
      ) {
        out.set(declarator.id.name, init.arguments[0].value);
      }
    }
  }
  return out;
}

function convertRepeat(
  node: t.JSXElement,
  repeat: RepeatSource,
  parentId: string | undefined,
  ctx: ParseContext,
  codeVisible: string | undefined,
): EditorElement {
  if (!ctx.pageId) throw new CodeError("There's no active page to add elements to.", node.loc);
  const unbound = findUnboundIdentifier(repeat.items, boundSet(ctx));
  if (unbound) {
    throw new CodeError(`'${unbound.name}' is not defined in this component.`, unbound.loc ?? node.loc);
  }
  const id = newEntityId();
  const inner: ParseContext = {
    ...ctx,
    boundIdentifiers: new Set([...boundSet(ctx), ...repeat.params]),
  };
  const elements = repeat.body.map(({ element, visible }) => convertElement(element, id, inner, visible));
  const settings: LooseRecord = { repeat: { items: sourceOf(repeat.items), params: [...repeat.params] } };
  const contentTypeId = collectionIdOf(repeat.items, ctx);
  if (contentTypeId) settings.contentTypeId = contentTypeId;
  const appTable = tableNameOf(repeat.items, ctx);
  if (appTable) settings.appTable = appTable;
  const visible = repeat.visible ?? codeVisible;
  if (visible) settings.codeVisible = visible;
  // A .map() list fetches nothing itself, so its own CMS settings stay empty.
  const element: LooseRecord = {
    id,
    type: "CMSContentList",
    pageId: ctx.pageId,
    ...(parentId ? { parentId } : {}),
    content: "",
    styles: {},
    tailwindStyles: "",
    settings,
    elements,
  };
  return element as unknown as EditorElement;
}

export function convertElement(
  node: t.JSXElement,
  parentId: string | undefined,
  ctx: ParseContext,
  codeVisible?: string,
): EditorElement {
  const repeat = REPEATS.get(node);
  if (repeat) return convertRepeat(node, repeat, parentId, ctx, codeVisible);
  const tag = tagName(node);
  const lucideIconName = ctx.lucideImports?.get(tag);
  if (lucideIconName === undefined && !ctx.uiImports?.has(tag)) {
    const aliased = ctx.projectImportAliases?.get(tag);
    const catalogEntry = aliased
      ? ctx.catalog?.byPascalName.get(aliased)
      : ctx.catalog?.byPascalName.get(tag);
    if (catalogEntry) {
      const isPending = ctx.pendingComponentNames?.has(catalogEntry.pascalName) ?? false;
      return parseComponentInstance(node, catalogEntry, parentId, ctx, codeVisible, {
        isPending,
      });
    }
  }

  const candidates =
    lucideIconName !== undefined
      ? ICON_CANDIDATES
      : Object.hasOwn(TAG_CANDIDATES, tag)
        ? TAG_CANDIDATES[tag]
        : undefined;

  if (!candidates) {
    throw new CodeError(
      `<${tag}> can't be turned into an element yet. Supported tags: ${SUPPORTED_TAGS}.`,
      node.openingElement.name.loc ?? node.loc,
    );
  }

  node = wrapLooseTextRuns(liftDynamicMaps(desugarConditionalJsx(node)), tag, candidates);
  assertAttributesScoped(node, boundSet(ctx), constsMap(ctx));
  const attrs = readAttributes(node);
  const consts = constsMap(ctx);
  const existing = claimExisting(attrs, candidates, ctx);
  const allowDynamicText = !NO_DYNAMIC_TEXT_TAGS.has(tag);
  const { text, elements: childNodes, codeText: initialCodeText, visibilityByElement } =
    splitChildren(node, splitOpts(ctx, allowDynamicText));

  if (existing && componentSetting(existing)) {
    return toComponentInstance(existing, parentId, childNodes, node);
  }

  const type = resolveElementType(
    tag,
    candidates,
    existing,
    attrs,
    childNodes,
    text,
    node,
    lucideIconName !== undefined,
    ctx,
  );
  const pageId = existing ? existing.pageId : ctx.pageId;
  if (!pageId) {
    throw new CodeError("There's no active page to add elements to.", node.loc);
  }

  const id = existing ? existing.id : newEntityId();
  const classNameAttr = attrs.get("className");
  const dynamicClassName = isDynamicBoundAttr(classNameAttr, consts);
  const written = dynamicClassName
    ? []
    : splitClasses(stringAttributeValue(attrs, "className", true, consts) ?? "");
  const dynamicFallback = dynamicClassName
    ? extractStaticFallbackClasses(classNameAttr)
    : undefined;
  const tailwindStyles = dynamicClassName
    ? (existing?.tailwindStyles || dynamicFallback)
    : ownClasses(written, existing);
  const hasTailwindKey = tailwindStyles !== undefined || Boolean(existing);

  if (type === "Frame" && tailwindStyles) {
    const classes = new Set(tailwindStyles.split(/\s+/));
    if (classes.has("fixed") && classes.has("inset-0")) {
      throw new CodeError(
        'Do not build overlays, drawers, or modals with a "fixed inset-0" <div> — it renders on top of the Design canvas. Use <Drawer side="right" open={...} onOpenChange={...}> or <Dialog open={...} onOpenChange={...}> instead so it lives in Overlays.',
        node.openingElement.loc ?? node.loc,
      );
    }
  }

  let content = existing?.content ?? "";
  let codeText = initialCodeText;
  let src = existing?.src;
  let hasSrcKey = Boolean(existing && "src" in existing);
  let href = existing?.href;
  let hasHrefKey = Boolean(existing && "href" in existing);
  const skipCodePropAttrs = new Set<string>();

  if (tag === "img") {
    const altSlot = matchPropAttr(attrs.get("alt"), ctx.componentPropSlots);
    if (altSlot) {
      content = altSlot.defaultValue;
      skipCodePropAttrs.add("alt");
      recordPropSlotBinding(ctx.componentPropSlots, altSlot, id, "alt");
    } else {
      content = isDynamicBoundAttr(attrs.get("alt"), consts)
        ? (existing?.content ?? "")
        : (stringAttributeValue(attrs, "alt", true, consts) ?? "");
    }
    const srcSlot = matchPropAttr(attrs.get("src"), ctx.componentPropSlots);
    if (srcSlot) {
      src = srcSlot.defaultValue;
      skipCodePropAttrs.add("src");
      recordPropSlotBinding(ctx.componentPropSlots, srcSlot, id, "src");
    } else {
      src = isDynamicBoundAttr(attrs.get("src"), consts)
        ? (existing?.src ?? "")
        : stringAttribute(attrs, "src", existing?.src, consts);
    }
    hasSrcKey = true;
    codeText = undefined;
  } else if (tag === "video" || tag === "audio") {
    let mediaSrc = isDynamicBoundAttr(attrs.get("src"), consts)
      ? (existing?.src ?? "")
      : stringAttribute(attrs, "src", existing?.src, consts);
    if (!mediaSrc && childNodes.length > 0) {
      const sourceChild = childNodes.find((c) => isTag(c, "source"));
      if (sourceChild) {
        assertAttributesScoped(sourceChild, boundSet(ctx), constsMap(ctx));
        const sourceAttrs = readAttributes(sourceChild);
        if (!isDynamicBoundAttr(sourceAttrs.get("src"), consts)) {
          mediaSrc = stringAttributeValue(sourceAttrs, "src", true, consts) ?? mediaSrc;
        }
      }
    }
    src = mediaSrc;
    hasSrcKey = true;
    codeText = undefined;
  } else if (tag === "iframe") {
    src = isDynamicBoundAttr(attrs.get("src"), consts)
      ? (existing?.src ?? "")
      : stringAttribute(attrs, "src", existing?.src, consts);
    hasSrcKey = true;
    codeText = undefined;
  } else if (type === "Code" && tag === "pre" && childNodes.length === 1) {
    const textSlot = matchSinglePropTextChild(childNodes[0]!, ctx.componentPropSlots);
    if (textSlot) {
      content = textSlot.defaultValue;
      codeText = undefined;
      recordPropSlotBinding(ctx.componentPropSlots, textSlot, id, "text");
    } else {
      const preInner = splitChildren(childNodes[0]!, splitOpts(ctx, true));
      content = preInner.text;
      codeText = preInner.codeText;
    }
  } else if (tag !== "select" && tag !== "table") {
    const textSlot = TEXT_OVERRIDE_TYPES.has(type)
      ? matchSinglePropTextChild(node, ctx.componentPropSlots)
      : null;
    if (textSlot) {
      content = textSlot.defaultValue;
      codeText = undefined;
      recordPropSlotBinding(ctx.componentPropSlots, textSlot, id, "text");
    } else {
      content = text;
    }
  }

  if (tag === "a") {
    const hrefSlot = matchPropAttr(attrs.get("href"), ctx.componentPropSlots);
    if (hrefSlot) {
      href = hrefSlot.defaultValue;
      skipCodePropAttrs.add("href");
      recordPropSlotBinding(ctx.componentPropSlots, hrefSlot, id, "href");
    } else {
      href = isDynamicBoundAttr(attrs.get("href"), consts)
        ? (existing?.href ?? "")
        : stringAttribute(attrs, "href", existing?.href, consts);
    }
    hasHrefKey = true;
  } else if (tag === "button" && (attrs.has("data-href") || existing?.href !== undefined)) {
    const hrefSlot = matchPropAttr(attrs.get("data-href"), ctx.componentPropSlots);
    if (hrefSlot) {
      href = hrefSlot.defaultValue;
      skipCodePropAttrs.add("data-href");
      recordPropSlotBinding(ctx.componentPropSlots, hrefSlot, id, "href");
    } else {
      href = isDynamicBoundAttr(attrs.get("data-href"), consts)
        ? (existing?.href ?? "")
        : stringAttribute(attrs, "data-href", existing?.href, consts);
    }
    hasHrefKey = true;
  }

  let settings: LooseRecord | null;
  let elements: EditorElement[] | undefined;

  if (type === "Table") {
    const tableParsed = parseTableStructure(node, pageId, id, attrs, existing, ctx, codeVisible);
    settings = tableParsed.settings;
    elements = tableParsed.elements;
  } else {
    settings = resolveSettings(
      node,
      type,
      tag,
      attrs,
      existing,
      lucideIconName,
      codeText,
      codeVisible,
      consts,
      skipCodePropAttrs.size > 0 ? skipCodePropAttrs : undefined,
    );
    if (tag === "select") {
      elements = convertOptions(node, existing, id, ctx);
      settings = withSelectOptions(settings, node, elements, ctx);
    } else if (!LEAF_TYPES.has(type)) {
      const children = convertChildren(
        node,
        tag,
        id,
        ctx,
        childNodes,
        visibilityByElement,
        text,
      );
      elements = existing ? keepUnsupported(children, childrenOf(existing)) : children;
    }
  }

  return instantiateElement(type, {
    id,
    pageId,
    parentId,
    content,
    name: existing?.name,
    styles: existing?.styles ?? {},
    tailwindStyles,
    hasTailwindKey,
    href,
    hasHrefKey,
    src,
    hasSrcKey,
    order: existing?.order,
    orderKey: existing?.orderKey,
    events: existing?.events,
    settings,
    elements,
  });
}

export { EMPTY_COMPONENT_CATALOG };
