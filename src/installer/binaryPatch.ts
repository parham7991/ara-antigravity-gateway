import { LS_ORIGINAL_URL } from './constants';

const PREFIX = 'http://localhost:';

/** Same-length replacement for the hard-coded Cloud Code URL. */
export function replacementUrl(port: number): string {
  const head = `${PREFIX}${port}/v1internal/`;
  const pad = LS_ORIGINAL_URL.length - head.length;
  if (pad < 1) throw new Error(`Port ${port} is too long for the binary patch`);
  return head + 'x'.repeat(pad);
}

export type BinaryState =
  | { kind: 'original'; offset: number }
  | { kind: 'patched'; offset: number; port: number }
  | { kind: 'unknown' };

export function inspectBinary(buf: Buffer): BinaryState {
  const o = buf.indexOf(Buffer.from(LS_ORIGINAL_URL, 'latin1'));
  if (o >= 0) return { kind: 'original', offset: o };
  let from = 0;
  for (;;) {
    const p = buf.indexOf(Buffer.from(PREFIX, 'latin1'), from);
    if (p < 0) break;
    const s = buf.toString('latin1', p, p + LS_ORIGINAL_URL.length);
    const m = /^http:\/\/localhost:(\d{2,5})\/v1internal\/x+$/.exec(s);
    if (m) return { kind: 'patched', offset: p, port: Number(m[1]) };
    from = p + 1;
  }
  return { kind: 'unknown' };
}

/** Returns a patched copy (or the same buffer if already patched for `port`). */
export function patchBinary(buf: Buffer, port: number): { buf: Buffer; changed: boolean; state: BinaryState } {
  const state = inspectBinary(buf);
  if (state.kind === 'unknown') return { buf, changed: false, state };
  if (state.kind === 'patched' && state.port === port) return { buf, changed: false, state };
  const out = Buffer.from(buf);
  out.write(replacementUrl(port), state.offset, 'latin1');
  return { buf: out, changed: true, state };
}

export function unpatchBinary(buf: Buffer): { buf: Buffer; changed: boolean } {
  const state = inspectBinary(buf);
  if (state.kind !== 'patched') return { buf, changed: false };
  const out = Buffer.from(buf);
  out.write(LS_ORIGINAL_URL, state.offset, 'latin1');
  return { buf: out, changed: true };
}
