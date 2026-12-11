import test from 'node:test';
import assert from 'node:assert/strict';
import {
  APP_NAME, DEFAULT_CASHBOOK_NAME, DEFAULT_DEBTS_NAME, sectionName,
} from '../www/js/brand.js';

test('the official app name and section defaults are fixed', () => {
  assert.equal(APP_NAME, 'Hisabuna Kitabuna');
  assert.equal(DEFAULT_CASHBOOK_NAME, 'Hisabuna Kitabuna');
  assert.equal(DEFAULT_DEBTS_NAME, 'Liabilities & Receivables');
});

test('the header follows the active section name only', () => {
  const state = { appName: "Adil's Cashbook", debtsName: 'Udhaar Khata' };
  assert.equal(sectionName(state, 'dashboard'), "Adil's Cashbook");
  assert.equal(sectionName(state, 'reports'), "Adil's Cashbook");
  assert.equal(sectionName(state, 'settings'), "Adil's Cashbook");
  assert.equal(sectionName(state, 'debts'), 'Udhaar Khata');
});

test('missing section names fall back to their defaults', () => {
  assert.equal(sectionName({ appName: '', debtsName: '', screen: 'dashboard' }), DEFAULT_CASHBOOK_NAME);
  assert.equal(sectionName({ appName: '', debtsName: '', screen: 'debts' }), DEFAULT_DEBTS_NAME);
});
