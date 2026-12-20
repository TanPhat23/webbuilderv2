import assert from 'node:assert/strict';
import { test } from 'node:test';
import { z } from 'zod';
import {
  COOKIE_CHUNK_SIZE,
  MAX_COOKIE_CHUNKS,
  SESSION_COOKIE_NAME,
  decryptCookiePayload,
  decryptCookiePayloadWithSchema,
  encryptCookiePayload,
  formatSetCookie,
  parseCookieHeader,
  readChunkedCookieFromMap,
  splitIntoChunks,
  timingSafeEqualStrings,
  validateSafeRedirect,
} from '../apps/editor/src/features/auth/server/crypto';
import {
  buildClearSessionSetCookies,
  buildOAuthSetCookie,
  buildSessionSetCookies,
  readOAuthStateFromRequest,
  readSessionFromRequest,
  type SessionPayload,
} from '../apps/editor/src/features/auth/server/session';

const SECRET_A = 'a'.repeat(32);
const SECRET_B = 'b'.repeat(32);

function withSessionEnv(
  updates: Readonly<{ sessionSecret?: string; nodeEnv?: string }>,
  fn: () => void,
): void {
  const prevSecret = process.env.SESSION_SECRET;
  const prevNodeEnv = process.env.NODE_ENV;
  try {
    if (updates.sessionSecret === undefined) {
      delete process.env.SESSION_SECRET;
    } else {
      process.env.SESSION_SECRET = updates.sessionSecret;
    }
    if (updates.nodeEnv === undefined) {
      delete process.env.NODE_ENV;
    } else {
      process.env.NODE_ENV = updates.nodeEnv;
    }
    fn();
  } finally {
    if (prevSecret === undefined) {
      delete process.env.SESSION_SECRET;
    } else {
      process.env.SESSION_SECRET = prevSecret;
    }
    if (prevNodeEnv === undefined) {
      delete process.env.NODE_ENV;
    } else {
      process.env.NODE_ENV = prevNodeEnv;
    }
  }
}

function cookieHeaderFromSetCookies(setCookies: readonly string[]): string {
  return setCookies
    .map((header) => header.split(';')[0] ?? '')
    .filter((pair) => {
      const eq = pair.indexOf('=');
      return eq > 0 && pair.slice(eq + 1).length > 0;
    })
    .join('; ');
}

function makeSession(accessToken: string): SessionPayload {
  return {
    sessionId: 'sess-123',
    accessToken,
    refreshToken: 'refresh-123',
    expiresAt: Date.now() + 3600_000,
    user: {
      id: 'user-123',
      sub: 'zitadel-sub-123',
      email: 'alice@example.test',
      firstName: 'Alice',
      lastName: 'Builder',
      username: 'alice',
      bio: '',
      address: '',
      imageUrl: 'https://example.test/avatar.png',
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    },
  };
}

test('validateSafeRedirect permits only single-slash relative paths', () => {
  assert.equal(validateSafeRedirect('/'), '/');
  assert.equal(validateSafeRedirect('/dashboard'), '/dashboard');
  assert.equal(validateSafeRedirect('/editor/proj-1?page=home#top'), '/editor/proj-1?page=home#top');
  assert.equal(validateSafeRedirect('  /dashboard  '), '/dashboard');

  for (const unsafe of [
    null,
    undefined,
    '',
    '   ',
    'https://evil.example',
    'http://evil.example/dashboard',
    '//evil.example/dashboard',
    '///evil.example',
    '/\\evil.example',
    '/dashboard\\evil',
    'javascript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    '/%2fevil.example',
    '/%5cevil.example',
    '/%2F%2Fevil.example',
    'dashboard',
    '/dashboard\nSet-Cookie: a=b',
    '/dashboard\r\nfoo',
  ]) {
    assert.equal(validateSafeRedirect(unsafe), '/', `expected ${String(unsafe)} to be rejected`);
  }
});

test('encryptCookiePayload and decryptCookiePayload round-trip and reject tampering or wrong key', () => {
  const payload = { userId: 'u-1', scopes: ['openid', 'profile'] };
  const token1 = encryptCookiePayload(payload, SECRET_A);
  const token2 = encryptCookiePayload(payload, SECRET_A);

  assert.notEqual(token1, token2, 'each encryption must use a fresh random IV');
  assert.deepEqual(decryptCookiePayload(token1, SECRET_A), payload);
  assert.equal(decryptCookiePayload(token1, SECRET_B), null, 'wrong key must fail');

  const parts = token1.split('.');
  assert.equal(parts.length, 4);
  const flipFirstByte = (segment: string): string => {
    const bytes = Buffer.from(segment, 'base64url');
    bytes[0] = (bytes[0] ?? 0) ^ 0x01;
    return bytes.toString('base64url');
  };

  assert.equal(decryptCookiePayload(['v2', parts[1], parts[2], parts[3]].join('.'), SECRET_A), null);
  assert.equal(decryptCookiePayload([parts[0], flipFirstByte(parts[1]), parts[2], parts[3]].join('.'), SECRET_A), null);
  assert.equal(decryptCookiePayload([parts[0], parts[1], flipFirstByte(parts[2]), parts[3]].join('.'), SECRET_A), null);
  assert.equal(decryptCookiePayload([parts[0], parts[1], parts[2], flipFirstByte(parts[3])].join('.'), SECRET_A), null);
  assert.equal(decryptCookiePayload('not-a-valid-token', SECRET_A), null);
  assert.equal(decryptCookiePayload('', SECRET_A), null);
});

