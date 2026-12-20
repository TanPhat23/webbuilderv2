import * as t from "@babel/types";
import { newEntityId } from "@webbuilder/site-runtime/lib/entity-id";
import type {
  FrameElement,
  TableColumnDefinition,
  TextElement,
} from "@webbuilder/site-runtime/types/elements";
import type { EditorElement, ElementType } from "@webbuilder/site-runtime/types/global.type";
import {
  attributeValue,
  CodeError,
  isTag,
  splitChildren,
  stringAttributeValue,
  tagName,
  type SplitChildrenOptions,
} from "./astLiterals";
import { splitClasses } from "./classNames";
import type { CodeTextSegment } from "./customCode";
import { isPlainRecord, type LooseRecord } from "./elementBuilder";
import type { StaticValue } from "./normalize/staticEval";
import type { ParseContext } from "./parseContext";

export interface TableParseDeps {
  readonly assertAttributesScoped: (
    node: t.JSXElement,
    bound: ReadonlySet<string>,
    staticConsts: ReadonlyMap<string, StaticValue>,
  ) => void;
  readonly boundSet: (ctx: ParseContext) => ReadonlySet<string>;
  readonly constsMap: (ctx: ParseContext) => ReadonlyMap<string, StaticValue>;
  readonly readAttributes: (node: t.JSXElement) => Map<string, t.JSXAttribute>;
  readonly splitOpts: (ctx: ParseContext, allowDynamicText: boolean) => SplitChildrenOptions;
  readonly isDynamicBoundAttr: (
    attr: t.JSXAttribute | undefined,
    staticConsts: ReadonlyMap<string, StaticValue>,
  ) => boolean;
  readonly collectCodeProps: (
    node: t.JSXElement,
    type: ElementType,
    tag: string,
    staticConsts?: ReadonlyMap<string, StaticValue>,
    skipCodePropAttrs?: ReadonlySet<string>,
  ) => string[];
  readonly createTextElement: (
    pageId: string | undefined,
    parentId: string,
    content: string,
    loc?: t.SourceLocation | null,
    tailwindStyles?: string,
    codeText?: readonly CodeTextSegment[],
    codeVisible?: string,
    codeProps?: readonly string[],
  ) => TextElement;
  readonly convertElement: (
    node: t.JSXElement,
    parentId: string | undefined,
    ctx: ParseContext,
    codeVisible?: string,
  ) => EditorElement;
  readonly modeledAttributesFor: (type: ElementType, tag: string) => ReadonlySet<string>;
  readonly settingsFromAttributes: (
    attrs: ReadonlyMap<string, t.JSXAttribute>,
    existing: EditorElement | undefined,
    modeled: ReadonlySet<string>,
    renameMap?: Readonly<Record<string, string>>,
    staticConsts?: ReadonlyMap<string, StaticValue>,
    type?: ElementType,
  ) => LooseRecord | null;
  readonly readBooleanAttr: (
    attrs: ReadonlyMap<string, t.JSXAttribute>,
    primary: string,
    fallback: string,
    staticConsts?: ReadonlyMap<string, StaticValue>,
  ) => boolean | undefined;
  readonly mergeStabilizedSettings: (
    next: LooseRecord,
    existing: EditorElement | undefined,
  ) => LooseRecord | null;
  readonly applyCodeSettings: (
    settings: LooseRecord | null | undefined,
    node: t.JSXElement,
    type: ElementType,
    tag: string,
    attrs: ReadonlyMap<string, t.JSXAttribute>,
    codeText: readonly CodeTextSegment[] | undefined,
    codeVisible: string | undefined,
    staticConsts?: ReadonlyMap<string, StaticValue>,
    skipCodePropAttrs?: ReadonlySet<string>,
  ) => LooseRecord | null;
  readonly keepUnsupported: (
    next: readonly EditorElement[],
    before: readonly EditorElement[],
  ) => EditorElement[];
  readonly childrenOf: (el: EditorElement) => EditorElement[];
}

