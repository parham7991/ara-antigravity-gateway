#!/usr/bin/env node
/**
 * ARA Gateway bootstrap (no dependencies).
 *
 *   node scripts/bootstrap.js <ara command> [options]
 *
 * 1. If dist/ or node_modules/ are missing, picks the fastest reachable npm
 *    registry (official + mirrors), installs dependencies and builds.
 * 2. Runs bin/ara.js with the given arguments.
 *
 * Set ARA_NPM_REGISTRY to force a registry.
 */
'use strict';
const cp = require('child_process');
const fs = require('fs');
const https = require('https');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const isWin = process.platform === 'win32';
const NPM = isWin ? 'npm.cmd' : 'npm';

const REGISTRIES = [
  ['npmjs', 'https://registry.npmjs.org/'],
  ['liara (IR)', 'https://package-mirror.liara.ir/repository/npm/'],
  ['kargadan (IR)', 'https://mirror.kargadan.ir/repository/npm-group/'],
  ['chabokan (IR)', 'https://mirror2.chabokan.net/npm/'],
  ['runflare (IR)', 'https://mirror-npm.runflare.com/'],
  ['npmmirror', 'https://registry.npmmirror.com/'],
];

const c = (n) => (s) => (process.stdout.isTTY ? `\x1b[${n}m${s}\x1b[0m` : s);
const dim = c(2), green = c(32), yellow = c(33), red = c(31), teal = c(96);

function newestMtime(dir) {
  let max = 0;
  if (!fs.existsSync(dir)) return max;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    max = Math.max(max, e.isDirectory() ? newestMtime(p) : fs.statSync(p).mtimeMs);
  }
  return max;
}

function needsSetup() {
  const cli = path.join(ROOT, 'dist', 'cli.js');
  let built = fs.existsSync(cli) && fs.existsSync(path.join(ROOT, 'dist', 'gateway', 'launcher.js'));
  // Source updated (git pull) and TypeScript available -> rebuild.
  if (built && fs.existsSync(path.join(ROOT, 'node_modules', 'typescript')) && newestMtime(path.join(ROOT, 'src')) > fs.statSync(cli).mtimeMs) {
    built = false;
  }
  const deps = fs.existsSync(path.join(ROOT, 'node_modules', '@electron', 'asar', 'package.json'));
  return { built, deps };
}

/** Time a small metadata request; resolves ms or null. */
function probe(url, timeoutMs = 6000) {
  return new Promise((resolve) => {
    const t0 = Date.now();
    const req = https.get(url + '@electron%2fasar', { timeout: timeoutMs, headers: { Accept: 'application/vnd.npm.install-v1+json' } }, (res) => {
      res.resume();
      res.on('end', () => resolve(res.statusCode === 200 ? Date.now() - t0 : null));
    });
    req.on('timeout', () => {
      req.destroy();
      resolve(null);
    });
    req.on('error', () => resolve(null));
  });
}

async function rankRegistries() {
  if (process.env.ARA_NPM_REGISTRY) return [['custom', process.env.ARA_NPM_REGISTRY]];
  console.log(dim('  Testing npm registries...'));
  const results = await Promise.all(REGISTRIES.map(async ([name, url]) => [name, url, await probe(url)]));
  for (const [name, , ms] of results) console.log(dim(`    ${name.padEnd(14)} ${ms === null ? 'unreachable' : ms + ' ms'}`));
  const ok = results.filter((r) => r[2] !== null).sort((a, b) => a[2] - b[2]);
  return ok.length ? ok.map(([n, u]) => [n, u]) : REGISTRIES; // try all if probing failed
}

function run(cmd, args, extraEnv) {
  const r = cp.spawnSync(cmd, args, { cwd: ROOT, stdio: 'inherit', shell: isWin, env: { ...process.env, ...extraEnv } });
  return r.status === 0;
}

async function setup() {
  const { built, deps } = needsSetup();
  if (built && deps) return true;

  if (!deps) {
    console.log(teal('\n  First run: installing dependencies'));
    const list = await rankRegistries();
    let installed = false;
    for (const [name, url] of list) {
      console.log(`  ${dim('→')} npm install via ${name}`);
      const okInstall = run(NPM, [
        'install', '--no-audit', '--no-fund', '--loglevel=error',
        `--registry=${url}`, '--fetch-timeout=120000', '--fetch-retries=4', '--fetch-retry-maxtimeout=60000',
      ]);
      if (okInstall) {
        installed = true;
        break;
      }
      console.log(yellow(`  ! ${name} failed, trying the next registry`));
    }
    if (!installed) {
      console.log(red('\n  ✗ Could not download dependencies from any registry.'));
      console.log('    - Check your internet / VPN, or set ARA_NPM_REGISTRY to a registry that works.');
      console.log('    - Or download the ready-made release zip (no npm needed) from the GitHub Releases page.');
      return false;
    }
  }
  console.log(teal('  Building'));
  if (!run(NPM, ['run', 'build', '--silent'])) {
    console.log(red('  ✗ Build failed.'));
    return false;
  }
  console.log(green('  ✓ Ready\n'));
  return true;
}

(async () => {
  // Match the documented package minimum; prerelease or malformed versions are
  // not assumed supported. Check before registry access or starting the CLI.
  const version = /^(\d+)\.(\d+)\.(\d+)$/.exec(process.versions.node);
  const valid = version && version.slice(1).every((part) => Number.isSafeInteger(Number(part)));
  const supported = valid && (Number(version[1]) > 18 || (Number(version[1]) === 18 && Number(version[2]) >= 17));
  if (!supported) {
    console.log(red(`Node.js ${process.versions.node} is unsupported or unrecognized. Install stable Node.js 18.17 or newer from https://nodejs.org`));
    process.exit(1);
  }
  if (!(await setup())) process.exit(1);
  const r = cp.spawnSync(process.execPath, [path.join(ROOT, 'bin', 'ara.js'), ...process.argv.slice(2)], { stdio: 'inherit' });
  process.exit(r.status === null ? 1 : r.status);
})();
