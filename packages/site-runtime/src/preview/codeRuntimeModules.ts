import * as React from "react";
import * as Lucide from "lucide-react";
import * as Clsx from "clsx";
import * as TailwindMerge from "tailwind-merge";
import * as Zod from "zod";
import * as Sonner from "sonner";
import * as LodashEs from "lodash-es";
import { runtimeCn } from "./runtimeCn";
import { useCollection } from "./useCollection";
import { useTable } from "./useTable";
import { useAction } from "./useAction";
import { useRoute } from "./useRoute";
import { RUNTIME_ALLOWED_MODULES, isRuntimeModuleSpecifier, type RuntimeModuleSpecifier } from "./codeRuntimeContract";

export { RUNTIME_ALLOWED_MODULES };

export type RuntimeModule = Readonly<Record<string, unknown>>;
export type RuntimeRequire = (specifier: string) => RuntimeModule;

function buildModule(specifier: RuntimeModuleSpecifier, themeTokens: Readonly<Record<string, unknown>>): RuntimeModule {
  switch (specifier) {
    case "react":
      return { ...React, default: React };
    case "lucide-react":
      return { ...Lucide };
    case "clsx":
      return { ...Clsx, default: Clsx.clsx };
    case "tailwind-merge":
      return { ...TailwindMerge };
    case "zod":
      return { ...Zod };
    case "sonner":
      return { ...Sonner };
    case "lodash-es": {
      const lodash = { ...LodashEs };
      return { ...lodash, default: lodash };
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
export function createRuntimeRequire(themeTokens: Readonly<Record<string, unknown>>): RuntimeRequire {
  const built = new Map<RuntimeModuleSpecifier, RuntimeModule>();
  return (specifier) => {
    if (!isRuntimeModuleSpecifier(specifier)) {
      throw new Error(`Disallowed runtime module: "${specifier}"`);
    }
    const cached = built.get(specifier);
    if (cached) return cached;
    const created = buildModule(specifier, themeTokens);
    built.set(specifier, created);
    return created;
  };
}

export { runtimeCn };
