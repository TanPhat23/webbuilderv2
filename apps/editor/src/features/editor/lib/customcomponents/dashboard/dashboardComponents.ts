import type { ElementTemplate } from "@webbuilder/site-runtime/types/global.type";
import type { CustomComponent } from "../types";

function kpiCard(label: string, value: string, hint: string): ElementTemplate {
  return {
    type: "Frame",
    name: `${label.replace(/\s+/g, "")}Card`,
    content: "",
    tailwindStyles: "rounded-2xl border border-border bg-card p-5 flex flex-col gap-1.5",
    elements: [
      {
        type: "Text",
        content: label,
        tailwindStyles: "text-xs font-medium uppercase tracking-wider text-muted-foreground",
      },
      {
        type: "Text",
        content: value,
        tailwindStyles: "text-2xl font-bold text-foreground tabular-nums",
      },
      {
        type: "Text",
        content: hint,
        tailwindStyles: "text-xs text-muted-foreground",
      },
    ],
  };
}

export const kpiStatCardsComponent: CustomComponent = {
  component: {
    type: "Section",
    name: "KPI Stat Cards",
    content: "",
    tailwindStyles: "w-full bg-background py-8 px-6",
    elements: [
      {
        type: "Frame",
        name: "KpiStatGrid",
        content: "",
        tailwindStyles: "max-w-7xl mx-auto grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4",
        elements: [
          kpiCard("Total Orders", "142", "+12% from last month"),
          kpiCard("Pending Payment", "8", "Awaiting confirmation"),
          kpiCard("Paid & Processing", "126", "Ready to ship"),
          kpiCard("Total Revenue", "$18,450", "Excludes cancelled orders"),
        ],
      },
    ],
  },
};

export const dashboardFilterBarComponent: CustomComponent = {
  component: {
    type: "Frame",
    name: "Dashboard Filter Bar",
    content: "",
    tailwindStyles:
      "w-full max-w-7xl mx-auto rounded-2xl border border-border bg-card p-4 flex flex-col md:flex-row md:items-center justify-between gap-4",
    elements: [
      {
        type: "Frame",
        name: "StatusFilterPills",
        content: "",
        tailwindStyles: "flex flex-wrap items-center gap-2",
        elements: [
          {
            type: "Button",
            name: "FilterAll",
            content: "All",
            tailwindStyles:
              "rounded-full bg-primary px-3.5 py-1.5 text-xs font-medium text-primary-foreground",
          },
          {
            type: "Button",
            name: "FilterPending",
            content: "Pending",
            tailwindStyles:
              "rounded-full border border-border bg-background px-3.5 py-1.5 text-xs font-medium text-foreground",
          },
          {
            type: "Button",
            name: "FilterPaid",
            content: "Paid",
            tailwindStyles:
              "rounded-full border border-border bg-background px-3.5 py-1.5 text-xs font-medium text-foreground",
          },
          {
            type: "Button",
            name: "FilterShipped",
            content: "Shipped",
            tailwindStyles:
              "rounded-full border border-border bg-background px-3.5 py-1.5 text-xs font-medium text-foreground",
          },
        ],
      },
      {
        type: "Input",
        name: "DashboardSearchInput",
        content: "",
        tailwindStyles:
          "w-full md:w-72 rounded-lg border border-border bg-background px-3.5 py-2 text-sm text-foreground",
        settings: {
          type: "search",
          placeholder: "Search by order ID or customer...",
        },
      },
    ],
  },
};

