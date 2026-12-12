import apiClient from "@/services/apiclient";
import { URLBuilder } from "@/utils/urlbuilder";

export interface SiteUserRecord {
  readonly id: string;
  readonly email: string;
  readonly name?: string;
  readonly role?: string;
  readonly roles: readonly string[];
  readonly createdAt: string;
}

export interface CreateSiteUserPayload {
  readonly email: string;
  readonly password: string;
  readonly name?: string;
  readonly roles: readonly string[];
}

export interface UpdateSiteUserPayload {
  readonly name?: string;
  readonly roles?: readonly string[];
}

function siteUsersUrl(projectId: string, userId?: string): string {
  const base = `/api/v1/projects/${encodeURIComponent(projectId)}/site-users`;
  const path = userId ? `${base}/${encodeURIComponent(userId)}` : base;
  return new URLBuilder("api").setPath(path).build();
}

export async function listSiteUsers(
  projectId: string,
): Promise<readonly SiteUserRecord[]> {
  const res = await apiClient.get<{ readonly users?: readonly SiteUserRecord[] }>(
    siteUsersUrl(projectId),
  );
  return Array.isArray(res?.users) ? res.users : [];
}

export async function createSiteUser(
  projectId: string,
  payload: CreateSiteUserPayload,
): Promise<SiteUserRecord> {
  const res = await apiClient.post<{ readonly user: SiteUserRecord }, CreateSiteUserPayload>(
    siteUsersUrl(projectId),
    payload,
  );
  return res.user;
}

export async function updateSiteUser(
  projectId: string,
  userId: string,
  payload: UpdateSiteUserPayload,
): Promise<SiteUserRecord> {
  const res = await apiClient.patch<{ readonly user: SiteUserRecord }, UpdateSiteUserPayload>(
    siteUsersUrl(projectId, userId),
    payload,
  );
  return res.user;
}

export async function deleteSiteUser(
  projectId: string,
  userId: string,
): Promise<boolean> {
  return apiClient.delete(siteUsersUrl(projectId, userId));
}
