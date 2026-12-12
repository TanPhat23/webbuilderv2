import type { CustomComponent } from "../types";

export const productCardComponent: CustomComponent = {
  component: {
    type: "Frame",
    name: "Product Card",
    content: "",
    tailwindStyles:
      "w-full max-w-sm rounded-2xl border border-border bg-card overflow-hidden flex flex-col shadow-xs",
    elements: [
      {
        type: "Frame",
        name: "ProductImageWrap",
        content: "",
        tailwindStyles: "relative aspect-4/3 w-full bg-muted overflow-hidden",
        elements: [
          {
            type: "Image",
            name: "ProductImage",
            content: "",
            src: "",
            tailwindStyles: "w-full h-full object-cover",
          },
          {
            type: "Text",
            name: "ProductBadge",
            content: "Featured",
            tailwindStyles:
              "absolute top-3 left-3 rounded-full bg-primary px-2.5 py-0.5 text-xs font-medium text-primary-foreground",
          },
        ],
      },
      {
        type: "Frame",
        name: "ProductCardBody",
        content: "",
        tailwindStyles: "p-5 flex flex-col gap-3",
        elements: [
          {
            type: "Frame",
            name: "ProductMetaRow",
            content: "",
            tailwindStyles: "flex items-center justify-between gap-2",
            elements: [
              {
                type: "Text",
                name: "ProductCategory",
                content: "Audio",
                tailwindStyles: "text-xs font-medium uppercase tracking-wider text-muted-foreground",
              },
              {
                type: "Text",
                name: "ProductStock",
                content: "In stock",
                tailwindStyles: "text-xs text-muted-foreground",
              },
            ],
          },
          {
            type: "Heading",
            name: "ProductTitle",
            content: "Studio Reference Monitor",
            tailwindStyles: "text-lg font-semibold text-foreground leading-snug",
            settings: { level: 3 },
          },
          {
            type: "Text",
            name: "ProductPrice",
            content: "$249.00",
            tailwindStyles: "text-base font-bold text-foreground tabular-nums",
          },
          {
            type: "Frame",
            name: "ProductActions",
            content: "",
            tailwindStyles: "flex items-center gap-2 pt-1",
            elements: [
              {
                type: "Button",
                name: "AddToCartButton",
                content: "Add to Cart",
                tailwindStyles:
                  "flex-1 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground",
              },
              {
                type: "Button",
                name: "ViewDetailsButton",
                content: "Details",
                tailwindStyles:
                  "rounded-lg border border-border bg-background px-3.5 py-2 text-sm font-medium text-foreground",
              },
            ],
          },
        ],
      },
    ],
  },
};

export const productGridSectionComponent: CustomComponent = {
  component: {
    type: "Section",
    name: "Product Grid",
    content: "",
    tailwindStyles: "w-full bg-background py-16 px-6",
    elements: [
      {
        type: "Frame",
        name: "ProductGridContainer",
        content: "",
        tailwindStyles: "max-w-7xl mx-auto flex flex-col gap-8",
        elements: [
          {
            type: "Frame",
            name: "ProductGridHeader",
            content: "",
            tailwindStyles: "flex flex-col md:flex-row md:items-end justify-between gap-4",
            elements: [
              {
                type: "Frame",
                name: "ProductGridHeadingGroup",
                content: "",
                tailwindStyles: "flex flex-col gap-1.5",
                elements: [
                  {
                    type: "Heading",
                    name: "CatalogHeading",
                    content: "Featured Products",
                    tailwindStyles: "text-3xl font-bold tracking-tight text-foreground",
                    settings: { level: 2 },
                  },
                  {
                    type: "Text",
                    name: "CatalogSubtitle",
                    content: "Curated essentials designed for everyday performance.",
                    tailwindStyles: "text-sm text-muted-foreground",
                  },
                ],
              },
              {
                type: "Input",
                name: "CatalogSearchInput",
                content: "",
                tailwindStyles:
                  "w-full md:w-72 rounded-lg border border-border bg-card px-3.5 py-2 text-sm text-foreground",
                settings: {
                  type: "search",
                  placeholder: "Search products...",
                },
              },
            ],
          },
          {
            type: "Frame",
            name: "ProductGridCards",
            content: "",
            tailwindStyles: "grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6",
            elements: [
              productCardComponent.component,
              {
                ...productCardComponent.component,
                name: "Product Card 2",
              },
              {
                ...productCardComponent.component,
                name: "Product Card 3",
              },
            ],
          },
        ],
      },
    ],
  },
};

