import type { AppColumn, AppSchema, AppTable, ColumnConfig, ColumnType, TableAccess } from "../interfaces/appdata.interface";
import { newId } from "./schema-editing";

interface ColumnSpec {
  readonly name: string;
  readonly type: ColumnType;
  readonly required?: boolean;
  readonly unique?: boolean;
  readonly default?: string | number | boolean;
  readonly config?: ColumnConfig;
  /** For relations: the name of the table it links to, in the same template. */
  readonly links?: string;
}

interface TableSpec {
  readonly name: string;
  readonly label: string;
  readonly columns: readonly ColumnSpec[];
  readonly access: TableAccess;
}

const STAFF = ["admin"];

/** Anyone may look; only staff change it. */
const CATALOG_ACCESS: TableAccess = {
  read: { mode: "public" },
  create: { mode: "roles", roles: STAFF },
  update: { mode: "roles", roles: STAFF },
  delete: { mode: "roles", roles: STAFF },
};

/** A customer sees their own rows and staff see all; only signed-in users place them. */
const ORDER_ACCESS: TableAccess = {
  read: { mode: "owner_or_roles", roles: STAFF },
  create: { mode: "authenticated" },
  update: { mode: "roles", roles: STAFF },
  delete: { mode: "none" },
};

function build(specs: readonly TableSpec[]): AppSchema {
  const ids = new Map(specs.map((t) => [t.name, newId()]));
  const tables: AppTable[] = specs.map((t) => ({
    id: ids.get(t.name) as string,
    name: t.name,
    label: t.label,
    columns: t.columns.map((c): AppColumn => {
      const target = c.links ? ids.get(c.links) : undefined;
      if (c.links && !target) throw new Error(`template: ${t.name}.${c.name} links to unknown table ${c.links}`);
      return {
        id: newId(),
        name: c.name,
        type: c.type,
        nullable: !c.required,
        ...(c.unique ? { unique: true } : {}),
        ...(c.default !== undefined ? { default: c.default } : {}),
        ...(c.config || target ? { config: { ...c.config, ...(target ? { target } : {}) } } : {}),
      };
    }),
    access: structuredClone(t.access),
  }));
  return { tables };
}

export interface TemplateInfo {
  readonly id: "shop";
  readonly title: string;
  readonly description: string;
  /** What the template deliberately leaves out, shown next to it. */
  readonly notIncluded: string;
  readonly create: (options?: { currency?: string }) => AppSchema;
}

/**
 * Categories, products, orders and order lines, with access rules that suit a shop: a public
 * catalogue only staff edit, and orders each customer sees for themselves.
 */
export function shopTemplate(options: { currency?: string } = {}): AppSchema {
  const currency = /^[A-Z]{3}$/.test(options.currency ?? "") ? (options.currency as string) : "USD";
  const money: ColumnConfig = { currency };
  return build([
    {
      name: "categories",
      label: "Categories",
      access: CATALOG_ACCESS,
      columns: [
        { name: "name", type: "text", required: true, unique: true, config: { maxLength: 80 } },
        { name: "slug", type: "text", required: true, unique: true, config: { maxLength: 80 } },
        { name: "image", type: "file" },
      ],
    },
    {
      name: "products",
      label: "Products",
      access: CATALOG_ACCESS,
      columns: [
        { name: "name", type: "text", required: true, config: { maxLength: 120 } },
        { name: "slug", type: "text", required: true, unique: true, config: { maxLength: 120 } },
        { name: "description", type: "longtext" },
        { name: "price", type: "money", required: true, default: 0, config: money },
        { name: "compare_at_price", type: "money", config: money },
        { name: "image", type: "file" },
        { name: "category", type: "relation", links: "categories", config: { onDelete: "set_null" } },
        { name: "stock", type: "int", required: true, default: 0 },
      ],
    },
    {
      name: "orders",
      label: "Orders",
      access: ORDER_ACCESS,
      columns: [
        { name: "customer_name", type: "text", required: true, config: { maxLength: 120 } },
        { name: "email", type: "text", required: true, config: { maxLength: 200 } },
        { name: "phone", type: "text", config: { maxLength: 40 } },
        { name: "shipping_address", type: "longtext", required: true },
        {
          name: "status",
          type: "enum",
          required: true,
          default: "pending",
          config: { enumValues: ["pending", "paid", "shipped", "delivered", "cancelled"] },
        },
        { name: "total", type: "money", required: true, default: 0, config: money },
        { name: "note", type: "longtext" },
      ],
    },
    {
      name: "order_items",
      label: "Order items",
      access: { ...ORDER_ACCESS, update: { mode: "none" } },
      columns: [
        { name: "order_id", type: "relation", required: true, links: "orders", config: { onDelete: "cascade" } },
        { name: "product_id", type: "relation", links: "products", config: { onDelete: "set_null" } },
        // The name and price at the time of purchase: later edits to the product must not rewrite history.
        { name: "product_name", type: "text", required: true, config: { maxLength: 120 } },
        { name: "unit_price", type: "money", required: true, config: money },
        { name: "quantity", type: "int", required: true, default: 1 },
      ],
    },
  ]);
}

export const TEMPLATES: readonly TemplateInfo[] = [
  {
    id: "shop",
    title: "Online shop",
    description: "Categories, products, orders and order lines, with the right access rules already set.",
    notIncluded:
      "Payments are not included, and prices sent from a page are not checked by the server yet, so confirm each order before you ship it.",
    create: shopTemplate,
  },
];
