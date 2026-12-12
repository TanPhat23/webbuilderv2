import { createFileRoute } from "@tanstack/react-router";
import {
  createSiteErrorComponent,
  createSiteNotFoundComponent,
  createSitePendingComponent,
  SubdomainSiteRouteView,
  validatePageSearch,
} from "@/components/SiteRouteShell";
import { getSubdomainSite } from "@/server/site-loaders";

export const Route = createFileRoute("/sites/$subdomain/")({
  validateSearch: validatePageSearch,
  loaderDeps: ({ search }) => ({ pathname: search.page }),
  loader: ({ params, deps }) =>
    getSubdomainSite({
      data: { subdomain: params.subdomain, pathname: deps.pathname },
    }),
  pendingComponent: createSitePendingComponent("Loading site…"),
  errorComponent: createSiteErrorComponent("Unable to load site"),
  notFoundComponent: createSiteNotFoundComponent(
    "Site Not Found",
    "This domain is not published or has no matching page.",
  ),
  component: SubdomainHomePage,
});

function SubdomainHomePage() {
  const { subdomain } = Route.useParams();
  const data = Route.useLoaderData();
  return <SubdomainSiteRouteView subdomain={subdomain} data={data} />;
}
