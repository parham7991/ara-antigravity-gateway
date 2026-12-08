// Reject JSON numeric literals whose exact decimal value would change under
// JavaScript parse/stringify, including overflow and negative zero.
function canonicalDecimal(raw: string): string {
  if (raw.length > 512) throw new Error('JSON number is too long.');
  const match = /^(-?)(0|[1-9]\d*)(?:\.(\d+))?(?:[eE]([+-]?\d+))?$/.exec(raw);
  if (!match) throw new Error('Invalid number.');
  let digits = (match[2] + (match[3] || '')).replace(/^0+/, '');
  if (!digits) return '0';
  let exponent = BigInt(match[4] || '0') - BigInt((match[3] || '').length);
  while (digits.endsWith('0')) { digits = digits.slice(0, -1); exponent++; }
  return `${match[1]}${digits}e${exponent}`;
}

// JSON.parse silently discards duplicate keys, including escape-equivalent
// spellings. Reject them before producing a transformed copy.
export function rejectDuplicateKeys(text: string): void {
  let i = 0;
  const ws = () => { while (/\s/.test(text[i] || '') && i < text.length) i++; };
  const stringToken = (): string => {
    const start = i++;
    while (i < text.length) {
      const ch = text[i++];
      if (ch === '\\') i++;
      else if (ch === '"') return JSON.parse(text.slice(start, i)) as string;
    }
    throw new Error('Invalid JSON string.');
  };
  const value = (depth: number): void => {
    if (depth > 128) throw new Error('JSON nesting too deep.');
    ws();
    if (text[i] === '{') {
      i++; ws(); const keys = new Set<string>();
      if (text[i] === '}') { i++; return; }
      for (;;) {
        ws(); const key = stringToken();
        if (keys.has(key)) throw new Error('Duplicate JSON fields cannot be safely migrated.');
        keys.add(key); ws(); i++; value(depth + 1); ws();
        if (text[i] === '}') { i++; return; } i++;
      }
    }
    if (text[i] === '[') {
      i++; ws(); if (text[i] === ']') { i++; return; }
      for (;;) { value(depth + 1); ws(); if (text[i] === ']') { i++; return; } i++; }
    }
    if (text[i] === '"') { stringToken(); return; }
    const begin = i;
    while (i < text.length && !/[\s,\]}]/.test(text[i])) i++;
    const token = text.slice(begin, i);
    if (/^-?\d/.test(token)) {
      const number = Number(token);
      if (!Number.isFinite(number) || Object.is(number, -0) || canonicalDecimal(token) !== canonicalDecimal(String(number))) {
        throw new Error('JSON number cannot be represented without loss.');
      }
    }
  };
  value(0);
}

