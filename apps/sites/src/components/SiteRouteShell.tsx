import type { ReactElement } from "react";
import { useNavigate } from "@tanstack/react-router";
import {
  SitePageView,
  type SiteRouteNavigationTarget,
} from "@webbuilder/site-runtime";
import { errorMessage } from "@webbuilder/site-runtime/api-error";
import type { LoadedSitePageData } from "@webbuilder/site-runtime/data";

export function validatePageSearch(
  search: Record<string, unknown>,
): { page?: string } {
  return {
    page: typeof search.page === "string" ? search.page : undefined,
  };
}

export function createSitePendingComponent(label: string): () => ReactElement {
  return function SitePendingState(): ReactElement {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div className="text-sm text-zinc-500">{label}</div>
      </div>
    );
  };
}

export function createSiteErrorComponent(
  prefix: string,
): (props: { readonly error: unknown }) => ReactElement {
  return function SiteErrorState({
    error,
  }: {
    readonly error: unknown;
  }): ReactElement {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div className="text-sm text-red-600">
          {prefix}: {errorMessage(error)}
        </div>
      </div>
    );
  };
}

export function createSiteNotFoundComponent(
  title: string,
  description: string,
): () => ReactElement {
  return function SiteNotFoundState(): ReactElement {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center px-4 text-center">
        <h1 className="mb-2 text-2xl font-semibold text-zinc-900">{title}</h1>
        <p className="max-w-md text-sm text-zinc-500">{description}</p>
      </div>
    );
  };
}

export function PreviewSiteRouteView({
  projectId,
  data,
}: {
  readonly projectId: string;
  readonly data: LoadedSitePageData;
}): ReactElement {
  const navigate = useNavigate();

  const handleNavigate = ({
    slug,
    hash,
    replace,
  }: SiteRouteNavigationTarget): void => {
    if (!slug) {
      void navigate({
        to: "/preview/$id",
        params: { id: projectId },
        hash,
        replace,
      });
    } else {
      void navigate({
        to: "/preview/$id/$",
        params: { id: projectId, _splat: slug },
        hash,
        replace,
      });
    }
  };

  return (
    <SitePageView
      data={data}
      mode={{ kind: "preview", projectId }}
      showRunLog
      onNavigate={handleNavigate}
    />
  );
}

export function SubdomainSiteRouteView({
  subdomain,
  data,
}: {
  readonly subdomain: string;
  readonly data: LoadedSitePageData;
}): ReactElement {
  const navigate = useNavigate();

  const handleNavigate = ({
    slug,
    hash,
    replace,
  }: SiteRouteNavigationTarget): void => {
    if (!slug) {
      void navigate({
        to: "/sites/$subdomain",
        params: { subdomain },
        hash,
        replace,
      });
    } else {
      void navigate({
        to: "/sites/$subdomain/$",
        params: { subdomain, _splat: slug },
        hash,
        replace,
      });
    }
  };

  return (
    <SitePageView
      data={data}
      mode={{ kind: "domain", subdomain }}
      onNavigate={handleNavigate}
    />
  );
}
