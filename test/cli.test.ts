import { describe, expect, it } from 'vitest';
import { parseArgs } from '../src/cli';
import { parseJsonc } from '../src/installer/ide';

describe('cli arguments', () => {
  it('parses command and flags', () => {
    const a = parseArgs(['install', '--port', '51000', '--auto-repair', '--target=ide']);
    expect(a.cmd).toBe('install');
    expect(a.flags).toEqual({ port: '51000', 'auto-repair': true, target: 'ide' });
  });

  it('defaults to help', () => {
    expect(parseArgs([]).cmd).toBe('help');
    expect(parseArgs(['-h']).cmd).toBe('help');
  });

  it('reads -n for logs', () => {
    expect(parseArgs(['logs', '-n', '20']).flags.n).toBe('20');
  });
});

describe('settings.json parsing', () => {
  it('accepts comments and trailing commas', () => {
    const text = `{
      // editor
      "editor.fontSize": 14, /* inline */
      "url": "http://a//b",
      "list": [1, 2,],
    }`;
    expect(parseJsonc(text)).toEqual({ 'editor.fontSize': 14, url: 'http://a//b', list: [1, 2] });
  });

  it('handles empty files', () => {
    expect(parseJsonc('  ')).toEqual({});
  });
});
