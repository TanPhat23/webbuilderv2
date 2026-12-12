import type { ElementTemplate } from "@webbuilder/site-runtime/types/global.type";
import type { CustomComponent } from "../types";

function pricingCard(
  tier: string,
  price: string,
  description: string,
  features: readonly string[],
  highlighted: boolean,
): ElementTemplate {
  return {
    type: "Frame",
    name: `${tier}PricingCard`,
    content: "",
    tailwindStyles: highlighted
      ? "rounded-2xl border-2 border-primary bg-card p-7 flex flex-col gap-5 shadow-md"
      : "rounded-2xl border border-border bg-card p-7 flex flex-col gap-5",
    elements: [
      {
        type: "Frame",
        content: "",
        tailwindStyles: "flex flex-col gap-1.5",
        elements: [
          {
            type: "Heading",
            content: tier,
            tailwindStyles: "text-lg font-semibold text-foreground",
            settings: { level: 3 },
          },
          {
            type: "Text",
            content: description,
            tailwindStyles: "text-xs text-muted-foreground",
          },
        ],
      },
      {
        type: "Text",
        content: price,
        tailwindStyles: "text-4xl font-bold tracking-tight text-foreground tabular-nums",
      },
      {
        type: "Frame",
        content: "",
        tailwindStyles: "flex flex-col gap-2.5 flex-1",
        elements: features.map((feat) => ({
          type: "Text" as const,
          content: `✓ ${feat}`,
          tailwindStyles: "text-sm text-muted-foreground",
        })),
      },
      {
        type: "Button",
        content: highlighted ? "Get Started" : "Choose Plan",
        tailwindStyles: highlighted
          ? "w-full rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground"
          : "w-full rounded-xl border border-border bg-background px-4 py-2.5 text-sm font-semibold text-foreground",
      },
    ],
  };
}

export const pricingTableComponent: CustomComponent = {
  component: {
    type: "Section",
    name: "Pricing Table",
    content: "",
    tailwindStyles: "w-full bg-background py-20 px-6",
    elements: [
      {
        type: "Frame",
        name: "PricingContainer",
        content: "",
        tailwindStyles: "max-w-6xl mx-auto flex flex-col gap-12",
        elements: [
          {
            type: "Frame",
            name: "PricingHeader",
            content: "",
            tailwindStyles: "text-center max-w-2xl mx-auto flex flex-col gap-3",
            elements: [
              {
                type: "Heading",
                content: "Simple, transparent pricing",
                tailwindStyles: "text-3xl md:text-4xl font-bold tracking-tight text-foreground",
                settings: { level: 2 },
              },
              {
                type: "Text",
                content: "Start free and scale smoothly as your store and team grow.",
                tailwindStyles: "text-sm text-muted-foreground",
              },
            ],
          },
          {
            type: "Frame",
            name: "PricingGrid",
            content: "",
            tailwindStyles: "grid grid-cols-1 md:grid-cols-3 gap-6",
            elements: [
              pricingCard(
                "Starter",
                "$0 / mo",
                "For personal projects and prototypes.",
                ["1 published site", "Built-in authentication", "Community support"],
                false,
              ),
              pricingCard(
                "Pro",
                "$29 / mo",
                "For growing stores and production apps.",
                ["Unlimited pages & products", "Custom domain & SSL", "Priority email support"],
                true,
              ),
              pricingCard(
                "Enterprise",
                "$99 / mo",
                "For teams needing custom scale.",
                ["Dedicated resources", "Role-based access control", "SLA & onboarding"],
                false,
              ),
            ],
          },
        ],
      },
    ],
  },
};

