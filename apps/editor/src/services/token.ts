import { URLBuilder } from "@/utils/urlbuilder";
import { NEXT_API_ENDPOINTS } from "@/utils/shared/constants/endpoints";
import { z } from "zod";

const TokenResponseSchema = z.object({
  tokenJWT: z.string().min(1),
});

const MEMORY_CACHE_TTL_MS = 30 * 1000;

let cachedToken: string | null = null;
let cachedExpiresAt = 0;
let inFlightRequest: Promise<string> | null = null;

export function clearTokenCache(): void {
  cachedToken = null;
  cachedExpiresAt = 0;
  inFlightRequest = null;
}

export default async function getToken(): Promise<string> {
  if (cachedToken && Date.now() < cachedExpiresAt) {
    return cachedToken;
  }

  if (inFlightRequest) {
    return inFlightRequest;
  }

  const requestPromise = (async (): Promise<string> => {
    const url = new URLBuilder("next")
      .setPath(NEXT_API_ENDPOINTS.TOKEN.GET)
      .build();

    const response = await fetch(url, {
      method: "GET",
      headers: {
        "Content-Type": "application/json",
      },
      credentials: "include",
      cache: "no-store",
    });

    if (!response.ok) {
      clearTokenCache();
      console.error(
        "[getToken] Failed to get authentication token. Status:",
        response.status,
      );
      throw new Error("Failed to get authentication token");
    }

    const raw: unknown = await response.json();
    const parsed = TokenResponseSchema.safeParse(raw);
    if (!parsed.success) {
      clearTokenCache();
      throw new Error("Invalid token response");
    }

    cachedToken = parsed.data.tokenJWT;
    cachedExpiresAt = Date.now() + MEMORY_CACHE_TTL_MS;
    return parsed.data.tokenJWT;
  })();

  inFlightRequest = requestPromise;
  try {
    return await requestPromise;
  } finally {
    if (inFlightRequest === requestPromise) {
      inFlightRequest = null;
    }
  }
}
