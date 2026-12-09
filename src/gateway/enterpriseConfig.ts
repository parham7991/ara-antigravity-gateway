/**
 * Generates Antigravity Enterprise Gateway client configuration that points
 * at this local ARA gateway:
 *
 *   admin_settings.json  gateway url / wire protocol / model list (NO key)
 *   gateway.env          AGY_LLM_GATEWAY_* variables incl. the unified key (0600)
 *   IMPORT-MODELS.md     short install / import instructions
 *
 * Field names follow Google's published Enterprise Gateway documentation
 * (gateway.enabled/url/apiKey/wireProtocol/customHeaders, models.defaultModelId,
 * models.list[].modelId). Settings merge field by field, so the key is kept
 * out of the world-readable admin file and supplied by gateway.env instead.
 * The key is never written to admin_settings.json.
 */
import * as fs from 'fs';
import * as path from 'path';
import { dataFile } from '../platform/paths';
import { rejectDuplicateKeys } from '../platform/jsonSafety';
import { getUnifiedKey } from './unifiedGateway';

export interface EnterpriseConfigOptions {
  outDir: string;
  port: number;
  models?: string[];
  /** Override for tests. */
  unifiedKey?: string;
}

const MODEL_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;

/** Model ids as Antigravity requests them: /v1beta/models/<id>. */
export function configuredModelIds(file = dataFile('custom_models.json')): string[] {
  let text: string;
  try { text = fs.readFileSync(file, 'utf8'); }
  catch (e) { if ((e as NodeJS.ErrnoException).code === 'ENOENT') return []; throw e; }
  let parsed: unknown;
  try { rejectDuplicateKeys(text); parsed = JSON.parse(text); }
  catch { throw new Error('custom_models.json is invalid; fix it before generating enterprise config.'); }
  const list = (parsed as { models?: unknown })?.models;
  if (!Array.isArray(list)) return [];
  const ids: string[] = [];
  for (const m of list) {
    if (!m || typeof m !== 'object') continue;
    const rec = m as { name?: unknown; disabled?: unknown };
    if (rec.disabled === true || typeof rec.name !== 'string') continue;
    const id = rec.name.replace(/^models\//, '');
    if (MODEL_ID.test(id) && !ids.includes(id)) ids.push(id);
  }
  return ids;
}

function envQuote(v: string): string {
  if (/[\r\n"\\$`]/.test(v)) throw new Error('Value cannot be written safely to gateway.env.');
  return `"${v}"`;
}

export function buildEnterpriseConfig(port: number, models: string[], key: string): {
  adminSettings: Record<string, unknown>; gatewayEnv: string; gatewayCmd: string;
} {
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid port.');
  for (const m of models) if (!MODEL_ID.test(m)) throw new Error(`Invalid model id: ${m}`);
  if (!models.length) throw new Error('No models to list. Add a model in the dashboard or pass --models.');
  const url = `http://127.0.0.1:${port}`;
  const adminSettings = {
    gateway: {
      enabled: true,
      url,
      wireProtocol: 'genai',
      customHeaders: { 'X-ARA-Client': 'antigravity-enterprise-gateway' },
    },
    models: { defaultModelId: models[0], list: models.map((modelId) => ({ modelId })) },
  };
  const lines = [
    '# ARA Gateway -> Antigravity Enterprise Gateway (local loopback).',
    '# Contains your local unified key. Keep private; do not commit or share.',
    `export AGY_LLM_GATEWAY_URL=${envQuote(url)}`,
    `export AGY_LLM_GATEWAY_API_KEY=${envQuote(key)}`,
    'export AGY_LLM_GATEWAY_WIRE_PROTOCOL="genai"',
    `export AGY_LLM_GATEWAY_MODELS=${envQuote(models.join(','))}`,
    '',
  ];
  const cmd = [
    'REM ARA Gateway -> Antigravity Enterprise Gateway (local loopback).',
    'REM Contains your local unified key. Keep private; do not commit or share.',
    `set "AGY_LLM_GATEWAY_URL=${url}"`,
    `set "AGY_LLM_GATEWAY_API_KEY=${key}"`,
    'set "AGY_LLM_GATEWAY_WIRE_PROTOCOL=genai"',
    `set "AGY_LLM_GATEWAY_MODELS=${models.join(',')}"`,
    '',
  ];
  return { adminSettings, gatewayEnv: lines.join('\n'), gatewayCmd: cmd.join('\r\n') };
}

const GUIDE = (port: number) => `# Import ARA models into Antigravity (Enterprise Gateway mode)

Experimental. Verified only with the Antigravity CLI (agy 1.5.27, Linux x64) against a
local fixture provider; the Antigravity app/IDE path, Windows and macOS are not yet verified.

1. Start ARA:  \`ara start --enterprise-gateway --port ${port}\`
   (rejects Gemini routes without the unified key; never falls back to Google).
2. Choose ONE way to point Antigravity at it:
   - Per shell / CI:  \`source gateway.env\`  (Windows cmd: \`call gateway.cmd\`), then run \`agy\`.
   - Whole machine (admin): install admin_settings.json read-only for users
     - Linux:   sudo install -d -m 755 /etc/antigravity && sudo install -m 644 admin_settings.json /etc/antigravity/
     - macOS:   /Library/Application Support/Antigravity/admin_settings.json
     - Windows: %ProgramData%\\Antigravity\\admin_settings.json
     and still provide the key via AGY_LLM_GATEWAY_API_KEY (gateway.env) because the
     admin file intentionally contains no key.
3. Check: \`agy -p "hello"\` should answer through your configured model; the gateway log
   shows the request. 401 = wrong key; 404 = model id not configured in ARA.

admin_settings.json has the highest precedence and users cannot override it.
Remove it (or unset the variables) to return to normal Antigravity sign-in.
Gateway mode is a Gemini Enterprise feature; check your organisation's licence and terms.
`;

export function writeEnterpriseConfig(opts: EnterpriseConfigOptions): { files: string[]; models: string[] } {
  const models = opts.models && opts.models.length ? opts.models : configuredModelIds();
  const key = opts.unifiedKey ?? getUnifiedKey();
  const built = buildEnterpriseConfig(opts.port, models, key);
  fs.mkdirSync(opts.outDir, { recursive: true });
  const write = (name: string, content: string, mode: number): string => {
    const file = path.join(opts.outDir, name);
    // Never follow or replace an existing link; overwrite only regular files.
    try { if (!fs.lstatSync(file).isFile()) throw new Error(`${name} exists and is not a regular file.`); }
    catch (e) { if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e; }
    fs.writeFileSync(file, content, { mode });
    try { fs.chmodSync(file, mode); } catch { /* Windows ACLs apply */ }
    return name;
  };
  const files = [
    write('admin_settings.json', JSON.stringify(built.adminSettings, null, 2) + '\n', 0o644),
    write('gateway.env', built.gatewayEnv, 0o600),
    write('gateway.cmd', built.gatewayCmd, 0o600),
    write('IMPORT-MODELS.md', GUIDE(opts.port), 0o644),
  ];
  return { files, models };
}
