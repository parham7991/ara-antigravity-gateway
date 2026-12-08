import { expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
it('guards candidate version and includes documentation and checksum in the release workflow', () => {
  const workflow = readFileSync('.github/workflows/release.yml', 'utf8');
  expect(workflow).toContain('VERSION="${GITHUB_REF_NAME#v}"');
  expect(workflow).toContain('package.json\').version');
  expect(workflow).toContain('bin dist scripts docs evidence node_modules');
  expect(workflow).toContain('sha256sum "${NAME}-win.zip" > SHA256SUMS');
  expect(workflow).toContain('release/SHA256SUMS');
});
