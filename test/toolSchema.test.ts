import { describe, it, expect, beforeEach } from 'vitest';
import {
  clearDeclaredTools,
  normalizeToolArgs,
  rememberDeclaredTools,
  translateToolCallToNative,
} from '../src/gateway/translators/utils';

// Tool schema as declared by the current Antigravity app (Dec 2026).
const NEW_APP_TOOLS = [
  {
    functionDeclarations: [
      {
        name: 'write_file',
        parameters: {
          type: 'OBJECT',
          properties: { Append: {}, ArtifactMetadata: {}, Content: {}, Overwrite: {}, Path: {} },
          required: ['Path', 'Content'],
        },
      },
      {
        name: 'read_file',
        parameters: { type: 'OBJECT', properties: { ByteOffset: {}, EndLine: {}, Path: {}, StartLine: {} }, required: ['Path'] },
      },
      {
        name: 'edit_file',
        parameters: {
          type: 'OBJECT',
          properties: { ArtifactMetadata: {}, Path: {}, Replacement: {}, Target: {} },
          required: ['Path', 'Target', 'Replacement'],
        },
      },
      {
        name: 'run_command',
        parameters: { type: 'OBJECT', properties: { CommandLine: {}, Cwd: {}, toolSummary: {}, WaitMsBeforeAsync: {} } },
      },
    ],
  },
];

const CONF = 'server {\n    listen 443 ssl http2;\n    server_name agent.eoeo.ir;\n}\n';

describe('tool arguments follow the schema the IDE declared', () => {
  beforeEach(() => clearDeclaredTools());

  it('keeps write_file{Path} as is when the IDE declares Path (the loop bug)', () => {
    rememberDeclaredTools(NEW_APP_TOOLS);
    const out = normalizeToolArgs('write_file', { Path: 'E:\\AI\\scratch\\eoeo_agent.conf', Content: CONF });
    expect(out).toEqual({ Path: 'E:\\AI\\scratch\\eoeo_agent.conf', Content: CONF });
    expect(out).not.toHaveProperty('AbsolutePath');
  });

  it('maps AbsolutePath / file_path to Path for the new app', () => {
    rememberDeclaredTools(NEW_APP_TOOLS);
    expect(normalizeToolArgs('write_file', { AbsolutePath: 'E:\\a.conf', Content: CONF })).toEqual({
      Path: 'E:\\a.conf',
      Content: CONF,
    });
    expect(normalizeToolArgs('read_file', { file_path: '/tmp/x.ts' })).toEqual({ Path: '/tmp/x.ts' });
    expect(normalizeToolArgs('edit_file', { path: '/a', Target: 'x', Replacement: 'y' })).toEqual({
      Path: '/a',
      Target: 'x',
      Replacement: 'y',
    });
  });

  it('never uses the file content as the path', () => {
    rememberDeclaredTools(NEW_APP_TOOLS);
    const out = normalizeToolArgs('write_file', { text: CONF, filename: 'E:\\a.conf' });
    expect(out.Path).toBe('E:\\a.conf');
    expect(out.Content).toBe(CONF);
  });

  it('falls back to the old canonical names when no schema is known', () => {
    const out = normalizeToolArgs('write_file', { path: 'E:\\a.conf', Content: CONF });
    expect(out.AbsolutePath).toBe('E:\\a.conf');
  });

  it('does not translate shell commands into tools the IDE does not offer', () => {
    rememberDeclaredTools(NEW_APP_TOOLS);
    expect(translateToolCallToNative('run_command', { CommandLine: 'ls src', Cwd: '/p' }).name).toBe('run_command');
    expect(translateToolCallToNative('run_command', { CommandLine: 'grep -r foo .', Cwd: '/p' }).name).toBe('run_command');
  });

  it('translates cat to read_file and echo-redirect to write_file with the declared keys', () => {
    rememberDeclaredTools(NEW_APP_TOOLS);
    const cat = translateToolCallToNative('run_command', { CommandLine: 'cat /p/a.txt', Cwd: '/p' });
    expect(cat.name).toBe('read_file');
    expect(normalizeToolArgs(cat.name, cat.args)).toEqual({ Path: '/p/a.txt' });
    const echo = translateToolCallToNative('run_command', { CommandLine: 'echo hello > /p/b.txt', Cwd: '/p' });
    expect(echo.name).toBe('write_file');
    const fitted = normalizeToolArgs(echo.name, echo.args);
    expect(fitted.Path).toBe('/p/b.txt');
    expect(fitted.Content).toBe('hello');
    expect(fitted).not.toHaveProperty('AbsolutePath');
  });
});
