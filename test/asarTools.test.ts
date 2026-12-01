import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import * as asar from '@electron/asar';
import { extractAll, listEntries, packLike, readText, hasFile } from '../src/installer/asarTools';

let tmp: string;

function write(rel: string, content: string): void {
  const p = path.join(tmp, 'src', rel);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, content);
}

beforeAll(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ara-asar-'));
  write('package.json', '{"name":"app","version":"9.9.9"}');
  write('dist/main.js', '"use strict";\nconsole.log("main");\n');
  write('dist/vendor/tool/run.bin', 'BINARY');
  write('node_modules/native/build/addon.node', 'NATIVE');
  write('node_modules/plain/index.js', 'module.exports = 1;');
  await asar.createPackageWithOptions(path.join(tmp, 'src'), path.join(tmp, 'orig.asar'), {
    unpack: '*.{node,bin}',
  });
});

afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

describe('asarTools', () => {
  it('reads files and the unpacked layout', () => {
    const archive = path.join(tmp, 'orig.asar');
    expect(readText(archive, 'dist/main.js')).toContain('main');
    expect(hasFile(archive, 'dist/missing.js')).toBe(false);
    const entries = listEntries(archive);
    const byRel = new Map(entries.map((e) => [e.rel, e]));
    expect(byRel.get('dist/vendor/tool/run.bin')?.unpacked).toBe(true);
    expect(byRel.get('node_modules/native/build/addon.node')?.unpacked).toBe(true);
    expect(byRel.get('node_modules/plain/index.js')?.unpacked).toBe(false);
  });

  it('round-trips with the same packed/unpacked placement and new content', async () => {
    const archive = path.join(tmp, 'orig.asar');
    const work = path.join(tmp, 'work');
    extractAll(archive, work);
    fs.writeFileSync(path.join(work, 'dist', 'main.js'), '"use strict";\n/* patched */\n');
    const out = path.join(tmp, 'out', 'app.asar');
    fs.mkdirSync(path.dirname(out), { recursive: true });
    await packLike(work, out, listEntries(archive));

    expect(readText(out, 'dist/main.js')).toContain('patched');
    const a = listEntries(archive).map((e) => `${e.rel}:${e.type}:${e.unpacked}`).sort();
    const b = listEntries(out).map((e) => `${e.rel}:${e.type}:${e.unpacked}`).sort();
    expect(b).toEqual(a);
    expect(fs.readFileSync(path.join(out + '.unpacked', 'dist', 'vendor', 'tool', 'run.bin'), 'utf-8')).toBe('BINARY');
    expect(fs.readFileSync(path.join(out + '.unpacked', 'node_modules', 'native', 'build', 'addon.node'), 'utf-8')).toBe('NATIVE');
    expect(readText(out, 'node_modules/plain/index.js')).toBe('module.exports = 1;');
    expect(hasFile(out, 'node_modules/native/build/addon.node')).toBe(true);
  });
});
