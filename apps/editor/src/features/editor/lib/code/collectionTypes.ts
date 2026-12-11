import { parseExpression } from "@babel/parser";
import * as t from "@babel/types";
import type { EditorElement } from "@webbuilder/site-runtime/types/global.type";
import { readRepeat } from "@webbuilder/site-runtime/elements/lib/repeat";
import {
  BUILTIN_ITEM_FIELDS,
  collectionDeclarations,
  type CollectionSchema,
} from "@webbuilder/site-runtime/preview/collectionSchema";
import type { ContentType } from "@/features/cms/interfaces/cms.interface";
import { readCodeText, readCodeVisible } from "./customCode";

/** The project's collections as schemas, from the editor's content types. */
export function contentTypesToSchemas(types: readonly ContentType[] | undefined): CollectionSchema[] {
  return (types ?? []).map((type) => ({
    id: type.id,
    slug: type.slug ?? "",
    name: type.name,
    fields: (type.fields ?? []).map((field) => ({ name: field.name, type: field.type, required: field.required })),
  }));
}

/** Monaco declarations for page code: typed useCollection for each collection, and the implicit item. */
export function collectionTypesLib(schemas: readonly CollectionSchema[]): string {
  return `${collectionDeclarations(schemas)}

interface CollectionOptions {
  /** Field values the items must match; an array matches any of its values, an empty value is ignored. */
  where?: Record<string, unknown>;
  /** Text some field of the item must contain. */
  search?: string;
  sortBy?: "title" | "createdAt" | "updatedAt";
  sortOrder?: "asc" | "desc";
  limit?: number;
  offset?: number;
}

/** The items of a collection, by its id or slug; empty until they load. */
declare function __wbUseCollection<K extends keyof WebbuilderCollections>(collection: K, options?: CollectionOptions): WebbuilderCollections[K][];
declare function __wbUseCollection(collection: string, options?: CollectionOptions): Record<string, any>[];
declare const useCollection: typeof __wbUseCollection;
/** On a dynamic page, its record; inside a collection list, the list's item. */
declare const item: Record<string, any>;

declare module "@/cms" {
  export const useCollection: typeof __wbUseCollection;
}

interface TableOptions {
  /** Column values the rows must match; a list matches any of its values, null matches empty, blank values are ignored. */
  where?: Record<string, string | number | boolean | null | undefined | (string | number | boolean)[]>;
  /** A column name, "-column" for newest/largest first, or a list of them. */
  sort?: string | string[];
  /** At most 200; default 50. */
  limit?: number;
  offset?: number;
  /** Relation columns to replace with the linked row. */
  expand?: string[];
}

type TableChange<T> = Promise<{ ok: true; value: T } | { ok: false; error: string }>;

interface TableHandle {
  /** Empty until the rows load. */
  rows: Record<string, any>[];
  /** How many rows match, ignoring limit; null until known. */
  total: number | null;
  loading: boolean;
  error: string | null;
  /** Adds a row; lists of this table update by themselves. Never throws: check ok. */
  insert(values: Record<string, unknown>): TableChange<Record<string, any>>;
  update(id: string, values: Record<string, unknown>): TableChange<Record<string, any>>;
  remove(id: string): TableChange<null>;
  refresh(): void;
}

/** A table of this site's own database. Who may see or change rows is set in the table's access rules. */
declare function useTable(table: string, options?: TableOptions): TableHandle;

interface ActionHandle {
  /** Runs a server-side app action (e.g. "place-order"). Never throws: check ok. */
  run(payload: Record<string, unknown>): TableChange<Record<string, any>>;
  readonly loading: boolean;
  readonly error: string | null;
  readonly data: Record<string, any> | null;
}

/** Runs a transactional server-side action on this site's database (such as "place-order"). */
declare function useAction(action: string): ActionHandle;

declare module "@/data" {
  export const useTable: typeof useTable;
  export const useAction: typeof useAction;
}

interface RouteHandle {
  /** Current path, e.g. "/products/wireless-headphones". */
  readonly pathname: string;
  /** Matched dynamic route parameters, e.g. params.slug. */
  readonly params: Readonly<Record<string, string>>;
  /** Navigate to another page on this site. */
  readonly navigate: (href: string, opts?: { readonly newTab?: boolean; readonly replace?: boolean }) => void;
}

/** Current route path, dynamic params (such as slug), and navigation helper. */
declare function useRoute(): RouteHandle;

declare module "@/route" {
  export const useRoute: typeof useRoute;
}
`;
}

