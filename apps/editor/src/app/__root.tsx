import {
  Outlet,
  createRootRouteWithContext,
  HeadContent,
  Scripts,
  Link,
} from "@tanstack/react-router";
import type { QueryClient } from "@tanstack/react-query";
import RootProviders from "@/providers/rootprovider";
import { Toaster } from "@/components/ui/sonner";
import { useTranslation } from "@/features/i18n";
import "./globals.css";

function NotFoundView(): React.ReactElement {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col items-center justify-center min-h-[60vh] px-4 text-center">
      <h1 className="text-4xl font-bold mb-4">{t("common.error.notFoundTitle")}</h1>
      <p className="text-muted-foreground mb-8 max-w-md">
        {t("common.error.notFoundDescription")}
      </p>
      <Link
        to="/"
        className="px-6 py-2 bg-primary text-primary-foreground rounded-md hover:opacity-90 transition-opacity font-medium"
      >
        {t("common.error.goBackHome")}
      </Link>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "WebBuilder" },
      { name: "description", content: "WebBuilder - Visual website builder" },
    ],
  }),
  component: RootLayout,
  notFoundComponent: NotFoundView,
});

function RootLayout() {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <HeadContent />
      </head>
      <body suppressHydrationWarning>
        <RootProviders>
          <Outlet />
        </RootProviders>
        <Toaster position="bottom-right" richColors closeButton />
        <Scripts />
      </body>
    </html>
  );
}
