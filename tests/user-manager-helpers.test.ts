import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import {
  matchesUserFilter,
  parseRoleList,
  toggleRoleInList,
  validateRoleList,
} from '../apps/editor/src/features/projectsettings/components/tabs/userManagerHelpers';

test('parseRoleList trims, lowercases, dedupes, and defaults to customer', () => {
  assert.deepEqual(parseRoleList(' Admin, staff, admin , '), ['admin', 'staff']);
  assert.deepEqual(parseRoleList('   ,  '), ['customer']);
});

test('validateRoleList accepts valid names and rejects invalid ones', () => {
  assert.equal(validateRoleList(['admin', 'store_manager', 'tier:1']), null);
  assert.ok(validateRoleList(['Admin Bad']));
  assert.ok(validateRoleList(['123role']));
});

test('toggleRoleInList adds/removes roles without ever leaving empty list', () => {
  assert.deepEqual(toggleRoleInList(['customer'], 'admin'), ['customer', 'admin']);
  assert.deepEqual(toggleRoleInList(['customer', 'admin'], 'admin'), ['customer']);
  assert.deepEqual(toggleRoleInList(['admin'], 'admin'), ['customer']);
});

test('matchesUserFilter filters by role and case-insensitive email/name', () => {
  const admin = { email: 'Boss@Store.com', name: 'Store Owner', roles: ['admin'] };
  const buyer = { email: 'alice@example.com', name: 'Alice', roles: ['customer'] };

  assert.equal(matchesUserFilter(admin, 'owner', 'all'), true);
  assert.equal(matchesUserFilter(admin, 'boss@store', 'admin'), true);
  assert.equal(matchesUserFilter(admin, '', 'customer'), false);
  assert.equal(matchesUserFilter(buyer, 'alice', 'customer'), true);
  assert.equal(matchesUserFilter(buyer, 'owner', 'all'), false);
});
