import * as React from "react";
import * as Clsx from "clsx";
import * as TailwindMerge from "tailwind-merge";
import { runtimeCn } from "./runtimeCn";
import { useCollection } from "./useCollection";
import { useTable } from "./useTable";
import { useAction } from "./useAction";
import { useRoute } from "./useRoute";
import {
  RUNTIME_ALLOWED_MODULES,
  isRuntimeModuleSpecifier,
  type RuntimeModuleSpecifier,
} from "./codeRuntimeContract";

export { RUNTIME_ALLOWED_MODULES };

export type RuntimeModule = Readonly<Record<string, unknown>>;
export type RuntimeRequire = (specifier: string) => RuntimeModule;

type LazyModuleSpecifier = "lucide-react" | "zod" | "sonner" | "lodash-es";

const LAZY_MODULE_CACHE = new Map<LazyModuleSpecifier, RuntimeModule>();

function isLazyModuleSpecifier(
  specifier: RuntimeModuleSpecifier,
): specifier is LazyModuleSpecifier {
  return (
    specifier === "lucide-react" ||
    specifier === "zod" ||
    specifier === "sonner" ||
    specifier === "lodash-es"
  );
}

async function loadLazyModule(
  specifier: LazyModuleSpecifier,
): Promise<RuntimeModule> {
  const cached = LAZY_MODULE_CACHE.get(specifier);
  if (cached) return cached;

  let loaded: RuntimeModule;
  switch (specifier) {
    case "lucide-react": {
      const mod = await import("lucide-react");
      loaded = { ...mod };
      break;
    }
    case "zod": {
      const mod = await import("zod");
      loaded = { ...mod };
      break;
    }
    case "sonner": {
      const mod = await import("sonner");
      loaded = { ...mod };
      break;
    }
    case "lodash-es": {
      const mod = await import("lodash-es");
      const lodash = { ...mod };
      loaded = { ...lodash, default: lodash };
      break;
    }
  }
  LAZY_MODULE_CACHE.set(specifier, loaded);
  return loaded;
}

const REQUIRE_CALL_RE = /__require\(\s*(["'])([^"']+)\1\s*\)/g;

/**
 * Extracts allowlisted module specifiers referenced by `__require("...")` in compiled page code.
 */
export function extractRequiredSpecifiers(
  compiledJs: string,
): readonly RuntimeModuleSpecifier[] {
  const found = new Set<RuntimeModuleSpecifier>();
  for (const match of compiledJs.matchAll(REQUIRE_CALL_RE)) {
    const raw = match[2];
    if (raw && isRuntimeModuleSpecifier(raw)) {
      found.add(raw);
    }
  }
  return [...found];
}

/**
 * Preloads only the heavy optional allowlisted modules (`lodash-es`, `zod`, `lucide-react`, `sonner`)
 * actually referenced by a page's compiled code, keeping unused libraries out of the initial download.
 */
export async function preloadRuntimeModules(
  specifiers: Iterable<string>,
): Promise<ReadonlyMap<RuntimeModuleSpecifier, RuntimeModule>> {
  const loaded = new Map<RuntimeModuleSpecifier, RuntimeModule>();
  const tasks: Array<Promise<void>> = [];

  for (const raw of specifiers) {
    if (!isRuntimeModuleSpecifier(raw) || !isLazyModuleSpecifier(raw)) {
      continue;
    }
    tasks.push(
      loadLazyModule(raw).then((mod) => {
        loaded.set(raw, mod);
      }),
    );
  }

  await Promise.all(tasks);
  return loaded;
}

function buildModule(
  specifier: RuntimeModuleSpecifier,
  themeTokens: Readonly<Record<string, unknown>>,
  preloaded?: ReadonlyMap<RuntimeModuleSpecifier, RuntimeModule>,
): RuntimeModule {
  switch (specifier) {
    case "react":
      return { ...React, default: React };
    case "clsx":
      return { ...Clsx, default: Clsx.clsx };
    case "tailwind-merge":
      return { ...TailwindMerge };
    case "lucide-react":
    case "zod":
    case "sonner":
    case "lodash-es": {
      const mod = preloaded?.get(specifier) ?? LAZY_MODULE_CACHE.get(specifier);
      if (!mod) {
        throw new Error(
          `Runtime module "${specifier}" was not preloaded before execution.`,
        );
      }
      return mod;
    }
    case "@/theme":
      return { theme: themeTokens, default: themeTokens };
    case "@/cms":
      return { useCollection };
    case "@/data":
      return { useTable, useAction };
    case "@/route":
      return { useRoute };
  }
}

/** The `__require` handed to compiled page code: allowlisted modules only, each built once per require. */
export function createRuntimeRequire(
  themeTokens: Readonly<Record<string, unknown>>,
  preloaded?: ReadonlyMap<RuntimeModuleSpecifier, RuntimeModule>,
): RuntimeRequire {
  const built = new Map<RuntimeModuleSpecifier, RuntimeModule>();
  return (specifier) => {
    if (!isRuntimeModuleSpecifier(specifier)) {
      throw new Error(`Disallowed runtime module: "${specifier}"`);
    }
    const cached = built.get(specifier);
    if (cached) return cached;
    const created = buildModule(specifier, themeTokens, preloaded);
    built.set(specifier, created);
    return created;
  };
}

export { runtimeCn };
