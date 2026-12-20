/** Allowlisted auth and E2E settings copied from `.env` only when missing. */
const FALLBACK_ENV_KEYS = [
  'E2E_AUTH_MODE',
  'E2E_ZITADEL_ISSUER',
  'ZITADEL_ISSUER',
  'E2E_EMAIL',
  'E2E_PASSWORD',
  'E2E_COLLAB_EMAIL',
  'E2E_COLLAB_PASSWORD',
  'E2E_TEST_USER_ID',
  'E2E_COLLAB_USER_ID',
  'TEST_AUTH_BYPASS',
] as const;

export type AuthTestConfig =
  | {
      readonly mode: 'oidc';
      readonly issuer: string;
      readonly email: string;
      readonly password: string;
    }
  | {
      readonly mode: 'bypass';
      readonly email: string;
      readonly testUserId: string;
    };

export type CollaborationTestConfig =
  | {
      readonly mode: 'oidc';
      readonly email: string;
      readonly password: string;
      readonly apiURL: string;
    }
  | {
      readonly mode: 'bypass';
      readonly email: string;
      readonly testUserId: string;
      readonly apiURL: string;
    };

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
const DISALLOWED_BYPASS_ENVS = new Set(['production', 'prod', 'staging']);

function parseLoopbackOrigin(raw: string | undefined, label: string): URL {
  let url: URL;
  try {
    url = new URL((raw ?? '').trim());
  } catch {
    throw new Error(`Set ${label} to a local HTTP origin without credentials or a path.`);
  }
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    !LOOPBACK_HOSTS.has(url.hostname) ||
    url.username ||
    url.password ||
    url.pathname !== '/' ||
    url.search ||
    url.hash
  ) {
    throw new Error(`${label} must be a local HTTP origin without credentials or a path.`);
  }
  return url;
}

function parseIssuerUrl(raw: string | undefined): string {
  const trimmed = (raw ?? '').trim().replace(/\/+$/, '');
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    throw new Error('Set E2E_ZITADEL_ISSUER to a valid Zitadel issuer URL.');
  }
  if (url.username || url.password || url.search || url.hash) {
    throw new Error('E2E_ZITADEL_ISSUER must not contain credentials, query params, or a fragment.');
  }
  if (url.protocol === 'http:' && !LOOPBACK_HOSTS.has(url.hostname)) {
    throw new Error('E2E_ZITADEL_ISSUER must use https:// except for loopback addresses.');
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new Error('E2E_ZITADEL_ISSUER must use https:// (or http:// on loopback).');
  }
  return trimmed;
}

function isBypassDisallowed(env: NodeJS.ProcessEnv): boolean {
  const nodeEnv = env.NODE_ENV?.trim().toLowerCase() ?? '';
  const appEnv = env.ENV?.trim().toLowerCase() ?? '';
  return DISALLOWED_BYPASS_ENVS.has(nodeEnv) || DISALLOWED_BYPASS_ENVS.has(appEnv);
}

/** Copy only missing allowlisted E2E auth keys; never inherit unrelated app secrets. */
export function withAuthEnvFallback(
  target: NodeJS.ProcessEnv,
  appEnv: Readonly<Record<string, string>>,
): void {
  for (const key of FALLBACK_ENV_KEYS) {
    if (!target[key] && appEnv[key]) target[key] = appEnv[key];
  }
}

/** Validate E2E auth configuration before any browser signs in. Never print secret values. */
export function authTestConfig(env: NodeJS.ProcessEnv): AuthTestConfig {
  const rawMode = env.E2E_AUTH_MODE?.trim().toLowerCase();
  const useBypass = rawMode === 'bypass' || (!rawMode && env.TEST_AUTH_BYPASS === 'true');

  if (rawMode && rawMode !== 'oidc' && rawMode !== 'bypass') {
    throw new Error('E2E_AUTH_MODE must be either "oidc" or "bypass".');
  }

  const email = env.E2E_EMAIL?.trim() ?? '';
  if (!email) {
    throw new Error('Set E2E_EMAIL to a dedicated test user email.');
  }

  if (useBypass) {
    if (isBypassDisallowed(env)) {
      throw new Error('TEST_AUTH_BYPASS / E2E_AUTH_MODE=bypass is forbidden in production or staging.');
    }
    const testUserId = env.E2E_TEST_USER_ID?.trim() ?? '';
    if (!testUserId) {
      throw new Error('Set E2E_TEST_USER_ID when using bypass auth mode.');
    }
    return { mode: 'bypass', email, testUserId };
  }

  const issuer = parseIssuerUrl(env.E2E_ZITADEL_ISSUER ?? env.ZITADEL_ISSUER);
  const password = env.E2E_PASSWORD ?? '';
  if (!password) {
    throw new Error('Set E2E_PASSWORD for the dedicated Zitadel E2E test user.');
  }
  return { mode: 'oidc', issuer, email, password };
}

/** Opt-in collaboration tests create a temporary project against an isolated local API. */
export function collaborationTestConfig(env: NodeJS.ProcessEnv): CollaborationTestConfig | null {
  if (env.E2E_COLLAB !== '1') return null;

  const primary = authTestConfig(env);
  const email = env.E2E_COLLAB_EMAIL?.trim() ?? '';
  if (!email || email.toLowerCase() === primary.email.toLowerCase()) {
    throw new Error('Set E2E_COLLAB_EMAIL to a distinct dedicated test user.');
  }

  const apiOrigin = parseLoopbackOrigin(env.E2E_TEST_API_URL, 'E2E_TEST_API_URL').origin;

  if (primary.mode === 'bypass') {
    const testUserId = env.E2E_COLLAB_USER_ID?.trim() ?? '';
    if (!testUserId || testUserId === primary.testUserId) {
      throw new Error('Set E2E_COLLAB_USER_ID to a distinct user ID when using bypass auth mode.');
    }
    return { mode: 'bypass', email, testUserId, apiURL: apiOrigin };
  }

  const password = env.E2E_COLLAB_PASSWORD ?? '';
  if (!password) {
    throw new Error('Set E2E_COLLAB_PASSWORD for the second Zitadel E2E test user.');
  }
  return { mode: 'oidc', email, password, apiURL: apiOrigin };
}
