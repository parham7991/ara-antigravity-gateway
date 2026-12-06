import { describe, it, expect } from 'vitest';
import { pickTaskRoute, findModelByName, pinnedModel, latestUserWords, hasImage } from '../src/gateway/taskRouter';
import { ROUTE_DEFAULTS, type TaskRoutes } from '../src/gateway/guardSettings';

const routes: TaskRoutes = { ...ROUTE_DEFAULTS, background: 'cheap', think: 'smart', longContext: 'big', subagent: 'worker', image: 'eyes' };
const tools = [{ functionDeclarations: [{ name: 'run_command' }] }];
const msg = (text: string, extra: Record<string, unknown> = {}) => ({
  contents: [{ role: 'user', parts: [{ text: `<USER_REQUEST>${text}</USER_REQUEST>` }] }],
  tools,
  ...extra,
});
const pick = (body: unknown, tokens = 1000, isSubagent = false, r = routes) => pickTaskRoute({ body, routes: r, tokens, isSubagent });

describe('task routes', () => {
  it('reads the newest real user message, not tool results', () => {
    const b = {
      contents: [
        { role: 'user', parts: [{ text: '<USER_REQUEST>first</USER_REQUEST>' }] },
        { role: 'model', parts: [{ functionCall: { name: 'x' } }] },
        { role: 'user', parts: [{ functionResponse: { name: 'x', response: {} } }] },
      ],
    };
    expect(latestUserWords(b)).toBe('first');
  });

  it('@ara:model pins this turn, quoted names too', () => {
    expect(pinnedModel(msg('fix it @ara:deepseek-v4'))).toBe('deepseek-v4');
    expect(pinnedModel(msg('@ara:"Kimi K2 (Free)" please'))).toBe('Kimi K2 (Free)');
    expect(pinnedModel(msg('mail me at a@ara:x'))).toBe('');
    expect(pick(msg('ultrathink @ara:x'))).toEqual({ kind: 'pinned', target: 'x' });
  });

  it('an agent file can name its model', () => {
    const b = { ...msg('go'), systemInstruction: { parts: [{ text: '<System Prompt>\nReviewer.\n<ARA-MODEL>claude-opus</ARA-MODEL>\n</System Prompt>' }] } };
    expect(pick(b)).toEqual({ kind: 'agentTag', target: 'claude-opus' });
  });

  it('image, long context, sub-agent, think, background - in that order', () => {
    const img = msg('what is this', {});
    img.contents[0].parts.push({ inlineData: { mimeType: 'image/png', data: 'x' } } as never);
    expect(hasImage(img)).toBe(true);
    expect(pick(img, 90_000)?.kind).toBe('image');
    expect(pick(msg('go on'), 90_000, true)?.kind).toBe('longContext');
    expect(pick(msg('go on'), 1000, true)?.kind).toBe('subagent');
    expect(pick(msg('think hard about the schema'))?.kind).toBe('think');
    expect(pick(msg('عمیق فکر کن و طراحی کن'))?.kind).toBe('think');
    expect(pick({ contents: [{ role: 'user', parts: [{ text: 'Generate a short title for this chat' }] }] })?.kind).toBe('background');
    expect(pick(msg('fix the bug'))).toBeNull();
  });

  it('empty routes keep the picked model', () => {
    expect(pick(msg('think hard'), 999_999, true, { ...ROUTE_DEFAULTS })).toBeNull();
  });

  it('a request with tools is never "background"', () => {
    expect(pick({ ...msg('generate a title'), tools })).toBeNull();
  });

  it('finds models by display name, id, upstream name or slug', () => {
    const models = [
      { name: 'models/a', displayName: 'DeepSeek V4 Flash', externalModelName: 'deepseek-ai/deepseek-v4-flash' },
      { name: 'models/b', displayName: 'Kimi K2 (Free)', externalModelName: 'moonshotai/kimi-k2:free', _slug: 'custom-openai-kimi' },
    ];
    expect(findModelByName(models, 'deepseek v4 flash')?.name).toBe('models/a');
    expect(findModelByName(models, 'deepseek-v4-flash')?.name).toBe('models/a');
    expect(findModelByName(models, 'custom-openai-kimi')?.name).toBe('models/b');
    expect(findModelByName(models, 'kimi')?.name).toBe('models/b');
    expect(findModelByName(models, 'kimi-k2-free')?.name).toBe('models/b'); // "(Free)" written without brackets
    expect(findModelByName(models, 'Kimi_K2_Free')?.name).toBe('models/b');
    expect(findModelByName(models, 'k')).toBeNull(); // ambiguous
    expect(findModelByName(models, '')).toBeNull();
  });
});