export const dataTableSectionComponent: CustomComponent = {
  component: {
    type: "Section",
    name: "Orders Data Table",
    content: "",
    tailwindStyles: "w-full bg-background py-8 px-6",
    elements: [
      {
        type: "Frame",
        name: "DataTableCard",
        content: "",
        tailwindStyles: "max-w-7xl mx-auto rounded-2xl border border-border bg-card overflow-hidden",
        elements: [
          {
            type: "Frame",
            name: "DataTableHeader",
            content: "",
            tailwindStyles:
              "grid grid-cols-5 gap-4 border-b border-border bg-muted/40 px-5 py-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground",
            elements: [
              { type: "Text", content: "Order ID", tailwindStyles: "" },
              { type: "Text", content: "Customer", tailwindStyles: "" },
              { type: "Text", content: "Status", tailwindStyles: "" },
              { type: "Text", content: "Total", tailwindStyles: "" },
              { type: "Text", content: "Action", tailwindStyles: "text-right" },
            ],
          },
          {
            type: "Frame",
            name: "DataTableRow1",
            content: "",
            tailwindStyles: "grid grid-cols-5 items-center gap-4 border-b border-border px-5 py-4 text-sm",
            elements: [
              { type: "Text", content: "#ORD-1042", tailwindStyles: "font-mono text-xs text-foreground" },
              { type: "Text", content: "Alex Nguyen", tailwindStyles: "font-medium text-foreground" },
              {
                type: "Text",
                content: "Paid",
                tailwindStyles:
                  "w-fit rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-medium text-primary",
              },
              { type: "Text", content: "$249.00", tailwindStyles: "font-semibold tabular-nums text-foreground" },
              {
                type: "Button",
                content: "Details",
                tailwindStyles:
                  "ml-auto rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-medium text-foreground",
              },
            ],
          },
        ],
      },
    ],
  },
};

export const orderDetailDrawerComponent: CustomComponent = {
  component: {
    type: "Drawer",
    name: "Order Detail Drawer",
    content: "",
    tailwindStyles: "w-full max-w-lg bg-card text-foreground flex flex-col h-full",
    settings: {
      side: "right",
    },
    elements: [
      {
        type: "Frame",
        name: "OrderDrawerHeader",
        content: "",
        tailwindStyles: "border-b border-border px-6 py-4 flex flex-col gap-1",
        elements: [
          {
            type: "Heading",
            content: "Order #ORD-1042",
            tailwindStyles: "text-lg font-semibold text-foreground",
            settings: { level: 3 },
          },
          {
            type: "Text",
            content: "Status: Paid",
            tailwindStyles: "text-xs text-muted-foreground",
          },
        ],
      },
      {
        type: "Frame",
        name: "OrderDrawerBody",
        content: "",
        tailwindStyles: "flex-1 overflow-y-auto px-6 py-5 flex flex-col gap-5",
        elements: [
          {
            type: "Frame",
            name: "OrderCustomerBox",
            content: "",
            tailwindStyles: "rounded-xl border border-border bg-background p-4 flex flex-col gap-1",
            elements: [
              { type: "Text", content: "Customer Details", tailwindStyles: "text-xs font-semibold uppercase text-muted-foreground" },
              { type: "Text", content: "Alex Nguyen", tailwindStyles: "text-sm font-medium text-foreground" },
              { type: "Text", content: "alex@example.com", tailwindStyles: "text-xs text-muted-foreground" },
            ],
          },
          {
            type: "Frame",
            name: "OrderStatusActions",
            content: "",
            tailwindStyles: "flex flex-wrap gap-2",
            elements: [
              {
                type: "Button",
                content: "Mark Paid",
                tailwindStyles: "rounded-lg bg-primary px-3.5 py-2 text-xs font-medium text-primary-foreground",
              },
              {
                type: "Button",
                content: "Mark Shipped",
                tailwindStyles: "rounded-lg border border-border bg-background px-3.5 py-2 text-xs font-medium text-foreground",
              },
              {
                type: "Button",
                content: "Cancel Order",
                tailwindStyles: "rounded-lg border border-border bg-background px-3.5 py-2 text-xs font-medium text-destructive",
              },
            ],
          },
        ],
      },
    ],
  },
};

export const dashboardComponents: CustomComponent[] = [
  kpiStatCardsComponent,
  dashboardFilterBarComponent,
  dataTableSectionComponent,
  orderDetailDrawerComponent,
];
