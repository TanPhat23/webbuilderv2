import {
  createCipheriv,
  createDecipheriv,
  hkdfSync,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
import type { z } from "zod";

export const SESSION_COOKIE_NAME = "wb_session";
export const OAUTH_COOKIE_NAME = "wb_oauth";
export const COOKIE_CHUNK_SIZE = 3800;
export const MAX_COOKIE_CHUNKS = 8;

const MIN_SECRET_BYTES = 32;
const IV_LENGTH_BYTES = 12;
const AUTH_TAG_LENGTH_BYTES = 16;
const MAX_PAYLOAD_LENGTH_CHARS = 65536;
const ENVELOPE_VERSION = "v1";
const HKDF_SALT = Buffer.from("webbuilder-session-v1", "utf8");
const HKDF_INFO = Buffer.from("aes-256-gcm-cookie-key", "utf8");

let devEphemeralSecret: string | null = null;
let warnedMissingDevSecret = false;

function resolveSecret(explicitSecret?: string): string {
  if (explicitSecret !== undefined) {
    if (Buffer.byteLength(explicitSecret, "utf8") < MIN_SECRET_BYTES) {
      throw new Error(
        `SESSION_SECRET must be at least ${MIN_SECRET_BYTES} bytes`,
      );
    }
    return explicitSecret;
  }

  const envSecret = process.env.SESSION_SECRET?.trim();
  if (envSecret && envSecret.length > 0) {
    if (Buffer.byteLength(envSecret, "utf8") < MIN_SECRET_BYTES) {
      throw new Error(
        `SESSION_SECRET must be at least ${MIN_SECRET_BYTES} bytes`,
      );
    }
    return envSecret;
  }

  if (process.env.NODE_ENV === "production") {
    throw new Error(
      `SESSION_SECRET is required in production and must be at least ${MIN_SECRET_BYTES} bytes`,
    );
  }

  if (!devEphemeralSecret) {
    devEphemeralSecret = randomBytes(32).toString("base64url");
    if (!warnedMissingDevSecret) {
      warnedMissingDevSecret = true;
      console.warn(
        "[auth] SESSION_SECRET is not set; using ephemeral development key. Sessions will reset on restart.",
      );
    }
  }
  return devEphemeralSecret;
}

function deriveKey(secret: string): Buffer {
  const raw = hkdfSync(
    "sha256",
    Buffer.from(secret, "utf8"),
    HKDF_SALT,
    HKDF_INFO,
    32,
  );
  return Buffer.from(raw);
}

export function encryptCookiePayload(
  payload: unknown,
  secret?: string,
): string {
  const key = deriveKey(resolveSecret(secret));
  const plaintext = Buffer.from(JSON.stringify(payload), "utf8");
  const iv = randomBytes(IV_LENGTH_BYTES);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return [
    ENVELOPE_VERSION,
    iv.toString("base64url"),
    authTag.toString("base64url"),
    ciphertext.toString("base64url"),
  ].join(".");
}

export function decryptCookiePayload(
  token: string,
  secret?: string,
): unknown {
  if (!token || token.length > MAX_PAYLOAD_LENGTH_CHARS) {
    return null;
  }

  const parts = token.split(".");
  if (parts.length !== 4 || parts[0] !== ENVELOPE_VERSION) {
    return null;
  }

  const [, ivB64, tagB64, ctB64] = parts;
  if (!ivB64 || !tagB64 || !ctB64) {
    return null;
  }

  try {
    const key = deriveKey(resolveSecret(secret));
    const iv = Buffer.from(ivB64, "base64url");
    const authTag = Buffer.from(tagB64, "base64url");
    const ciphertext = Buffer.from(ctB64, "base64url");

    if (
      iv.length !== IV_LENGTH_BYTES ||
      authTag.length !== AUTH_TAG_LENGTH_BYTES
    ) {
      return null;
    }

    const decipher = createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(authTag);
    const plaintext = Buffer.concat([
      decipher.update(ciphertext),
      decipher.final(),
    ]);
    return JSON.parse(plaintext.toString("utf8")) as unknown;
  } catch {
    return null;
  }
}

export function decryptCookiePayloadWithSchema<T>(
  token: string,
  schema: z.ZodType<T>,
  secret?: string,
): T | null {
  const raw = decryptCookiePayload(token, secret);
  if (raw === null) {
    return null;
  }
  const parsed = schema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

export function timingSafeEqualStrings(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) {
    return false;
  }
  return timingSafeEqual(bufA, bufB);
}

/**
 * Validates that a post-login or post-logout redirect target is a safe
 * same-origin relative path starting with a single "/".
 */
export function validateSafeRedirect(raw: string | null | undefined): string {
  if (typeof raw !== "string") {
    return "/";
  }

  const trimmed = raw.trim();
  if (trimmed.length === 0 || !trimmed.startsWith("/")) {
    return "/";
  }

  // Reject protocol-relative paths, backslashes, and control characters.
  if (
    trimmed.startsWith("//") ||
    trimmed.includes("\\") ||
    /[\u0000-\u001f\u007f]/.test(trimmed)
  ) {
    return "/";
  }

  // Reject encoded slash/backslash tricks at the start of the path.
  if (/^\/%(?:2f|5c)/i.test(trimmed)) {
    return "/";
  }

  try {
    const parsed = new URL(trimmed, "http://local.invalid");
    if (
      parsed.origin !== "http://local.invalid" ||
      !parsed.pathname.startsWith("/") ||
      parsed.pathname.startsWith("//")
    ) {
      return "/";
    }
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return "/";
  }
}

export function splitIntoChunks(
  value: string,
  chunkSize: number = COOKIE_CHUNK_SIZE,
): string[] {
  if (chunkSize <= 0) {
    throw new Error("chunkSize must be positive");
  }
  if (value.length <= chunkSize) {
    return [value];
  }
  const chunks: string[] = [];
  for (let offset = 0; offset < value.length; offset += chunkSize) {
    chunks.push(value.slice(offset, offset + chunkSize));
  }
  return chunks;
}

export function parseCookieHeader(
  cookieHeader: string | null,
): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) {
    return result;
  }

  for (const part of cookieHeader.split(";")) {
    const eqIndex = part.indexOf("=");
    if (eqIndex <= 0) {
      continue;
    }
    const name = part.slice(0, eqIndex).trim();
    const rawValue = part.slice(eqIndex + 1).trim();
    if (!name) {
      continue;
    }
    try {
      result[name] = decodeURIComponent(rawValue);
    } catch {
      result[name] = rawValue;
    }
  }
  return result;
}

