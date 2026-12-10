import type { CMSWorkspaceResult } from "../hooks/useCMSManager";
import type { ContentStatus, FieldConfig } from "../interfaces/cms.interface";

export interface EditingField {
  name: string;
  type: string;
  required: boolean;
  config?: FieldConfig;
}

export interface EditableItemValues {
  title: string;
  slug: string;
  published: boolean;
  status?: ContentStatus;
  fieldValues: Record<string, string>;
  data?: Record<string, unknown>;
}

export const FIELD_TYPES = [
  "text",
  "textarea",
  "richtext",
  "number",
  "boolean",
  "date",
  "email",
  "url",
  "image",
  "gallery",
  "select",
  "multiselect",
  "relation",
  "json",
] as const;

export type FieldType = (typeof FIELD_TYPES)[number];

export type CMSContextValue = CMSWorkspaceResult & {
  handleDeleteType: (id: string) => void;
  handleDeleteField: (contentTypeId: string, fieldId: string) => void;
  handleDeleteItem: (contentTypeId: string, itemId: string) => void;
};
