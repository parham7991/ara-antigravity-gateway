/**
 * Language guard: catch an answer in the wrong language before the user
 * sees it, and get a new one.
 *
 * Seen with free and small models: a Persian question answered in Arabic
 * (same script, different language), or a reply that drifts into Chinese,
 * Korean or Russian half way. The answer is useless and the agent's next
 * turns build on it.
 *
 * The expected language is read from the user's own words in the newest
 * message (Antigravity's wrapper tags are skipped). The answer's script is
 * counted with code, paths and URLs removed. Only clear cases count:
 *  - another script entirely (CJK, Hangul, Cyrillic, Thai, Hebrew,
 *    Devanagari) taking a big share of the answer;
 *  - Arabic instead of Persian (or English): Arabic-only letters and words,
 *    hardly any Persian letters.
 * English answers to Persian questions, and Persian answers to English
 * messages, are allowed (code, logs and pasted text are common). Messages
 * Antigravity writes itself in the user role (context summaries, system
 * messages) never decide the language.
 */

export type Script = 'fa' | 'ar' | 'latin' | 'cjk' | 'hangul' | 'cyrillic' | 'thai' | 'hebrew' | 'devanagari';

export interface ScriptCount {
  letters: number;
  latin: number;
  arabicScript: number;
  persian: number;
  arabicOnly: number;
  cjk: number;
  hangul: number;
  cyrillic: number;
  thai: number;
  hebrew: number;
  devanagari: number;
}

const NAMES: Record<Script, string> = {
  fa: 'Persian (Farsi)',
  ar: 'Arabic',
  latin: 'English',
  cjk: 'Chinese/Japanese',
  hangul: 'Korean',
  cyrillic: 'Russian',
  thai: 'Thai',
  hebrew: 'Hebrew',
  devanagari: 'Hindi',
};

export function languageName(s: Script): string {
  return NAMES[s];
}