export const productDetailSectionComponent: CustomComponent = {
  component: {
    type: "Section",
    name: "Product Detail",
    content: "",
    tailwindStyles: "w-full bg-background py-16 px-6",
    elements: [
      {
        type: "Frame",
        name: "ProductDetailGrid",
        content: "",
        tailwindStyles: "max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-2 gap-12 items-start",
        elements: [
          {
            type: "Frame",
            name: "ProductDetailMedia",
            content: "",
            tailwindStyles: "aspect-square w-full rounded-2xl border border-border bg-muted overflow-hidden",
            elements: [
              {
                type: "Image",
                name: "ProductDetailImage",
                content: "",
                src: "",
                tailwindStyles: "w-full h-full object-cover",
              },
            ],
          },
          {
            type: "Frame",
            name: "ProductDetailInfo",
            content: "",
            tailwindStyles: "flex flex-col gap-5",
            elements: [
              {
                type: "Text",
                name: "DetailCategoryBadge",
                content: "New Release",
                tailwindStyles:
                  "w-fit rounded-full bg-muted px-3 py-1 text-xs font-medium text-foreground",
              },
              {
                type: "Heading",
                name: "DetailTitle",
                content: "Minimalist Mechanical Keyboard",
                tailwindStyles: "text-3xl md:text-4xl font-bold tracking-tight text-foreground",
                settings: { level: 1 },
              },
              {
                type: "Text",
                name: "DetailPrice",
                content: "$189.00",
                tailwindStyles: "text-2xl font-bold text-foreground tabular-nums",
              },
              {
                type: "Text",
                name: "DetailDescription",
                content:
                  "Machined aluminum frame with hot-swappable tactile switches, acoustic foam dampening, and tri-mode wireless connectivity.",
                tailwindStyles: "text-sm leading-relaxed text-muted-foreground",
              },
              {
                type: "Frame",
                name: "DetailActions",
                content: "",
                tailwindStyles: "flex flex-col sm:flex-row gap-3 pt-2",
                elements: [
                  {
                    type: "Button",
                    name: "DetailAddToCart",
                    content: "Add to Cart",
                    tailwindStyles:
                      "flex-1 rounded-xl bg-primary px-6 py-3 text-sm font-semibold text-primary-foreground",
                  },
                  {
                    type: "Button",
                    name: "DetailBuyNow",
                    content: "Buy Now",
                    tailwindStyles:
                      "rounded-xl border border-border bg-card px-6 py-3 text-sm font-semibold text-foreground",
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

export const cartDrawerComponent: CustomComponent = {
  component: {
    type: "Drawer",
    name: "Cart Drawer",
    content: "",
    tailwindStyles: "w-full max-w-md bg-card text-foreground flex flex-col h-full",
    settings: {
      side: "right",
    },
    elements: [
      {
        type: "Frame",
        name: "CartDrawerHeader",
        content: "",
        tailwindStyles: "flex items-center justify-between border-b border-border px-6 py-4",
        elements: [
          {
            type: "Heading",
            name: "CartDrawerTitle",
            content: "Your Cart (1)",
            tailwindStyles: "text-lg font-semibold text-foreground",
            settings: { level: 3 },
          },
        ],
      },
      {
        type: "Frame",
        name: "CartDrawerItems",
        content: "",
        tailwindStyles: "flex-1 overflow-y-auto px-6 py-4 flex flex-col gap-3",
        elements: [
          {
            type: "Frame",
            name: "CartItemRow",
            content: "",
            tailwindStyles:
              "flex items-center justify-between gap-3 rounded-xl border border-border bg-background p-3",
            elements: [
              {
                type: "Frame",
                name: "CartItemInfo",
                content: "",
                tailwindStyles: "flex flex-col gap-0.5",
                elements: [
                  {
                    type: "Text",
                    name: "CartItemName",
                    content: "Studio Reference Monitor",
                    tailwindStyles: "text-sm font-medium text-foreground",
                  },
                  {
                    type: "Text",
                    name: "CartItemPrice",
                    content: "$249.00 × 1",
                    tailwindStyles: "text-xs text-muted-foreground tabular-nums",
                  },
                ],
              },
              {
                type: "Button",
                name: "RemoveCartItemButton",
                content: "Remove",
                tailwindStyles: "text-xs text-muted-foreground",
              },
            ],
          },
        ],
      },
      {
        type: "Frame",
        name: "CartDrawerFooter",
        content: "",
        tailwindStyles: "border-t border-border px-6 py-4 flex flex-col gap-3",
        elements: [
          {
            type: "Frame",
            name: "CartSubtotalRow",
            content: "",
            tailwindStyles: "flex items-center justify-between",
            elements: [
              {
                type: "Text",
                name: "CartSubtotalLabel",
                content: "Subtotal",
                tailwindStyles: "text-sm font-medium text-muted-foreground",
              },
              {
                type: "Text",
                name: "CartSubtotalValue",
                content: "$249.00",
                tailwindStyles: "text-base font-bold text-foreground tabular-nums",
              },
            ],
          },
          {
            type: "Button",
            name: "CartCheckoutButton",
            content: "Proceed to Checkout",
            tailwindStyles:
              "w-full rounded-xl bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground",
          },
        ],
      },
    ],
  },
};

export const checkoutSummarySectionComponent: CustomComponent = {
  component: {
    type: "Section",
    name: "Checkout Summary",
    content: "",
    tailwindStyles: "w-full bg-background py-16 px-6",
    elements: [
      {
        type: "Frame",
        name: "CheckoutGrid",
        content: "",
        tailwindStyles: "max-w-5xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-8 items-start",
        elements: [
          {
            type: "Form",
            name: "CheckoutForm",
            content: "",
            tailwindStyles:
              "lg:col-span-7 rounded-2xl border border-border bg-card p-6 flex flex-col gap-4",
            elements: [
              {
                type: "Heading",
                name: "CheckoutHeading",
                content: "Shipping & Contact",
                tailwindStyles: "text-xl font-semibold text-foreground",
                settings: { level: 2 },
              },
              {
                type: "Input",
                name: "CheckoutName",
                content: "",
                tailwindStyles:
                  "w-full rounded-lg border border-border bg-background px-3.5 py-2.5 text-sm text-foreground",
                settings: { name: "customer_name", placeholder: "Full name", required: true },
              },
              {
                type: "Input",
                name: "CheckoutEmail",
                content: "",
                tailwindStyles:
                  "w-full rounded-lg border border-border bg-background px-3.5 py-2.5 text-sm text-foreground",
                settings: {
                  name: "customer_email",
                  type: "email",
                  placeholder: "Email address",
                  required: true,
                },
              },
              {
                type: "Input",
                name: "CheckoutAddress",
                content: "",
                tailwindStyles:
                  "w-full rounded-lg border border-border bg-background px-3.5 py-2.5 text-sm text-foreground",
                settings: { name: "shipping_address", placeholder: "Shipping address", required: true },
              },
              {
                type: "Button",
                name: "PlaceOrderButton",
                content: "Place Order",
                tailwindStyles:
                  "w-full rounded-xl bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground mt-2",
                settings: { type: "submit" },
              },
            ],
          },
          {
            type: "Frame",
            name: "OrderSummaryCard",
            content: "",
            tailwindStyles:
              "lg:col-span-5 rounded-2xl border border-border bg-card p-6 flex flex-col gap-4",
            elements: [
              {
                type: "Heading",
                name: "SummaryHeading",
                content: "Order Summary",
                tailwindStyles: "text-lg font-semibold text-foreground",
                settings: { level: 3 },
              },
              {
                type: "Frame",
                name: "SummaryRow1",
                content: "",
                tailwindStyles: "flex items-center justify-between text-sm",
                elements: [
                  {
                    type: "Text",
                    content: "Subtotal",
                    tailwindStyles: "text-muted-foreground",
                  },
                  {
                    type: "Text",
                    content: "$249.00",
                    tailwindStyles: "font-medium text-foreground tabular-nums",
                  },
                ],
              },
              {
                type: "Frame",
                name: "SummaryRow2",
                content: "",
                tailwindStyles: "flex items-center justify-between text-sm",
                elements: [
                  {
                    type: "Text",
                    content: "Shipping",
                    tailwindStyles: "text-muted-foreground",
                  },
                  {
                    type: "Text",
                    content: "Free",
                    tailwindStyles: "font-medium text-foreground",
                  },
                ],
              },
              {
                type: "Frame",
                name: "SummaryTotalRow",
                content: "",
                tailwindStyles: "flex items-center justify-between border-t border-border pt-3",
                elements: [
                  {
                    type: "Text",
                    content: "Total",
                    tailwindStyles: "text-base font-semibold text-foreground",
                  },
                  {
                    type: "Text",
                    content: "$249.00",
                    tailwindStyles: "text-lg font-bold text-foreground tabular-nums",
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

export const ecommerceComponents: CustomComponent[] = [
  productCardComponent,
  productGridSectionComponent,
  productDetailSectionComponent,
  cartDrawerComponent,
  checkoutSummarySectionComponent,
];
