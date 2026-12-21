import { AuthProvider } from "@/features/auth/context/AuthContext";
import { I18nProvider } from "@/features/i18n";
import QueryProvider from "./queryprovider";
import { ThemeProvider } from "./themeprovider";
import { SidebarProvider } from "@/components/ui/sidebar";

export default function RootProviders({
  children,
}: {
  readonly children: React.ReactNode;
}): React.ReactElement {
  return (
    <I18nProvider>
      <AuthProvider>
        <QueryProvider>
          <SidebarProvider>
            <ThemeProvider
              attribute="class"
              defaultTheme="system"
              enableSystem
              disableTransitionOnChange
            >
              {children}
            </ThemeProvider>
          </SidebarProvider>
        </QueryProvider>
      </AuthProvider>
    </I18nProvider>
  );
}
