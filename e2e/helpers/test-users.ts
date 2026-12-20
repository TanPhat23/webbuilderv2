// Prints local test user rows as CSV for the "User" table
// ("Id","Email","FirstName","LastName","CreatedAt","UpdatedAt") so
// scripts/e2e-collab.sh and scripts/sandbox/sandbox.sh can seed a throwaway
// PostgreSQL database when running with TEST_AUTH_BYPASS=true.
import { config } from 'dotenv';
import { withAuthEnvFallback } from '../auth-test-config';

config({ path: '.env.test', quiet: true });
withAuthEnvFallback(process.env, config({ path: '.env', processEnv: {}, quiet: true }).parsed ?? {});

const DEFAULT_OWNER_ID = '00000000-0000-4000-8000-000000000001';
const DEFAULT_COLLAB_ID = '00000000-0000-4000-8000-000000000002';

interface SeedUser {
  readonly id: string;
  readonly email: string;
  readonly firstName: string;
  readonly lastName: string;
}

function csvCell(value: string): string {
  return `"${value.replaceAll('"', '""')}"`;
}

const ownerEmail = process.env.E2E_EMAIL?.trim() || 'e2e-owner@example.test';
const ownerId = process.env.E2E_TEST_USER_ID?.trim() || DEFAULT_OWNER_ID;
const collabEmail = process.env.E2E_COLLAB_EMAIL?.trim();
const collabId = process.env.E2E_COLLAB_USER_ID?.trim() || DEFAULT_COLLAB_ID;

const users: SeedUser[] = [
  { id: ownerId, email: ownerEmail, firstName: 'E2E', lastName: 'Owner' },
];

if (process.env.E2E_COLLAB === '1') {
  if (!collabEmail || collabEmail.toLowerCase() === ownerEmail.toLowerCase()) {
    throw new Error('Set E2E_COLLAB_EMAIL to a distinct test user email when E2E_COLLAB=1.');
  }
  if (collabId === ownerId) {
    throw new Error('Set E2E_COLLAB_USER_ID to a distinct user ID when E2E_COLLAB=1.');
  }
  users.push({ id: collabId, email: collabEmail, firstName: 'E2E', lastName: 'Collaborator' });
}

const now = new Date().toISOString();
for (const user of users) {
  console.log([user.id, user.email, user.firstName, user.lastName, now, now].map(csvCell).join(','));
}
