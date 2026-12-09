import { expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

it('checks relative links and writes a ZIP with UTF-8 Persian names', () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'ara-package-test-'));
  const root = path.join(temp, 'package'); fs.mkdirSync(path.join(root, 'docs'), { recursive: true });
  const python = process.platform === 'win32' ? 'python' : 'python3';
  const checker = path.resolve('scripts/check-release-docs.py');
  const zipper = path.resolve('scripts/package-release.py');
  const zip = path.join(temp, 'candidate.zip');
  const call = (file: string, ...args: string[]) => spawnSync(python, [file, ...args], { encoding: 'utf8' });
  try {
    for (const file of ['README.fa.md', 'CHANGELOG.md', 'CONTRIBUTING.md', 'CONTRIBUTING.fa.md', 'ROADMAP.md']) fs.writeFileSync(path.join(root, file), '# Fixture\n');
    fs.writeFileSync(path.join(root, 'README.md'), '[Guide](docs/راهنما.md)\n');
    expect(call(checker, root).status).not.toBe(0);
    fs.writeFileSync(path.join(root, 'docs', 'راهنما.md'), '[Back](../README.md)\n');
    const check = call(checker, root); expect(check.status, check.stderr).toBe(0);
    const result = call(zipper, root, zip); expect(result.status, result.stderr).toBe(0);
    const verify = spawnSync(python, ['-c', 'import zipfile,sys; z=zipfile.ZipFile(sys.argv[1]); x=next(i for i in z.infolist() if "راهنما.md" in i.filename); assert x.flag_bits & 0x800; assert z.testzip() is None', zip], { encoding: 'utf8' });
    expect(verify.status, verify.stderr).toBe(0);
    const before = fs.readFileSync(zip);
    expect(call(zipper, root, zip).status).not.toBe(0);
    expect(fs.readFileSync(zip)).toEqual(before);
    const modeZip = path.join(temp, 'mode-check.zip');
    const modeCheck = [
      'import importlib.util, sys, zipfile',
      'spec = importlib.util.spec_from_file_location("pkg", sys.argv[1])',
      'mod = importlib.util.module_from_spec(spec); spec.loader.exec_module(mod)',
      'original = zipfile.ZipFile.testzip',
      'def checked(self):',
      ' assert self.mode == "r", "integrity verification must reopen closed archive"',
      ' return original(self)',
      'zipfile.ZipFile.testzip = checked',
      'mod.main(mod.Path(sys.argv[2]), mod.Path(sys.argv[3]))',
    ].join('\n');
    const modeResult = spawnSync(python, ['-B', '-c', modeCheck, zipper, root, modeZip], { encoding: 'utf8' });
    expect(modeResult.status, modeResult.stderr).toBe(0);
  } finally { fs.rmSync(temp, { recursive: true, force: true }); }
});
