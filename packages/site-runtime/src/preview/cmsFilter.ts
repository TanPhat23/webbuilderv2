/** Lowercase, without Vietnamese and other diacritics, so "dien thoai" finds "Điện thoại". */
function fold(value: string): string {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase().trim();
}

function isEmptyCondition(value: unknown): boolean {
  return value === undefined || value === null || value === "" || (Array.isArray(value) && value.length === 0);
}

function matchesValue(field: unknown, wanted: unknown): boolean {
  if (Array.isArray(wanted)) return wanted.some((one) => matchesValue(field, one));
  // A multiselect field matches when it holds the value.
  if (Array.isArray(field)) return field.some((one) => matchesValue(one, wanted));
  if (typeof field === "string" && (typeof wanted === "string" || typeof wanted === "number")) {
    return fold(field) === fold(String(wanted));
  }
  if (typeof field === "number" && typeof wanted === "string" && wanted.trim() !== "") return field === Number(wanted);
  if (typeof field === "boolean" && typeof wanted === "string") return String(field) === wanted.trim().toLowerCase();
  return field === wanted;
}

/**
 * The CMS items a list shows: every `where` field must match (case- and accent-insensitive;
 * an array means any of; an empty value is ignored), and `search` must appear in some text field.
 */
export function filterCmsItems<T extends Record<string, unknown>>(
  items: readonly T[],
  where?: Readonly<Record<string, unknown>>,
  search?: string,
): T[] {
  const conditions = Object.entries(where ?? {}).filter(([, value]) => !isEmptyCondition(value));
  const needle = typeof search === "string" ? fold(search) : "";
  return items.filter((item) => {
    if (!conditions.every(([key, value]) => matchesValue(item[key], value))) return false;
    if (!needle) return true;
    return Object.values(item).some((value) => typeof value === "string" && fold(value).includes(needle));
  });
}

/** Whether a list filters at all, so it fetches every item rather than only its first page. */
export function hasCmsFilter(where?: Readonly<Record<string, unknown>>, search?: string): boolean {
  return Object.values(where ?? {}).some((value) => !isEmptyCondition(value)) || (typeof search === "string" && search.trim() !== "");
}
