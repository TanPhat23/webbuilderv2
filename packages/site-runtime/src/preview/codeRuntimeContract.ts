import type { PersistedCodePreamble } from "../types/site";
import { readPageProgram } from "../program/types";

/** Modules user code may import at runtime. The editor compiler and the runtime require both enforce it. */
export const RUNTIME_ALLOWED_MODULES = [
  "react",
  "lucide-react",
  "clsx",
  "tailwind-merge",
  "zod",
  "sonner",
  "lodash-es",
  "@/theme",
  "@/cms",
  "@/data",
  "@/route",
] as const;

export type RuntimeModuleSpecifier = (typeof RUNTIME_ALLOWED_MODULES)[number];

export const CODE_PREAMBLE_VERSION = 1;
export const MAX_CODE_PREAMBLE_PART_LENGTH = 50_000;
export const MAX_COMPILED_JS_LENGTH = 150_000;
/** Whole-payload cap in UTF-8 bytes of the JSON, matching the API's check on the raw codePreamble field. */
export const MAX_CODE_PREAMBLE_BYTES = 250_000;

export function codePreambleByteLength(value: unknown): number {
  return new TextEncoder().encode(JSON.stringify(value)).length;
}

export function isRuntimeModuleSpecifier(value: string): value is RuntimeModuleSpecifier {
  return RUNTIME_ALLOWED_MODULES.some((specifier) => specifier === value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isPart(value: unknown): value is string {
  return typeof value === "string" && value.length <= MAX_CODE_PREAMBLE_PART_LENGTH;
}

/** A persisted preamble read from untrusted JSON (API response or storage), or null when it is not one. */
export function readPersistedCodePreamble(value: unknown): PersistedCodePreamble | null {
  if (!isRecord(value)) return null;
  const { version, imports, top, body, compiledJs } = value;
  const program = readPageProgram(value.program);
  if (!isPart(imports) || !isPart(top) || !isPart(body)) return null;
  if (version !== undefined && typeof version !== "number") return null;
  if (compiledJs !== undefined && (typeof compiledJs !== "string" || compiledJs.length > MAX_COMPILED_JS_LENGTH)) {
    return null;
  }
  return {
    ...(version !== undefined ? { version } : {}),
    imports,
    top,
    body,
    ...(compiledJs !== undefined ? { compiledJs } : {}),
    ...(program ? { program } : {}),
  };
}
