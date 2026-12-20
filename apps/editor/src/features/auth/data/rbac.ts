/**
 * RBAC data access: asks the Go API for the signed-in user's role on a
 * project. Server-only (uses the request's session access token).
 */

import { CollaboratorRole } from "@/types/collaboration";
import { Permission, ROLE_PERMISSIONS } from "../constants/rbac";
import { getAuthToken } from "../lib/gettoken";
import apiClient from "@/services/apiclient";
import { URLBuilder } from "@/utils/urlbuilder";
import { API_ENDPOINTS } from "@/utils/shared/constants/endpoints";

interface ProjectAccessResponse {
  role: string;
  isOwner: boolean;
  isCollaborator: boolean;
  permissions?: Permission[];
}

/**
 * User access information for a project
 */
export interface UserProjectAccess {
  userId: string;
  projectId: string;
  role: CollaboratorRole;
  isOwner: boolean;
  isCollaborator: boolean;
  permissions?: Permission[];
}

const ROLES = new Set<string>(Object.values(CollaboratorRole));

/**
 * The signed-in user's role on a project, or null when they have no access
 * (missing, deleted or unshared project) or the check fails. `userId` must be
 * the signed-in user: the API answers for the session's user only.
 */
export async function getUserProjectAccess(
  userId: string,
  projectId: string,
): Promise<UserProjectAccess | null> {
  try {
    const { userId: sessionUserId, token } = await getAuthToken();
    if (sessionUserId !== userId) {
      console.error("[RBAC] Access can only be checked for the signed-in user");
      return null;
    }
    const accessUrl = new URLBuilder("api")
      .setPath(API_ENDPOINTS.PROJECTS.ACCESS(projectId))
      .build();
    const access = await apiClient.get<ProjectAccessResponse>(
      accessUrl,
      undefined,
      token,
    );
    if (!ROLES.has(access.role)) return null;
    return {
      userId,
      projectId,
      role: access.role as CollaboratorRole,
      isOwner: access.isOwner,
      isCollaborator: access.isCollaborator,
      permissions: access.permissions,
    };
  } catch (error) {
    // 404 (no access) and transport errors both deny.
    console.error("[RBAC] Error getting user project access:", error);
    return null;
  }
}

/**
 * Get user's effective permissions for a project
 */
export async function getUserPermissions(
  userId: string,
  projectId: string,
): Promise<Permission[]> {
  const access = await getUserProjectAccess(userId, projectId);
  if (!access) return [];
  if (access.permissions && access.permissions.length > 0) {
    return [...access.permissions];
  }

  return ROLE_PERMISSIONS[access.role];
}
