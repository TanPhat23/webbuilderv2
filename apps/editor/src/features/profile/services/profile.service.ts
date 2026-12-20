import apiClient from "@/services/apiclient";
import { URLBuilder } from "@/utils/urlbuilder";
import { API_ENDPOINTS } from "@/utils/shared/constants/endpoints";
import {
  ApiAuthUserSchema,
  normalizeAuthUser,
  type AuthUser,
} from "@/features/auth/types";

export interface UpdateProfileInput {
  readonly firstName?: string;
  readonly lastName?: string;
  readonly username?: string;
  readonly bio?: string;
  readonly address?: string;
  readonly imageUrl?: string;
}

export async function updateCurrentUserProfile(
  input: UpdateProfileInput,
): Promise<AuthUser> {
  const url = new URLBuilder("api").setPath(API_ENDPOINTS.USERS.ME).build();
  const raw = await apiClient.patch<unknown, UpdateProfileInput>(url, input);
  const parsed = ApiAuthUserSchema.parse(raw);
  return normalizeAuthUser(parsed);
}
