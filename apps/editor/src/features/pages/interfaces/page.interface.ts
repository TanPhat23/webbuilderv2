import type {
  CreatePageInput as SchemaCreatePageInput,
  JsonRecord,
  PageType,
  JsonValue as PageStyleValue,
} from "@/features/pages/schema/page";
import type { PersistedCodePreamble } from "@webbuilder/site-runtime/types/site";

export interface Page {
  Id: string;
  Name: string;
  Slug?: string;
  Type: PageType;
  ContentTypeId?: string | null;
  RequireAuth?: boolean;
  AllowedRoles?: string[];
  Styles: JsonRecord | null;
  /** Page code from the code view; undefined when the API has none for this page. */
  CodePreamble?: PersistedCodePreamble | null;
  ProjectId: string;
  CreatedAt: Date;
  UpdatedAt: Date;
  DeletedAt: Date | null;
}

export type CreatePageInput = Omit<
  Page,
  "Id" | "CreatedAt" | "UpdatedAt" | "DeletedAt"
> & {
  Id?: string;
  CreatedAt?: Date;
  UpdatedAt?: Date;
  DeletedAt?: Date | null;
};

export type UpdatePageInput = Partial<Omit<Page, "Id">> & {
  Id: string;
};

export type PageCreateInput = SchemaCreatePageInput;
export type { PageStyleValue };
