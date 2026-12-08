import type {
  CMSJsonValue,
  CollectionKind,
  ContentAccessPolicy,
  FieldConfig,
} from "../interfaces/cms.interface";

export interface CMSTemplateField {
  readonly name: string;
  readonly type: string;
  readonly required: boolean;
  readonly config?: FieldConfig;
}

export interface CMSTemplateItem {
  readonly title: string;
  readonly slug: string;
  readonly published: boolean;
  readonly data: Record<string, CMSJsonValue>;
}

export interface CMSCollectionTemplate {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly kind: CollectionKind;
  readonly accessPolicy: ContentAccessPolicy;
  readonly fields: readonly CMSTemplateField[];
  readonly sampleItems: readonly CMSTemplateItem[];
}

export const CMS_COLLECTION_TEMPLATES: readonly CMSCollectionTemplate[] = [
  {
    id: "products",
    name: "Products",
    description: "E-commerce catalog with pricing, stock, categories, and photos.",
    kind: "collection",
    accessPolicy: {
      read: { mode: "public" },
      create: { mode: "none" },
      update: { mode: "none" },
      delete: { mode: "none" },
    },
    fields: [
      { name: "Price", type: "number", required: true, config: { min: 0 } },
      {
        name: "Category",
        type: "select",
        required: true,
        config: { options: ["Phones", "Laptops", "Audio", "Accessories"] },
      },
      { name: "Image", type: "image", required: false },
      { name: "InStock", type: "boolean", required: false, config: { defaultValue: true } },
      { name: "Summary", type: "textarea", required: false },
    ],
    sampleItems: [
      {
        title: "Pro Wireless Headphones",
        slug: "pro-wireless-headphones",
        published: true,
        data: {
          Price: 249,
          Category: "Audio",
          Image: "https://images.unsplash.com/photo-1505740420928-5e560c06d30e?w=600",
          InStock: true,
          Summary: "Active noise cancellation with 40-hour battery life.",
        },
      },
      {
        title: "Ultrabook Air 14",
        slug: "ultrabook-air-14",
        published: true,
        data: {
          Price: 1299,
          Category: "Laptops",
          Image: "https://images.unsplash.com/photo-1517336714731-489689fd1ca8?w=600",
          InStock: true,
          Summary: "Featherlight aluminum body with all-day battery.",
        },
      },
      {
        title: "Smart Watch Series X",
        slug: "smart-watch-series-x",
        published: true,
        data: {
          Price: 399,
          Category: "Accessories",
          Image: "https://images.unsplash.com/photo-1523275335684-37898b6baf30?w=600",
          InStock: true,
          Summary: "Precision health sensors and sapphire crystal display.",
        },
      },
    ],
  },
  {
    id: "blog-posts",
    name: "Blog Posts",
    description: "Editorial articles with author, cover image, tags, and publish date.",
    kind: "collection",
    accessPolicy: {
      read: { mode: "public" },
      create: { mode: "none" },
      update: { mode: "none" },
      delete: { mode: "none" },
    },
    fields: [
      { name: "Excerpt", type: "textarea", required: true },
      { name: "Cover", type: "image", required: false },
      { name: "Author", type: "text", required: false },
      { name: "PublishedDate", type: "date", required: false },
      {
        name: "Topic",
        type: "select",
        required: false,
        config: { options: ["Product", "Engineering", "Design", "Guides"] },
      },
      { name: "Body", type: "richtext", required: false },
    ],
    sampleItems: [
      {
        title: "Introducing Our New Visual CMS",
        slug: "introducing-visual-cms",
        published: true,
        data: {
          Excerpt: "Manage structured content in a spreadsheet and bind it to pages in one click.",
          Cover: "https://images.unsplash.com/photo-1499750310107-5fef28a66643?w=800",
          Author: "Editorial Team",
          PublishedDate: "2026-12-01",
          Topic: "Product",
          Body: "<p>Welcome to your new CMS collection.</p>",
        },
      },
      {
        title: "Designing High-Converting Landing Pages",
        slug: "designing-high-converting-landing-pages",
        published: true,
        data: {
          Excerpt: "Practical layout and typography principles that lift conversion rates.",
          Cover: "https://images.unsplash.com/photo-1460925895917-afdab827c52f?w=800",
          Author: "Design Team",
          PublishedDate: "2026-12-04",
          Topic: "Design",
          Body: "<p>Clear hierarchy and fast load times matter most.</p>",
        },
      },
      {
        title: "Shipping Faster With Dynamic Detail Pages",
        slug: "shipping-faster-dynamic-detail-pages",
        published: false,
        data: {
          Excerpt: "Build one template page and let your CMS power hundreds of URLs.",
          Cover: "https://images.unsplash.com/photo-1519389950473-47ba0277781c?w=800",
          Author: "Engineering",
          PublishedDate: "2026-12-07",
          Topic: "Engineering",
          Body: "<p>Draft article ready for review.</p>",
        },
      },
    ],
  },
  {
    id: "team-members",
    name: "Team Members",
    description: "Company directory with roles, photos, and bio blurbs.",
    kind: "collection",
    accessPolicy: {
      read: { mode: "public" },
      create: { mode: "none" },
      update: { mode: "none" },
      delete: { mode: "none" },
    },
    fields: [
      { name: "Role", type: "text", required: true },
      {
        name: "Department",
        type: "select",
        required: false,
        config: { options: ["Leadership", "Engineering", "Design", "Operations"] },
      },
      { name: "Avatar", type: "image", required: false },
      { name: "Bio", type: "textarea", required: false },
    ],
    sampleItems: [
      {
        title: "Alex Rivera",
        slug: "alex-rivera",
        published: true,
        data: {
          Role: "Founder & CEO",
          Department: "Leadership",
          Avatar: "https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=400",
          Bio: "Building tools that empower creators to ship faster.",
        },
      },
      {
        title: "Minh Nguyen",
        slug: "minh-nguyen",
        published: true,
        data: {
          Role: "Head of Design",
          Department: "Design",
          Avatar: "https://images.unsplash.com/photo-1580489944761-15a19d654956?w=400",
          Bio: "Obsessed with craft, typography, and calm software.",
        },
      },
      {
        title: "Sam Chen",
        slug: "sam-chen",
        published: true,
        data: {
          Role: "Lead Engineer",
          Department: "Engineering",
          Avatar: "https://images.unsplash.com/photo-1527980965255-d3b416303d12?w=400",
          Bio: "Systems architecture, performance, and developer experience.",
        },
      },
    ],
  },
  {
    id: "faq",
    name: "FAQ",
    description: "Frequently asked questions grouped by category.",
    kind: "collection",
    accessPolicy: {
      read: { mode: "public" },
      create: { mode: "none" },
      update: { mode: "none" },
      delete: { mode: "none" },
    },
    fields: [
      { name: "Answer", type: "textarea", required: true },
      {
        name: "Category",
        type: "select",
        required: false,
        config: { options: ["General", "Billing", "Shipping", "Support"] },
      },
      { name: "Featured", type: "boolean", required: false, config: { defaultValue: false } },
    ],
    sampleItems: [
      {
        title: "How fast is shipping?",
        slug: "how-fast-is-shipping",
        published: true,
        data: {
          Answer: "Orders placed before 2pm ship same day and arrive within 1-3 business days.",
          Category: "Shipping",
          Featured: true,
        },
      },
      {
        title: "What is your return policy?",
        slug: "return-policy",
        published: true,
        data: {
          Answer: "We offer hassle-free 30-day returns on all unused items.",
          Category: "Billing",
          Featured: true,
        },
      },
      {
        title: "How do I contact support?",
        slug: "contact-support",
        published: true,
        data: {
          Answer: "Reach us 7 days a week via live chat or email.",
          Category: "Support",
          Featured: false,
        },
      },
    ],
  },
  {
    id: "form-submissions",
    name: "Form Submissions",
    description: "Publicly submittable leads, contact inquiries, and messages.",
    kind: "collection",
    accessPolicy: {
      read: { mode: "none" },
      create: { mode: "public" },
      update: { mode: "none" },
      delete: { mode: "none" },
    },
    fields: [
      { name: "Email", type: "email", required: true },
      { name: "Message", type: "textarea", required: true },
      {
        name: "LeadStatus",
        type: "select",
        required: false,
        config: { options: ["New", "Contacted", "Qualified", "Closed"], defaultValue: "New" },
      },
    ],
    sampleItems: [
      {
        title: "Enterprise Demo Request",
        slug: "enterprise-demo-request",
        published: false,
        data: {
          Email: "sarah@acme.io",
          Message: "We would love to schedule a walkthrough for our 12-person marketing team.",
          LeadStatus: "New",
        },
      },
    ],
  },
];
