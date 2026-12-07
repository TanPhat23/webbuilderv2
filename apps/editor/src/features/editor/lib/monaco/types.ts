import type { CollectionSchema } from "@webbuilder/site-runtime/preview/collectionSchema";
import { collectionTypesLib } from "@/features/editor/lib/code/collectionTypes";
import type { Monaco } from "@monaco-editor/react";
import type { ComponentCatalog } from "@/features/editor/lib/code/catalog";
import { MONACO_EXTERNAL_LIBS } from "./constants";

/**
 * Fetches type definitions from a URL.
 */
async function fetchTypeDefinition(url: string): Promise<string | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) {
      throw new Error(`Failed to fetch types from ${url}: ${res.status}`);
    }
    return await res.text();
  } catch (err: unknown) {
    console.warn("Monaco Type Loader:", err);
    return null;
  }
}

/**
 * Stub type definitions for UI components
 */
const UI_COMPONENT_STUBS = `
declare module '@/components/ui/carousel' {
  import { ReactNode } from 'react';
  export interface CarouselProps {
    children?: ReactNode;
    className?: string;
    [key: string]: any;
  }
  export const Carousel: React.FC<CarouselProps>;
  export const CarouselContent: React.FC<any>;
  export const CarouselItem: React.FC<any>;
  export const CarouselPrevious: React.FC<any>;
  export const CarouselNext: React.FC<any>;
}

declare module '@/components/ui/button' {
  import { ReactNode } from 'react';
  export interface ButtonProps {
    children?: ReactNode;
    className?: string;
    onClick?: () => void;
    [key: string]: any;
  }
  export const Button: React.FC<ButtonProps>;
}

declare module '@/components/ui/card' {
  import { ReactNode } from 'react';
  export interface CardProps {
    children?: ReactNode;
    className?: string;
    [key: string]: any;
  }
  export const Card: React.FC<CardProps>;
  export const CardContent: React.FC<CardProps>;
  export const CardDescription: React.FC<CardProps>;
  export const CardHeader: React.FC<CardProps>;
  export const CardTitle: React.FC<CardProps>;
}

declare module '@/components/ui/input' {
  export interface InputProps {
    className?: string;
    [key: string]: any;
  }
  export const Input: React.FC<InputProps>;
}

declare module '@/components/ui/select' {
  import { ReactNode } from 'react';
  export interface SelectProps {
    children?: ReactNode;
    [key: string]: any;
  }
  export const Select: React.FC<SelectProps>;
  export const SelectContent: React.FC<SelectProps>;
  export const SelectItem: React.FC<SelectProps>;
  export const SelectTrigger: React.FC<SelectProps>;
  export const SelectValue: React.FC<SelectProps>;
}

declare module '@/components/ui/dialog' {
  import { ReactNode } from 'react';
  export interface DialogProps {
    children?: ReactNode;
    [key: string]: any;
  }
  export const Dialog: React.FC<DialogProps>;
  export const DialogContent: React.FC<DialogProps>;
  export const DialogDescription: React.FC<DialogProps>;
  export const DialogHeader: React.FC<DialogProps>;
  export const DialogTitle: React.FC<DialogProps>;
  export const DialogTrigger: React.FC<DialogProps>;
}

declare module '@/components/ui/checkbox' {
  export interface CheckboxProps {
    className?: string;
    [key: string]: any;
  }
  export const Checkbox: React.FC<CheckboxProps>;
}

declare module '@/components/ui/radio-group' {
  import { ReactNode } from 'react';
  export interface RadioGroupProps {
    children?: ReactNode;
    [key: string]: any;
  }
  export const RadioGroup: React.FC<RadioGroupProps>;
  export const RadioGroupItem: React.FC<RadioGroupProps>;
}

declare module '@/components/ui/tabs' {
  import { ReactNode } from 'react';
  export interface TabsProps {
    children?: ReactNode;
    [key: string]: any;
  }
  export const Tabs: React.FC<TabsProps>;
  export const TabsContent: React.FC<TabsProps>;
  export const TabsList: React.FC<TabsProps>;
  export const TabsTrigger: React.FC<TabsProps>;
}

declare module '@/components/ui/badge' {
  import { ReactNode } from 'react';
  export interface BadgeProps {
    children?: ReactNode;
    className?: string;
    [key: string]: any;
  }
  export const Badge: React.FC<BadgeProps>;
}

declare module '@/components/ui/alert' {
  import { ReactNode } from 'react';
  export interface AlertProps {
    children?: ReactNode;
    className?: string;
    [key: string]: any;
  }
  export const Alert: React.FC<AlertProps>;
  export const AlertDescription: React.FC<AlertProps>;
  export const AlertTitle: React.FC<AlertProps>;
}

declare module '@/components/ui/tooltip' {
  import { ReactNode } from 'react';
  export interface TooltipProps {
    children?: ReactNode;
    [key: string]: any;
  }
  export const Tooltip: React.FC<TooltipProps>;
  export const TooltipContent: React.FC<TooltipProps>;
  export const TooltipProvider: React.FC<TooltipProps>;
  export const TooltipTrigger: React.FC<TooltipProps>;
}

declare module '@/components/ui/popover' {
  import { ReactNode } from 'react';
  export interface PopoverProps {
    children?: ReactNode;
    [key: string]: any;
  }
  export const Popover: React.FC<PopoverProps>;
  export const PopoverContent: React.FC<PopoverProps>;
  export const PopoverTrigger: React.FC<PopoverProps>;
}

declare module '@/components/ui/accordion' {
  import { ReactNode } from 'react';
  export interface AccordionProps {
    children?: ReactNode;
    [key: string]: any;
  }
  export const Accordion: React.FC<AccordionProps>;
  export const AccordionContent: React.FC<AccordionProps>;
  export const AccordionItem: React.FC<AccordionProps>;
  export const AccordionTrigger: React.FC<AccordionProps>;
}

declare module '@/components/ui/sheet' {
  import { ReactNode } from 'react';
  export interface SheetProps {
    children?: ReactNode;
    [key: string]: any;
  }
  export const Sheet: React.FC<SheetProps>;
  export const SheetContent: React.FC<SheetProps>;
  export const SheetDescription: React.FC<SheetProps>;
  export const SheetHeader: React.FC<SheetProps>;
  export const SheetTitle: React.FC<SheetProps>;
  export const SheetTrigger: React.FC<SheetProps>;
}

declare module '@/components/ui/slider' {
  export interface SliderProps {
    className?: string;
    [key: string]: any;
  }
  export const Slider: React.FC<SliderProps>;
}

declare module '@/components/ui/switch' {
  export interface SwitchProps {
    className?: string;
    [key: string]: any;
  }
  export const Switch: React.FC<SwitchProps>;
}

declare module '@/components/ui/table' {
  import { ReactNode } from 'react';
  export interface TableProps {
    children?: ReactNode;
    [key: string]: any;
  }
  export const Table: React.FC<TableProps>;
  export const TableBody: React.FC<TableProps>;
  export const TableCell: React.FC<TableProps>;
  export const TableHead: React.FC<TableProps>;
  export const TableHeader: React.FC<TableProps>;
  export const TableRow: React.FC<TableProps>;
}

declare module 'lucide-react' {
  import type { FC, SVGAttributes } from 'react';
  export interface LucideProps extends SVGAttributes<SVGElement> {
    size?: number | string;
    strokeWidth?: number | string;
    color?: string;
    fill?: string;
    absoluteStrokeWidth?: boolean;
    className?: string;
  }
  export type LucideIcon = FC<LucideProps>;
  export const ArrowLeft: LucideIcon;
  export const ArrowRight: LucideIcon;
  export const Check: LucideIcon;
  export const CheckCircle2: LucideIcon;
  export const ChevronDown: LucideIcon;
  export const ChevronRight: LucideIcon;
  export const Globe: LucideIcon;
  export const Heart: LucideIcon;
  export const Home: LucideIcon;
  export const Mail: LucideIcon;
  export const Menu: LucideIcon;
  export const Plus: LucideIcon;
  export const Search: LucideIcon;
  export const Settings: LucideIcon;
  export const Shield: LucideIcon;
  export const Sparkles: LucideIcon;
  export const Star: LucideIcon;
  export const User: LucideIcon;
  export const X: LucideIcon;
  export const Zap: LucideIcon;
}

declare module '@/theme' {
  export type ProjectTheme = {
    readonly primary?: string;
    readonly primaryForeground?: string;
    readonly secondary?: string;
    readonly secondaryForeground?: string;
    readonly accent?: string;
    readonly accentForeground?: string;
    readonly background?: string;
    readonly foreground?: string;
    readonly card?: string;
    readonly cardForeground?: string;
    readonly muted?: string;
    readonly mutedForeground?: string;
    readonly border?: string;
    readonly destructive?: string;
    readonly destructiveForeground?: string;
    readonly fontFamily?: string;
    readonly letterTracking?: number;
    readonly borderRadius?: number;
    readonly spacing?: number;
    readonly shadowStyle?: string;
    readonly [key: string]: string | number | undefined;
  };
  export const theme: ProjectTheme;
}
`;

