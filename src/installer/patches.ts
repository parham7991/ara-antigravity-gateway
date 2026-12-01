import * as vm from 'vm';
import { FOREIGN_MARKERS, LS_MARK, MARK_BEGIN, MARK_END } from './constants';

export type PatchState = 'pristine' | 'ara' | 'foreign';

export function detectState(mainJs: string, lsJs?: string): PatchState {
  const all = mainJs + '\n' + (lsJs || '');
  if (all.includes(MARK_BEGIN) || all.includes(LS_MARK)) return 'ara';
  if (FOREIGN_MARKERS.some((m) => all.includes(m))) return 'foreign';
  return 'pristine';
}

/** Throws a SyntaxError if `code` is not valid JavaScript (CommonJS body). */
export function assertValidJs(code: string, label: string): void {
  try {
    // Wrap like Node's CJS loader so top-level `return` is legal.
    new vm.Script(`(function (exports, require, module, __filename, __dirname) {${code}\n})`, { filename: label });
  } catch (e) {
    throw new Error(`Patched ${label} is not valid JavaScript: ${(e as Error).message}`);
  }
}

/**
 * Point the language server at the gateway.
 *
 * Strategy 1 (Antigravity 2.3x+): the args array in startLanguageServer() ends
 * with '--enable_sidecars'. Right after it we rewrite --api_server_url and
 * --cloud_code_endpoint and add --inference_api_server_url. This leaves remote
 * (SSH/WSL) language servers that use baseLsArgs() elsewhere untouched.
 */
export function patchLanguageServer(src: string, url: string): string | null {
  if (src.includes(LS_MARK)) return src;
  const rx = /('--enable_sidecars',\s*\];)/;
  if (!rx.test(src)) return null;
  const inject =
    `\n        ${LS_MARK} { const __ara = ${JSON.stringify(url)}; ` +
    `for (let i = 0; i < args.length - 1; i++) { if (args[i] === '--api_server_url' || args[i] === '--cloud_code_endpoint') args[i + 1] = __ara; } ` +
    `if (!args.includes('--inference_api_server_url')) args.push('--inference_api_server_url', __ara); }`;
  return src.replace(rx, (m) => m + inject);
}

/**
 * Strategy 2 (fallback): rewrite the default endpoint constants in
 * dist/lsDefaults.js. Used when the args anchor is not found.
 */
export function patchLsDefaults(src: string, url: string): string | null {
  if (src.includes(LS_MARK)) return src;
  let hits = 0;
  const out = src
    .replace(/(LS_API_SERVER_URL\s*=\s*)'https:\/\/[^']+'/, (_m, p1) => {
      hits++;
      return `${p1}${JSON.stringify(url)}`;
    })
    .replace(/(LS_CLOUD_CODE_ENDPOINT\s*=\s*)'https:\/\/[^']+'/, (_m, p1) => {
      hits++;
      return `${p1}${JSON.stringify(url)}`;
    });
  if (hits === 0) return null;
  return `${LS_MARK}\n${out}`;
}

export interface LauncherConfig {
  nodePath: string;
  entry: string;
  port: number;
  version: string;
}

export function buildLauncher(cfg: LauncherConfig): string {
  const json = JSON.stringify({ node: cfg.nodePath, entry: cfg.entry, port: cfg.port });
  return `${MARK_BEGIN} v${cfg.version} */
;(function () {
    try {
        if (process.env.ARA_GATEWAY_DISABLED === '1') return;
        var cp = require('child_process'), fs = require('fs'), path = require('path');
        var cfg = ${json};
        if (!fs.existsSync(cfg.entry)) { console.error('[ARA] gateway not found: ' + cfg.entry + ' - run install.bat again'); return; }
        var nodeExe = fs.existsSync(cfg.node) ? cfg.node : 'node';
        var env = Object.assign({}, process.env, {
            ARA_PORT: String(cfg.port),
            ARA_PARENT_PID: String(process.pid),
            ARA_WATCH_PROCESS: path.basename(process.execPath)
        });
        delete env.NODE_OPTIONS;
        delete env.ELECTRON_RUN_AS_NODE;
        var child = cp.spawn(nodeExe, [cfg.entry], { env: env, stdio: 'ignore', windowsHide: true, detached: true });
        child.on('error', function (e) { console.error('[ARA] gateway failed to start: ' + (e && e.message)); });
        child.unref();
        console.log('[ARA] gateway starting on http://127.0.0.1:' + cfg.port + ' (pid ' + child.pid + ')');
    } catch (e) { console.error('[ARA] gateway launcher error', e); }
})();
${MARK_END}
`;
}

/** Insert (or replace) the launcher block right after the "use strict" prologue. */
export function patchMain(src: string, launcher: string): string {
  let base = src;
  const b = base.indexOf(MARK_BEGIN);
  if (b >= 0) {
    const e = base.indexOf(MARK_END, b);
    if (e >= 0) base = base.slice(0, b) + base.slice(e + MARK_END.length).replace(/^\r?\n/, '');
  }
  const prologue = /^(\s*(['"])use strict\2;?)/;
  const m = base.match(prologue);
  if (m) {
    const pos = m[1].length;
    return base.slice(0, pos) + '\n' + launcher + base.slice(pos).replace(/^\r?\n/, '\n');
  }
  return launcher + base;
}
