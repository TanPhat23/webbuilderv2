import { expect, type Page } from '@playwright/test';

export interface ZitadelLoginCredentials {
  readonly baseURL: string;
  readonly email: string;
  readonly password: string;
  readonly redirectPath?: string;
}

function isTokenResponse(value: unknown): value is { readonly tokenJWT: string } {
  if (typeof value !== 'object' || value === null || !('tokenJWT' in value)) {
    return false;
  }
  const candidate = value.tokenJWT;
  return typeof candidate === 'string' && candidate.length > 0;
}

/**
 * Signs a Playwright page into the editor through its BFF OIDC endpoint and
 * Zitadel Login V1 UI, waiting until the post-login redirect finishes.
 */
export async function signInWithZitadel(
  page: Page,
  credentials: ZitadelLoginCredentials,
): Promise<void> {
  const redirectPath = credentials.redirectPath ?? '/dashboard';
  const loginURL = new URL(`/api/auth/login?redirect=${encodeURIComponent(redirectPath)}`, credentials.baseURL);
  await page.goto(loginURL.href);

  const loginInput = page.locator('input[name="loginName"]').or(
    page.getByLabel(/login name|username|email/i),
  ).first();
  await expect(loginInput).toBeVisible({ timeout: 20_000 });
  await loginInput.fill(credentials.email);
  await page.locator('button[type="submit"]').first().click();

  const passwordInput = page.locator('input[type="password"]').first();
  await expect(passwordInput).toBeVisible({ timeout: 20_000 });
  await passwordInput.fill(credentials.password);
  await page.locator('button[type="submit"]').first().click();

  const expectedPrefix = new URL(redirectPath, credentials.baseURL).pathname;
  await page.waitForURL((url) => url.origin === new URL(credentials.baseURL).origin && url.pathname.startsWith(expectedPrefix), {
    timeout: 30_000,
  });
}

/** Reads the current session's bearer token from the editor BFF `/api/gettoken` route. */
export async function getEditorAccessToken(page: Page, baseURL: string): Promise<string> {
  const response = await page.request.get(new URL('/api/gettoken', baseURL).href);
  if (!response.ok()) {
    throw new Error(`Could not obtain editor session token (${response.status()}).`);
  }
  const payload: unknown = await response.json();
  if (!isTokenResponse(payload)) {
    throw new Error('Editor session returned no tokenJWT.');
  }
  return payload.tokenJWT;
}
