import type { EditorElement } from "@webbuilder/site-runtime/types/global.type";
import type {
  ComponentCatalog,
  PendingComponentInstance,
} from "./catalog";
import type { ComponentPropSlots } from "./codecs/componentCodec";
import type { StaticValue } from "./normalize/staticEval";

export interface ParseContext {
  readonly byId: ReadonlyMap<string, EditorElement>;
  readonly pageId: string | undefined;
  readonly claimed: Set<string>;
  readonly lucideImports?: ReadonlyMap<string, string>;
  readonly catalog?: ComponentCatalog;
  readonly uiImports?: ReadonlySet<string>;
  readonly projectImportAliases?: ReadonlyMap<string, string>;
  readonly pendingComponentNames?: ReadonlySet<string>;
  readonly pendingInstances?: PendingComponentInstance[];
  readonly componentPropSlots?: ComponentPropSlots;
  readonly boundIdentifiers?: ReadonlySet<string>;
  readonly initialStateValues?: ReadonlyMap<string, string>;
  readonly staticConsts?: ReadonlyMap<string, StaticValue>;
  /** Variables holding `useCollection("<id>")` records, to their collection id. */
  readonly collectionSources?: ReadonlyMap<string, string>;
  readonly tableSources?: ReadonlyMap<string, string>;
}
