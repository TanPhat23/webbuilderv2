import z from "zod";

const AccessRuleSchema = z.object({
  mode: z.enum(["none", "public", "authenticated", "owner", "roles"]),
  roles: z.array(z.string().max(64)).max(20).optional(),
});

const ContentAccessPolicySchema = z.object({
  read: AccessRuleSchema,
  create: AccessRuleSchema,
  update: AccessRuleSchema,
  delete: AccessRuleSchema,
});

const CMSJsonPrimitiveSchema = z.union([
  z.string(),
  z.number(),
  z.boolean(),
  z.null(),
]);

const CMSJsonValueSchema = z.union([
  CMSJsonPrimitiveSchema,
  z.array(CMSJsonPrimitiveSchema),
  z.record(z.string(), CMSJsonPrimitiveSchema),
]);

const FieldConfigSchema = z.object({
  options: z.array(z.string()).optional(),
  targetCollectionId: z.string().optional(),
  multiple: z.boolean().optional(),
  min: z.number().optional(),
  max: z.number().optional(),
  defaultValue: CMSJsonValueSchema.optional(),
  unique: z.boolean().optional(),
  placeholder: z.string().optional(),
  helpText: z.string().optional(),
});

const ContentTypeFormSchema = z.object({
  name: z.string().min(1, "Name is required"),
  description: z.string().optional(),
  kind: z.enum(["collection", "singleton"]).optional(),
  slugField: z.string().optional(),
  accessPolicy: ContentAccessPolicySchema.optional(),
});

const ContentFieldFormSchema = z.object({
  name: z.string().min(1, "Name is required"),
  slug: z.string().optional(),
  type: z.string().min(1, "Type is required"),
  required: z.boolean(),
  position: z.number().int().optional(),
  config: FieldConfigSchema.optional(),
});

const ContentItemFormSchema = z.object({
  title: z.string().optional(),
  slug: z.string().optional(),
  status: z.enum(["draft", "published", "archived"]).optional(),
  published: z.boolean().optional(),
  data: z.record(z.string(), CMSJsonValueSchema).optional(),
});

export {
  AccessRuleSchema,
  ContentAccessPolicySchema,
  FieldConfigSchema,
  ContentTypeFormSchema,
  ContentFieldFormSchema,
  ContentItemFormSchema,
};
