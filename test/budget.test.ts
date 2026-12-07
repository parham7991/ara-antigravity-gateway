import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { setUsageFile, recordUsage, tokensToday } from '../src/gateway/usage';
import { checkBudget, budgetFallback, budgetMessage, firstAlert, looksFree, resetBudgetAlerts } from '../src/gateway/budget';
import { BUDGET_DEFAULTS, cleanGuardSettings, setGuardSettingsFile, updateGuardSettings, loadGuardSettings, type BudgetSettings } from '../src/gateway/guardSettings';

const M = (displayName: string, extra: Record<string, unknown> = {}) => ({ name: `models/${displayName}`, displayName, externalModelName: displayName, provider: 'openai', ...extra });

describe('daily budget', () => {
  let dir: string;
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ara-budget-'));
    setUsageFile(path.join(dir, 'usage.json'));
    resetBudgetAlerts();
  });
  afterEach(() => {
    setUsageFile(null);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('counts tokens per day, in total and per model', () => {
    recordUsage({ conv: 'c', title: 't', model: 'Claude', input: 700, output: 300 });
    recordUsage({ conv: 'c', title: 't', model: 'Kimi (Free)', input: 100, output: 0 });
    expect(tokensToday()).toBe(1100);
    expect(tokensToday('Claude')).toBe(1000);
    expect(tokensToday('none')).toBe(0);
    const tomorrow = Date.now() + 86_400_000;
    expect(tokensToday(undefined, tomorrow)).toBe(0);
  });

  it('no limit set = no check', () => {
    expect(checkBudget({ ...BUDGET_DEFAULTS }, 'Claude')).toBeNull();
  });

  it('warns at 80%, is over at 100%, picks the tightest limit', () => {
    recordUsage({ conv: 'c', title: 't', model: 'Claude', input: 850, output: 0 });
    const b: BudgetSettings = { ...BUDGET_DEFAULTS, dailyTokens: 1000, perModel: {} };
    expect(checkBudget(b, 'Claude')).toMatchObject({ scope: 'all', warn: true, over: false });
    const b2: BudgetSettings = { ...b, perModel: { Claude: 800 } };
    expect(checkBudget(b2, 'Claude')).toMatchObject({ scope: 'model', over: true, used: 850, limit: 800 });
    expect(checkBudget(b2, 'Other')).toMatchObject({ scope: 'all', over: false });
  });

  it('changes exactly at the token boundary and resets at local midnight', () => {
    const late = new Date(2026, 2, 2, 23, 59, 59).getTime();
    const next = new Date(2026, 2, 3, 0, 0, 0).getTime();
    const b: BudgetSettings = { ...BUDGET_DEFAULTS, dailyTokens: 100, perModel: {} };
    recordUsage({ conv: '', title: '', model: 'Claude', input: 99, output: 0, ts: late });
    expect(checkBudget(b, 'Claude', late)).toMatchObject({ used: 99, over: false });
    recordUsage({ conv: '', title: '', model: 'Claude', input: 1, output: 0, ts: late });
    expect(checkBudget(b, 'Claude', late)).toMatchObject({ used: 100, over: true });
    expect(checkBudget(b, 'Claude', next)).toMatchObject({ used: 0, over: false });
  });

  it('falls back to the chosen model, else to a free one', () => {
    const models = [M('Claude'), M('Kimi K2 (Free)'), M('Local Llama', { provider: 'ollama' }), M('GPT')];
    const b: BudgetSettings = { ...BUDGET_DEFAULTS, perModel: {} };
    expect(budgetFallback(b, models, models[0])?.displayName).toBe('Kimi K2 (Free)');
    expect(budgetFallback({ ...b, fallback: 'gpt' }, models, models[0])?.displayName).toBe('GPT');
    expect(budgetFallback(b, [M('Claude'), M('GPT')], M('Claude'))).toBeNull();
    expect(looksFree(M('x', { externalModelName: 'meta/llama:free' }))).toBe(true);
    expect(looksFree(M('freedom-model'))).toBe(false);
  });

  it('each alert is sent once per day', () => {
    const c = { scope: 'all' as const, used: 900, limit: 1000, share: 0.9, over: false, warn: true };
    expect(firstAlert(c, 'Claude')).toBe(true);
    expect(firstAlert(c, 'Claude')).toBe(false);
    expect(firstAlert({ ...c, over: true }, 'Claude')).toBe(true);
    expect(budgetMessage(c, 'Claude', null)).toContain('90%');
    expect(budgetMessage({ ...c, over: true, share: 1 }, 'Claude', 'Kimi')).toContain('This request will use Kimi; verify its pricing.');
  });
});

describe('guard settings file', () => {
  let dir: string;
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ara-guards-'));
    setGuardSettingsFile(path.join(dir, 'guards.json'));
  });
  afterEach(() => {
    setGuardSettingsFile(null);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('defaults: every guard on, no routes, no budget', () => {
    const g = loadGuardSettings();
    expect(g).toMatchObject({ commandBrake: true, languageGuard: true, promptCache: true, slimPrompt: true, brakeRules: '' });
    expect(g.routes.think).toBe('');
    expect(g.budget.dailyTokens).toBe(0);
  });

  it('merges partial updates field by field and survives junk', () => {
    updateGuardSettings({ languageGuard: false, routes: { think: 'Claude' }, budget: { dailyTokens: '500000' } });
    updateGuardSettings({ routes: { background: 'Kimi' }, budget: { perModel: { Claude: 1000, Bad: -5 } } });
    const g = loadGuardSettings();
    expect(g.languageGuard).toBe(false);
    expect(g.commandBrake).toBe(true);
    expect(g.routes).toMatchObject({ think: 'Claude', background: 'Kimi' });
    expect(g.budget).toMatchObject({ dailyTokens: 500000, perModel: { Claude: 1000 } });
    expect(JSON.parse(fs.readFileSync(path.join(dir, 'guards.json'), 'utf8')).routes.think).toBe('Claude');
    expect(cleanGuardSettings({ budget: { alertAt: 5 }, routes: { longContextTokens: 1 } })).toMatchObject({ budget: { alertAt: 0.99 }, routes: { longContextTokens: 4000 } });
    fs.writeFileSync(path.join(dir, 'guards.json'), '{broken');
    setGuardSettingsFile(path.join(dir, 'guards.json'));
    expect(loadGuardSettings().commandBrake).toBe(true);
  });
});
