import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import {
  assertValidJs,
  buildLauncher,
  detectState,
  patchLanguageServer,
  patchLsDefaults,
  patchMain,
} from '../src/installer/patches';
import { inspectBinary, patchBinary, replacementUrl, unpatchBinary } from '../src/installer/binaryPatch';
import { LS_ORIGINAL_URL, MARK_BEGIN } from '../src/installer/constants';

const fixture = (n: string) => fs.readFileSync(path.join(__dirname, 'fixtures', n), 'utf-8');
const URL_ = 'http://localhost:50999';

/** Load a patched fixture as a real module with a stubbed ./lsDefaults. */
function loadWithDefaults(lsSrc: string, defaultsSrc: string) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ara-fx-'));
  fs.writeFileSync(path.join(dir, 'languageServer.js'), lsSrc);
  fs.writeFileSync(path.join(dir, 'lsDefaults.js'), defaultsSrc);
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require(path.join(dir, 'languageServer.js'));
}

describe('language server patch', () => {
  it('rewrites endpoints and adds the inference flag', async () => {
    const patched = patchLanguageServer(fixture('languageServer.sample.js'), URL_)!;
    expect(patched).not.toBeNull();
    assertValidJs(patched, 'languageServer.js');
    const mod = loadWithDefaults(patched, fixture('lsDefaults.sample.js'));
    const args: string[] = await mod.startLanguageServer(0, 'x');
    expect(args[args.indexOf('--api_server_url') + 1]).toBe(URL_);
    expect(args[args.indexOf('--cloud_code_endpoint') + 1]).toBe(URL_);
    expect(args[args.indexOf('--inference_api_server_url') + 1]).toBe(URL_);
    expect(args).toContain('--enable_sidecars');
  });

  it('is idempotent', () => {
    const once = patchLanguageServer(fixture('languageServer.sample.js'), URL_)!;
    expect(patchLanguageServer(once, URL_)).toBe(once);
  });

  it('returns null when the anchor is missing', () => {
    expect(patchLanguageServer('"use strict"; const args = [];', URL_)).toBeNull();
  });

  it('falls back to lsDefaults constants', () => {
    const patched = patchLsDefaults(fixture('lsDefaults.sample.js'), URL_)!;
    assertValidJs(patched, 'lsDefaults.js');
    expect(patched).toContain(`LS_API_SERVER_URL = "${URL_}"`);
    expect(patched).toContain(`LS_CLOUD_CODE_ENDPOINT = "${URL_}"`);
  });
});

describe('main.js launcher', () => {
  const launcher = buildLauncher({ nodePath: 'C:\\Program Files\\nodejs\\node.exe', entry: 'C:\\Users\\a b\\gw.js', port: 50999, version: '3.0.0' });

  it('inserts after "use strict" and stays valid', () => {
    const out = patchMain('"use strict";\nvar a = 1;\n', launcher);
    expect(out.startsWith('"use strict";\n' + MARK_BEGIN)).toBe(true);
    assertValidJs(out, 'main.js');
    expect(out).toContain('C:\\\\Users\\\\a b\\\\gw.js');
  });

  it('replaces an existing block instead of stacking', () => {
    const once = patchMain('"use strict";\nvar a = 1;\n', launcher);
    const twice = patchMain(once, launcher.replace('v3.0.0', 'v3.0.1'));
    expect(twice.split(MARK_BEGIN).length).toBe(2);
    expect(twice).toContain('v3.0.1');
    assertValidJs(twice, 'main.js');
  });

  it('detects state', () => {
    expect(detectState('"use strict";')).toBe('pristine');
    expect(detectState(patchMain('"use strict";', launcher))).toBe('ara');
    expect(detectState('/* JEV-HYBRID-BEGIN */')).toBe('foreign');
  });

  it('rejects broken JavaScript', () => {
    expect(() => assertValidJs('function (', 'x.js')).toThrow(/not valid JavaScript/);
  });
});

describe('binary patch', () => {
  const bin = Buffer.concat([Buffer.alloc(1000, 1), Buffer.from(LS_ORIGINAL_URL, 'latin1'), Buffer.alloc(500, 2)]);

  it('keeps the URL length', () => {
    for (const p of [80, 8080, 50999]) expect(replacementUrl(p).length).toBe(LS_ORIGINAL_URL.length);
  });

  it('patches, re-ports and restores', () => {
    const a = patchBinary(bin, 50999);
    expect(a.changed).toBe(true);
    expect(a.buf.length).toBe(bin.length);
    expect(inspectBinary(a.buf)).toMatchObject({ kind: 'patched', port: 50999, offset: 1000 });
    expect(patchBinary(a.buf, 50999).changed).toBe(false);
    const b = patchBinary(a.buf, 8080);
    expect(inspectBinary(b.buf)).toMatchObject({ kind: 'patched', port: 8080 });
    const c = unpatchBinary(b.buf);
    expect(c.buf.equals(bin)).toBe(true);
  });

  it('reports unknown binaries', () => {
    expect(inspectBinary(Buffer.alloc(100)).kind).toBe('unknown');
  });
});