export const testimonialsGridComponent: CustomComponent = {
  component: {
    type: "Section",
    name: "Testimonials Grid",
    content: "",
    tailwindStyles: "w-full bg-background py-20 px-6",
    elements: [
      {
        type: "Frame",
        name: "TestimonialsContainer",
        content: "",
        tailwindStyles: "max-w-6xl mx-auto flex flex-col gap-10",
        elements: [
          {
            type: "Heading",
            content: "Loved by builders and teams",
            tailwindStyles: "text-3xl font-bold tracking-tight text-foreground text-center",
            settings: { level: 2 },
          },
          {
            type: "Frame",
            name: "TestimonialsCards",
            content: "",
            tailwindStyles: "grid grid-cols-1 md:grid-cols-3 gap-6",
            elements: [
              {
                type: "Frame",
                content: "",
                tailwindStyles: "rounded-2xl border border-border bg-card p-6 flex flex-col gap-4",
                elements: [
                  {
                    type: "Text",
                    content:
                      "\"We launched our full storefront and order dashboard in a single afternoon without touching glue code.\"",
                    tailwindStyles: "text-sm leading-relaxed text-foreground",
                  },
                  {
                    type: "Text",
                    content: "Minh Tran — Founder, Studio K",
                    tailwindStyles: "text-xs font-medium text-muted-foreground",
                  },
                ],
              },
              {
                type: "Frame",
                content: "",
                tailwindStyles: "rounded-2xl border border-border bg-card p-6 flex flex-col gap-4",
                elements: [
                  {
                    type: "Text",
                    content:
                      "\"Switching between visual editing and clean React code saved our design and engineering team weeks.\"",
                    tailwindStyles: "text-sm leading-relaxed text-foreground",
                  },
                  {
                    type: "Text",
                    content: "Sarah Chen — Product Lead",
                    tailwindStyles: "text-xs font-medium text-muted-foreground",
                  },
                ],
              },
              {
                type: "Frame",
                content: "",
                tailwindStyles: "rounded-2xl border border-border bg-card p-6 flex flex-col gap-4",
                elements: [
                  {
                    type: "Text",
                    content:
                      "\"Built-in database tables, payments, and customer login all worked together out of the box.\"",
                    tailwindStyles: "text-sm leading-relaxed text-foreground",
                  },
                  {
                    type: "Text",
                    content: "David Park — Operations Director",
                    tailwindStyles: "text-xs font-medium text-muted-foreground",
                  },
                ],
              },
            ],
          },
        ],
      },
    ],
  },
};

export const faqSectionComponent: CustomComponent = {
  component: {
    type: "Section",
    name: "FAQ Section",
    content: "",
    tailwindStyles: "w-full bg-background py-20 px-6",
    elements: [
      {
        type: "Frame",
        name: "FaqContainer",
        content: "",
        tailwindStyles: "max-w-4xl mx-auto flex flex-col gap-8",
        elements: [
          {
            type: "Heading",
            content: "Frequently asked questions",
            tailwindStyles: "text-3xl font-bold tracking-tight text-foreground text-center",
            settings: { level: 2 },
          },
          {
            type: "Frame",
            name: "FaqList",
            content: "",
            tailwindStyles: "flex flex-col gap-4",
            elements: [
              {
                type: "Frame",
                content: "",
                tailwindStyles: "rounded-2xl border border-border bg-card p-6 flex flex-col gap-2",
                elements: [
                  {
                    type: "Heading",
                    content: "How quickly can I publish my site?",
                    tailwindStyles: "text-base font-semibold text-foreground",
                    settings: { level: 3 },
                  },
                  {
                    type: "Text",
                    content:
                      "Click Publish at any time to deploy your site with SSL, live App Data, and checkout enabled.",
                    tailwindStyles: "text-sm text-muted-foreground",
                  },
                ],
              },
              {
                type: "Frame",
                content: "",
                tailwindStyles: "rounded-2xl border border-border bg-card p-6 flex flex-col gap-2",
                elements: [
                  {
                    type: "Heading",
                    content: "Can I customize every component?",
                    tailwindStyles: "text-base font-semibold text-foreground",
                    settings: { level: 3 },
                  },
                  {
                    type: "Text",
                    content:
                      "Yes. Every block uses standard layout frames and semantic theme tokens editable in Design or Code mode.",
                    tailwindStyles: "text-sm text-muted-foreground",
                  },
                ],
              },
            ],
          },
        ],
      },
    ],
  },
};

