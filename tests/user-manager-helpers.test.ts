import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import {
  addCustomRoleToList,
  getUserInitials,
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

test('getUserInitials derives initials from name or email local-part', () => {
  assert.equal(getUserInitials('Store Owner', 'boss@store.com'), 'SO');
  assert.equal(getUserInitials(undefined, 'alice.smith@example.com'), 'AS');
  assert.equal(getUserInitials(' ', 'admin@store.com'), 'AD');
});

test('addCustomRoleToList validates, lowercases, and avoids duplicates', () => {
  assert.deepEqual(addCustomRoleToList(['customer'], ' Manager '), {
    ok: true,
    roles: ['customer', 'manager'],
  });
  assert.deepEqual(addCustomRoleToList(['customer', 'manager'], 'manager'), {
    ok: true,
    roles: ['customer', 'manager'],
  });
  assert.equal(addCustomRoleToList(['customer'], 'Bad Role!').ok, false);
  assert.equal(addCustomRoleToList(['customer'], '   ').ok, false);
});
