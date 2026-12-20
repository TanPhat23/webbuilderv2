import { AuthProvider } from "@/features/auth/context/AuthContext";
import QueryProvider from "./queryprovider";
import { ThemeProvider } from "./themeprovider";
import { SidebarProvider } from "@/components/ui/sidebar";

export default function RootProviders({
  children,
}: {
  readonly children: React.ReactNode;
}): React.ReactElement {
  return (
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
  );
}
