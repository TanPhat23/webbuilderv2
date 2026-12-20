import apiClient from "@/services/apiclient";
import { URLBuilder } from "@/utils/urlbuilder";

export interface SiteUserRecord {
  readonly id: string;
  readonly email: string;
  readonly name?: string;
  readonly role?: string;
  readonly roles: readonly string[];
  readonly emailVerified?: boolean;
  readonly createdAt: string;
}

export interface SiteUserListParams {
  readonly q?: string;
  readonly role?: string;
}

export interface SiteUserListResult {
  readonly users: readonly SiteUserRecord[];
  readonly total: number;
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
  readonly password?: string;
  readonly emailVerified?: boolean;
}

function siteUsersUrl(
  projectId: string,
  userId?: string,
  suffix?: string,
): string {
  const base = `/api/v1/projects/${encodeURIComponent(projectId)}/site-users`;
  const withId = userId ? `${base}/${encodeURIComponent(userId)}` : base;
  const path = suffix ? `${withId}${suffix}` : withId;
  return new URLBuilder("api").setPath(path).build();
}

export async function listSiteUsersPage(
  projectId: string,
  params?: SiteUserListParams,
): Promise<SiteUserListResult> {
  const url = new URL(siteUsersUrl(projectId));
  const q = params?.q?.trim();
  const role = params?.role?.trim().toLowerCase();
  if (q) url.searchParams.set("q", q);
  if (role) url.searchParams.set("role", role);
  const res = await apiClient.get<{
    readonly users?: readonly SiteUserRecord[];
    readonly total?: number;
  }>(url.toString());
  const users = Array.isArray(res?.users) ? res.users : [];
  const total = typeof res?.total === "number" ? res.total : users.length;
  return { users, total };
}

export async function listSiteUsers(
  projectId: string,
  params?: SiteUserListParams,
): Promise<readonly SiteUserRecord[]> {
  const res = await listSiteUsersPage(projectId, params);
  return res.users;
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

export async function revokeSiteUserSessions(
  projectId: string,
  userId: string,
): Promise<SiteUserRecord> {
  const res = await apiClient.post<{ readonly user: SiteUserRecord }, Record<string, never>>(
    siteUsersUrl(projectId, userId, "/revoke-sessions"),
    {},
  );
  return res.user;
}

export async function deleteSiteUser(
  projectId: string,
  userId: string,
): Promise<boolean> {
  return apiClient.delete(siteUsersUrl(projectId, userId));
}
