import { createContext, useContext } from "react";

/** Compiled code of the project's component masters, so each instance can run its master's code. */
export interface ComponentRuntimes {
  /** Compiled code by component page id. */
  readonly compiled: Readonly<Record<string, string>>;
  readonly theme?: unknown;
  readonly isPreview: boolean;
}

const ComponentRuntimesContext = createContext<ComponentRuntimes | null>(null);

export const ComponentRuntimesProvider = ComponentRuntimesContext.Provider;

export function useComponentRuntimes(): ComponentRuntimes | null {
  return useContext(ComponentRuntimesContext);
}
