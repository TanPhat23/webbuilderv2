import apiClient from "@/services/apiclient";
import { URLBuilder } from "@/utils/urlbuilder";

export interface SupabaseIntegrationStatus {
  readonly available: boolean;
  readonly connected: boolean;
  readonly accountHandle?: string;
  readonly updatedAt?: string;
}

export interface SupabaseProjectSummary {
  readonly id: string;
  readonly organizationId: string;
  readonly name: string;
  readonly region: string;
  readonly status: string;
}

export interface SupabaseLinkResult {
  readonly projectRef: string;
  readonly supabaseUrl: string;
  readonly supabaseAnonKey: string;
  readonly redirectUrlsConfigured?: readonly string[];
  readonly redirectUrlWarning?: string;
}

export interface SupabaseEmailBrandingConfig {
  readonly projectRef: string;
  readonly requireEmailConfirmation: boolean;
  readonly customSmtpConfigured: boolean;
  readonly smtpHost: string;
  readonly smtpPort: string;
  readonly smtpUser: string;
  readonly smtpAdminEmail: string;
  readonly smtpSenderName: string;
  readonly confirmationSubject: string;
}

export interface UpdateSupabaseEmailBrandingPayload {
  readonly projectRef: string;
  readonly requireEmailConfirmation: boolean;
  readonly smtpHost: string;
  readonly smtpPort: string;
  readonly smtpUser: string;
  readonly smtpPass?: string;
  readonly smtpAdminEmail: string;
  readonly smtpSenderName: string;
  readonly confirmationSubject: string;
  readonly applyWhiteLabelTemplates: boolean;
}

export interface SupabaseUserSummary {
  readonly id: string;
  readonly email: string;
  readonly name?: string;
  readonly roles: readonly string[];
  readonly emailVerified: boolean;
  readonly createdAt?: string;
}

export interface CreateSupabaseUserPayload {
  readonly projectRef?: string;
  readonly email: string;
  readonly password: string;
  readonly name?: string;
  readonly roles: readonly string[];
  readonly emailVerified?: boolean;
}

export interface UpdateSupabaseUserPayload {
  readonly projectRef?: string;
  readonly name?: string;
  readonly password?: string;
  readonly roles?: readonly string[];
  readonly emailVerified?: boolean;
}

function apiUrl(path: string): string {
  return new URLBuilder("api").setPath(path).build();
}

export function getApiOrigin(): string {
  try {
    return new URL(apiUrl("/api/v1/integrations/supabase")).origin;
  } catch {
    return "";
  }
}

export async function getSupabaseIntegrationStatus(): Promise<SupabaseIntegrationStatus> {
  return apiClient.get<SupabaseIntegrationStatus>(apiUrl("/api/v1/integrations/supabase"));
}

export async function startSupabaseOAuth(returnOrigin: string): Promise<string> {
  const res = await apiClient.post<
    { readonly authorizeUrl: string },
    { readonly returnOrigin: string }
  >(apiUrl("/api/v1/integrations/supabase/authorize"), { returnOrigin });
  return res.authorizeUrl;
}

export async function disconnectSupabase(): Promise<boolean> {
  return apiClient.delete(apiUrl("/api/v1/integrations/supabase"));
}

export async function listSupabaseProjects(): Promise<readonly SupabaseProjectSummary[]> {
  const res = await apiClient.get<{ readonly projects?: readonly SupabaseProjectSummary[] }>(
    apiUrl("/api/v1/integrations/supabase/projects"),
  );
  return Array.isArray(res?.projects) ? res.projects : [];
}

export async function linkSupabaseProject(
  projectId: string,
  projectRef: string,
  configureRedirectUrls = true,
): Promise<SupabaseLinkResult> {
  return apiClient.post<
    SupabaseLinkResult,
    { readonly projectRef: string; readonly configureRedirectUrls: boolean }
  >(
    apiUrl(`/api/v1/projects/${encodeURIComponent(projectId)}/integrations/supabase/link`),
    { projectRef, configureRedirectUrls },
  );
}

export async function getSupabaseEmailConfig(
  projectId: string,
  projectRef?: string,
): Promise<SupabaseEmailBrandingConfig> {
  const base = apiUrl(
    `/api/v1/projects/${encodeURIComponent(projectId)}/integrations/supabase/email-config`,
  );
  const url = projectRef
    ? `${base}?projectRef=${encodeURIComponent(projectRef)}`
    : base;
  return apiClient.get<SupabaseEmailBrandingConfig>(url);
}

export async function updateSupabaseEmailConfig(
  projectId: string,
  payload: UpdateSupabaseEmailBrandingPayload,
): Promise<SupabaseEmailBrandingConfig> {
  return apiClient.patch<SupabaseEmailBrandingConfig, UpdateSupabaseEmailBrandingPayload>(
    apiUrl(`/api/v1/projects/${encodeURIComponent(projectId)}/integrations/supabase/email-config`),
    payload,
  );
}

export async function listSupabaseUsers(
  projectId: string,
  projectRef?: string,
): Promise<readonly SupabaseUserSummary[]> {
  const base = apiUrl(
    `/api/v1/projects/${encodeURIComponent(projectId)}/integrations/supabase/users`,
  );
  const url = projectRef
    ? `${base}?projectRef=${encodeURIComponent(projectRef)}`
    : base;
  const res = await apiClient.get<{ readonly users?: readonly SupabaseUserSummary[] }>(url);
  return Array.isArray(res?.users) ? res.users : [];
}

export async function updateSupabaseUserRoles(
  projectId: string,
  userId: string,
  roles: readonly string[],
  projectRef?: string,
): Promise<SupabaseUserSummary> {
  const res = await apiClient.patch<
    { readonly user: SupabaseUserSummary },
    { readonly roles: readonly string[]; readonly projectRef?: string }
  >(
    apiUrl(
      `/api/v1/projects/${encodeURIComponent(projectId)}/integrations/supabase/users/${encodeURIComponent(userId)}/roles`,
    ),
    { roles, ...(projectRef ? { projectRef } : {}) },
  );
  return res.user;
}

export async function createSupabaseUser(
  projectId: string,
  payload: CreateSupabaseUserPayload,
): Promise<SupabaseUserSummary> {
  const res = await apiClient.post<
    { readonly user: SupabaseUserSummary },
    CreateSupabaseUserPayload
  >(
    apiUrl(
      `/api/v1/projects/${encodeURIComponent(projectId)}/integrations/supabase/users`,
    ),
    payload,
  );
  return res.user;
}

export async function updateSupabaseUser(
  projectId: string,
  userId: string,
  payload: UpdateSupabaseUserPayload,
): Promise<SupabaseUserSummary> {
  const res = await apiClient.patch<
    { readonly user: SupabaseUserSummary },
    UpdateSupabaseUserPayload
  >(
    apiUrl(
      `/api/v1/projects/${encodeURIComponent(projectId)}/integrations/supabase/users/${encodeURIComponent(userId)}`,
    ),
    payload,
  );
  return res.user;
}

export async function deleteSupabaseUser(
  projectId: string,
  userId: string,
  projectRef?: string,
): Promise<boolean> {
  const base = apiUrl(
    `/api/v1/projects/${encodeURIComponent(projectId)}/integrations/supabase/users/${encodeURIComponent(userId)}`,
  );
  const url = projectRef
    ? `${base}?projectRef=${encodeURIComponent(projectRef)}`
    : base;
  return apiClient.delete(url);
}
