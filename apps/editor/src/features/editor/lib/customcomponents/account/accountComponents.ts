import type { CustomComponent } from "../types";

export const userProfileCardComponent: CustomComponent = {
  component: {
    type: "Frame",
    name: "User Profile Card",
    content: "",
    tailwindStyles:
      "w-full max-w-md rounded-2xl border border-border bg-card p-6 flex flex-col gap-5",
    elements: [
      {
        type: "Frame",
        name: "ProfileHeaderRow",
        content: "",
        tailwindStyles: "flex items-center gap-4",
        elements: [
          {
            type: "Frame",
            name: "ProfileAvatar",
            content: "",
            tailwindStyles:
              "w-12 h-12 rounded-full bg-primary text-primary-foreground flex items-center justify-center font-bold text-base shrink-0",
            elements: [
              {
                type: "Text",
                content: "AN",
                tailwindStyles: "font-bold text-primary-foreground",
              },
            ],
          },
          {
            type: "Frame",
            name: "ProfileIdentity",
            content: "",
            tailwindStyles: "flex flex-col gap-0.5",
            elements: [
              {
                type: "Heading",
                content: "Alex Nguyen",
                tailwindStyles: "text-base font-semibold text-foreground",
                settings: { level: 3 },
              },
              {
                type: "Text",
                content: "alex@example.com",
                tailwindStyles: "text-xs text-muted-foreground",
              },
            ],
          },
        ],
      },
      {
        type: "Frame",
        name: "ProfileActions",
        content: "",
        tailwindStyles: "flex items-center gap-2 pt-2 border-t border-border",
        elements: [
          {
            type: "Button",
            name: "EditProfileButton",
            content: "Account Settings",
            tailwindStyles:
              "flex-1 rounded-lg border border-border bg-background px-3.5 py-2 text-xs font-medium text-foreground",
          },
          {
            type: "Button",
            name: "SignOutButton",
            content: "Sign Out",
            tailwindStyles:
              "rounded-lg bg-destructive/10 px-3.5 py-2 text-xs font-medium text-destructive",
            settings: {
              authAction: "logout",
            },
          },
        ],
      },
    ],
  },
};

export const accountSettingsSectionComponent: CustomComponent = {
  component: {
    type: "Section",
    name: "Account Settings",
    content: "",
    tailwindStyles: "w-full bg-background py-14 px-6",
    elements: [
      {
        type: "Frame",
        name: "AccountSettingsGrid",
        content: "",
        tailwindStyles: "max-w-5xl mx-auto grid grid-cols-1 md:grid-cols-2 gap-6",
        elements: [
          {
            type: "Form",
            name: "ProfileUpdateForm",
            content: "",
            tailwindStyles:
              "rounded-2xl border border-border bg-card p-6 flex flex-col gap-4",
            settings: {
              authAction: "update-profile",
              method: "post",
            },
            elements: [
              {
                type: "Heading",
                content: "Profile Information",
                tailwindStyles: "text-lg font-semibold text-foreground",
                settings: { level: 3 },
              },
              {
                type: "Input",
                content: "",
                tailwindStyles:
                  "w-full rounded-lg border border-border bg-background px-3.5 py-2 text-sm text-foreground",
                settings: { name: "name", placeholder: "Full name" },
              },
              {
                type: "Button",
                content: "Save Profile",
                tailwindStyles:
                  "w-fit rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground",
                settings: { type: "submit" },
              },
            ],
          },
          {
            type: "Form",
            name: "PasswordChangeForm",
            content: "",
            tailwindStyles:
              "rounded-2xl border border-border bg-card p-6 flex flex-col gap-4",
            settings: {
              authAction: "change-password",
              method: "post",
            },
            elements: [
              {
                type: "Heading",
                content: "Change Password",
                tailwindStyles: "text-lg font-semibold text-foreground",
                settings: { level: 3 },
              },
              {
                type: "Input",
                content: "",
                tailwindStyles:
                  "w-full rounded-lg border border-border bg-background px-3.5 py-2 text-sm text-foreground",
                settings: {
                  name: "currentPassword",
                  type: "password",
                  placeholder: "Current password",
                  required: true,
                },
              },
              {
                type: "Input",
                content: "",
                tailwindStyles:
                  "w-full rounded-lg border border-border bg-background px-3.5 py-2 text-sm text-foreground",
                settings: {
                  name: "newPassword",
                  type: "password",
                  placeholder: "New password (min 6 chars)",
                  required: true,
                },
              },
              {
                type: "Button",
                content: "Update Password",
                tailwindStyles:
                  "w-fit rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground",
                settings: { type: "submit" },
              },
            ],
          },
        ],
      },
    ],
  },
};

export const orderHistoryListComponent: CustomComponent = {
  component: {
    type: "Section",
    name: "Order History List",
    content: "",
    tailwindStyles: "w-full bg-background py-10 px-6",
    elements: [
      {
        type: "Frame",
        name: "OrderHistoryCard",
        content: "",
        tailwindStyles:
          "max-w-4xl mx-auto rounded-2xl border border-border bg-card p-6 flex flex-col gap-4",
        elements: [
          {
            type: "Heading",
            content: "Recent Orders",
            tailwindStyles: "text-lg font-semibold text-foreground",
            settings: { level: 3 },
          },
          {
            type: "Frame",
            name: "OrderHistoryRow1",
            content: "",
            tailwindStyles:
              "flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-border bg-background p-4",
            elements: [
              {
                type: "Frame",
                content: "",
                tailwindStyles: "flex flex-col gap-0.5",
                elements: [
                  {
                    type: "Text",
                    content: "Order #ORD-1042",
                    tailwindStyles: "text-sm font-semibold text-foreground",
                  },
                  {
                    type: "Text",
                    content: "Placed Dec 12, 2026 • 2 items",
                    tailwindStyles: "text-xs text-muted-foreground",
                  },
                ],
              },
              {
                type: "Frame",
                content: "",
                tailwindStyles: "flex items-center gap-3",
                elements: [
                  {
                    type: "Text",
                    content: "Paid",
                    tailwindStyles:
                      "rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-medium text-primary",
                  },
                  {
                    type: "Text",
                    content: "$249.00",
                    tailwindStyles: "text-sm font-bold text-foreground tabular-nums",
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

export const accountComponents: CustomComponent[] = [
  userProfileCardComponent,
  accountSettingsSectionComponent,
  orderHistoryListComponent,
];
