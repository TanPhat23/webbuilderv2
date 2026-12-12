import { createFileRoute } from "@tanstack/react-router";
import {
  createSiteErrorComponent,
  createSiteNotFoundComponent,
  createSitePendingComponent,
  PreviewSiteRouteView,
  validatePageSearch,
} from "@/components/SiteRouteShell";
import { getPreviewSite } from "@/server/site-loaders";

export const Route = createFileRoute("/preview/$id/")({
  validateSearch: validatePageSearch,
  loaderDeps: ({ search }) => ({ pageTarget: search.page }),
  loader: ({ params, deps }) =>
    getPreviewSite({ data: { id: params.id, pageTarget: deps.pageTarget } }),
  headers: () => ({ "Cache-Control": "private, no-store" }),
  pendingComponent: createSitePendingComponent("Loading preview…"),
  errorComponent: createSiteErrorComponent("Error loading preview"),
  notFoundComponent: createSiteNotFoundComponent(
    "Preview Unavailable",
    "This preview session expired or the page does not exist. Re-open Preview from the WebBuilder editor.",
  ),
  component: PreviewHomePage,
});

function PreviewHomePage() {
  const { id } = Route.useParams();
  const data = Route.useLoaderData();
  return <PreviewSiteRouteView projectId={id} data={data} />;
}