export function readChunkedCookieFromMap(
  cookies: Readonly<Record<string, string>>,
  baseName: string,
): string | null {
  const chunk0 = cookies[`${baseName}.0`];
  if (typeof chunk0 === "string" && chunk0.length > 0) {
    const parts: string[] = [];
    for (let i = 0; i < MAX_COOKIE_CHUNKS; i += 1) {
      const part = cookies[`${baseName}.${i}`];
      if (typeof part !== "string") {
        break;
      }
      parts.push(part);
    }
    return parts.join("");
  }

  const single = cookies[baseName];
  return typeof single === "string" && single.length > 0 ? single : null;
}

export function formatSetCookie(
  name: string,
  value: string,
  options: Readonly<{
    maxAge: number;
    isSecure: boolean;
    sameSite?: "Lax" | "Strict" | "None";
    httpOnly?: boolean;
    path?: string;
  }>,
): string {
  const path = options.path ?? "/";
  const sameSite = options.sameSite ?? "Lax";
  const httpOnly = options.httpOnly ?? true;
  const parts = [
    `${name}=${encodeURIComponent(value)}`,
    `Path=${path}`,
    `Max-Age=${Math.max(0, Math.floor(options.maxAge))}`,
    `SameSite=${sameSite}`,
  ];
  if (httpOnly) {
    parts.push("HttpOnly");
  }
  if (options.isSecure) {
    parts.push("Secure");
  }
  return parts.join("; ");
}