export function parseTableColumn(
  th: t.JSXElement,
  index: number,
  existingCol: TableColumnDefinition | undefined,
  ctx: ParseContext,
  deps: TableParseDeps,
): TableColumnDefinition {
  deps.assertAttributesScoped(th, deps.boundSet(ctx), deps.constsMap(ctx));
  const thAttrs = deps.readAttributes(th);
  const consts = deps.constsMap(ctx);
  const id =
    stringAttributeValue(thAttrs, "data-col-id", false, consts) ??
    existingCol?.id ??
    `col_${index + 1}`;
  const header = splitChildren(th, deps.splitOpts(ctx, false)).text;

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

export function convertHtmlTableRow(
  tr: t.JSXElement,
  pageId: string,
  tableId: string,
  ctx: ParseContext,
  deps: TableParseDeps,
  codeVisible?: string,
): FrameElement {
  deps.assertAttributesScoped(tr, deps.boundSet(ctx), deps.constsMap(ctx));
  const rowId = newEntityId();
  const trAttrs = deps.readAttributes(tr);
  const consts = deps.constsMap(ctx);
  const dynamicRowClass = deps.isDynamicBoundAttr(trAttrs.get("className"), consts);
  const rowClasses = dynamicRowClass
    ? ""
    : splitClasses(
        stringAttributeValue(trAttrs, "className", true, consts) ?? "",
      ).join(" ");
  const rowCodeProps = deps.collectCodeProps(tr, "Frame", "tr", consts);
  const { elements: cellNodes } = splitChildren(tr, deps.splitOpts(ctx, false));

  const cells: EditorElement[] = cellNodes
    .filter((cell) => isTag(cell, "td") || isTag(cell, "th"))
    .map((cell) => {
      deps.assertAttributesScoped(cell, deps.boundSet(ctx), deps.constsMap(ctx));
      const cellSplit = splitChildren(cell, deps.splitOpts(ctx, true));
      const cellAttrs = deps.readAttributes(cell);
      const cellTag = tagName(cell);
      const dynamicCellClass = deps.isDynamicBoundAttr(cellAttrs.get("className"), consts);
      const cellTw = dynamicCellClass
        ? ""
        : splitClasses(
            stringAttributeValue(cellAttrs, "className", true, consts) ?? "",
          ).join(" ");
      if (cellSplit.elements.length === 0) {
        const cellCodeProps = deps.collectCodeProps(cell, "Text", cellTag, consts);
        return deps.createTextElement(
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
        deps.convertElement(el, cellId, ctx, cellSplit.visibilityByElement.get(el)),
      );
      const cellCodeProps = deps.collectCodeProps(cell, "Frame", cellTag, consts);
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

export function parseTableStructure(
  node: t.JSXElement,
  pageId: string,
  tableId: string,
  attrs: ReadonlyMap<string, t.JSXAttribute>,
  existing: EditorElement | undefined,
  ctx: ParseContext,
  deps: TableParseDeps,
  codeVisible?: string,
): { settings: LooseRecord | null; elements: EditorElement[] } {
  const consts = deps.constsMap(ctx);
  const modeled = deps.modeledAttributesFor("Table", "table");
  const base = deps.settingsFromAttributes(attrs, existing, modeled, undefined, consts) ?? {};
  const nextSettings: LooseRecord = { ...base };

  const bordered = deps.readBooleanAttr(attrs, "data-bordered", "bordered", consts);
  const striped = deps.readBooleanAttr(attrs, "data-striped", "striped", consts);
  const hoverable = deps.readBooleanAttr(attrs, "data-hoverable", "hoverable", consts);
  const compact = deps.readBooleanAttr(attrs, "data-compact", "compact", consts);
  if (bordered !== undefined) nextSettings.bordered = bordered;
  if (striped !== undefined) nextSettings.striped = striped;
  if (hoverable !== undefined) nextSettings.hoverable = hoverable;
  if (compact !== undefined) nextSettings.compact = compact;

  const existingColumns: readonly TableColumnDefinition[] =
    existing?.type === "Table" && Array.isArray(existing.settings?.columns)
      ? existing.settings.columns
      : [];

  const { text: looseText, elements: tableChildren } = splitChildren(node, deps.splitOpts(ctx, false));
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
    deps.assertAttributesScoped(child, deps.boundSet(ctx), deps.constsMap(ctx));
    const childTag = tagName(child);
    if (childTag === "caption") {
      caption = splitChildren(child, deps.splitOpts(ctx, false)).text;
    } else if (childTag === "thead") {
      const headSplit = splitChildren(child, deps.splitOpts(ctx, false));
      for (const rowOrCell of headSplit.elements) {
        deps.assertAttributesScoped(rowOrCell, deps.boundSet(ctx), deps.constsMap(ctx));
        if (isTag(rowOrCell, "tr")) {
          for (const cell of splitChildren(rowOrCell, deps.splitOpts(ctx, false)).elements) {
            if (isTag(cell, "th") || isTag(cell, "td")) headerCells.push(cell);
          }
        } else if (isTag(rowOrCell, "th")) {
          headerCells.push(rowOrCell);
        }
      }
    } else if (childTag === "tbody" || childTag === "tfoot") {
      const bodySplit = splitChildren(child, deps.splitOpts(ctx, false));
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
      parseTableColumn(th, idx, existingColumns[idx], ctx, deps),
    );
  }

  let bodyElements: EditorElement[] = [];
  if (bodyRows.length === 1) {
    const singleRowCells = splitChildren(bodyRows[0]!.row, deps.splitOpts(ctx, false)).elements.filter(
      (c) => isTag(c, "td") || isTag(c, "th"),
    );
    if (singleRowCells.length === 1) {
      const onlyCell = singleRowCells[0]!;
      const cellAttrs = deps.readAttributes(onlyCell);
      const cellSplit = splitChildren(onlyCell, deps.splitOpts(ctx, false));
      const isSlot =
        cellAttrs.has("data-wb-slot") ||
        (cellAttrs.has("colSpan") && cellSplit.text.trim() === "");
      if (isSlot) {
        bodyElements = cellSplit.elements.map((el) =>
          deps.convertElement(el, tableId, ctx, cellSplit.visibilityByElement.get(el)),
        );
        const stabilized = deps.mergeStabilizedSettings(nextSettings, existing);
        return {
          settings: deps.applyCodeSettings(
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
            ? deps.keepUnsupported(bodyElements, deps.childrenOf(existing))
            : bodyElements,
        };
      }
    }
  }

  bodyElements = bodyRows.map(({ row, codeVisible: rowVisible }) =>
    convertHtmlTableRow(row, pageId, tableId, ctx, deps, rowVisible),
  );
  const stabilized = deps.mergeStabilizedSettings(nextSettings, existing);
  return {
    settings: deps.applyCodeSettings(
      stabilized,
      node,
      "Table",
      "table",
      attrs,
      undefined,
      codeVisible,
      consts,
    ),
    elements: existing ? deps.keepUnsupported(bodyElements, deps.childrenOf(existing)) : bodyElements,
  };
}
