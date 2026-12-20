import { expect, test as setup } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { authTestConfig } from './auth-test-config';
import { signInWithZitadel } from './helpers/oidc-login';

export const authFile = path.join(import.meta.dirname, '.auth/session.json');

setup('authenticate the test user', async ({ page, baseURL }) => {
  const config = authTestConfig(process.env);
  if (config.mode !== 'oidc') {
    throw new Error('Browser E2E setup requires Zitadel OIDC credentials (E2E_ZITADEL_ISSUER, E2E_EMAIL, E2E_PASSWORD).');
  }
  if (!baseURL) {
    throw new Error('Playwright baseURL is required for E2E authentication.');
  }
  await signInWithZitadel(page, {
    baseURL,
    email: config.email,
    password: config.password,
    redirectPath: '/dashboard',
  });
  await expect(page.getByRole('heading', { name: /my projects/i })).toBeVisible({ timeout: 20_000 });
  await mkdir(path.dirname(authFile), { recursive: true });
  await page.context().storageState({ path: authFile });
});
