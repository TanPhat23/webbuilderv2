import { createFileRoute } from "@tanstack/react-router";
import {
  createSiteErrorComponent,
  createSiteNotFoundComponent,
  createSitePendingComponent,
  PreviewSiteRouteView,
} from "@/components/SiteRouteShell";
import { getPreviewSite } from "@/server/site-loaders";

export const Route = createFileRoute("/preview/$id/$")({
  loader: ({ params }) =>
    getPreviewSite({ data: { id: params.id, pageTarget: params._splat } }),
  headers: () => ({ "Cache-Control": "private, no-store" }),
  pendingComponent: createSitePendingComponent("Loading preview…"),
  errorComponent: createSiteErrorComponent("Error loading preview"),
  notFoundComponent: createSiteNotFoundComponent(
    "Preview Page Not Found",
    "This preview session expired or the page does not exist. Re-open Preview from the WebBuilder editor.",
  ),
  component: PreviewSubPage,
});

function PreviewSubPage() {
  const { id } = Route.useParams();
  const data = Route.useLoaderData();
  return <PreviewSiteRouteView projectId={id} data={data} />;
}