test('encryptCookiePayload enforces minimum 32-byte secret and production requirement', () => {
  assert.throws(() => encryptCookiePayload({ ok: true }, 'too-short'));
  withSessionEnv({ sessionSecret: undefined, nodeEnv: 'production' }, () => {
    assert.throws(() => encryptCookiePayload({ ok: true }));
  });
  withSessionEnv({ sessionSecret: 'short', nodeEnv: 'test' }, () => {
    assert.throws(() => encryptCookiePayload({ ok: true }));
  });
});

test('decryptCookiePayloadWithSchema rejects payloads that fail schema validation', () => {
  const schema = z.object({ id: z.string(), count: z.number().int() });
  const good = encryptCookiePayload({ id: 'ok', count: 3 }, SECRET_A);
  const bad = encryptCookiePayload({ id: 'ok', count: 'not-a-number' }, SECRET_A);

  assert.deepEqual(decryptCookiePayloadWithSchema(good, schema, SECRET_A), { id: 'ok', count: 3 });
  assert.equal(decryptCookiePayloadWithSchema(bad, schema, SECRET_A), null);
});

test('chunked cookie helpers and session cookies round-trip small and large payloads', () => {
  withSessionEnv({ sessionSecret: SECRET_A, nodeEnv: 'test' }, () => {
    const smallSession = makeSession('short-token');
    const smallHeaders = buildSessionSetCookies(smallSession, true);
    assert.ok(smallHeaders[0]?.startsWith(`${SESSION_COOKIE_NAME}=`));
    assert.match(smallHeaders[0] ?? '', /HttpOnly/);
    assert.match(smallHeaders[0] ?? '', /SameSite=Lax/);
    assert.match(smallHeaders[0] ?? '', /Secure/);
    const smallReq = new Request('https://editor.example.test/dashboard', {
      headers: { cookie: cookieHeaderFromSetCookies(smallHeaders) },
    });
    assert.deepEqual(readSessionFromRequest(smallReq), smallSession);

    const largeToken = 'x'.repeat(COOKIE_CHUNK_SIZE * 2 + 250);
    const largeSession = makeSession(largeToken);
    const largeHeaders = buildSessionSetCookies(largeSession, false);
    assert.ok(
      largeHeaders.some((h) => h.startsWith(`${SESSION_COOKIE_NAME}.0=`) && !h.includes('Max-Age=0')),
      'large payload must be split into numbered chunks',
    );
    assert.ok(
      largeHeaders.some((h) => h.startsWith(`${SESSION_COOKIE_NAME}.1=`) && !h.includes('Max-Age=0')),
    );
    assert.ok(
      largeHeaders.every((h) => !/; Secure$/.test(h)),
      'non-secure request cookies must omit Secure',
    );
    const largeReq = new Request('http://localhost:3000/dashboard', {
      headers: { cookie: cookieHeaderFromSetCookies(largeHeaders) },
    });
    assert.deepEqual(readSessionFromRequest(largeReq), largeSession);

    const clearHeaders = buildClearSessionSetCookies(true);
    assert.ok(clearHeaders.every((h) => h.includes('Max-Age=0') && h.includes('HttpOnly') && h.includes('Secure')));

    const oversizedSession = makeSession('z'.repeat(COOKIE_CHUNK_SIZE * (MAX_COOKIE_CHUNKS + 1)));
    assert.throws(
      () => buildSessionSetCookies(oversizedSession, true),
      /exceeds maximum/,
    );
  });

  const chunks = splitIntoChunks('abcdefghij', 4);
  assert.deepEqual(chunks, ['abcd', 'efgh', 'ij']);
  const map = parseCookieHeader('foo.0=abcd; foo.1=efgh; foo.2=ij');
  assert.equal(readChunkedCookieFromMap(map, 'foo'), 'abcdefghij');
  assert.equal(
    formatSetCookie('wb_test', 'a b', { maxAge: 60, isSecure: true }),
    'wb_test=a%20b; Path=/; Max-Age=60; SameSite=Lax; HttpOnly; Secure',
  );
});

test('readOAuthStateFromRequest accepts fresh state and rejects expired state', () => {
  withSessionEnv({ sessionSecret: SECRET_A, nodeEnv: 'test' }, () => {
    const freshHeader = buildOAuthSetCookie(
      {
        state: 'state-1',
        nonce: 'nonce-1',
        codeVerifier: 'verifier-1',
        redirect: '/dashboard',
        createdAt: Date.now(),
      },
      true,
    );
    const freshReq = new Request('https://editor.example.test/api/auth/callback', {
      headers: { cookie: cookieHeaderFromSetCookies([freshHeader]) },
    });
    assert.equal(readOAuthStateFromRequest(freshReq)?.state, 'state-1');

    const expiredHeader = buildOAuthSetCookie(
      {
        state: 'state-old',
        nonce: 'nonce-old',
        codeVerifier: 'verifier-old',
        redirect: '/dashboard',
        createdAt: Date.now() - 601_000,
      },
      true,
    );
    const expiredReq = new Request('https://editor.example.test/api/auth/callback', {
      headers: { cookie: cookieHeaderFromSetCookies([expiredHeader]) },
    });
    assert.equal(readOAuthStateFromRequest(expiredReq), null);
  });
});

test('timingSafeEqualStrings matches equal strings and rejects differences', () => {
  assert.equal(timingSafeEqualStrings('abc123', 'abc123'), true);
  assert.equal(timingSafeEqualStrings('abc123', 'abc124'), false);
  assert.equal(timingSafeEqualStrings('abc', 'abcd'), false);
});
