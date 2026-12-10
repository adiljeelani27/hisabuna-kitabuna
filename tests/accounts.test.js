// Node tests for the account helpers: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { withUsed, DEFAULT_ACCOUNTS } from '../www/js/accounts.js';

test('the default account list is just Cash', () => {
  assert.deepEqual(DEFAULT_ACCOUNTS, ['Cash']);
});

test('withUsed keeps the user list first and adds names from old transactions', () => {
  const txs = [{ account: 'Bank' }, { account: 'Cash' }, { account: 'HBL' }, { account: 'Bank' }];
  assert.deepEqual(withUsed(['Cash', 'Wallet'], txs), ['Cash', 'Wallet', 'Bank', 'HBL']);
});

test('withUsed never duplicates and ignores empty names', () => {
  assert.deepEqual(withUsed(['Cash'], [{ account: '' }, { account: 'Cash' }]), ['Cash']);
});
