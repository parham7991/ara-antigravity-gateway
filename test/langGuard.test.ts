import { describe, it, expect } from 'vitest';
import { countScripts, expectedScript, judgeAnswer, mainScript, proseOf, withLanguageNudge, LANG_MARK } from '../src/gateway/langGuard';

const FA = 'سلام، فایل تنظیمات را بررسی کردم و مشکل در اتصال ردیس بود. حالا درست شده و سرویس دوباره کار می‌کند.';
const AR = 'مرحبا، لقد قمت بفحص ملف الإعدادات وكانت المشكلة في الاتصال. يمكنك الآن تشغيل الخدمة مرة أخرى، هذا هو الحل.';
const EN = 'I checked the settings file and the problem was the Redis connection. It is fixed now and the service runs again.';
const ZH = '我检查了配置文件，问题出在连接上。现在已经修复，服务可以再次运行了。我们继续下一步。';
const KO = '설정 파일을 확인했고 문제는 레디스 연결이었습니다. 이제 수정되었고 서비스가 다시 실행됩니다.';

const body = (text: string) => ({ contents: [{ role: 'user', parts: [{ text: `<USER_REQUEST>${text}</USER_REQUEST><ADDITIONAL_METADATA>The current local time is 2026-12-01. Active file: src/app.ts</ADDITIONAL_METADATA>` }] }] });

describe('language guard', () => {
  it('tells Persian from Arabic', () => {
    expect(mainScript(FA)).toBe('fa');
    expect(mainScript(AR)).toBe('ar');
    expect(mainScript(EN)).toBe('latin');
    expect(mainScript(ZH)).toBe('cjk');
    expect(mainScript(KO)).toBe('hangul');
  });

  it('ignores code, paths and URLs', () => {
    expect(proseOf('see `rm -rf x` and https://a.b/c and C:\\a\\b\\c.ts')).not.toMatch(/rm|https|a\\b/);
    expect(countScripts('```\nconst x = 1;\n```').letters).toBe(0);
  });

  it('reads the language from the user words, not the metadata', () => {
    expect(expectedScript(body('ردیس رو درست کن'))).toBe('fa');
    expect(expectedScript(body('fix redis please'))).toBe('latin');
    // mixed Persian + English tech words is still Persian
    expect(expectedScript(body('docker build رو روی kubernetes cluster deploy کن'))).toBe('fa');
    expect(expectedScript(body('سرور رو چک کن @ara:some-long-model-name-here'))).toBe('fa');
    // a one-word message falls back to the previous one
    const b = body('ok');
    b.contents.unshift({ role: 'user', parts: [{ text: '<USER_REQUEST>سرور رو چک کن لطفا</USER_REQUEST>' }] });
    expect(expectedScript(b)).toBe('fa');
    expect(expectedScript({ contents: [] })).toBeNull();
  });

  it('flags Arabic, Chinese and Korean answers to a Persian user', () => {
    expect(judgeAnswer(AR, 'fa')).toMatchObject({ wrong: true, got: 'ar' });
    expect(judgeAnswer(ZH + ZH, 'fa')).toMatchObject({ wrong: true, got: 'cjk' });
    expect(judgeAnswer(KO, 'fa')).toMatchObject({ wrong: true, got: 'hangul' });
  });

  it('accepts Persian, English and mixed code answers', () => {
    expect(judgeAnswer(FA, 'fa')?.wrong).toBe(false);
    expect(judgeAnswer(EN, 'fa')?.wrong).toBe(false); // English is allowed
    expect(judgeAnswer(FA + '\n```php\n$x = DB::table("users")->get();\n```', 'fa')?.wrong).toBe(false);
    // Persian with a few Arabic-keyboard letters is still Persian
    expect(judgeAnswer(FA.replace(/ی/g, 'ي').slice(0, 30) + FA, 'fa')?.wrong).toBe(false);
  });

  it('flags an Arabic answer to an English user, not a Persian one', () => {
    expect(judgeAnswer(AR, 'latin')?.wrong).toBe(true);
    expect(judgeAnswer(EN, 'latin')?.wrong).toBe(false);
    expect(judgeAnswer(FA, 'latin')?.wrong).toBe(false);
  });

  it('skips messages Antigravity writes itself (summaries, system messages)', () => {
    const b = {
      contents: [
        { role: 'user', parts: [{ text: '<USER_REQUEST>ردیس رو درست کن</USER_REQUEST>' }] },
        { role: 'model', parts: [{ text: 'باشه' }] },
        { role: 'user', parts: [{ text: '<SYSTEM_MESSAGE>The subagent finished. If resuming work, please check on status and restart as needed.</SYSTEM_MESSAGE>' }] },
      ],
    };
    expect(expectedScript(b)).toBe('fa');
    const plain = {
      contents: [
        { role: 'user', parts: [{ text: 'سرور رو چک کن لطفا' }] },
        { role: 'user', parts: [{ text: '<CONTEXT_SUMMARY>Long English summary of the work so far, files and commands.</CONTEXT_SUMMARY>' }] },
      ],
    };
    expect(expectedScript(plain)).toBe('fa');
  });

  it('waits when there is too little text', () => {
    expect(judgeAnswer('مرحبا', 'fa')).toBeNull();
    expect(judgeAnswer(AR, null)).toBeNull();
  });

  it('adds one reminder to the instructions, without touching the input', () => {
    const b = { systemInstruction: { parts: [{ text: 'You are Antigravity.' }] }, contents: [] };
    const out = withLanguageNudge(b, { wrong: true, expected: 'fa', got: 'ar' });
    expect(b.systemInstruction.parts).toHaveLength(1);
    expect(out.systemInstruction.parts).toHaveLength(2);
    expect(out.systemInstruction.parts[1].text).toContain(LANG_MARK);
    expect(out.systemInstruction.parts[1].text).toContain('Persian (Farsi)');
    expect(out.systemInstruction.parts[1].text).toContain('not Arabic');
    expect(withLanguageNudge(out, { wrong: true, expected: 'fa', got: 'ar' })).toBe(out);
  });
});