export const featureBentoGridComponent: CustomComponent = {
  component: {
    type: "Section",
    name: "Feature Bento Grid",
    content: "",
    tailwindStyles: "w-full bg-background py-20 px-6",
    elements: [
      {
        type: "Frame",
        name: "BentoContainer",
        content: "",
        tailwindStyles: "max-w-6xl mx-auto flex flex-col gap-10",
        elements: [
          {
            type: "Heading",
            content: "Everything you need in one workspace",
            tailwindStyles: "text-3xl font-bold tracking-tight text-foreground",
            settings: { level: 2 },
          },
          {
            type: "Frame",
            name: "BentoGrid",
            content: "",
            tailwindStyles: "grid grid-cols-1 md:grid-cols-12 gap-5",
            elements: [
              {
                type: "Frame",
                content: "",
                tailwindStyles:
                  "md:col-span-7 rounded-2xl border border-border bg-card p-8 flex flex-col gap-3",
                elements: [
                  {
                    type: "Heading",
                    content: "Visual + Code Two-Way Sync",
                    tailwindStyles: "text-xl font-semibold text-foreground",
                    settings: { level: 3 },
                  },
                  {
                    type: "Text",
                    content:
                      "Edit layouts visually on the canvas or jump straight into TSX with zero lock-in.",
                    tailwindStyles: "text-sm text-muted-foreground",
                  },
                ],
              },
              {
                type: "Frame",
                content: "",
                tailwindStyles:
                  "md:col-span-5 rounded-2xl border border-border bg-card p-8 flex flex-col gap-3",
                elements: [
                  {
                    type: "Heading",
                    content: "Built-in Auth & RLS",
                    tailwindStyles: "text-xl font-semibold text-foreground",
                    settings: { level: 3 },
                  },
                  {
                    type: "Text",
                    content: "Zero-config visitor accounts scoped securely to each project.",
                    tailwindStyles: "text-sm text-muted-foreground",
                  },
                ],
              },
            ],
          },
        ],
      },
    ],
  },
};

export const ctaBannerComponent: CustomComponent = {
  component: {
    type: "Section",
    name: "CTA Banner",
    content: "",
    tailwindStyles: "w-full bg-background py-16 px-6",
    elements: [
      {
        type: "Frame",
        name: "CtaCard",
        content: "",
        tailwindStyles:
          "max-w-5xl mx-auto rounded-3xl bg-primary text-primary-foreground px-8 py-14 text-center flex flex-col items-center gap-5",
        elements: [
          {
            type: "Heading",
            content: "Ready to launch your next project?",
            tailwindStyles: "text-3xl md:text-4xl font-bold tracking-tight",
            settings: { level: 2 },
          },
          {
            type: "Text",
            content: "Go from idea to live production site in minutes.",
            tailwindStyles: "text-sm opacity-90 max-w-xl",
          },
          {
            type: "Frame",
            content: "",
            tailwindStyles: "flex flex-wrap items-center justify-center gap-3 pt-2",
            elements: [
              {
                type: "Button",
                content: "Start Building",
                tailwindStyles:
                  "rounded-xl bg-background px-6 py-3 text-sm font-semibold text-foreground",
              },
              {
                type: "Button",
                content: "View Demo",
                tailwindStyles:
                  "rounded-xl border border-primary-foreground/30 px-6 py-3 text-sm font-semibold text-primary-foreground",
              },
            ],
          },
        ],
      },
    ],
  },
};

export const marketingComponents: CustomComponent[] = [
  pricingTableComponent,
  testimonialsGridComponent,
  faqSectionComponent,
  featureBentoGridComponent,
  ctaBannerComponent,
];
