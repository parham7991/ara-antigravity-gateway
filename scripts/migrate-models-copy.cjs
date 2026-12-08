#!/usr/bin/env node
// Explicit offline command; never silently installs or replaces user data.
'use strict';
const path = require('path');
if (process.argv.length !== 5) {
  console.error('Usage: node scripts/migrate-models-copy.cjs <models.json> <matching-keyring.key> <new-output-directory>');
  console.error('Stop all Gateway instances first. Output contains private copies, possibly plaintext. Original files are never changed.');
  process.exitCode = 2;
} else {
  try {
    const migration = require(path.resolve(__dirname, '../dist/platform/modelMigration.js'));
    const r = migration.migrateModelCopy(process.argv[2], process.argv[3], process.argv[4]);
    console.log(`Prepared ${r.count} model(s) in a new private directory. Source files were not replaced.`);
    console.log('Review the manifest and both copies; no automatic installation or rollback was performed.');
  } catch (e) {
    console.error('Migration stopped. Source files were not intentionally modified; retain any output directory for review.');
    console.error(e && typeof e.message === 'string' ? e.message : 'Unknown error');
    process.exitCode = 1;
  }
}
