import { describe, it, expect } from 'vitest';
import { compactList, firstSentence, slimPromptBody, slimPromptText, PLUGINS_NOTE } from '../src/gateway/slimPrompt';

// Shaped like Antigravity 2.38's real system prompt (sections and entry formats).
function skill(i: number): string {
  return (
    `- skill-${i} (C:\\Users\\me\\.gemini\\config\\skills\\skill-${i}\\SKILL.md): Does task number ${i} for the project. ` +
    'Use when the user asks for it, mentions it, or works on files that need it. '.repeat(4) +
    '\nUse when:\n  1. a long condition that goes on and on\n\nDo NOT use when:\n  1. another long condition\n'
  );
}

const PROMPT =
  '<identity>\nYou are Antigravity.\n</identity>\n' +
  '<subagents>\n## Invoking Subagents\n\nUse invoke_subagent.\n\nAvailable subagents:\n' +
  '- self: Subagent that inherits the parent agent\'s full configuration. Use this when you need a separate context. More text here.\n' +
  `- browser: Browser subagent that operates a built-in webview browser. ${'Very long routing advice. '.repeat(150)}\n` +
  '- architect: معمار ارشد سیستم و طراح پلن‌های فنی برای تیم\n\nThe following items were excluded due to context budget limits: browser\n\n</subagents>\n' +
  '<skills>\n\nIf a skill seems relevant, you MUST read its `SKILL.md`.\n\nAvailable skills:\n' +
  Array.from({ length: 40 }, (_, i) => skill(i)).join('') +
  '\n\n</skills>\n' +
  '<featured_plugins>\n' +
  'The Agent Marketplace groups its plugins into the shelves below.\n'.repeat(30) +
  '</featured_plugins>\n' +
  '<user_rules>\n' +
  'Never push to main. '.repeat(5) +
  '\n</user_rules>\n<user_information>\nActive Workspaces:\n- e:\\proj\n</user_information>';

describe('slim prompt', () => {
  it('cuts the first sentence on a word boundary', () => {
    expect(firstSentence('Does a thing for you. Then more.', 100)).toBe('Does a thing for you.');
    expect(firstSentence('one two three four five six seven', 15)).toBe('one two three…');
    expect(firstSentence('', 10)).toBe('');
  });

  it('keeps names and exact SKILL.md paths, shortens descriptions', () => {
    const r = slimPromptText(PROMPT);
    expect(r.blocks).toEqual(['skills', 'subagents', 'featured_plugins']);
    expect(r.text.length).toBeLessThan(PROMPT.length * 0.5);
    for (let i = 0; i < 40; i++) {
      expect(r.text).toContain(`- skill-${i} (C:\\Users\\me\\.gemini\\config\\skills\\skill-${i}\\SKILL.md): Does task number ${i} for the project.`);
    }
    expect(r.text).not.toContain('Do NOT use when');
    expect(r.text).toContain('If a skill seems relevant, you MUST read');
  });

  it('keeps every sub-agent and the note after the list', () => {
    const r = slimPromptText(PROMPT);
    expect(r.text).toContain('- self: Subagent that inherits');
    expect(r.text).toContain('- browser: Browser subagent that operates a built-in webview browser.');
    expect(r.text).toContain('- architect: معمار ارشد');
    expect(r.text).toContain('The following items were excluded due to context budget limits: browser');
    expect(r.text).toContain('Use invoke_subagent.');
  });

  it('replaces the marketplace ad block and never touches user rules or user information', () => {
    const r = slimPromptText(PROMPT);
    expect(r.text).toContain(`<featured_plugins>${PLUGINS_NOTE}</featured_plugins>`);
    expect(r.text).toContain('<user_rules>\n' + 'Never push to main. '.repeat(5));
    expect(r.text).toContain('Active Workspaces:\n- e:\\proj');
    expect(r.text.startsWith('<identity>\nYou are Antigravity.\n</identity>')).toBe(true);
  });

  it('gives the same result every time (prompt caches keep working)', () => {
    expect(slimPromptText(PROMPT).text).toBe(slimPromptText(slimPromptText(PROMPT).text).text);
  });

  it('leaves small prompts and non-Antigravity prompts alone', () => {
    const b = { systemInstruction: { parts: [{ text: 'You are a helpful bot.' }] } };
    expect(slimPromptBody(b)).toEqual({ body: b, stats: null });
    expect(slimPromptBody({})).toEqual({ body: {}, stats: null });
  });

  it('copies the body, never mutates it', () => {
    const b = { systemInstruction: { parts: [{ text: PROMPT }] }, contents: [{ role: 'user', parts: [{ text: 'hi' }] }] };
    const r = slimPromptBody(b);
    expect(r.stats).not.toBeNull();
    expect(r.stats!.savedTokens).toBeGreaterThan(1000);
    expect(b.systemInstruction.parts[0].text).toBe(PROMPT);
    expect((r.body as typeof b).contents).toBe(b.contents);
  });

  it('compactList keeps lines before the first entry', () => {
    const out = compactList('Header line\n- a: The first sentence is here. Second.\nmore\n- b: Only one\n', /^(- \w+:)\s?/, 50);
    expect(out).toBe('Header line\n- a: The first sentence is here.\n- b: Only one\n');
  });
});