const PROJECT_COMPONENTS_LIB_PATH =
  "file:///node_modules/@project-components/types.d.ts";

let projectComponentsLibDisposable: { dispose(): void } | null = null;

/**
 * Registers or replaces TypeScript module declarations (`@/components/<PascalName>`)
 * for every component in the active project's catalog.
 */
export function updateMonacoComponentTypes(
  monaco: Monaco,
  catalog: ComponentCatalog,
): void {
  projectComponentsLibDisposable?.dispose();
  projectComponentsLibDisposable = null;

  const declarations = catalog.list.map((entry) => {
    const propLines = Object.keys(entry.props)
      .filter((key) => key !== "className" && /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(key))
      .map((key) => `    ${key}?: string;`);

    return `declare module '@/components/${entry.pascalName}' {
  import type { FC } from 'react';
  export interface ${entry.pascalName}Props {
    className?: string;
${propLines.join("\n")}
  }
  export const ${entry.pascalName}: FC<${entry.pascalName}Props>;
  export default ${entry.pascalName};
}`;
  });

  projectComponentsLibDisposable =
    monaco.languages.typescript.typescriptDefaults.addExtraLib(
      declarations.join("\n\n"),
      PROJECT_COMPONENTS_LIB_PATH,
    );
}

const PROJECT_COLLECTIONS_LIB_PATH = "file:///node_modules/@webbuilder/collections.d.ts";
let projectCollectionsLibDisposable: { dispose(): void } | null = null;

