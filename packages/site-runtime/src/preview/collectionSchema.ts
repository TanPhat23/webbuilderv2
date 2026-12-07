/** A collection's fields as sites and page code see them; served at /api/data/<collection>/schema. */
export interface CollectionSchemaField {
  readonly name: string;
  readonly type: string;
  readonly required: boolean;
}

export interface CollectionSchema {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
  readonly fields: readonly CollectionSchemaField[];
}

/** Fields every item has, besides its collection's own. */
export const BUILTIN_ITEM_FIELDS: Readonly<Record<string, string>> = {
  id: "string",
  slug: "string",
  title: "string",
  published: "boolean",
  createdAt: "string",
  updatedAt: "string",
  contentTypeId: "string",
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** A schema from untrusted JSON, or null when it is not one. */
export function readCollectionSchema(value: unknown): CollectionSchema | null {
  if (!isRecord(value) || typeof value.id !== "string" || !Array.isArray(value.fields)) return null;
  const fields: CollectionSchemaField[] = [];
  for (const field of value.fields) {
    if (!isRecord(field) || typeof field.name !== "string" || typeof field.type !== "string") continue;
    fields.push({ name: field.name, type: field.type, required: field.required === true });
  }
  return {
    id: value.id,
    slug: typeof value.slug === "string" ? value.slug : "",
    name: typeof value.name === "string" ? value.name : "",
    fields,
  };
}

function coerceValue(type: string, value: unknown): unknown {
  if (typeof value !== "string") return value;
  const text = value.trim();
  switch (type) {
    case "number": {
      if (text === "") return null;
      const n = Number(text);
      return Number.isFinite(n) ? n : value;
    }
    case "boolean":
      if (text === "true" || text === "1") return true;
      if (text === "false" || text === "0" || text === "") return false;
      return value;
    case "multiselect": {
      if (!text.startsWith("[")) return text === "" ? [] : text.split(",").map((part) => part.trim()).filter(Boolean);
      try {
        const parsed: unknown = JSON.parse(text);
        return Array.isArray(parsed) ? parsed.map(String) : value;
      } catch {
        return value;
      }
    }
    default:
      return value;
  }
}

/** An item with its number, boolean and multiselect fields as numbers, booleans and arrays (the API stores text). */
export function coerceRecord<T extends Record<string, unknown>>(record: T, schema: CollectionSchema | null): T {
  if (!schema) return record;
  let out: Record<string, unknown> | null = null;
  for (const field of schema.fields) {
    if (!(field.name in record)) continue;
    const next = coerceValue(field.type, record[field.name]);
    if (next === record[field.name]) continue;
    out ??= { ...record };
    out[field.name] = next;
  }
  return (out ?? record) as T;
}

const TS_TYPES: Readonly<Record<string, string>> = {
  number: "number | null",
  boolean: "boolean",
  multiselect: "string[]",
};

const IDENTIFIER = /^[A-Za-z_$][A-Za-z0-9_$]*$/;
const propName = (name: string): string => (IDENTIFIER.test(name) ? name : JSON.stringify(name));

/** A TypeScript name for a collection, e.g. "Sản phẩm" (san-pham) → SanPham. */
export function collectionTypeName(schema: CollectionSchema): string {
  const source = schema.slug || schema.name || schema.id;
  const words = source
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[đĐ]/g, "d")
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean);
  const name = words.map((w) => w[0]!.toUpperCase() + w.slice(1)).join("");
  return /^[A-Za-z]/.test(name) ? name : `Collection${name}`;
}

/** The interface of one collection's items. */
export function collectionInterface(schema: CollectionSchema, name: string = collectionTypeName(schema)): string {
  const lines = Object.entries(BUILTIN_ITEM_FIELDS).map(([field, type]) => `  ${field}: ${type};`);
  for (const field of schema.fields) {
    if (field.name in BUILTIN_ITEM_FIELDS) continue;
    const type = TS_TYPES[field.type] ?? "string";
    lines.push(`  ${propName(field.name)}${field.required ? "" : "?"}: ${type};`);
  }
  return `interface ${name} {\n${lines.join("\n")}\n}`;
}

/**
 * Declarations for page code: an item interface per collection and useCollection overloads
 * keyed by each collection's id and slug.
 */
export function collectionDeclarations(schemas: readonly CollectionSchema[]): string {
  const used = new Set<string>();
  const entries: string[] = [];
  const interfaces: string[] = [];
  for (const schema of schemas) {
    let name = collectionTypeName(schema);
    while (used.has(name)) name += "_";
    used.add(name);
    interfaces.push(collectionInterface(schema, name));
    for (const key of new Set([schema.id, schema.slug].filter(Boolean))) entries.push(`  ${JSON.stringify(key)}: ${name};`);
  }
  return [
    ...interfaces,
    `interface WebbuilderCollections {\n${entries.join("\n")}\n}`,
  ].join("\n\n");
}
