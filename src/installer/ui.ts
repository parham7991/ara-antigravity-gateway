/* Small console helpers: colours only when the terminal supports them. */
const useColor = process.stdout.isTTY && process.env.NO_COLOR === undefined;
const c = (code: number) => (s: string) => (useColor ? `\x1b[${code}m${s}\x1b[0m` : s);

export const color = {
  dim: c(2),
  bold: c(1),
  red: c(31),
  green: c(32),
  yellow: c(33),
  cyan: c(36),
  teal: c(96),
};

let quiet = false;
export function setQuiet(v: boolean): void {
  quiet = v;
}

export function banner(title: string): void {
  if (quiet) return;
  const line = '─'.repeat(Math.max(44, title.length + 4));
  console.log(color.teal(line));
  console.log(color.teal('  ') + color.bold(title));
  console.log(color.teal(line));
}

export function step(n: number, total: number, msg: string): void {
  if (!quiet) console.log(`${color.cyan(`[${n}/${total}]`)} ${msg}`);
}
export const info = (msg: string) => !quiet && console.log(`      ${msg}`);
export const ok = (msg: string) => !quiet && console.log(`      ${color.green('✓')} ${msg}`);
export const warn = (msg: string) => console.log(`      ${color.yellow('!')} ${msg}`);
export const fail = (msg: string) => console.error(`${color.red('✗')} ${msg}`);

export class UserError extends Error {
  constructor(
    message: string,
    public hint?: string,
  ) {
    super(message);
  }
}