/** Types useCollection and item with the project's collections and their fields. */
export function updateMonacoCollectionTypes(monaco: Monaco, schemas: readonly CollectionSchema[]): void {
  projectCollectionsLibDisposable?.dispose();
  projectCollectionsLibDisposable = monaco.languages.typescript.typescriptDefaults.addExtraLib(
    collectionTypesLib(schemas),
    PROJECT_COLLECTIONS_LIB_PATH,
  );
}

/**
 * Loads external type definitions into the Monaco editor for better IntelliSense.
 */
export async function loadMonacoTypes(monaco: Monaco): Promise<void> {
  try {
    // Add UI component stubs first
    monaco.languages.typescript.typescriptDefaults.addExtraLib(
      UI_COMPONENT_STUBS,
      "file:///node_modules/@ui-components/types.d.ts",
    );

    const results = await Promise.all(
      MONACO_EXTERNAL_LIBS.map(async (lib) => {
        const content = await fetchTypeDefinition(lib.url);
        return { content, path: lib.path };
      }),
    );

    for (const { content, path } of results) {
      if (content) {
        monaco.languages.typescript.typescriptDefaults.addExtraLib(
          content,
          path,
        );
      }
    }
  } catch (err) {
    console.error("Error loading Monaco types:", err);
  }
}
