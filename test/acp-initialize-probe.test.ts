import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
const { probe } = require('../scripts/acp-initialize-probe.cjs') as { probe: (cmd: string, args: string[], timeout?: number) => Promise<{ protocolVersion: number }> };
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ara-acp-fixture-'));
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));
function agent(name: string, response: string) {
  const file = path.join(dir, name + '.cjs');
  fs.writeFileSync(file, `process.stdin.once('data',b=>{const r=JSON.parse(String(b));if(r.method!=='initialize'||r.params.protocolVersion!==1)process.exit(4);${response}});`);
  return file;
}
describe('no-patch ACP initialize experiment', () => {
  it('negotiates with a synthetic local process without sending a prompt', async () => {
    const script = agent('good', `process.stdout.write(JSON.stringify({jsonrpc:'2.0',id:r.id,result:{protocolVersion:1,agentCapabilities:{}}})+'\\n');`);
    expect(await probe(process.execPath, [script])).toEqual({ protocolVersion: 1 });
  });
  it('rejects an unsupported protocol version', async () => {
    const script = agent('wrong', `process.stdout.write(JSON.stringify({jsonrpc:'2.0',id:r.id,result:{protocolVersion:99}})+'\\n');`);
    await expect(probe(process.execPath, [script])).rejects.toThrow('version');
  });
  it('does not expose arbitrary agent output on a malformed response', async () => {
    const script = agent('bad', `process.stdout.write('synthetic-secret-is-not-json\\n');`);
    try { await probe(process.execPath, [script]); throw new Error('expected failure'); }
    catch (e) { expect(String(e)).toContain('invalid'); expect(String(e)).not.toContain('synthetic-secret'); }
  });
  it('times out on a silent fixture', async () => {
    const script = agent('silent', `setTimeout(()=>{},5000);`);
    await expect(probe(process.execPath, [script], 250)).rejects.toThrow('timed out');
  });
});
