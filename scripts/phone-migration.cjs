#!/usr/bin/env node
'use strict';
const path = require('node:path');
const [action, first, second, third, confirm, ...extra] = process.argv.slice(2);
const valid = action === 'prepare' ? first && second && third && !confirm : ['apply', 'rollback'].includes(action) && first && second && third && confirm === '--confirm';
if (!valid || extra.length) {
  console.error('Prepare: node scripts/phone-migration.cjs prepare <phone.json> <keyring.key> <new-output-directory>');
  console.error('Apply or rollback: node scripts/phone-migration.cjs <apply|rollback> <prepared-directory> <phone.json> <keyring.key> --confirm');
  console.error('Stop all Gateway processes; retain private copies.'); process.exitCode = 2;
} else {
  try {
    if (action === 'prepare') require(path.resolve(__dirname, '../dist/platform/phoneMigration.js')).migratePhoneCopy(first, second, third);
    else { const m = require(path.resolve(__dirname, '../dist/platform/modelMigrationApply.js')); const recovery = (action === 'apply' ? m.applyPhoneMigration : m.rollbackPhoneMigration)(first, second, third); console.log(`Retained private recovery copies: ${recovery}`); }
    console.log(`Phone ${action} completed. Retain all private backup and recovery files.`);
  } catch (e) { console.error('Phone operation stopped; retain existing and recovery files.'); console.error(e && typeof e.message === 'string' ? e.message : 'Unknown error'); process.exitCode = 1; }
}
