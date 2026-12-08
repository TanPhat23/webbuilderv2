export type CollectionKind = "collection" | "singleton";

export type ContentStatus = "draft" | "published" | "archived";

export type AccessMode =
  | "none"
  | "public"
  | "authenticated"
  | "owner"
  | "roles";

export interface AccessRule {
  mode: AccessMode;
  roles?: string[];
}

export interface ContentAccessPolicy {
  read: AccessRule;
  create: AccessRule;
  update: AccessRule;
  delete: AccessRule;
}

export type CMSJsonPrimitive = string | number | boolean | null;
export type CMSJsonValue =
  | CMSJsonPrimitive
  | CMSJsonPrimitive[]
  | Record<string, CMSJsonPrimitive>;

export interface FieldConfig {
  options?: string[];
  targetCollectionId?: string;
  multiple?: boolean;
  min?: number;
  max?: number;
  defaultValue?: CMSJsonValue;
  unique?: boolean;
  placeholder?: string;
  helpText?: string;
}

export interface ContentType {
  id: string;
  projectId?: string | null;
  name: string;
  slug?: string;
  description?: string;
  kind?: CollectionKind;
  slugField?: string;
  accessPolicy?: ContentAccessPolicy;
  publicRead?: boolean;
  publicCreate?: boolean;
  defaultPublished?: boolean;
  rateLimitPerMin?: number;
  authRead?: boolean;
  authCreate?: boolean;
  ownerScoped?: boolean;
  allowedReadRoles?: string[];
  allowedCreateRoles?: string[];
  fields?: ContentField[];
  items?: ContentItem[];
  createdAt: Date;
  updatedAt: Date;
}

export interface ContentField {
  id: string;
  contentTypeId: string;
  name: string;
  slug?: string;
  type: string;
  position?: number;
  config?: FieldConfig;
  required: boolean;
  contentType?: ContentType;
  values?: ContentFieldValue[];
}

export interface ContentFieldValue {
  id: string;
  contentItemId: string;
  fieldId: string;
  value?: string;
  contentItem?: ContentItem;
  field?: ContentField;
}

export interface ContentFieldValueInput {
  fieldId: string;
  value: string;
}

export interface ContentItem {
  id: string;
  contentTypeId: string;
  title: string;
  slug: string;
  data?: Record<string, CMSJsonValue>;
  status?: ContentStatus;
  published: boolean;
  publishedAt?: string | null;
  createdAt: Date;
  updatedAt: Date;
  contentType?: ContentType;
  fieldValues?: ContentFieldValue[];
}

export interface ContentItemWriteInput extends Omit<
  Partial<ContentItem>,
  "fieldValues"
> {
  fieldValues?: ContentFieldValueInput[];
  data?: Record<string, CMSJsonValue>;
  status?: ContentStatus;
}

export type BulkContentItemAction =
  | "publish"
  | "unpublish"
  | "archive"
  | "delete";

export interface PublicContentQuery {
  contentTypeId?: string;
  limit?: number;
  sortBy?: "title" | "createdAt" | "updatedAt";
  sortOrder?: "asc" | "desc";
}
