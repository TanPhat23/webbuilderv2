import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { SitePageView, type SiteRouteNavigationTarget } from "@webbuilder/site-runtime";
import { getCustomDomainSite } from "@/server/site-loaders";

export const Route = createFileRoute("/")({
  loader: () => getCustomDomainSite(),
  component: SiteRuntimeIndex,
});

function SiteRuntimeIndex() {
  const data = Route.useLoaderData();
  const navigate = useNavigate();

  if (data) {
    const handleNavigate = ({ slug, hash, replace }: SiteRouteNavigationTarget): void => {
      const target = slug ? `/${slug}` : "/";
      void navigate({ to: target, hash, replace });
    };

    return (
      <SitePageView
        data={data}
        mode={{ kind: "domain", subdomain: data.project.customDomain ?? data.project.subdomain ?? "" }}
        onNavigate={handleNavigate}
      />
    );
  }

  return (
    <main className="flex min-h-screen flex-col items-center justify-center px-6 text-center">
      <h1 className="text-xl font-semibold text-zinc-900">
        WebBuilder Site Runtime
      </h1>
      <p className="mt-2 max-w-md text-sm text-zinc-500">
        Published sites and isolated draft previews are served from this host.
      </p>
    </main>
  );
}
