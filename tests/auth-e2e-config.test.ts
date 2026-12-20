import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import {
  authTestConfig,
  collaborationTestConfig,
  withAuthEnvFallback,
} from '../e2e/auth-test-config';

const validOidc: NodeJS.ProcessEnv = {
  E2E_ZITADEL_ISSUER: 'https://auth.example.com/',
  E2E_EMAIL: 'tester@example.test',
  E2E_PASSWORD: 'test-password',
};

const validBypass: NodeJS.ProcessEnv = {
  ENV: 'test',
  E2E_AUTH_MODE: 'bypass',
  E2E_EMAIL: 'tester@example.test',
  E2E_TEST_USER_ID: '00000000-0000-4000-8000-000000000001',
};

test('copies only missing allowlisted auth env vars from the app environment', () => {
  const target: NodeJS.ProcessEnv = {
    E2E_EMAIL: validOidc.E2E_EMAIL,
    E2E_ZITADEL_ISSUER: 'https://explicit.example.com',
  };
  withAuthEnvFallback(target, {
    E2E_ZITADEL_ISSUER: 'https://fallback.example.com',
    ZITADEL_ISSUER: 'https://zitadel-fallback.example.com',
    E2E_COLLAB_EMAIL: 'collab@example.test',
    DATABASE_URL: 'must-not-be-imported',
    SESSION_SECRET: 'must-not-be-imported',
    ZITADEL_CLIENT_SECRET: 'must-not-be-imported',
  });
  assert.deepEqual(target, {
    E2E_EMAIL: validOidc.E2E_EMAIL,
    E2E_ZITADEL_ISSUER: 'https://explicit.example.com',
    ZITADEL_ISSUER: 'https://zitadel-fallback.example.com',
    E2E_COLLAB_EMAIL: 'collab@example.test',
  });
});

test('validates Zitadel OIDC configuration and strips trailing slash from issuer', () => {
  assert.deepEqual(authTestConfig(validOidc), {
    mode: 'oidc',
    issuer: 'https://auth.example.com',
    email: 'tester@example.test',
    password: 'test-password',
  });

  assert.deepEqual(
    authTestConfig({
      ...validOidc,
      E2E_ZITADEL_ISSUER: 'http://127.0.0.1:8080/',
    }),
    {
      mode: 'oidc',
      issuer: 'http://127.0.0.1:8080',
      email: 'tester@example.test',
      password: 'test-password',
    },
  );

  for (const bad of [
    { ...validOidc, E2E_ZITADEL_ISSUER: 'http://auth.example.com' },
    { ...validOidc, E2E_ZITADEL_ISSUER: 'https://user:pass@auth.example.com' },
    { ...validOidc, E2E_ZITADEL_ISSUER: 'https://auth.example.com?foo=bar' },
    { ...validOidc, E2E_ZITADEL_ISSUER: '' },
    { ...validOidc, E2E_EMAIL: '' },
    { ...validOidc, E2E_PASSWORD: '' },
    { ...validOidc, E2E_AUTH_MODE: 'clerk' },
  ]) {
    assert.throws(() => authTestConfig(bad));
  }
});

test('allows bypass mode only outside production/staging and with explicit test user id', () => {
  assert.deepEqual(authTestConfig(validBypass), {
    mode: 'bypass',
    email: 'tester@example.test',
    testUserId: '00000000-0000-4000-8000-000000000001',
  });

  assert.deepEqual(
    authTestConfig({
      ENV: 'development',
      TEST_AUTH_BYPASS: 'true',
      E2E_EMAIL: 'dev@example.test',
      E2E_TEST_USER_ID: 'user-dev-1',
    }),
    {
      mode: 'bypass',
      email: 'dev@example.test',
      testUserId: 'user-dev-1',
    },
  );

  for (const bad of [
    { ...validBypass, ENV: 'production' },
    { ...validBypass, ENV: 'prod' },
    { ...validBypass, ENV: 'staging' },
    { ...validBypass, NODE_ENV: 'production' },
    { ...validBypass, E2E_TEST_USER_ID: '' },
    { ...validBypass, E2E_EMAIL: '' },
  ]) {
    assert.throws(() => authTestConfig(bad));
  }
});

test('collaboration config requires distinct users and an isolated loopback API origin', () => {
  assert.equal(collaborationTestConfig(validOidc), null);

  const oidcCollab: NodeJS.ProcessEnv = {
    ...validOidc,
    E2E_COLLAB: '1',
    E2E_COLLAB_EMAIL: 'editor@example.test',
    E2E_COLLAB_PASSWORD: 'collab-password',
    E2E_TEST_API_URL: 'http://127.0.0.1:8080',
  };
  assert.deepEqual(collaborationTestConfig(oidcCollab), {
    mode: 'oidc',
    email: 'editor@example.test',
    password: 'collab-password',
    apiURL: 'http://127.0.0.1:8080',
  });

  const bypassCollab: NodeJS.ProcessEnv = {
    ...validBypass,
    E2E_COLLAB: '1',
    E2E_COLLAB_EMAIL: 'editor@example.test',
    E2E_COLLAB_USER_ID: '00000000-0000-4000-8000-000000000002',
    E2E_TEST_API_URL: 'http://localhost:8080',
  };
  assert.deepEqual(collaborationTestConfig(bypassCollab), {
    mode: 'bypass',
    email: 'editor@example.test',
    testUserId: '00000000-0000-4000-8000-000000000002',
    apiURL: 'http://localhost:8080',
  });

  for (const bad of [
    { ...oidcCollab, E2E_COLLAB_EMAIL: validOidc.E2E_EMAIL?.toUpperCase() },
    { ...oidcCollab, E2E_COLLAB_EMAIL: '' },
    { ...oidcCollab, E2E_COLLAB_PASSWORD: '' },
    { ...oidcCollab, E2E_TEST_API_URL: 'https://example.com' },
    { ...oidcCollab, E2E_TEST_API_URL: '' },
    { ...oidcCollab, E2E_TEST_API_URL: 'http://localhost:8080/path' },
    { ...oidcCollab, E2E_TEST_API_URL: 'http://user:password@localhost:8080' },
    { ...bypassCollab, E2E_COLLAB_USER_ID: validBypass.E2E_TEST_USER_ID },
  ]) {
    assert.throws(() => collaborationTestConfig(bad));
  }
});
