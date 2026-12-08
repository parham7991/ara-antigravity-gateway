#!/usr/bin/env node
'use strict';
const path = require('node:path');
const [action, prepared, models, keyring, confirm, ...extra] = process.argv.slice(2);
if (!['apply', 'rollback'].includes(action) || !prepared || !models || !keyring || confirm !== '--confirm' || extra.length) {
  console.error('Usage: node scripts/apply-model-migration.cjs <apply|rollback> <prepared-directory> <models.json> <keyring.key> --confirm');
  console.error('Stop all Gateway instances. This explicitly replaces the model file, creates sensitive recovery copies, and does not modify the keyring.');
  process.exitCode = 2;
} else {
  try {
    const migration = require(path.resolve(__dirname, '../dist/platform/modelMigrationApply.js'));
    const recovery = (action === 'apply' ? migration.applyModelMigration : migration.rollbackModelMigration)(prepared, models, keyring);
    console.log(`Model ${action} completed. Retained private recovery copies: ${recovery}`);
    console.log('Keyring was not intentionally changed. Review the recovery guide before deleting copies.');
  } catch (e) {
    console.error(`Model ${action} stopped. Retain all source, preparation and recovery files for review.`);
    console.error(e && typeof e.message === 'string' ? e.message : 'Unknown error');
    process.exitCode = 1;
  }
}
