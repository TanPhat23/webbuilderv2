import type { AppColumn, AppRow, JsonValue } from "../interfaces/appdata.interface";

/**
 * Turns what a form field holds into the JSON value the API expects for the column, or
 * `undefined` to leave the column out (so its default applies). Throws an Error with a message
 * fit to show when the text cannot be read as that type.
 */
export function parseFieldValue(column: AppColumn, raw: string): JsonValue | undefined {
  const text = raw.trim();
  if (text === "") return undefined;
  switch (column.type) {
    case "int":
    case "bigint":
    case "money": {
      if (!/^-?\d+$/.test(text)) throw new Error(`${column.name} must be a whole number`);
      const n = Number(text);
      if (!Number.isSafeInteger(n)) throw new Error(`${column.name} is too large`);
      return n;
    }
    case "decimal":
      if (!/^-?\d{1,30}(\.\d{1,30})?$/.test(text)) throw new Error(`${column.name} must be a number`);
      return text;
    case "bool":
      if (text !== "true" && text !== "false") throw new Error(`${column.name} must be yes or no`);
      return text === "true";
    case "json":
      try {
        return JSON.parse(text) as JsonValue;
      } catch {
        throw new Error(`${column.name} must be valid JSON`);
      }
    default:
      return raw; // text keeps its spaces
  }
}

/** Builds the request body from form text, reporting the first problem. Empty fields are left out. */
export function buildRowValues(columns: readonly AppColumn[], fields: Readonly<Record<string, string>>): AppRow {
  const out: AppRow = {};
  for (const column of columns) {
    const raw = fields[column.id];
    if (raw === undefined) continue;
    const value = parseFieldValue(column, raw);
    if (value !== undefined) out[column.name] = value;
  }
  return out;
}

/** How a stored value reads in a table cell. */
export function displayValue(value: JsonValue | undefined): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}
