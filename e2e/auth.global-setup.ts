import { authTestConfig } from './auth-test-config';

// Runs once in the Playwright runner process to validate E2E auth configuration
// before spawning workers or opening browsers. Never logs credential values.
export default async function globalSetup(): Promise<void> {
  const config = authTestConfig(process.env);
  if (config.mode === 'bypass') {
    throw new Error(
      'Browser E2E tests require Zitadel OIDC (E2E_ZITADEL_ISSUER, E2E_EMAIL, E2E_PASSWORD). ' +
        'Use E2E_AUTH_MODE=bypass / TEST_AUTH_BYPASS=true only for direct local Go API calls.',
    );
  }
}