function codeSources(element: EditorElement): string[] {
  const out: string[] = [];
  const visible = readCodeVisible(element.settings);
  if (visible !== undefined) out.push(visible);
  for (const segment of readCodeText(element.settings) ?? []) if (typeof segment !== "string") out.push(segment.expr);
  const settings = element.settings as Record<string, unknown> | null | undefined;
  if (Array.isArray(settings?.codeProps)) {
    const props = settings.codeProps.filter((p): p is string => typeof p === "string");
    if (props.length > 0) out.push(`<x ${props.join(" ")} />`);
  }
  return out;
}

/** Field names read as \`name.field\` in the code. */
function fieldsRead(source: string, name: string): Set<string> {
  const read = new Set<string>();
  let root: t.Node;
  try {
    root = parseExpression(source, { plugins: ["jsx", "typescript"] });
  } catch {
    return read;
  }
  const visit = (node: t.Node): void => {
    if ((t.isMemberExpression(node) || t.isOptionalMemberExpression(node)) && !node.computed &&
      t.isIdentifier(node.object, { name }) && t.isIdentifier(node.property)) {
      read.add(node.property.name);
    }
    for (const key of t.VISITOR_KEYS[node.type] ?? []) {
      const child: unknown = Reflect.get(node, key);
      for (const one of Array.isArray(child) ? child : [child]) {
        if (one && typeof one === "object" && typeof (one as t.Node).type === "string") visit(one as t.Node);
      }
    }
  };
  visit(root);
  return read;
}

const MAX_WARNINGS = 10;

/**
 * Fields page code reads from a collection's items that the collection does not have, e.g.
 * \`p.pricee\` inside \`products.map((p) => ...)\` over useCollection("products").
 */
export function unknownFieldWarnings(elements: readonly EditorElement[], schemas: readonly CollectionSchema[]): string[] {
  const warnings: string[] = [];
  const seen = new Set<string>();
  const walk = (nodes: readonly EditorElement[], lists: readonly { readonly param: string; readonly schema: CollectionSchema }[]): void => {
    for (const element of nodes) {
      for (const source of codeSources(element)) {
        for (const { param, schema } of lists) {
          for (const field of fieldsRead(source, param)) {
            if (field in BUILTIN_ITEM_FIELDS || schema.fields.some((f) => f.name === field)) continue;
            const key = `${schema.id}:${field}`;
            if (seen.has(key) || warnings.length >= MAX_WARNINGS) continue;
            seen.add(key);
            const names = schema.fields.map((f) => f.name).join(", ");
            warnings.push(`${param}.${field}: the collection "${schema.slug || schema.id}" has no field "${field}"; its fields are ${names || "(none)"}, plus ${Object.keys(BUILTIN_ITEM_FIELDS).join(", ")}.`);
          }
        }
      }
      const repeat = readRepeat(element.settings);
      const collection = (element.settings as Record<string, unknown> | null | undefined)?.contentTypeId;
      const schema = repeat && typeof collection === "string"
        ? schemas.find((s) => s.id === collection || (s.slug !== "" && s.slug === collection))
        : undefined;
      const param = repeat?.params[0];
      const inner = schema && param ? [...lists.filter((l) => l.param !== param), { param, schema }] : repeat ? lists.filter((l) => !repeat.params.includes(l.param)) : lists;
      if ("elements" in element && Array.isArray(element.elements)) walk(element.elements, inner);
    }
  };
  walk(elements, []);
  return warnings;
}
