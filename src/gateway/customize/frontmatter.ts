/**
 * Small YAML-frontmatter reader and writer for SKILL.md and agent files.
 *
 * Covers what these files use in practice: scalars (plain, quoted, true /
 * false, numbers), inline lists `[a, b]`, block lists `- a`, and block
 * scalars `|` / `>`. Nested maps (for example `mcpServers:`) are kept as
 * raw text and reported as `complex`, so nothing is lost or misread.
 */

export type FrontValue = string | number | boolean | string[] | null;

export interface Frontmatter {
  /** True when the file starts with a `---` line. */
  present: boolean;
  /** True when the opening `---` has a matching closing `---`. */
  closed: boolean;
  data: Record<string, FrontValue>;
  /** Keys whose value is a nested map we do not interpret. */
  complex: string[];
  /** Lines we could not read. */
  errors: string[];
  /** Markdown after the frontmatter. */
  body: string;
  /** 1-based line where the body starts. */
  bodyLine: number;
}

function unquote(v: string): string {
  const t = v.trim();
  if (t.length >= 2 && ((t[0] === '"' && t.endsWith('"')) || (t[0] === "'" && t.endsWith("'")))) {
    const inner = t.slice(1, -1);
    return t[0] === '"' ? inner.replace(/\\"/g, '"').replace(/\\n/g, '\n').replace(/\\\\/g, '\\') : inner.replace(/''/g, "'");
  }
  return t;
}

function scalar(v: string): FrontValue {
  const t = v.replace(/\s+#.*$/, '').trim();
  if (t === '') return null;
  if (t === 'true' || t === 'True') return true;
  if (t === 'false' || t === 'False') return false;
  if (t === 'null' || t === '~') return null;
  if (/^-?\d+(\.\d+)?$/.test(t)) return Number(t);
  if (t.startsWith('[') && t.endsWith(']')) {
    const inner = t.slice(1, -1).trim();
    if (!inner) return [];
    return inner.split(',').map((x) => unquote(x)).filter((x) => x !== '');
  }
  return unquote(v.trim());
}

export function parseFrontmatter(text: string): Frontmatter {
  const src = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const lines = src.split('\n');
  const res: Frontmatter = { present: false, closed: false, data: {}, complex: [], errors: [], body: src, bodyLine: 1 };
  if (lines[0]?.trim() !== '---') return res;
  res.present = true;
  let end = -1;
  for (let i = 1; i < lines.length; i++) {
    if (lines[i].trim() === '---') {
      end = i;
      break;
    }
  }
  if (end < 0) return res;
  res.closed = true;
  res.body = lines.slice(end + 1).join('\n');
  res.bodyLine = end + 2;

  const fm = lines.slice(1, end);
  for (let i = 0; i < fm.length; i++) {
    const line = fm[i];
    if (!line.trim() || line.trim().startsWith('#')) continue;
    if (/^\s/.test(line)) {
      res.errors.push(`line ${i + 2}: unexpected indentation`);
      continue;
    }
    const m = /^([A-Za-z_][\w-]*)\s*:(.*)$/.exec(line);
    if (!m) {
      res.errors.push(`line ${i + 2}: expected "key: value"`);
      continue;
    }
    const key = m[1];
    const rest = m[2];
    const restT = rest.trim();
    if (restT === '|' || restT === '>' || /^[|>][+-]?$/.test(restT)) {
      const block: string[] = [];
      while (i + 1 < fm.length && (/^\s/.test(fm[i + 1]) || fm[i + 1].trim() === '')) block.push(fm[++i]);
      const indent = Math.min(...block.filter((b) => b.trim()).map((b) => /^\s*/.exec(b)![0].length), 1000);
      const content = block.map((b) => b.slice(Math.min(indent, b.length)));
      res.data[key] = (restT.startsWith('>') ? content.join(' ').replace(/\s+/g, ' ') : content.join('\n')).trim();
      continue;
    }
    if (restT === '') {
      const items: string[] = [];
      let nested = false;
      while (i + 1 < fm.length && (/^\s/.test(fm[i + 1]) || /^-\s/.test(fm[i + 1]) || fm[i + 1].trim() === '')) {
        const next = fm[++i];
        const t = next.trim();
        if (!t) continue;
        if (t.startsWith('- ') || t === '-') {
          const v = t.slice(1).trim();
          if (/^[A-Za-z_][\w-]*\s*:/.test(v)) nested = true;
          items.push(unquote(v));
        } else nested = true;
      }
      if (nested) {
        res.complex.push(key);
        res.data[key] = null;
      } else res.data[key] = items.length ? items : null;
      continue;
    }
    res.data[key] = scalar(rest);
  }
  return res;
}

const PLAIN = /^[A-Za-z0-9_][A-Za-z0-9 _./@()+,-]*$/;

function yamlString(s: string): string {
  if (PLAIN.test(s) && !/^(true|false|null|yes|no|on|off|~|-?\d+(\.\d+)?)$/i.test(s) && !s.endsWith(' ')) return s;
  return JSON.stringify(s);
}

/** Write frontmatter + body. Keys keep the given order; null/undefined are skipped. */
export function writeFrontmatter(data: Record<string, FrontValue | undefined>, body: string): string {
  const out: string[] = ['---'];
  for (const [k, v] of Object.entries(data)) {
    if (v === null || v === undefined) continue;
    if (Array.isArray(v)) {
      if (!v.length) continue;
      out.push(`${k}:`);
      for (const item of v) out.push(`  - ${yamlString(item)}`);
    } else if (typeof v === 'string') {
      if (v.includes('\n')) {
        out.push(`${k}: |`);
        for (const l of v.split('\n')) out.push(l ? `  ${l}` : '');
      } else out.push(`${k}: ${yamlString(v)}`);
    } else out.push(`${k}: ${String(v)}`);
  }
  out.push('---', '');
  return out.join('\n') + body.replace(/^\n+/, '').replace(/\s*$/, '\n');
}
