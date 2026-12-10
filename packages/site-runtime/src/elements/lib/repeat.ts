/**
 * A CMSContentList written in page code as `{items.map((item, index) => (...))}`:
 * the source of the array and the callback's parameter names. The list renders
 * its children once per value of the array, without an element of its own.
 */
export interface RepeatSettings {
  readonly items: string;
  readonly params: readonly string[];
}

export function readRepeat(settings: unknown): RepeatSettings | undefined {
  if (typeof settings !== "object" || settings === null) return undefined;
  const repeat: unknown = Reflect.get(settings, "repeat");
  if (typeof repeat !== "object" || repeat === null) return undefined;
  const items: unknown = Reflect.get(repeat, "items");
  const params: unknown = Reflect.get(repeat, "params");
  if (typeof items !== "string" || items.trim() === "") return undefined;
  if (!Array.isArray(params) || !params.every((p): p is string => typeof p === "string")) return undefined;
  return { items, params };
}
