import { z } from "zod";

export const AuthUserSchema = z.object({
  id: z.string().min(1),
  sub: z.string().default(""),
  email: z.string().default(""),
  firstName: z.string().default(""),
  lastName: z.string().default(""),
  username: z.string().default(""),
  bio: z.string().default(""),
  address: z.string().default(""),
  imageUrl: z.string().default(""),
  createdAt: z.string().default(""),
  updatedAt: z.string().default(""),
});

export interface AuthUser {
  readonly id: string;
  readonly sub: string;
  readonly email: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly username: string;
  readonly bio: string;
  readonly address: string;
  readonly imageUrl: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface ServerAuthState {
  readonly isAuthenticated: boolean;
  readonly userId: string | null;
  readonly sessionId: string | null;
  readonly user: AuthUser | null;
  readonly getToken: () => Promise<string | null>;
}

export interface SessionPayload {
  readonly sessionId: string;
  readonly accessToken: string;
  readonly refreshToken?: string;
  readonly expiresAt: number;
  readonly user: AuthUser;
}

export interface OAuthStatePayload {
  readonly state: string;
  readonly nonce: string;
  readonly codeVerifier: string;
  readonly redirect: string;
  readonly createdAt: number;
}

export interface ClientAuthSessionResponse {
  readonly isAuthenticated: boolean;
  readonly user: AuthUser | null;
}

export const ApiAuthUserSchema = z.object({
  id: z.string().min(1),
  sub: z.string().nullish(),
  email: z.string().nullish(),
  firstName: z.string().nullish(),
  lastName: z.string().nullish(),
  username: z.string().nullish(),
  bio: z.string().nullish(),
  address: z.string().nullish(),
  imageUrl: z.string().nullish(),
  createdAt: z.string().nullish(),
  updatedAt: z.string().nullish(),
});

export function normalizeAuthUser(
  raw: z.infer<typeof ApiAuthUserSchema>,
  fallbackSub?: string,
  fallbackEmail?: string,
): AuthUser {
  return {
    id: raw.id,
    sub: raw.sub ?? fallbackSub ?? "",
    email: raw.email ?? fallbackEmail ?? "",
    firstName: raw.firstName ?? "",
    lastName: raw.lastName ?? "",
    username: raw.username ?? "",
    bio: raw.bio ?? "",
    address: raw.address ?? "",
    imageUrl: raw.imageUrl ?? "",
    createdAt: raw.createdAt ?? "",
    updatedAt: raw.updatedAt ?? "",
  };
}