/** Prose only: no code blocks, inline code, URLs, paths or tags. */
export function proseOf(text: string): string {
  return String(text || '')
    .replace(/```[\s\S]*?(```|$)/g, ' ')
    .replace(/`[^`\n]*`/g, ' ')
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/(?:[a-z]:)?(?:[\\/][\w.-]+){2,}/gi, ' ')
    .replace(/<[^>\n]{1,80}>/g, ' ');
}

// Arabic words that Persian does not use (or spells differently).
const ARABIC_WORDS = /(?:^|[\s،.؟!])(?:في|هذا|هذه|التي|الذي|الذين|يمكن|يمكنك|لقد|ذلك|إلى|إلي|على|عليك|أن|إن|لا يوجد|ليس|كيف|ماذا|لماذا|نعم|شكرا|سوف|حتى|بعد ذلك|هل|قم|يجب|الملف|الكود|المستخدم)(?=$|[\s،.؟!])/g;

export function countScripts(text: string): ScriptCount {
  const t = proseOf(text);
  const c: ScriptCount = { letters: 0, latin: 0, arabicScript: 0, persian: 0, arabicOnly: 0, cjk: 0, hangul: 0, cyrillic: 0, thai: 0, hebrew: 0, devanagari: 0 };
  for (const ch of t) {
    const cp = ch.codePointAt(0)!;
    if ((cp >= 0x41 && cp <= 0x5a) || (cp >= 0x61 && cp <= 0x7a) || (cp >= 0xc0 && cp <= 0x24f)) c.latin++;
    else if ((cp >= 0x0620 && cp <= 0x064a) || (cp >= 0x066e && cp <= 0x06d3) || (cp >= 0x0750 && cp <= 0x077f) || (cp >= 0xfb50 && cp <= 0xfdff) || (cp >= 0xfe70 && cp <= 0xfefc)) {
      c.arabicScript++;
      if (cp === 0x067e || cp === 0x0686 || cp === 0x0698 || cp === 0x06af || cp === 0x06a9 || cp === 0x06cc) c.persian++;
      if (cp === 0x0629 || cp === 0x064a || cp === 0x0643 || cp === 0x0649) c.arabicOnly++;
    } else if ((cp >= 0x4e00 && cp <= 0x9fff) || (cp >= 0x3040 && cp <= 0x30ff) || (cp >= 0x3400 && cp <= 0x4dbf)) c.cjk++;
    else if ((cp >= 0xac00 && cp <= 0xd7af) || (cp >= 0x1100 && cp <= 0x11ff) || (cp >= 0x3130 && cp <= 0x318f)) c.hangul++;
    else if (cp >= 0x0400 && cp <= 0x04ff) c.cyrillic++;
    else if (cp >= 0x0e00 && cp <= 0x0e7f) c.thai++;
    else if (cp >= 0x0590 && cp <= 0x05ff) c.hebrew++;
    else if (cp >= 0x0900 && cp <= 0x097f) c.devanagari++;
    else continue;
    c.letters++;
  }
  const words = t.match(ARABIC_WORDS);
  if (words) c.arabicOnly += words.length * 2;
  return c;
}

/** The main script of a text, or null when there is too little to tell. */
export function mainScript(text: string, minLetters = 2): Script | null {
  const c = countScripts(text);
  if (c.letters < minLetters) return null;
  const others: [Script, number][] = [
    ['cjk', c.cjk],
    ['hangul', c.hangul],
    ['cyrillic', c.cyrillic],
    ['thai', c.thai],
    ['hebrew', c.hebrew],
    ['devanagari', c.devanagari],
    ['latin', c.latin],
  ];
  let best: [Script, number] = ['fa', c.arabicScript];
  for (const o of others) if (o[1] > best[1]) best = o;
  if (best[0] === 'fa') return c.persian > 0 || c.arabicOnly === 0 ? 'fa' : 'ar';
  return best[0];
}

interface Part {
  text?: unknown;
  thought?: unknown;
  functionResponse?: unknown;
}
interface Content {
  role?: string;
  parts?: Part[];
}

function rawText(c: Content): string {
  return (c.parts || [])
    .filter((p) => p && typeof p.text === 'string' && !p.thought)
    .map((p) => p.text as string)
    .join('\n');
}

// Messages Antigravity itself puts in the user role (summaries, wake-ups).
const SYSTEM_MADE = /<(?:SYSTEM_MESSAGE|CONTEXT_SUMMARY|EPHEMERAL_MESSAGE|SYSTEM_REMINDER|CHECKPOINT)\b|^\s*\[?(?:system|context summary)\b/i;

/**
 * The language the user writes in. Only the user's own words count: when
 * the chat has <USER_REQUEST> wrappers, only those; messages Antigravity
 * writes itself in the user role (context summaries, system messages) are
 * skipped. The newest message that says enough wins.
 */
export function expectedScript(body: unknown): Script | null {
  const contents = ((body || {}) as { contents?: Content[] }).contents;
  if (!Array.isArray(contents)) return null;
  const users = contents.filter((c) => c && c.role === 'user' && !(c.parts || []).some((p) => p && p.functionResponse));
  const wrapped = users.some((c) => rawText(c).includes('<USER_REQUEST>'));
  let seen = 0;
  for (let i = users.length - 1; i >= 0 && seen < 4; i--) {
    const text = rawText(users[i]);
    let words: string;
    if (wrapped) {
      const m = /<USER_REQUEST>([\s\S]*?)(?:<\/USER_REQUEST>|$)/.exec(text);
      if (!m) continue;
      words = m[1];
    } else {
      if (SYSTEM_MADE.test(text)) continue;
      words = text.replace(/<([A-Za-z_]{3,40})>[\s\S]*?<\/\1>/g, ' ');
    }
    words = words.replace(/@ara:(?:"[^"\n]*"|\S+)/gi, ' ');
    if (!words.trim()) continue;
    seen++;
    // Persian users mix in English tech words ("ردیس رو fix کن"): a fair
    // share of Arabic-script letters is enough to expect Persian (or Arabic).
    const c2 = countScripts(words);
    if (c2.arabicScript >= 4 && c2.arabicScript >= c2.letters * 0.1) return c2.persian > 0 || c2.arabicOnly === 0 ? 'fa' : 'ar';
    const s = mainScript(words, 6);
    if (s) return s;
  }
  return null;
}

export interface LangVerdict {
  wrong: boolean;
  expected: Script;
  got: Script;
}

/** Is this answer text in the wrong language for the user? null = can't tell yet. */
export function judgeAnswer(answer: string, expected: Script | null, minLetters = 24): LangVerdict | null {
  if (!expected) return null;
  const c = countScripts(answer);
  if (c.letters < minLetters) return null;
  const got = mainScript(answer, minLetters) || expected;
  const share = (n: number): number => n / Math.max(1, c.letters);
  const foreign: [Script, number][] = [
    ['cjk', c.cjk],
    ['hangul', c.hangul],
    ['cyrillic', c.cyrillic],
    ['thai', c.thai],
    ['hebrew', c.hebrew],
    ['devanagari', c.devanagari],
  ];
  for (const [s, n] of foreign) {
    if (s !== expected && share(n) >= 0.25) return { wrong: true, expected, got: s };
  }
  // Arabic (not Persian) answer to a Persian or English question. A Persian
  // answer to an English message is allowed: Persian users often paste
  // English text, logs or summaries.
  const arabic = share(c.arabicScript) >= 0.5 && c.arabicOnly >= 4 && c.arabicOnly > c.persian * 3;
  if ((expected === 'fa' || expected === 'latin') && arabic) return { wrong: true, expected, got: 'ar' };
  return { wrong: false, expected, got };
}

export const LANG_MARK = '[ARA language]';

/** A copy of the body with a one-line language reminder in the instructions. */
export function withLanguageNudge<T>(body: T, v: LangVerdict): T {
  const b = body as unknown as { systemInstruction?: { parts?: { text?: string }[] } } & Record<string, unknown>;
  if (!b || typeof b !== 'object') return body;
  const want = languageName(v.expected);
  const note = `\n\n${LANG_MARK} The user writes in ${want}. Write every answer to the user in ${want}${v.got !== v.expected ? `, not ${languageName(v.got)}` : ''}. Code, commands and file names stay as they are.`;
  const parts = Array.isArray(b.systemInstruction?.parts) ? [...b.systemInstruction!.parts!] : [];
  if (parts.some((p) => typeof p?.text === 'string' && p.text.includes(LANG_MARK))) return body;
  parts.push({ text: note });
  return { ...b, systemInstruction: { ...(b.systemInstruction || {}), parts } } as unknown as T;
}

/** Answer text (not thoughts) of a mapped candidate. */
export function candidateText(cand: unknown): string {
  const parts = (cand as { content?: { parts?: Part[] } } | null)?.content?.parts;
  if (!Array.isArray(parts)) return '';
  return parts
    .filter((p) => p && typeof p.text === 'string' && !p.thought)
    .map((p) => p.text as string)
    .join('');
}

export function candidateHasCall(cand: unknown): boolean {
  const parts = (cand as { content?: { parts?: { functionCall?: unknown }[] } } | null)?.content?.parts;
  return Array.isArray(parts) && parts.some((p) => p && p.functionCall);
}
