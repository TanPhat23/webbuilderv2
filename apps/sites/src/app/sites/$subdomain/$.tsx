import { createFileRoute } from "@tanstack/react-router";
import {
  createSiteErrorComponent,
  createSiteNotFoundComponent,
  createSitePendingComponent,
  SubdomainSiteRouteView,
} from "@/components/SiteRouteShell";
import { getSubdomainSite } from "@/server/site-loaders";

export const Route = createFileRoute("/sites/$subdomain/$")({
  loader: ({ params }) =>
    getSubdomainSite({
      data: { subdomain: params.subdomain, pathname: params._splat },
    }),
  pendingComponent: createSitePendingComponent("Loading site…"),
  errorComponent: createSiteErrorComponent("Unable to load site"),
  notFoundComponent: createSiteNotFoundComponent(
    "Page Not Found",
    "This page could not be found on this site.",
  ),
  component: SubdomainSubPage,
});

function SubdomainSubPage() {
  const { subdomain } = Route.useParams();
  const data = Route.useLoaderData();
  return <SubdomainSiteRouteView subdomain={subdomain} data={data} />;
}
