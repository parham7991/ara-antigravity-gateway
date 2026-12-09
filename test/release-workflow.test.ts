import { expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
it('guards candidate version and includes documentation and checksum in the release workflow', () => {
  const workflow = readFileSync('.github/workflows/release.yml', 'utf8');
  expect(workflow).toContain('VERSION="${GITHUB_REF_NAME#v}"');
  expect(workflow).toContain('package.json\').version');
  expect(workflow).toContain('bin dist scripts docs evidence src test site .github node_modules');
  expect(workflow).toContain('python3 scripts/check-release-docs.py');
  expect(workflow).toContain('python3 scripts/package-release.py');
  expect(workflow).toContain('python3 -m zipfile -t');
  expect(workflow).toContain('sha256sum "${NAME}-win.zip" "${NAME}-cli-experimental.tgz" > SHA256SUMS');
  expect(workflow).toContain('release/SHA256SUMS');
});
it('creates only a DRAFT release with reviewed notes and the experimental CLI tarball', () => {
  const workflow = readFileSync('.github/workflows/release.yml', 'utf8');
  expect(workflow).toContain('draft: true');
  expect(workflow).not.toContain('generate_release_notes');
  expect(workflow).toContain('body_path: docs/release-notes/${{ github.ref_name }}.md');
  expect(workflow).toContain('test -s "$NOTES"');
  expect(workflow).toContain('release/*.tgz');
  expect(workflow).toContain('TARBALL="$(ls "$PWD"/release/');
  expect(workflow).toContain('portable-cli-smoke.cjs');
});
it('publishes only a verified draft, without rebuilding', () => {
  const pub = readFileSync('.github/workflows/publish-release.yml', 'utf8');
  expect(pub).toContain("tags: ['publish-v*']");
  expect(pub).toContain('select(.draft and .tag_name == $t)');
  expect(pub).toContain('sha256sum -c SHA256SUMS');
  expect(pub).toContain('check-release-docs.py');
  expect(pub).toContain('portable-cli-smoke.cjs');
  expect(pub).toContain('-F draft=false');
  expect(pub).not.toContain('npm run build');
});
