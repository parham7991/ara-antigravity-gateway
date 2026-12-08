/**
 * Dashboard page (single self-contained HTML document, no external assets).
 *
 * The page talks to the same-origin REST API in server.ts:
 *   GET  /api/models, /api/router/status, /api/routing/recent, /api/guards, /api/gateway/key, /ara/health
 *   POST /api/models, /api/models/{test,toggle,delete,key}, /api/router/toggle, /api/guards, /api/gateway/regenerate
 *
 * UI language: English or Persian (RTL), remembered in localStorage.
 */

export interface PageProvider {
  id: string;
  label: string;
  url: string;
  needsKey: boolean;
}

export const LOGO_SVG = '<svg xmlns="http://www.w3.org/2000/svg" aria-hidden="true" viewBox="0 0 128 128">  <path fill="#0a3448" d="M5 119 64 5 123 119H101L64 40 27 119Z"/>  <path fill="#29cdc5" d="M64 5 101 119 74 100h12L64 40l-22 60h12l-27 19Z"/></svg>';

export const TEAM_LOGO_SVG = '<svg xmlns="http://www.w3.org/2000/svg" aria-hidden="true" viewBox="0 0 128 128">  <path fill="#4dd5cd" d="M6 37 55 8 43 24 21 36 29 55 21 70 6 51Z"/>  <path fill="#168b9b" d="m6 37 37-13-22 12 8 19-8 15L6 51Z"/>  <path fill="#103048" d="m6 37 15 33-1 8L6 51Z"/>  <path fill="#4dd5cd" d="m73 8 47 29-14 9-21-12Z"/>  <path fill="#168b9b" d="m73 8 12 26 21 12-12 7-12-7Z"/>  <path fill="#285670" d="M14 96 64 5l34 57-13 9-21-34-19 38Z"/>  <path fill="#103048" d="M25 88 64 21l26 46-12 8-14-27-18 29Z"/>  <path fill="#173b55" d="M6 108 14 96l43-17 27-13 36-27v19L86 82l-28 13-38 13-4 7H6Z"/>  <path fill="#285670" d="m15 97 41-17 28-14 36-27-8 14-29 21-27 13-47 19Z"/>  <path fill="#103048" d="m85 90 15-9 19 34h-20Z"/>  <path fill="#4dd5cd" d="m120 65-1 28-8-15Z"/>  <path fill="#168b9b" d="m120 65-9 13 8 15Z"/>  <path fill="#103048" d="m38 106 16-7 10 6 12-7 14 9-26 15Z"/>  <path fill="#1c7182" d="m54 99 10 6 12-7 7 4-19 10Z"/></svg>';

export const FAVICON = 'data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20viewBox%3D%220%200%20128%20128%22%3E%20%20%3Cpath%20fill%3D%22%230a3448%22%20d%3D%22M5%20119%2064%205%20123%20119H101L64%2040%2027%20119Z%22%2F%3E%20%20%3Cpath%20fill%3D%22%2329cdc5%22%20d%3D%22M64%205%20101%20119%2074%20100h12L64%2040l-22%2060h12l-27%2019Z%22%2F%3E%3C%2Fsvg%3E';

export const CSS = `
:root{
  color-scheme:dark;
  --bg:#060a0c; --bg2:#0a1114;
  --panel:#0c1417; --panel2:#101a1e; --panel3:#142025;
  --line:rgba(255,255,255,.065); --line2:rgba(255,255,255,.11);
  --ink:#ecf6f5; --text:#c9d6d6; --dim:#8a9b9e; --faint:#5f7175;
  --teal:#2dd4bf; --teal2:#14b8a6; --cyan:#22d3ee; --teal-dim:rgba(45,212,191,.12);
  --ok:#34d399; --ok-dim:rgba(52,211,153,.12);
  --bad:#f87171; --bad-dim:rgba(248,113,113,.12);
  --warn:#fbbf24; --warn-dim:rgba(251,191,36,.12);
  --r:14px; --r-sm:9px; --r-lg:20px;
  --mono:ui-monospace,'Cascadia Code','JetBrains Mono',Consolas,monospace;
  --ease:cubic-bezier(.2,.7,.2,1);
}
*{box-sizing:border-box;margin:0;padding:0}
html{scroll-behavior:smooth}
body{
  min-height:100vh;background:var(--bg);color:var(--text);
  font:14px/1.55 Inter,'Segoe UI Variable Text','Segoe UI',system-ui,-apple-system,Tahoma,sans-serif;
  -webkit-font-smoothing:antialiased;overflow-x:hidden;
}
body[dir=rtl]{font-family:'Segoe UI',Tahoma,system-ui,sans-serif}
.bg{position:fixed;inset:0;z-index:-1;pointer-events:none;
  background:
   radial-gradient(900px 500px at 15% -10%,rgba(45,212,191,.13),transparent 60%),
   radial-gradient(700px 500px at 100% 0%,rgba(34,211,238,.08),transparent 60%),
   radial-gradient(800px 600px at 50% 120%,rgba(20,184,166,.06),transparent 60%);
}
.bg:after{content:"";position:absolute;inset:0;
  background-image:radial-gradient(rgba(255,255,255,.05) 1px,transparent 1px);background-size:22px 22px;
  -webkit-mask-image:linear-gradient(180deg,#000 0%,transparent 70%);mask-image:linear-gradient(180deg,#000 0%,transparent 70%)}
::selection{background:rgba(45,212,191,.3);color:#fff}
::-webkit-scrollbar{width:10px;height:10px}::-webkit-scrollbar-thumb{background:#1c2a2e;border-radius:10px;border:2px solid var(--bg)}
a{color:var(--teal);text-decoration:none}
svg.i{width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round;flex:none}

/* ── top bar ── */
.top{position:sticky;top:0;z-index:30;backdrop-filter:blur(14px) saturate(1.4);-webkit-backdrop-filter:blur(14px) saturate(1.4);
  background:rgba(6,10,12,.72);border-bottom:1px solid var(--line)}
.top-in{max-width:1320px;margin:0 auto;padding:12px 28px;display:flex;align-items:center;gap:16px}
.brand{display:flex;align-items:center;gap:12px;min-width:0}
.brand svg{width:38px;height:38px;filter:drop-shadow(0 0 18px rgba(45,212,191,.25))}
.brand b{display:block;color:var(--ink);font-size:15px;font-weight:700;letter-spacing:.2px}
.brand small{display:block;color:var(--faint);font-size:11.5px;letter-spacing:.3px}
.grow{flex:1}
.pill{display:inline-flex;align-items:center;gap:8px;height:32px;padding:0 12px;border-radius:99px;border:1px solid var(--line2);
  background:var(--panel);color:var(--dim);font-size:12.5px;white-space:nowrap}
.pill .dot{width:8px;height:8px;border-radius:50%;background:var(--faint)}
.pill.on .dot{background:var(--ok);box-shadow:0 0 0 0 rgba(52,211,153,.6);animation:pulse 2.2s infinite}
.pill.off .dot{background:var(--bad)}
.pill .sep{opacity:.35}
@keyframes pulse{0%{box-shadow:0 0 0 0 rgba(52,211,153,.55)}70%{box-shadow:0 0 0 7px rgba(52,211,153,0)}100%{box-shadow:0 0 0 0 rgba(52,211,153,0)}}
.seg{display:inline-flex;border:1px solid var(--line2);border-radius:99px;overflow:hidden;height:32px}
.seg button{border:0;background:transparent;color:var(--dim);padding:0 11px;font:inherit;font-size:12.5px;cursor:pointer}
.seg button.on{background:var(--teal-dim);color:var(--teal)}

/* ── buttons ── */
button{font:inherit}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:7px;height:36px;padding:0 14px;border-radius:10px;
  border:1px solid var(--line2);background:var(--panel2);color:var(--ink);font-weight:600;font-size:13px;cursor:pointer;
  transition:background .15s,border-color .15s,transform .15s,box-shadow .2s;white-space:nowrap}
.btn:hover:not(:disabled){background:var(--panel3);border-color:rgba(255,255,255,.18)}
.btn:active:not(:disabled){transform:translateY(1px)}
.btn:disabled{opacity:.4;cursor:not-allowed}
.btn.primary{border:0;color:#04201c;background:linear-gradient(135deg,#5eead4,#2dd4bf 45%,#22d3ee);box-shadow:0 6px 24px -6px rgba(45,212,191,.55)}
.btn.primary:hover:not(:disabled){filter:brightness(1.06);box-shadow:0 8px 30px -6px rgba(45,212,191,.7)}
.btn.sm{height:30px;padding:0 11px;font-size:12.5px;border-radius:8px}
.btn.ghost{background:transparent}
.btn.danger{color:var(--bad);border-color:rgba(248,113,113,.3);background:transparent}
.btn.danger:hover:not(:disabled){background:var(--bad-dim)}
.btn.warn{color:var(--warn);border-color:rgba(251,191,36,.28);background:transparent}
.btn.warn:hover:not(:disabled){background:var(--warn-dim)}
.ib{width:32px;height:32px;padding:0;border-radius:9px;display:inline-flex;align-items:center;justify-content:center;border:1px solid transparent;
  background:transparent;color:var(--dim);cursor:pointer;transition:all .15s}
.ib:hover{background:var(--panel3);color:var(--ink);border-color:var(--line2)}
.ib.del:hover{color:var(--bad);background:var(--bad-dim);border-color:rgba(248,113,113,.25)}

/* ── layout ── */
.wrap{max-width:1320px;margin:0 auto;padding:26px 28px 80px}
.hero{display:flex;align-items:flex-end;justify-content:space-between;gap:20px;margin:6px 0 22px}
.hero h1{font-size:28px;line-height:1.2;color:var(--ink);font-weight:750;letter-spacing:-.4px}
.hero h1 span{background:linear-gradient(90deg,#5eead4,#22d3ee);-webkit-background-clip:text;background-clip:text;color:transparent}
.hero p{color:var(--dim);margin-top:6px;max-width:640px}
.stats{display:grid;grid-template-columns:repeat(4,1fr);gap:14px;margin-bottom:22px}
.stat{position:relative;overflow:hidden;background:linear-gradient(180deg,var(--panel2),var(--panel));border:1px solid var(--line);border-radius:var(--r);padding:16px 18px}
.stat .k{display:flex;align-items:center;gap:8px;color:var(--dim);font-size:12px;font-weight:600;text-transform:uppercase;letter-spacing:.7px}
body[dir=rtl] .stat .k{letter-spacing:0}
body[dir=rtl] .stat .v{text-align:right}
.stat .k svg{color:var(--teal)}
.stat .v{direction:ltr;unicode-bidi:isolate;margin-top:8px;color:var(--ink);font-size:28px;font-weight:750;letter-spacing:-.5px;font-variant-numeric:tabular-nums}
.stat .v small{font-size:14px;color:var(--faint);font-weight:600;margin-inline-start:4px}
.stat .s{color:var(--faint);font-size:12px;margin-top:2px}
.spark{position:absolute;inset-inline-end:14px;bottom:14px;display:flex;align-items:flex-end;gap:2px;height:34px}
.spark i{display:block;width:4px;border-radius:2px;background:var(--teal);opacity:.75}
.spark i.f{background:var(--bad)}
.grid{display:grid;grid-template-columns:minmax(0,1fr) 400px;gap:20px;align-items:start}
.col{display:flex;flex-direction:column;gap:20px;min-width:0}
.panel{background:linear-gradient(180deg,rgba(16,26,30,.9),rgba(12,20,23,.9));border:1px solid var(--line);border-radius:var(--r-lg);padding:20px}
.ph{display:flex;align-items:center;gap:10px;margin-bottom:4px}
.ph h2{font-size:15.5px;color:var(--ink);font-weight:700}
.ph .tag{font-size:11px;color:var(--teal);background:var(--teal-dim);padding:2px 8px;border-radius:99px;font-weight:700}
.psub{color:var(--dim);font-size:13px;margin-bottom:16px}

/* ── models ── */
.toolbar{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-bottom:14px}
.search{flex:1;min-width:200px;position:relative}
.search svg{position:absolute;inset-inline-start:12px;top:50%;transform:translateY(-50%);color:var(--faint)}
.search input{padding-inline-start:36px}
#count{color:var(--faint);font-size:12.5px;padding:0 4px;font-variant-numeric:tabular-nums}
.models{display:flex;flex-direction:column;gap:10px}
.card{display:grid;grid-template-columns:auto minmax(0,1fr) auto;align-items:center;gap:14px;padding:14px 14px 14px 16px;border-radius:var(--r);
  background:var(--panel);border:1px solid var(--line);transition:border-color .2s,transform .2s var(--ease),background .2s;animation:rise .35s var(--ease) both}
.card:hover{border-color:rgba(45,212,191,.28);background:var(--panel2)}
.card.off{opacity:.55}
.card.off:hover{opacity:.85}
.card.testing{border-color:rgba(45,212,191,.5);box-shadow:0 0 0 3px rgba(45,212,191,.08)}
@keyframes rise{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}
.av{width:42px;height:42px;border-radius:12px;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:13px;color:#fff;
  letter-spacing:.3px;position:relative;box-shadow:inset 0 0 0 1px rgba(255,255,255,.12)}
.av .hd{position:absolute;inset-inline-end:-3px;bottom:-3px;width:12px;height:12px;border-radius:50%;border:2px solid var(--panel);background:var(--faint)}
.av .hd.pass{background:var(--ok)}.av .hd.fail{background:var(--bad)}.av .hd.run{background:var(--teal);animation:pulse 1s infinite}
.mi{min-width:0}
.mn{display:flex;align-items:center;gap:8px;flex-wrap:wrap;color:var(--ink);font-weight:650;font-size:14.5px}
.chip{font-size:10.5px;font-weight:700;text-transform:uppercase;letter-spacing:.6px;padding:2px 7px;border-radius:6px;background:var(--panel3);color:var(--dim);border:1px solid var(--line)}
.chip.off{color:var(--warn);border-color:rgba(251,191,36,.25);background:var(--warn-dim)}
.chip.pass{color:var(--ok);border-color:rgba(52,211,153,.25);background:var(--ok-dim)}
.chip.fail{color:var(--bad);border-color:rgba(248,113,113,.25);background:var(--bad-dim)}
.md{display:flex;gap:6px 14px;flex-wrap:wrap;margin-top:3px;color:var(--faint);font:12px/1.5 var(--mono)}
.md span{display:inline-flex;align-items:center;gap:5px;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:100%}
.md svg{width:12px;height:12px}
.acts{display:flex;align-items:center;gap:4px}
.tg{position:relative;width:38px;height:22px;border-radius:99px;border:0;cursor:pointer;background:#24333a;transition:background .2s;margin:0 6px;flex:none}
.tg:after{content:"";position:absolute;top:3px;inset-inline-start:3px;width:16px;height:16px;border-radius:50%;background:#cfdcdc;transition:transform .22s var(--ease)}
.tg.on{background:var(--teal2)}
.tg.on:after{transform:translateX(16px);background:#fff}
body[dir=rtl] .tg.on:after{transform:translateX(-16px)}
.empty{text-align:center;color:var(--dim);padding:42px 16px;border:1px dashed var(--line2);border-radius:var(--r);font-weight:600}
.empty svg{width:34px;height:34px;display:block;margin:0 auto 12px;color:var(--teal);opacity:.8}
.empty p{color:var(--faint);font-weight:400;font-size:13px;margin-top:4px}

/* ── switches (router panel) ── */
.opt{display:flex;gap:14px;align-items:flex-start;padding:14px 0;border-top:1px solid var(--line)}
.opt:first-of-type{border-top:0;padding-top:4px}
.opt .ot{flex:1;min-width:0}
.opt b{color:var(--ink);font-weight:650;display:flex;align-items:center;gap:8px}
.opt p{color:var(--dim);font-size:12.5px;margin-top:3px}
.state{font-size:10.5px;font-weight:800;padding:1px 7px;border-radius:6px;letter-spacing:.5px}
.state.on{color:var(--ok);background:var(--ok-dim)}.state.off{color:var(--faint);background:var(--panel3)}.state.unknown{color:var(--faint);background:var(--panel3)}
.switch{position:relative;display:inline-block;width:44px;height:26px;flex:none;margin-top:2px}
.switch input{position:absolute;opacity:0;width:100%;height:100%;margin:0;cursor:pointer;z-index:2}
.switch .track{position:absolute;inset:0;border-radius:99px;background:#24333a;transition:background .2s}
.switch .knob{position:absolute;top:3px;inset-inline-start:3px;width:20px;height:20px;border-radius:50%;background:#cfdcdc;transition:transform .22s var(--ease);box-shadow:0 2px 6px rgba(0,0,0,.4)}
.switch input:checked~.track{background:linear-gradient(135deg,#14b8a6,#0891b2)}
.switch input:checked~.knob{transform:translateX(18px);background:#fff}
body[dir=rtl] .switch input:checked~.knob{transform:translateX(-18px)}
.switch input:focus-visible~.track{outline:2px solid var(--teal);outline-offset:2px}
.ara-stats{display:none;margin-top:8px;font:11.5px/1.6 var(--mono);color:var(--teal);background:var(--teal-dim);border-radius:8px;padding:6px 9px}
.ara-stats .sep{opacity:.4;margin:0 6px}
.check{display:flex;align-items:center;gap:8px;color:var(--dim);font-size:12.5px;cursor:pointer;margin-top:4px}
.check input{accent-color:var(--teal2);width:15px;height:15px}

/* ── team ── */
.team-sum{display:flex;gap:8px;flex-wrap:wrap;margin:2px 0 10px}
.team-sum .pill{font:12px var(--mono);color:var(--text);background:var(--panel3);padding:3px 9px;border-radius:7px}
.team-sum .pill b{color:var(--ink)}
.team-sum .pill.live b{color:var(--ok)}
.agent{display:grid;grid-template-columns:10px minmax(0,1fr) auto;gap:10px;align-items:center;padding:8px 12px;border-radius:10px;background:var(--panel);border:1px solid var(--line);margin-bottom:6px}
.agent .dot{width:9px;height:9px;border-radius:50%;background:var(--faint)}
.agent.busy .dot{background:var(--ok);box-shadow:0 0 0 0 rgba(52,211,153,.6);animation:pulse 1.4s infinite}
@keyframes pulse{0%{box-shadow:0 0 0 0 rgba(52,211,153,.55)}70%{box-shadow:0 0 0 7px rgba(52,211,153,0)}100%{box-shadow:0 0 0 0 rgba(52,211,153,0)}}
.agent .lb{color:var(--text);font-size:12.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.agent .sub{color:var(--faint);font:11px var(--mono);margin-top:2px}
.agent .sub .lead{color:var(--teal)}
.agent .n{color:var(--faint);font:11px var(--mono);white-space:nowrap}
.lanes{display:flex;align-items:center;gap:10px;margin-top:10px;color:var(--dim);font-size:12.5px}
.lanes .hint{margin-top:0}
.lanes input{width:64px;background:var(--panel2);border:1px solid var(--line);color:var(--ink);border-radius:8px;padding:5px 8px;font:13px var(--mono)}

/* ── activity ── */
.feed{display:flex;flex-direction:column;gap:6px;max-height:420px;overflow:auto;padding-inline-end:2px}
.ev{display:grid;grid-template-columns:3px minmax(0,1fr) auto;gap:12px;align-items:center;padding:9px 12px 9px 0;border-radius:10px;background:var(--panel);border:1px solid var(--line);animation:rise .3s var(--ease) both}
body[dir=rtl] .ev{padding:9px 0 9px 12px}
.ev .bar{align-self:stretch;border-radius:3px;background:var(--ok)}
.ev.bad .bar{background:var(--bad)}
.ev.sw .bar{background:var(--warn)}
.ev .path{display:flex;align-items:center;gap:8px;flex-wrap:wrap;min-width:0;color:var(--text);font-size:13px}
.ev .path .ask{color:var(--dim)}
.ev .path .fin{color:var(--ink);font-weight:650}
.ev.bad .path .fin{color:var(--bad)}
.ev .path svg{width:14px;height:14px;color:var(--faint)}
body[dir=rtl] .ev .path svg{transform:scaleX(-1)}
.ev .meta{display:flex;gap:6px;align-items:center;color:var(--faint);font:11.5px var(--mono);white-space:nowrap}
.ev .meta .lat{color:var(--text);background:var(--panel3);padding:1px 7px;border-radius:6px}
.ev .det{grid-column:2/4;color:var(--faint);font-size:12px;margin-top:-2px}
.ev .det .x{color:var(--bad)}
.gd{margin-top:12px;border-top:1px solid var(--line);padding-top:12px}
.gd>b{display:flex;align-items:center;gap:8px;color:var(--ink);font-weight:650;font-size:13px}
.gd>p{color:var(--dim);font-size:12px;margin-top:3px}
.gd textarea{margin-top:8px;min-height:84px}
.gf{display:grid;grid-template-columns:110px minmax(0,1fr);gap:6px 10px;align-items:center;margin-top:8px;font-size:12.5px;color:var(--dim)}
.gf select,.gf input{height:32px;font-size:12.5px;padding:0 8px}
.gl{margin-top:8px;display:flex;flex-direction:column;gap:5px;max-height:180px;overflow:auto}
.gl div{font:11.5px var(--mono);color:var(--text);background:var(--panel2);border:1px solid var(--line);border-radius:8px;padding:5px 8px;overflow-wrap:anywhere}
.gl div i{font-style:normal;color:var(--faint)}
.gl div.deny{border-color:rgba(248,113,113,.35)}
.gl div.ask{border-color:rgba(251,191,36,.3)}
.meter{height:8px;border-radius:99px;background:var(--panel3);overflow:hidden;margin-top:8px}
.meter i{display:block;height:100%;background:var(--teal);border-radius:99px;transition:width .3s}
.meter i.warn{background:#fbbf24}.meter i.over{background:var(--bad)}
.gsum{display:flex;justify-content:space-between;font:12px var(--mono);color:var(--dim);margin-top:6px}
.gstate{font-size:10.5px;font-weight:700;padding:1px 7px;border-radius:6px;background:var(--panel3);color:var(--faint)}
.gstate.on{color:var(--ok);background:rgba(52,211,153,.12)}
details.gb summary{cursor:pointer;color:var(--faint);font-size:12px;margin-top:8px}
.badge.n{color:#fbbf24;background:rgba(251,191,36,.12)}
.badge{font-size:10.5px;font-weight:700;color:var(--teal);background:var(--teal-dim);padding:1px 7px;border-radius:6px}

/* ── forms ── */
label.l{display:block;color:var(--dim);font-size:12px;font-weight:650;margin:14px 0 6px}
label.l b{color:var(--bad)}
input,select,textarea{width:100%;height:40px;padding:0 12px;border-radius:10px;border:1px solid var(--line2);background:#081013;color:var(--ink);
  font:inherit;font-size:13.5px;outline:none;transition:border-color .15s,box-shadow .15s}
textarea{height:auto;padding:10px 12px;font:12px/1.6 var(--mono);resize:vertical;color:var(--text);white-space:pre;overflow:auto}
input:focus,select:focus,textarea:focus{border-color:rgba(45,212,191,.6);box-shadow:0 0 0 3px rgba(45,212,191,.12)}
input::placeholder{color:var(--faint)}
input[readonly]{color:var(--text);font-family:var(--mono);font-size:12.5px}
select{appearance:none;-webkit-appearance:none;cursor:pointer;
  background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%238a9b9e' stroke-width='2'%3E%3Cpath d='M6 9l6 6 6-6'/%3E%3C/svg%3E");
  background-repeat:no-repeat;background-size:16px;background-position:right 12px center;padding-inline-end:36px}
body[dir=rtl] select{background-position:left 12px center}
.frow{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.kw{position:relative}
.kw input{padding-inline-end:70px}
.kw .btn{position:absolute;inset-inline-end:5px;top:5px;height:30px}
.row{display:flex;gap:8px;align-items:center;margin-top:16px;flex-wrap:wrap}
.hint{color:var(--faint);font-size:12px;margin-top:12px}
.ok{color:var(--ok)}.bad{color:var(--bad)}
#testResult{margin-top:12px;font-size:13px}
#testResult:empty{display:none}
.catrow{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px}
#catBox{margin-top:8px;font-size:12.5px;color:var(--dim)}
#catBox:empty{display:none}
#catBox .mc{display:inline-block;margin:4px 4px 0 0;padding:3px 8px;border-radius:7px;border:1px solid var(--line2);background:var(--panel);color:var(--ink);font-size:11.5px;cursor:pointer;direction:ltr}
#catBox .mc:hover{border-color:var(--teal)}
#catBox .mc.free::after{content:" free";color:var(--teal);font-weight:700}
#catBox .srv{margin-top:8px}
#status:empty{display:none}
#status{margin-bottom:12px;font-size:13px;padding:9px 12px;border-radius:10px;background:var(--panel);border:1px solid var(--line)}
.copy{display:flex;gap:6px;align-items:center}
.copy input{flex:1}

/* ── drawer ── */
.scrim{position:fixed;inset:0;background:rgba(2,6,8,.6);backdrop-filter:blur(3px);opacity:0;pointer-events:none;transition:opacity .25s;z-index:40}
.drawer{position:fixed;top:0;bottom:0;inset-inline-end:0;width:min(520px,100vw);z-index:41;background:var(--bg2);border-inline-start:1px solid var(--line2);
  transform:translateX(105%);transition:transform .32s var(--ease);display:flex;flex-direction:column;box-shadow:-30px 0 80px rgba(0,0,0,.5)}
body[dir=rtl] .drawer{transform:translateX(-105%)}
body.dr .scrim{opacity:1;pointer-events:auto}
body.dr .drawer{transform:none}
.dh{display:flex;align-items:center;gap:10px;padding:18px 22px;border-bottom:1px solid var(--line)}
.dh h2{flex:1;color:var(--ink);font-size:16px}
.db{padding:6px 22px 22px;overflow:auto;flex:1}
.df{padding:14px 22px;border-top:1px solid var(--line);display:flex;gap:8px;align-items:center}
.provs{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-top:4px}
.pv{display:flex;flex-direction:column;align-items:center;gap:6px;padding:10px 4px;border-radius:11px;border:1px solid var(--line2);background:var(--panel);
  color:var(--dim);font-size:11.5px;cursor:pointer;transition:all .15s;text-align:center;line-height:1.25}
.pv .av{width:30px;height:30px;border-radius:9px;font-size:11px}
.pv:hover{border-color:rgba(255,255,255,.2);color:var(--ink)}
.pv.on{border-color:var(--teal);background:var(--teal-dim);color:var(--ink);box-shadow:0 0 0 3px rgba(45,212,191,.08)}
#provider{display:none}

/* ── toast ── */
#toast{position:fixed;bottom:24px;left:50%;transform:translate(-50%,20px);opacity:0;pointer-events:none;z-index:60;transition:all .25s var(--ease);
  background:#0f1b1f;border:1px solid var(--line2);color:var(--ink);padding:10px 16px;border-radius:12px;font-size:13px;box-shadow:0 12px 40px rgba(0,0,0,.5);max-width:90vw}
#toast.show{opacity:1;transform:translate(-50%,0)}
#toast.ok{border-color:rgba(52,211,153,.35)}#toast.bad{border-color:rgba(248,113,113,.4)}
.spin{display:inline-block;width:14px;height:14px;border:2px solid rgba(45,212,191,.25);border-top-color:var(--teal);border-radius:50%;animation:sp .7s linear infinite;vertical-align:-2px}
@keyframes sp{to{transform:rotate(360deg)}}
.foot{margin-top:28px;color:var(--faint);font-size:12px;display:flex;gap:14px;flex-wrap:wrap;justify-content:center}
.foot code{font-family:var(--mono);color:var(--dim)}
kbd{font:11px var(--mono);padding:1px 6px;border-radius:5px;border:1px solid var(--line2);background:var(--panel2);color:var(--dim)}

@media (max-width:1100px){.grid{grid-template-columns:1fr}.stats{grid-template-columns:repeat(2,1fr)}}
@media (max-width:640px){#custLink span{display:none}.wrap,.top-in{padding-left:16px;padding-right:16px}.top-in{gap:10px}.brand small{display:none}.brand b{white-space:nowrap}#addBtn{width:36px;padding:0}#addBtn span{display:none}.toolbar .search{flex-basis:100%}.hide-sm{display:none!important}.frow{grid-template-columns:1fr}
  .card{grid-template-columns:auto minmax(0,1fr)}.acts{grid-column:1/3;justify-content:flex-end}.provs{grid-template-columns:repeat(3,1fr)}.hero{flex-direction:column;align-items:flex-start}}
@media (prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}

/* ARA Gateway design system: product identity, compact workspace navigation. */
:root{
  --bg:#081721; --bg2:#0c202d; --panel:#102732; --panel2:#142f3b; --panel3:#193b47;
  --line:rgba(176,216,222,.13); --line2:rgba(176,216,222,.23);
  --ink:#f3fbfc; --text:#d2e3e6; --dim:#b0c8cd; --faint:#94b1b8;
  --teal:#67e1d9; --teal2:#29c8c0; --cyan:#75d9ee; --teal-dim:rgba(75,211,204,.12);
  --r:12px; --r-sm:8px; --r-lg:16px;
}
.bg{background:radial-gradient(900px 600px at 50% -20%,rgba(29,133,145,.13),transparent 65%)}
.bg:after{display:none}
.top{background:rgba(8,23,33,.96);border-color:var(--line2)}
.top-in{max-width:none;min-height:74px;padding:10px 24px;gap:12px}
.brand__mark{display:grid;place-items:center;width:42px;height:42px;padding:6px;flex:none;border-radius:11px;background:#e5f8f7}
.brand__mark svg{width:100%;height:100%;filter:none}
.brand b{font-size:15px;white-space:nowrap}
.brand small{color:#a9c4cb;letter-spacing:0}
.workspace{display:grid;grid-template-columns:230px minmax(0,1fr);max-width:1800px;margin:auto}
.workspace .wrap{width:100%;max-width:none;margin:0;padding:30px clamp(22px,3vw,48px) 80px;min-width:0}
.side{position:sticky;top:74px;height:calc(100vh - 74px);align-self:start;padding:28px 14px;display:flex;flex-direction:column;gap:4px;border-inline-end:1px solid var(--line);background:#0b1d27}
.side__intro{display:grid;gap:4px;padding:0 12px 22px;color:var(--faint);font-size:11px;letter-spacing:.08em}
.side__intro b{font-size:14px;letter-spacing:0;color:var(--ink)}
.side__link{display:flex;align-items:center;gap:11px;min-height:42px;padding:0 12px;border-radius:9px;color:var(--dim);font-size:13px;font-weight:600}
.side__link:hover,.side__link:focus-visible{background:var(--panel2);color:var(--ink)}
.side__link--active{background:var(--teal-dim);color:var(--teal)}
.side__link svg{width:18px;height:18px}
.side__footer{margin-top:auto;padding:18px 12px 4px;border-top:1px solid var(--line);display:grid;gap:3px;color:var(--ink);font-size:12px;font-weight:700}
.side__footer small{font-weight:400;color:var(--dim)}
body[dir=rtl] .side__intro{letter-spacing:0}
.workspace [id]{scroll-margin-top:92px}
.hero{margin:2px 0 26px;padding:0 0 24px;border-bottom:1px solid var(--line)}
.hero h1{font-size:clamp(25px,2.5vw,34px);font-weight:700}
.hero h1 span{background:none;color:var(--teal)}
.hero p{color:var(--dim);max-width:700px}
.stats{gap:12px;margin-bottom:22px}
.stat{background:#102b37;border-color:var(--line2);box-shadow:none;padding:17px 18px}
.stat .k{color:var(--dim);letter-spacing:0;text-transform:none;font-size:13px}
.stat .v{font-size:27px}.stat .s{color:var(--dim)}
.panel{background:#0e2531;border-color:var(--line2);box-shadow:none}
.ph{gap:10px}.ph>svg{width:19px;height:19px;color:var(--teal)}
.ph h2{font-size:16px}.psub{color:var(--dim)}
.card{background:#102c38;border-color:var(--line2);animation:none}
.card:hover{border-color:rgba(99,229,218,.52);background:#143542;transform:none}
.btn.primary{background:#68e2d9;color:#062b2e;box-shadow:none}
.btn.primary:hover:not(:disabled){background:#9ef2ec;filter:none;box-shadow:none}
.btn,.ib,.seg button{min-height:36px}
:focus-visible{outline:3px solid #79ece2;outline-offset:2px}
.switch input:focus-visible + .track{outline:3px solid #79ece2;outline-offset:3px}
@media(max-width:1200px){.top-in{padding-inline:18px}.top-in #custLink span,.top-in #phoneLink span{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}.top-in #custLink,.top-in #phoneLink{width:36px;padding:0}}
@media(max-width:1000px){.workspace{display:block}.side{position:relative;top:auto;height:auto;display:flex;flex-direction:row;overflow-x:auto;gap:4px;padding:10px 16px;border-inline-end:0;border-bottom:1px solid var(--line);scrollbar-width:thin}.side__intro,.side__footer{display:none}.side__link{flex:none;white-space:nowrap;padding-inline:12px}.workspace .wrap{padding:24px 20px 70px}}
.side__footer { display:flex;align-items:center;gap:10px; }
.side__footer>div{display:grid;gap:3px}.side__team-mark{width:34px;height:34px;display:grid;place-items:center;background:#e5f8f7;border-radius:8px;padding:5px;flex:none}.side__team-mark svg{width:100%;height:100%}
.side__link--external{display:none}
@media(max-width:1000px){.side__footer{display:none}}
@media(max-width:700px){.top-in--secondary{flex-wrap:wrap;row-gap:8px}.top-in--secondary .nav{order:3;width:100%;max-width:100%;overflow-x:auto;justify-content:flex-start;flex:none;scrollbar-width:thin}.top-in--secondary .nav a{flex:none}.top-in--secondary .grow{flex:1}}
@media(max-width:640px){.top-in #custLink,.top-in #phoneLink{display:none}.side__link--external{display:flex}.brand__product{display:none}.top-in{gap:7px;padding-inline:12px}.brand{gap:7px}.brand__mark{width:36px;height:36px}.brand b{font-size:12px}.brand small{display:block;font-size:10px}.seg button{padding-inline:7px}.top-in #addBtn{width:36px}.workspace .wrap{padding-inline:14px}.stats{gap:8px}.stat{padding:14px}.hero h1{font-size:25px}}

/* First-run guide is informational: no automatic tests or provider requests. */
.first-run{border:1px solid var(--line2);border-radius:var(--r);padding:20px;margin:0 0 20px;background:#102c38}
.first-run summary{cursor:pointer;color:#b6f5ef;font-size:15px;font-weight:700;list-style-position:inside}
.first-run p{color:var(--dim);font-size:13px;margin:10px 0;line-height:1.6}
.first-run ol{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;list-style:none;padding:0;margin:14px 0}
.first-run li{border:1px solid var(--line);border-radius:9px;padding:12px;font-size:13px;line-height:1.5;min-width:0}
.first-run li b{color:#b6f5ef;display:block;margin-bottom:4px}.first-run__actions{display:flex;gap:12px;align-items:center;flex-wrap:wrap}.first-run a{color:#96eee6}
.first-run__warning{border-inline-start:3px solid #e8bf72;padding-inline-start:10px}
.first-progress{margin:14px 0;padding:12px;border:1px solid var(--line);border-radius:9px}
.first-progress summary{font-size:13px}.first-progress__grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,220px),1fr));gap:10px;margin-top:12px}
.first-progress__grid label{display:flex;flex-direction:column;gap:5px;color:var(--text);font-size:13px}
.first-progress__grid select{width:100%;padding:8px;border:1px solid var(--line2);border-radius:6px;background:#10212b;color:#fff;font:inherit}
.first-progress__grid select:focus-visible{outline:2px solid #96eee6;outline-offset:2px}
@media(max-width:900px){.first-run ol{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media(max-width:480px){.first-run ol{grid-template-columns:1fr}}
`;

export const ICON: Record<string, string> = {
  boxes: '<path d="M2.97 12.92A2 2 0 0 0 2 14.63v3.24a2 2 0 0 0 .97 1.71l3 1.8a2 2 0 0 0 2.06 0L12 19v-5.5l-5-3z" /> <path d="m7 16.5-4.74-2.85" /> <path d="m7 16.5 5-3" /> <path d="M7 16.5v5.17" /> <path d="M12 13.5V19l3.97 2.38a2 2 0 0 0 2.06 0l3-1.8a2 2 0 0 0 .97-1.71v-3.24a2 2 0 0 0-.97-1.71L17 10.5z" /> <path d="m17 16.5-5-3" /> <path d="m17 16.5 4.74-2.85" /> <path d="M17 16.5v5.17" /> <path d="M7.97 4.42A2 2 0 0 0 7 6.13v4.37l5 3 5-3V6.13a2 2 0 0 0-.97-1.71l-3-1.8a2 2 0 0 0-2.06 0z" /> <path d="M12 8 7.26 5.15" /> <path d="m12 8 4.74-2.85" /> <path d="M12 13.5V8" />',
  home: '<path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8" /> <path d="M3 10a2 2 0 0 1 .709-1.528l7-6a2 2 0 0 1 2.582 0l7 6A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />',
  plus: '<path d="M5 12h14" /> <path d="M12 5v14" />',
  search: '<path d="m21 21-4.34-4.34" /> <circle cx="11" cy="11" r="8" />',
  bolt: '<path d="M15.914 4a1.5 1.5 0 0 0-2.474-1.561l-9 9A1.5 1.5 0 0 0 5.5 14h4.002a.5.5 0 0 1 .471.666L8.086 20a1.5 1.5 0 0 0 2.475 1.56l9-9A1.5 1.5 0 0 0 18.5 10h-3.997a.5.5 0 0 1-.472-.667z" />',
  copy: '<rect width="14" height="14" x="8" y="8" rx="2" ry="2" /> <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />',
  trash: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/>',
  refresh: '<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" /> <path d="M21 3v5h-5" /> <path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16" /> <path d="M8 16H3v5" />',
  x: '<path d="M18 6 6 18" /> <path d="m6 6 12 12" />',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  cube: '<path d="M12 2l9 5v10l-9 5-9-5V7z"/><path d="M12 22V12M21 7l-9 5-9-5"/>',
  route: '<path d="M9 5h8.5a1 1 0 0 1 0 7h-11a1 1 0 0 0 0 7H15" /> <circle cx="18" cy="19" r="3" /> <circle cx="6" cy="5" r="3" />',
  check: '<path d="M20 6L9 17l-5-5"/>',
  clock: '<circle cx="12" cy="12" r="10" /> <path d="M12 6v6l4 2" />',
  key: '<path d="M2.586 17.414A2 2 0 0 0 2 18.828V21a1 1 0 0 0 1 1h3a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h1a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h.172a2 2 0 0 0 1.414-.586l.814-.814a6.5 6.5 0 1 0-4-4z" /> <circle cx="16.5" cy="7.5" r=".5" fill="currentColor" />',
  link: '<path d="M10 14a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1"/><path d="M14 10a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1"/>',
  sliders: '<path d="M10 5H3" /> <path d="M12 19H3" /> <path d="M14 3v4" /> <path d="M16 17v4" /> <path d="M21 12h-9" /> <path d="M21 19h-5" /> <path d="M21 5h-7" /> <path d="M8 10v4" /> <path d="M8 12H3" />',
  pulse: '<path d="M22 12h-2.48a2 2 0 0 0-1.93 1.46l-2.35 8.36a.25.25 0 0 1-.48 0L9.24 2.18a.25.25 0 0 0-.48 0l-2.35 8.36A2 2 0 0 1 4.49 12H2" />',
  shield: '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" /> <path d="m9 12 2 2 4-4" />',
  team: '<path d="M18 21a8 8 0 0 0-16 0" /> <circle cx="10" cy="8" r="5" /> <path d="M22 20c0-3.37-2-6.5-4-8a5 5 0 0 0-.45-8.3" />',
};
const icon = (n: string): string => `<svg class="i" aria-hidden="true" viewBox="0 0 24 24">${ICON[n]}</svg>`;

export function renderDashboardPage(providers: PageProvider[], version: string): string {
  const providerOptions = providers.map((p) => `<option value="${p.id}">${p.label}</option>`).join('');
  const boot = JSON.stringify({
    version,
    providers: providers.map((p) => ({ id: p.id, label: p.label, url: p.url, needsKey: p.needsKey })),
    icons: ICON,
  }).replace(/</g, '\\u003c');

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="dark">
<title>ARA Gateway</title>
<link rel="icon" href="${FAVICON}">
<style>${CSS}</style>
</head>
<body>
<div class="bg" aria-hidden="true"></div>

<header class="top">
  <div class="top-in">
    <div class="brand"><span class="brand__mark">${LOGO_SVG}</span><div><b dir="ltr"><span class="brand__product">Antigravity </span>Gateway</b><small>by ARA TM · v${version}</small></div></div>
    <div class="grow"></div>
    <span class="pill hide-sm" id="health"><span class="dot"></span><span id="healthText">…</span></span>
    <a class="btn sm ghost" href="/dashboard/customize" id="custLink">${icon('link')}<span data-i18n="navCustom">MCP · Skills · Agents</span></a>
    <a class="btn sm ghost" href="/dashboard/phone" id="phoneLink">${icon('bolt')}<span data-i18n="navPhone">Phone · Memory · Tokens</span></a>
    <div class="seg" role="group" aria-label="Language"><button data-lang="en">EN</button><button data-lang="fa">فا</button></div>
    <button id="addBtn" class="btn primary" aria-label="Add model" data-i18n-aria="addModel">${icon('plus')}<span data-i18n="addModel">Add model</span></button>
  </div>
</header>

<div class="workspace">
<nav class="side" aria-label="Gateway sections">
  <div class="side__intro"><span data-i18n="sideWorkspace">WORKSPACE</span><b>ARA Gateway</b></div>
  <a href="#overview" class="side__link">${icon('home')}<span data-i18n="sideOverview">Overview</span></a>
  <a href="#modelPanel" class="side__link">${icon('boxes')}<span data-i18n="models">Models</span></a>
  <a href="#activityPanel" class="side__link">${icon('pulse')}<span data-i18n="activity">Routing activity</span></a>
  <a href="#routerPanel" class="side__link">${icon('route')}<span data-i18n="router">Router</span></a>
  <a href="#guardsPanel" class="side__link">${icon('shield')}<span data-i18n="guards">Guards</span></a>
  <a href="#teamPanel" class="side__link">${icon('team')}<span data-i18n="team">Team work</span></a>
  <a href="#gatewayPanel" class="side__link">${icon('key')}<span data-i18n="unified">Unified API key</span></a>
  <a href="/dashboard/customize" class="side__link side__link--external">${icon('link')}<span data-i18n="navCustom">MCP · Skills · Agents</span></a>
  <a href="/dashboard/phone" class="side__link side__link--external">${icon('bolt')}<span data-i18n="navPhone">Phone · Memory · Tokens</span></a>
  <div class="side__footer"><span class="side__team-mark">${TEAM_LOGO_SVG}</span><div><span>ARA TM</span><small data-i18n="sideLocal">Runs on your device</small></div></div>
</nav>
<main class="wrap" id="overview">
  <section class="hero">
    <div>
      <h1 data-i18n-html="heroTitle">Your models, <span>inside Antigravity</span></h1>
      <p data-i18n="heroSub">Configure a provider, test it and look for the model in Antigravity. Compatibility varies.</p>
    </div>
  </section>

  <details class="first-run" id="firstRun" open>
    <summary data-i18n="firstTitle">First model: a practical checklist</summary>
    <p data-i18n="firstIntro">Configuration, provider test, picker visibility and a reply are separate steps.</p>
    <ol>
      <li><b data-i18n="firstStep1">1 · Configure</b><span data-i18n="firstDesc1">Choose a provider and model ID; verify the endpoint and price.</span></li>
      <li><b data-i18n="firstStep2">2 · Test and save</b><span data-i18n="firstDesc2">Test sends a real request; saving does not prove a connection.</span></li>
      <li><b data-i18n="firstStep3">3 · Find in Antigravity</b><span data-i18n="firstDesc3">Look for the enabled model in the picker; compatibility varies.</span></li>
      <li><b data-i18n="firstStep4">4 · Try a reply</b><span data-i18n="firstDesc4">Send a short non-sensitive message and inspect the result.</span></li>
    </ol>
    <details class="first-progress" id="firstRunProgress">
      <summary data-i18n="firstStatusTitle">Optional: mark your progress</summary>
      <p data-i18n="firstStatusNote">Manually marked only; not verified by ARA. Each step is separate. Reset on page reload; progress selections are not sent.</p>
      <div class="first-progress__grid">
        <label for="firstStatus-backup"><span data-i18n="firstStatusBackup">Independent backup</span><select id="firstStatus-backup"><option value="unknown" data-i18n="firstStatusUnknown">Unknown / not attempted</option><option value="done" data-i18n="firstStatusDone">I checked this</option><option value="problem" data-i18n="firstStatusProblem">Problem / failed</option></select></label>
        <label for="firstStatus-install"><span data-i18n="firstStatusInstall">Installation</span><select id="firstStatus-install"><option value="unknown" data-i18n="firstStatusUnknown">Unknown / not attempted</option><option value="done" data-i18n="firstStatusDone">I checked this</option><option value="problem" data-i18n="firstStatusProblem">Problem / failed</option></select></label>
        <label for="firstStatus-provider-test"><span data-i18n="firstStatusTest">Provider test</span><select id="firstStatus-provider-test"><option value="unknown" data-i18n="firstStatusUnknown">Unknown / not attempted</option><option value="done" data-i18n="firstStatusDone">I checked this</option><option value="problem" data-i18n="firstStatusProblem">Problem / failed</option></select></label>
        <label for="firstStatus-save"><span data-i18n="firstStatusSave">Model configuration saved</span><select id="firstStatus-save"><option value="unknown" data-i18n="firstStatusUnknown">Unknown / not attempted</option><option value="done" data-i18n="firstStatusDone">I checked this</option><option value="problem" data-i18n="firstStatusProblem">Problem / failed</option></select></label>
        <label for="firstStatus-picker"><span data-i18n="firstStatusPicker">Model visible in picker</span><select id="firstStatus-picker"><option value="unknown" data-i18n="firstStatusUnknown">Unknown / not attempted</option><option value="done" data-i18n="firstStatusDone">I checked this</option><option value="problem" data-i18n="firstStatusProblem">Problem / failed</option></select></label>
        <label for="firstStatus-reply"><span data-i18n="firstStatusReply">First reply in Antigravity</span><select id="firstStatus-reply"><option value="unknown" data-i18n="firstStatusUnknown">Unknown / not attempted</option><option value="done" data-i18n="firstStatusDone">I checked this</option><option value="problem" data-i18n="firstStatusProblem">Problem / failed</option></select></label>
        <label for="firstStatus-restore"><span data-i18n="firstStatusRestore">Restore, if attempted</span><select id="firstStatus-restore"><option value="unknown" data-i18n="firstStatusUnknown">Unknown / not attempted</option><option value="done" data-i18n="firstStatusDone">I checked this</option><option value="problem" data-i18n="firstStatusProblem">Problem / failed</option></select></label>
      </div>
    </details>
    <p class="first-run__warning" data-i18n="firstWarning">Hosted providers receive the sent data and may charge for tests. New key writes fail if encryption is unavailable; older Base64 values remain readable.</p>
    <div class="first-run__actions"><button type="button" class="btn sm primary" id="firstRunAdd" data-i18n="addModel">Add model</button><a id="firstRunGuide" href="https://github.com/parham7991/ara-antigravity-gateway/blob/main/docs/QUICKSTART.md" data-i18n="firstGuide">Read the guide and risks ↗</a></div>
  </details>

  <section class="stats">
    <div class="stat"><div class="k">${icon('cube')}<span data-i18n="stModels">Models</span></div><div class="v" id="stModels">0</div><div class="s" id="stModelsSub">&nbsp;</div></div>
    <div class="stat"><div class="k">${icon('route')}<span data-i18n="stRequests">Requests</span></div><div class="v" id="stReq">0</div><div class="s" data-i18n="stRecent">recent</div><div class="spark" id="spark"></div></div>
    <div class="stat"><div class="k">${icon('check')}<span data-i18n="stSuccess">Success rate</span></div><div class="v" id="stOk">—</div><div class="s" id="stOkSub">&nbsp;</div></div>
    <div class="stat"><div class="k">${icon('clock')}<span data-i18n="stLatency">Avg. latency</span></div><div class="v" id="stLat">—</div><div class="s" id="stUp">&nbsp;</div></div>
  </section>

  <div class="grid">
    <div class="col">
      <section class="panel" id="modelPanel">
        <div class="ph">${icon('boxes')}<h2 data-i18n="models">Models</h2><span class="tag" id="count"></span></div>
        <p class="psub" data-i18n="modelsSub">Enabled models may appear in Antigravity's picker depending on compatibility. Disabled models stay saved but hidden.</p>
        <div class="toolbar">
          <div class="search">${icon('search')}<input id="search" data-i18n-ph="searchPh" placeholder="Search models, providers, URLs…" autocomplete="off"></div>
          <button class="btn sm" id="testAllBtn">${icon('bolt')}<span data-i18n="testAll">Test all</span></button>
          <button class="btn sm warn" id="disableFailedBtn" disabled>Disable failed (0)</button>
          <button class="btn sm" id="testDisabledBtn" disabled>Test disabled (0)</button>
          <button class="ib" id="refreshBtn" data-i18n-title="refresh" title="Refresh">${icon('refresh')}</button>
        </div>
        <div id="status" aria-live="polite"></div>
        <div id="list" class="models"><div class="empty"><span class="spin"></span></div></div>
      </section>

      <section class="panel" id="activityPanel">
        <div class="ph">${icon('pulse')}<h2 data-i18n="activity">Routing activity</h2><span class="tag" data-i18n="live">live</span></div>
        <p class="psub" data-i18n="activitySub">Who actually answered each request. Antigravity keeps showing the model you picked; switches happen here.</p>
        <div id="routingList" class="feed"><div class="empty">${icon('pulse')}<span data-i18n="noActivity">No requests yet</span><p data-i18n="noActivitySub">Send a message in Antigravity and it shows up here within a few seconds.</p></div></div>
      </section>
    </div>

    <div class="col">
      <section class="panel" id="routerPanel">
        <div class="ph">${icon('sliders')}<h2 data-i18n="router">Router</h2></div>
        <div class="opt">
          <div class="ot"><b><span data-i18n="smartRouter">Smart router &amp; failover</span> <span class="state unknown" id="autoState">…</span></b>
            <p data-i18n="smartRouterSub">Eligible failures can use a configured fallback. Auto selects among available models; results and availability vary.</p></div>
          <label class="switch"><input type="checkbox" id="autoToggle" checked aria-label="Smart router"><span class="track"></span><span class="knob"></span></label>
        </div>
        <div class="opt">
          <div class="ot"><b><span data-i18n="araMode">ARA Mode · context compaction</span> <span class="state unknown" id="araState">…</span></b>
            <p data-i18n="araModeSub">When a chat outgrows a model's window, a judge model drops old tool output that's no longer needed. What stays is kept word for word.</p>
            <div class="ara-stats" id="araStats"></div></div>
          <label class="switch"><input type="checkbox" id="araToggle" checked aria-label="ARA Mode"><span class="track"></span><span class="knob"></span></label>
        </div>
        <div class="opt">
          <div class="ot"><label class="check"><input type="checkbox" id="noticeToggle"><span data-i18n="notice">Show a short "routed to …" note inside answers</span></label></div>
        </div>
        <div class="opt">
          <div class="ot"><label class="check"><input type="checkbox" id="slimToggle" checked><span data-i18n="slim">Slim history: shorten old tool outputs in long chats</span></label>
            <p data-i18n="slimSub">Can shorten older large tool results while preserving recent ones; savings depend on the conversation.</p></div>
        </div>
        <div class="opt">
          <div class="ot"><label class="check"><input type="checkbox" id="accessToggle" checked><span data-i18n="access">Sub-agents get full access (commands and file edits)</span></label>
            <p data-i18n="accessSub">A custom sub-agent without a "tools" list can only read and search. ARA gives it the main agent's working tools for its next start (backup kept) and tells a running one to hand its commands to the main agent instead of looping.</p></div>
        </div>
        <div class="opt">
          <div class="ot"><label class="check"><input type="checkbox" id="loopToggle" checked><span data-i18n="loop">Loop guard: stop repeated tool calls</span></label>
            <p data-i18n="loopSub">When an agent repeats the same call and gets the same answer (status polling, the same failing command), ARA tells it to stop and change approach.</p></div>
        </div>
      </section>

      <section class="panel" id="guardsPanel">
        <div class="ph">${icon('shield')}<h2 data-i18n="guards">Guards</h2><span class="tag">v3.7</span></div>
        <p class="psub" data-i18n="guardsSub">Controls mainly for custom models. Some Google responses may be modified; the optional tool hook can affect Google models too.</p>
        <div class="opt">
          <div class="ot"><label class="check"><input type="checkbox" id="gBrake" checked><span data-i18n="gBrake">Command brake: ask before risky commands</span></label>
            <p data-i18n="gBrakeSub">Matching rules can request approval for selected commands and edits. A recent hook event is not a health check; this is not a sandbox.</p></div>
          <span class="gstate" id="gHook" title="A recent hook event is not a health check">…</span>
        </div>
        <div class="opt">
          <div class="ot"><label class="check"><input type="checkbox" id="gLang" checked><span data-i18n="gLang">Language guard: retry some unexpected scripts</span></label>
            <p data-i18n="gLangSub">Some responses in an unexpected script can trigger a retry or fallback. Detection is not guaranteed.</p></div>
        </div>
        <div class="opt">
          <div class="ot"><label class="check"><input type="checkbox" id="gSlim" checked><span data-i18n="gSlimP">Slim prompt: shorter skill and agent lists</span></label>
            <p data-i18n="gSlimPSub">Can shorten selected skill and agent description blocks when enough space is saved; savings depend on the request.</p></div>
        </div>
        <div class="opt">
          <div class="ot"><label class="check"><input type="checkbox" id="gCache" checked><span data-i18n="gCache">Prompt cache hints</span></label>
            <p data-i18n="gCacheSub">Can add cache hints where supported; pricing and savings depend on the provider.</p></div>
        </div>

        <div class="gd">
          <b data-i18n="gRules">Your brake rules</b>
          <p data-i18n-html="gRulesSub">One per line. <code>ask git push</code> · <code>deny: npm install =&gt; not on my PC</code> · <code>deny path: Modules/Billing</code>. A project can add its own in <code>.agents/ara-guard.txt</code>.</p>
          <textarea id="gRulesTa" rows="4" spellcheck="false" dir="ltr" placeholder="deny: npm install => no installs on my PC&#10;ask: docker compose down&#10;deny path: Modules/Billing"></textarea>
          <details class="gb"><summary id="gBuiltSum">Built-in rules</summary><div class="gl" id="gBuilt"></div></details>
          <div class="gl" id="gBrakes"></div>
        </div>

        <div class="gd">
          <b data-i18n="gRoutes">Task routes</b>
          <p data-i18n-html="gRoutesSub">Send each kind of work to the right model. Empty = the model you picked. In a chat, <code>@ara:model-name</code> picks the model for that turn.</p>
          <div class="gf">
            <span data-i18n="rThink">Hard thinking</span><select id="rThink"></select>
            <span data-i18n="rLong">Long chats</span><select id="rLong"></select>
            <span data-i18n="rLongT">…over tokens</span><input type="number" id="rLongT" min="4000" step="1000" dir="ltr">
            <span data-i18n="rSub">Sub-agents</span><select id="rSub"></select>
            <span data-i18n="rBg">Small talk</span><select id="rBg"></select>
            <span data-i18n="rImg">Images</span><select id="rImg"></select>
          </div>
        </div>

        <div class="gd">
          <b data-i18n="gBudget">Daily budget</b>
          <p data-i18n="gBudgetSub">Optional token limits are off by default and are not a billing cap. Telegram alerts and fallback require configuration; hard stop is optional.</p>
          <div class="meter"><i id="bMeter" style="width:0"></i></div>
          <div class="gsum"><span id="bToday">0</span><span id="bLimit"></span></div>
          <div class="gf">
            <span data-i18n="bDaily">Tokens / day</span><input type="number" id="bDaily" min="0" step="10000" dir="ltr" placeholder="0 = off">
            <span data-i18n="bAlert">Alert at %</span><input type="number" id="bAlert" min="10" max="99" step="5" dir="ltr">
            <span data-i18n="bFall">Then use</span><select id="bFall"></select>
          </div>
          <label class="check"><input type="checkbox" id="bTg"><span data-i18n="bTg">Telegram alert (phone link)</span></label>
          <label class="check"><input type="checkbox" id="bHard"><span data-i18n="bHard">Hard stop when no eligible fallback is left</span></label>
          <p class="hint" data-i18n-html="bPerSub">Per-model limits, one per line: <code>model name = 200000</code></p>
          <textarea id="bPer" rows="2" spellcheck="false" dir="ltr"></textarea>
          <div class="gl" id="bEvents"></div>
        </div>
        <div class="row" style="margin-top:12px"><div class="grow"></div><button class="btn sm primary" id="gSave" data-i18n="gSave">Save guards</button></div>
      </section>

      <section class="panel" id="teamPanel">
        <div class="ph">${icon('team')}<h2 data-i18n="team">Team work</h2><span class="tag" data-i18n="live">live</span></div>
        <p class="psub" data-i18n="teamSub">One chat can split a job between sub-agents that run at the same time. Each agent working right now shows up here.</p>
        <div class="team-sum" id="teamSum"></div>
        <div id="teamList"><div class="empty">${icon('team')}<span data-i18n="teamNone">No agents yet</span><p data-i18n="teamNoneSub">Ask a chat to split the work between sub-agents and run them in parallel.</p></div></div>
        <div class="opt">
          <div class="ot"><label class="check"><input type="checkbox" id="sameModelToggle" checked><span data-i18n="sameModel">Sub-agents use the chat's model</span></label>
            <p data-i18n="sameModelSub">Keeps every sub-agent on your gateway model, even when the chat asks for a "flash" or "pro" helper.</p></div>
        </div>
        <div class="lanes"><span data-i18n="laneLbl">Max parallel requests per model</span><input type="number" id="laneInput" min="0" max="32" step="1" value="0" dir="ltr"><span class="hint" data-i18n="laneHint">0 = no limit</span></div>
      </section>

      <section class="panel" id="gatewayPanel">
        <div class="ph">${icon('key')}<h2 data-i18n="unified">Unified API key</h2></div>
        <p class="psub" data-i18n="unifiedSub">Anthropic-style API for selected clients and configured models; compatibility varies. Unmatched names need Auto Rotation. Images become text placeholders.</p>
        <label class="l" data-i18n="baseUrl">Base URL</label>
        <div class="copy"><input id="gwBase" readonly><button class="ib" data-copy="gwBase" title="Copy">${icon('copy')}</button></div>
        <label class="l" data-i18n="apiKey">API key</label>
        <div class="kw" dir="ltr"><input id="gwKey" readonly type="password"><button type="button" class="btn sm ghost" id="gwShow" data-i18n="show">Show</button></div>
        <label class="l" data-i18n="setup">Setup (new terminal, then run claude)</label>
        <textarea id="gwSnippet" readonly rows="6" spellcheck="false" dir="ltr"></textarea>
        <div class="row">
          <button class="btn sm" id="gwCopy">${icon('copy')}<span data-i18n="copySetup">Copy setup</span></button>
          <div class="grow"></div>
          <button class="btn sm danger" id="gwRegen" data-i18n="regen">Regenerate key</button>
        </div>
        <p class="hint" data-i18n="keyHint">Anyone with this key can use your models. Regenerate it if it leaks.</p>
      </section>
    </div>
  </div>

  <footer class="foot">
    <span>ARA Gateway v${version}</span>
    <span><code>ara doctor</code> · <code>ara logs</code></span>
    <span><kbd>N</kbd> <span data-i18n="kbdAdd">add model</span> · <kbd>/</kbd> <span data-i18n="kbdSearch">search</span></span>
  </footer>
</main>
</div>

<div class="scrim" id="scrim"></div>
<aside class="drawer" id="addPanel" aria-label="Add model" aria-hidden="true">
  <div class="dh"><h2 data-i18n="addTitle">Add a model</h2><button class="ib" id="closeAdd" title="Close">${icon('x')}</button></div>
  <div class="db">
    <label class="l" data-i18n="provider">Provider</label>
    <div class="provs" id="provs"></div>
    <select id="provider">${providerOptions}</select>
    <div class="frow">
      <div><label class="l"><span data-i18n="modelId">Model ID</span> <b>*</b></label><input id="id" placeholder="gpt-4o" dir="ltr" list="catList" autocomplete="off"><datalist id="catList"></datalist></div>
      <div><label class="l" data-i18n="displayName">Display name</label><input id="displayName" data-i18n-ph="displayPh" placeholder="e.g. GPT-4o"></div>
    </div>
    <div class="catrow">
      <button type="button" class="btn sm ghost" id="catBtn" title="Uses the API key below">${icon('search')}<span data-i18n="loadModels">Load model list</span></button>
      <button type="button" class="btn sm ghost" id="localBtn">${icon('bolt')}<span data-i18n="findLocal">Find local models</span></button>
    </div>
    <div id="catBox" aria-live="polite"></div>
    <label class="l"><span data-i18n="apiKey">API key</span> <b id="keyReq">*</b></label>
    <div class="kw" dir="ltr"><input id="apiKey" type="password" placeholder="sk-…" autocomplete="off" dir="ltr"><button type="button" class="btn sm ghost" id="keyToggle" data-i18n="show">Show</button></div>
    <label class="l" data-i18n="endpoint">Endpoint</label>
    <input id="apiUrl" placeholder="https://api.openai.com/v1/chat/completions" dir="ltr">
    <p class="hint" data-i18n="endpointHint">Filled in for each provider. Change it only for custom or self-hosted endpoints.</p>
    <p class="hint" data-i18n="firstTestHint">Testing sends a generation request and may cost money. An HTTP success without reply text is not proof of a working model. Saving does not test connectivity.</p>
    <div id="testResult" aria-live="polite"></div>
  </div>
  <div class="df">
    <button class="btn" id="testBtn">${icon('bolt')}<span data-i18n="testConn">Test Connection</span></button>
    <div class="grow"></div>
    <button class="btn primary" id="saveBtn" data-i18n="save">Save model</button>
  </div>
</aside>

<div id="toast" role="status"></div>
<script>window.__ARA__=${boot};</script>
<script>${CLIENT_JS}</script>
</body>
</html>`;
}

// Client script. Plain ES5 so it runs in any embedded browser; no template literals.
const CLIENT_JS = String.raw`
(function () {
  var B = window.__ARA__;
  var $ = function (id) { return document.getElementById(id); };
  var PROV = {}; B.providers.forEach(function (p) { PROV[p.id] = p; });
  var COLORS = { openai: ['#10a37f', 'OA'], anthropic: ['#d97757', 'AN'], google: ['#4285f4', 'G'], openrouter: ['#6366f1', 'OR'],
    ollama: ['#3f4b52', 'OL'], 'free-router': ['#d97706', 'FR'], custom: ['#64748b', '{ }'],
    groq: ['#f55036', 'GQ'], nvidia: ['#76b900', 'NV'], cerebras: ['#f05a28', 'CB'], deepseek: ['#4d6bfe', 'DS'], mistral: ['#fa520f', 'MI'],
    xai: ['#111827', 'xAI'], together: ['#0f6fff', 'TG'], fireworks: ['#6d28d9', 'FW'], lmstudio: ['#4f46e5', 'LM'] };

  // ── i18n ──
  var T = {
    en: {
      firstStatusTitle: 'Optional: mark your progress', firstStatusNote: 'Manually marked only; not verified by ARA. Each step is separate. Reset on page reload; progress selections are not sent.',
      firstStatusBackup: 'Independent backup', firstStatusInstall: 'Installation', firstStatusTest: 'Provider test', firstStatusSave: 'Model configuration saved', firstStatusPicker: 'Model visible in picker', firstStatusReply: 'First reply in Antigravity', firstStatusRestore: 'Restore, if attempted', firstStatusUnknown: 'Unknown / not attempted', firstStatusDone: 'I checked this', firstStatusProblem: 'Problem / failed',
      firstTitle: 'First model: a practical checklist', firstIntro: 'Configuration, provider test, picker visibility and a reply are separate steps.',
      firstStep1: '1 · Configure', firstDesc1: 'Choose a provider and model ID; verify the endpoint and price.', firstStep2: '2 · Test and save', firstDesc2: 'Test sends a real request; saving does not prove a connection.', firstStep3: '3 · Find in Antigravity', firstDesc3: 'Look for the enabled model in the picker; compatibility varies.', firstStep4: '4 · Try a reply', firstDesc4: 'Send a short non-sensitive message and inspect the result.',
      firstWarning: 'Hosted providers receive the sent data and may charge for tests. New key writes fail if encryption is unavailable; older Base64 values remain readable.', firstGuide: 'Read the guide and risks ↗', firstTestHint: 'Testing sends a generation request and may cost money. An HTTP success without reply text is not proof of a working model. Saving does not test connectivity.',
      sideWorkspace: 'WORKSPACE', sideOverview: 'Overview', sideLocal: 'Runs on your device', navCustom: 'MCP · Skills · Agents', addModel: 'Add model', heroTitle: 'Your models, <span>inside Antigravity</span>',
      heroSub: "Configure a provider, test it and look for the model in Antigravity. Compatibility varies.",
      stModels: 'Models', stRequests: 'Requests', stRecent: 'recent', stSuccess: 'Success rate', stLatency: 'Avg. latency',
      models: 'Models', modelsSub: "Enabled models may appear in Antigravity's picker depending on compatibility. Disabled models stay saved but hidden.",
      searchPh: 'Search models, providers, URLs…', testAll: 'Test all', refresh: 'Refresh',
      activity: 'Routing activity', live: 'live', activitySub: 'Who actually answered each request. Antigravity keeps showing the model you picked; switches happen here.',
      noActivity: 'No requests yet', noActivitySub: 'Send a message in Antigravity and it shows up here within a few seconds.',
      router: 'Router', smartRouter: 'Smart router & failover', smartRouterSub: 'Eligible failures can use a configured fallback. Auto selects among available models; results and availability vary.',
      araMode: 'ARA Mode · context compaction', araModeSub: "When a chat outgrows a model's window, a judge model drops old tool output that's no longer needed. What stays is kept word for word.",
      notice: 'Show a short "routed to …" note inside answers',
      slim: 'Slim history: shorten old tool outputs in long chats', slimSub: 'Can shorten older large tool results while preserving recent ones; savings depend on the conversation.',
      slimOn: 'Slim history: ON', slimOff: 'Slim history: OFF',
      access: 'Sub-agents get full access (commands and file edits)', accessSub: 'A custom sub-agent without a "tools" list can only read and search. ARA gives it the main agent\'s working tools for its next start (backup kept) and tells a running one to hand its commands to the main agent instead of looping.',
      accessOn: 'Sub-agent access: ON', accessOff: 'Sub-agent access: OFF',
      loop: 'Loop guard: stop repeated tool calls', loopSub: 'When an agent repeats the same call and gets the same answer (status polling, the same failing command), ARA tells it to stop and change approach.',
      gSave: 'Save guards', gSaved: 'Guards saved', guards: 'Guards', guardsSub: "Controls mainly for custom models. Some Google responses may be modified; the optional tool hook can affect Google models too.",
      gBrake: 'Command brake: ask before risky commands', gBrakeSub: 'Matching rules can request approval for selected commands and edits. A recent hook event is not a health check; this is not a sandbox.',
      gLang: 'Language guard: retry some unexpected scripts', gLangSub: 'Some responses in an unexpected script can trigger a retry or fallback. Detection is not guaranteed.',
      gSlimP: 'Slim prompt: shorter skill and agent lists', gSlimPSub: "Can shorten selected skill and agent description blocks when enough space is saved; savings depend on the request.",
      gCache: 'Prompt cache hints', gCacheSub: 'Can add cache hints where supported; pricing and savings depend on the provider.',
      gRules: 'Your brake rules', gRulesSub: 'One per line. <code>ask git push</code> · <code>deny: npm install =&gt; not on my PC</code> · <code>deny path: Modules/Billing</code>. A project can add its own in <code>.agents/ara-guard.txt</code>.',
      gBuilt: 'Built-in rules ({0})', gNoBrakes: 'No brakes yet. Risky steps show up here.', hookOn: 'Hook seen recently', hookOff: 'No recent hook', hookHint: 'A recent event is not a health check. The proxy brake is suppressed for 30 minutes after an event.',
      gRoutes: 'Task routes', gRoutesSub: 'Send each kind of work to the right model. Empty = the model you picked. In a chat, <code>@ara:model-name</code> picks the model for that turn.',
      rThink: 'Hard thinking', rLong: 'Long chats', rLongT: '…over tokens', rSub: 'Sub-agents', rBg: 'Small talk', rImg: 'Images', rNone: '— the picked model —', free: 'appears free',
      gBudget: 'Daily budget', gBudgetSub: 'Optional token limits are off by default and are not a billing cap. Telegram alerts and fallback require configuration; hard stop is optional.',
      bDaily: 'Tokens / day', bAlert: 'Alert at %', bFall: 'Then use', bAuto: '— any free-looking model —', bTg: 'Telegram alert (phone link)', bHard: 'Hard stop when no eligible fallback is left',
      bPerSub: 'Per-model limits, one per line: <code>model name = 200000</code>', bToday: 'today {0}', bOff: 'no limit', bOf: 'of {0}',
      loopOn: 'Loop guard: ON', loopOff: 'Loop guard: OFF', navPhone: 'Phone · Memory · Tokens',
      unified: 'Unified API key', unifiedSub: 'Anthropic-style API for selected clients and configured models; compatibility varies. Unmatched names need Auto Rotation. Images become text placeholders.',
      baseUrl: 'Base URL', apiKey: 'API key', setup: 'Setup (new terminal, then run claude)', copySetup: 'Copy setup', regen: 'Regenerate key',
      keyHint: 'Anyone with this key can use your models. Regenerate it if it leaks.', show: 'Show', hide: 'Hide',
      kbdAdd: 'add model', kbdSearch: 'search',
      addTitle: 'Add a model', provider: 'Provider', modelId: 'Model ID', displayName: 'Display name', displayPh: 'e.g. GPT-4o',
      endpoint: 'Endpoint', endpointHint: 'Filled in for each provider. Change it only for custom or self-hosted endpoints.',
      testConn: 'Test Connection', save: 'Save model', saving: 'Saving…',
      online: 'Online', offline: 'Gateway offline', up: 'up', enabled: 'enabled', disabledN: 'disabled',
      of: 'of', healthyOf: 'healthy in last test', none: 'none yet',
      disableFailed: 'Disable failed', testDisabled: 'Test disabled', testing: 'Testing',
      chipOff: 'off', chipPass: 'ok', chipFail: 'failed',
      tTest: 'Test connection', tReuse: 'Duplicate settings', tDelete: 'Delete', tOn: 'Enabled — click to disable', tOff: 'Disabled — click to enable',
      noModels: 'No models yet', noModelsSub: 'Click "Add model" to connect your first provider.', noMatch: 'No models match',
      loadFail: 'Could not load models', direct: 'direct', switches: 'switches', sw1: 'switch',
      confirmDelete: 'Delete "{0}"? This cannot be undone.', removed: 'Removed "{0}"',
      confirmDisable: 'Disable {0} failed model(s)? They stay in the list; the router stops using them.',
      testOk: 'Connection works', testFailMsg: 'Connection failed: {0}', connected: 'Connected', failed: 'Failed',
      testAllDone: 'Test all: {0}/{1} healthy', disabledDone: 'Disabled {0}/{1} failed models', reenabled: '{0}/{1} disabled models came back and were re-enabled',
      backOn: '"{0}" is back on', turnedOff: '"{0}" disabled', saved: 'Saved "{0}". Check the model picker and try a reply in Antigravity.',
      netErr: 'Network error', copied: 'Copied', newKey: 'New key generated', keyStoreError: 'Unified key unavailable or request failed. Check the key and storage before retrying.', confirmRegen: 'Regenerate the key? Tools using the old key must be updated.',
      reuseLoaded: 'Settings loaded — check and save', reuseNoKey: 'Settings loaded — enter the API key',
      routerOn: 'Smart router is ON', routerOff: 'Smart router is OFF', araOn: 'ARA Mode is ON', araOff: 'ARA Mode is OFF',
      noticeOn: 'Routing note in answers: ON', noticeOff: 'Routing note in answers: OFF', lastAra: 'Last compaction', judge: 'judge', kept: 'kept', dropped: 'dropped', fellBack: 'fell back to local compression',
      unreachable: '(gateway unreachable)', noKey: 'No key needed',
      loadModels: 'Load model list', findLocal: 'Find local models', catCount: '{0} models, {1} free. Type in Model ID to search, or pick one:',
      catNone: 'No models returned', localNone: 'No model server found on this PC (Ollama, LM Studio, llama.cpp, vLLM, Jan, KoboldCpp, LiteLLM).',
      localFound: 'Found on this PC — click a model:', picked: 'Model filled in — test it, then save',
      team: 'Team work', teamSub: 'One chat can split a job between sub-agents that run at the same time. Each agent working right now shows up here.',
      teamNone: 'No agents yet', teamNoneSub: 'Ask a chat to split the work between sub-agents and run them in parallel.',
      sameModel: "Sub-agents use the chat's model", sameModelSub: 'Keeps every sub-agent on your gateway model, even when the chat asks for a "flash" or "pro" helper.',
      laneLbl: 'Max parallel requests per model', laneHint: '0 = no limit', workingNow: 'working now', agentsN: 'agents', waitingN: 'waiting',
      lead: 'lead', reqs: 'req', tools: 'tools', handed: 'handed out', ago: 'ago', laneSaved: 'Parallel limit: {0}', noLimit: 'no limit',
      sameOn: 'Sub-agents stay on the chat model', sameOff: 'Sub-agents may use other tiers'
    },
    fa: {
      firstStatusTitle: 'اختیاری: ثبت پیشرفت', firstStatusNote: 'صرفاً ثبت دستی؛ بدون تأیید ARA. هر مرحله جداست. با بارگذاری دوباره پاک می‌شود؛ انتخاب‌های پیشرفت ارسال نمی‌شوند.',
      firstStatusBackup: 'پشتیبان مستقل', firstStatusInstall: 'نصب', firstStatusTest: 'تست سرویس‌دهنده', firstStatusSave: 'ذخیرهٔ تنظیم مدل', firstStatusPicker: 'نمایش مدل در فهرست', firstStatusReply: 'اولین پاسخ در Antigravity', firstStatusRestore: 'بازیابی، در صورت انجام', firstStatusUnknown: 'نامشخص / انجام‌نشده', firstStatusDone: 'خودم بررسی کردم', firstStatusProblem: 'مشکل / ناموفق',
      firstTitle: 'اولین مدل: راهنمای عملی', firstIntro: 'ذخیره، تست سرویس‌دهنده، دیدن مدل و دریافت پاسخ مراحل جداگانه‌اند.',
      firstStep1: '۱ · تنظیم', firstDesc1: 'سرویس‌دهنده و شناسهٔ مدل را انتخاب و آدرس و قیمت را بررسی کنید.', firstStep2: '۲ · تست و ذخیره', firstDesc2: 'تست درخواست واقعی می‌فرستد؛ ذخیره اثبات اتصال نیست.', firstStep3: '۳ · پیدا کردن در Antigravity', firstDesc3: 'مدل فعال را در فهرست برنامه پیدا کنید؛ سازگاری متفاوت است.', firstStep4: '۴ · تلاش برای پاسخ', firstDesc4: 'یک پیام کوتاه بدون اطلاعات حساس بفرستید و نتیجه را بررسی کنید.',
      firstWarning: 'سرویس‌دهندهٔ ابری دادهٔ ارسالی را دریافت می‌کند و تست ممکن است هزینه داشته باشد. در شکست رمزنگاری، ذخیرهٔ کلید تازه متوقف می‌شود؛ مقادیر Base64 قدیمی خوانده می‌شوند.', firstGuide: 'راهنما و ریسک‌ها ↗', firstTestHint: 'تست درخواست تولید پاسخ می‌فرستد و ممکن است هزینه داشته باشد. موفقیت HTTP بدون متن پاسخ، اثبات کارکرد مدل نیست. ذخیره اتصال را تست نمی‌کند.',
      sideWorkspace: 'محیط کار', sideOverview: 'نمای کلی', sideLocal: 'روی دستگاه شما اجرا می‌شود', navCustom: 'MCP · مهارت · ایجنت', addModel: 'افزودن مدل', heroTitle: 'مدل‌های خودتان، <span>داخل Antigravity</span>',
      heroSub: 'سرویس‌دهنده را تنظیم و تست کنید و مدل را در Antigravity پیدا کنید. سازگاری متفاوت است.',
      stModels: 'مدل‌ها', stRequests: 'درخواست‌ها', stRecent: 'اخیر', stSuccess: 'نرخ موفقیت', stLatency: 'میانگین تأخیر',
      models: 'مدل‌ها', modelsSub: 'مدل‌های فعال بسته به سازگاری ممکن است در فهرست Antigravity دیده شوند. مدل‌های غیرفعال ذخیره می‌مانند ولی نمایش داده نمی‌شوند.',
      searchPh: 'جستجوی مدل، سرویس‌دهنده یا آدرس…', testAll: 'تست همه', refresh: 'بارگذاری دوباره',
      activity: 'فعالیت مسیریابی', live: 'زنده', activitySub: 'اینجا می‌بینید هر درخواست را واقعاً کدام مدل جواب داده است. Antigravity همان مدلی را نشان می‌دهد که انتخاب کرده‌اید؛ جابه‌جایی‌ها اینجا ثبت می‌شوند.',
      noActivity: 'هنوز درخواستی نیامده', noActivitySub: 'در Antigravity پیامی بفرستید؛ چند ثانیه بعد اینجا نمایش داده می‌شود.',
      router: 'روتر', smartRouter: 'روتر هوشمند و جابه‌جایی خودکار', smartRouterSub: 'در خطاهای واجد شرایط ممکن است مدل جایگزین استفاده شود. Auto از میان مدل‌های در دسترس انتخاب می‌کند؛ نتیجه و دسترس‌پذیری متفاوت است.',
      araMode: 'ARA Mode · فشرده‌سازی کانتکست', araModeSub: 'وقتی گفتگو از ظرفیت مدل بیشتر شود، یک مدل داور خروجی‌های قدیمی و غیرضروری ابزارها را حذف می‌کند. هر چیزی که می‌ماند عیناً حفظ می‌شود.',
      notice: 'نمایش یادداشت کوتاه «مسیریابی به …» داخل پاسخ‌ها',
      slim: 'تاریخچه سبک: خروجی ابزارهای قدیمی را در چت‌های طولانی کوتاه کن', slimSub: 'می‌تواند خروجی‌های بزرگ قدیمی ابزار را کوتاه کند و موارد اخیر را حفظ کند؛ میزان صرفه‌جویی به گفتگو بستگی دارد.',
      slimOn: 'تاریخچه سبک: روشن', slimOff: 'تاریخچه سبک: خاموش',
      access: 'دسترسی کامل ساب‌ایجنت‌ها (دستور و ویرایش فایل)', accessSub: 'ساب‌ایجنتی که فهرست tools ندارد فقط می‌تواند بخواند و جستجو کند. ARA برای اجرای بعدی همان ابزارهای ایجنت اصلی را به آن می‌دهد (با بکاپ) و به ساب‌ایجنتِ در حال کار می‌گوید به‌جای چرخیدن دور خودش، دستورها را به ایجنت اصلی بدهد.',
      accessOn: 'دسترسی ساب‌ایجنت: روشن', accessOff: 'دسترسی ساب‌ایجنت: خاموش',
      loop: 'محافظ لوپ: جلوی تکرار بی‌فایده ابزار را بگیر', loopSub: 'وقتی ایجنت یک کار را با همان ورودی تکرار می‌کند و همان جواب را می‌گیرد (مثلاً مدام وضعیت را چک می‌کند یا همان دستور خراب را می‌زند)، ARA به آن می‌گوید دست نگه دارد و راه دیگری برود.',
      gSave: 'ذخیره محافظ‌ها', gSaved: 'محافظ‌ها ذخیره شد', guards: 'محافظ‌ها', guardsSub: 'تنظیمات عمدتاً برای مدل‌های افزوده‌شده‌اند. بعضی پاسخ‌های گوگل ممکن است تغییر کنند؛ هوک اختیاری ابزار هم می‌تواند بر مدل‌های گوگل اثر بگذارد.',
      gBrake: 'ترمز دستور: قبل از کار خطرناک بپرس', gBrakeSub: 'قوانین منطبق می‌توانند برای بعضی دستورها و ویرایش‌ها تأیید بخواهند. دیده‌شدن اخیر هوک بررسی سلامت نیست؛ این قابلیت sandbox نیست.',
      gLang: 'محافظ زبان: تلاش دوباره برای برخی خط‌های نامنتظر', gLangSub: 'برخی پاسخ‌ها با خط نامنتظر ممکن است باعث تلاش دوباره یا جایگزینی شوند؛ تشخیص تضمینی نیست.',
      gSlimP: 'پرامپت سبک: لیست کوتاه‌تر مهارت‌ها و ایجنت‌ها', gSlimPSub: 'اگر صرفه‌جویی کافی باشد، برخی توضیحات مهارت و عامل کوتاه می‌شوند؛ میزان کاهش به درخواست بستگی دارد.',
      gCache: 'کش پرامپت', gCacheSub: 'در صورت پشتیبانی نشانهٔ کش می‌گذارد؛ قیمت و صرفه‌جویی به سرویس‌دهنده بستگی دارد.',
      gRules: 'قانون‌های ترمز خودت', gRulesSub: 'هر خط یک قانون. <code>ask git push</code> · <code>deny: npm install =&gt; روی کامپیوترم نه</code> · <code>deny path: Modules/Billing</code>. هر پروژه هم می‌تواند در <code>.agents/ara-guard.txt</code> قانون خودش را بگذارد.',
      gBuilt: 'قانون‌های آماده ({0})', gNoBrakes: 'هنوز ترمزی نخورده. کارهای خطرناک اینجا نشان داده می‌شوند.', hookOn: 'هوک اخیراً دیده شد', hookOff: 'هوک اخیراً دیده نشده', hookHint: 'دیده‌شدن اخیر بررسی سلامت نیست. ترمز proxy تا ۳۰ دقیقه پس از رویداد غیرفعال می‌شود.',
      gRoutes: 'مسیر کارها', gRoutesSub: 'هر نوع کار را به مدل مناسبش بفرست. خالی = همان مدلی که انتخاب کردی. در چت، <code>@ara:اسم-مدل</code> مدل همان پیام را عوض می‌کند.',
      rThink: 'فکر سنگین', rLong: 'چت طولانی', rLongT: '…بیشتر از توکن', rSub: 'زیرایجنت‌ها', rBg: 'گپ کوتاه', rImg: 'تصویر', rNone: '— همان مدل انتخابی —', free: 'ظاهراً رایگان',
      gBudget: 'بودجه روزانه', gBudgetSub: 'سقف اختیاری توکن پیش‌فرض خاموش است و تضمین سقف صورتحساب نیست. اعلان تلگرام و جایگزینی به تنظیمات نیاز دارند؛ توقف کامل اختیاری است.',
      bDaily: 'توکن در روز', bAlert: 'هشدار در ٪', bFall: 'بعدش برو روی', bAuto: '— مدل ظاهراً رایگان —', bTg: 'هشدار تلگرام (اتصال گوشی)', bHard: 'اگر جایگزین واجد شرایط نماند، کامل متوقف کن',
      bPerSub: 'سقف هر مدل، هر خط یکی: <code>model name = 200000</code>', bToday: 'امروز {0}', bOff: 'بدون سقف', bOf: 'از {0}',
      loopOn: 'محافظ لوپ: روشن', loopOff: 'محافظ لوپ: خاموش', navPhone: 'گوشی · حافظه · توکن',
      unified: 'کلید API واحد', unifiedSub: 'API به سبک Anthropic برای برخی کلاینت‌ها و مدل‌های تنظیم‌شده است؛ سازگاری متفاوت است. نام نامنطبق به Auto Rotation نیاز دارد. تصویرها به متن جایگزین تبدیل می‌شوند.',
      baseUrl: 'آدرس پایه', apiKey: 'کلید API', setup: 'راه‌اندازی (در ترمینال جدید، بعد claude را اجرا کنید)', copySetup: 'کپی دستورها', regen: 'ساخت کلید جدید',
      keyHint: 'هر کسی این کلید را داشته باشد می‌تواند از مدل‌های شما استفاده کند. اگر لو رفت، کلید جدید بسازید.', show: 'نمایش', hide: 'پنهان',
      kbdAdd: 'افزودن مدل', kbdSearch: 'جستجو',
      addTitle: 'افزودن مدل', provider: 'سرویس‌دهنده', modelId: 'شناسهٔ مدل', displayName: 'نام نمایشی', displayPh: 'مثلاً GPT-4o',
      endpoint: 'آدرس API', endpointHint: 'برای هر سرویس‌دهنده خودکار پر می‌شود. فقط برای سرور اختصاصی یا شخصی تغییرش دهید.',
      testConn: 'تست اتصال', save: 'ذخیرهٔ مدل', saving: 'در حال ذخیره…',
      online: 'آنلاین', offline: 'گیت‌وی در دسترس نیست', up: 'مدت فعالیت:', enabled: 'فعال', disabledN: 'غیرفعال',
      of: 'از', healthyOf: 'سالم در آخرین تست', none: 'هنوز نه',
      disableFailed: 'غیرفعال‌سازی ناموفق‌ها', testDisabled: 'تست غیرفعال‌ها', testing: 'در حال تست',
      chipOff: 'خاموش', chipPass: 'سالم', chipFail: 'ناموفق',
      tTest: 'تست اتصال', tReuse: 'کپی تنظیمات', tDelete: 'حذف', tOn: 'فعال — برای غیرفعال کردن کلیک کنید', tOff: 'غیرفعال — برای فعال کردن کلیک کنید',
      noModels: 'هنوز مدلی ندارید', noModelsSub: 'روی «افزودن مدل» بزنید تا اولین سرویس‌دهنده را وصل کنید.', noMatch: 'مدلی پیدا نشد برای',
      loadFail: 'بارگذاری مدل‌ها ناموفق بود', direct: 'مستقیم', switches: 'جابه‌جایی', sw1: 'جابه‌جایی',
      confirmDelete: '«{0}» حذف شود؟ این کار برگشت‌پذیر نیست.', removed: '«{0}» حذف شد',
      confirmDisable: '{0} مدل ناموفق غیرفعال شود؟ در لیست می‌مانند ولی روتر دیگر از آن‌ها استفاده نمی‌کند.',
      testOk: 'اتصال برقرار است', testFailMsg: 'اتصال ناموفق: {0}', connected: 'متصل شد', failed: 'ناموفق',
      testAllDone: 'تست همه: {0} از {1} سالم', disabledDone: '{0} از {1} مدل ناموفق غیرفعال شدند', reenabled: '{0} از {1} مدل غیرفعال دوباره وصل و فعال شدند',
      backOn: '«{0}» دوباره فعال شد', turnedOff: '«{0}» غیرفعال شد', saved: '«{0}» ذخیره شد. فهرست مدل‌ها و پاسخ را در Antigravity بررسی کنید.',
      netErr: 'خطای شبکه', copied: 'کپی شد', newKey: 'کلید جدید ساخته شد', keyStoreError: 'کلید واحد در دسترس نیست یا درخواست ناموفق بود. پیش از تلاش دوباره کلید و ذخیره‌سازی را بررسی کنید.', confirmRegen: 'کلید جدید ساخته شود؟ ابزارهایی که از کلید قبلی استفاده می‌کنند باید به‌روز شوند.',
      reuseLoaded: 'تنظیمات بارگذاری شد؛ بررسی و ذخیره کنید', reuseNoKey: 'تنظیمات بارگذاری شد؛ کلید API را وارد کنید',
      routerOn: 'روتر هوشمند روشن شد', routerOff: 'روتر هوشمند خاموش شد', araOn: 'ARA Mode روشن شد', araOff: 'ARA Mode خاموش شد',
      noticeOn: 'یادداشت مسیریابی در پاسخ‌ها: روشن', noticeOff: 'یادداشت مسیریابی در پاسخ‌ها: خاموش', lastAra: 'آخرین فشرده‌سازی', judge: 'داور', kept: 'حفظ', dropped: 'حذف', fellBack: 'به فشرده‌سازی محلی برگشت',
      unreachable: '(گیت‌وی در دسترس نیست)', noKey: 'کلید لازم نیست',
      loadModels: 'دریافت لیست مدل‌ها', findLocal: 'پیدا کردن مدل‌های محلی', catCount: '{0} مدل، {1} رایگان. در «شناسهٔ مدل» تایپ کنید یا یکی را انتخاب کنید:',
      catNone: 'مدلی برنگشت', localNone: 'سرور مدلی روی این کامپیوتر پیدا نشد (Ollama، LM Studio، llama.cpp، vLLM، Jan، KoboldCpp، LiteLLM).',
      localFound: 'روی این کامپیوتر پیدا شد — روی یک مدل بزنید:', picked: 'مدل پر شد؛ تست کنید و ذخیره کنید',
      team: 'کار تیمی', teamSub: 'یک چت می‌تواند کار را بین چند ساب‌ایجنت تقسیم کند تا همزمان کار کنند. هر ایجنتی که الان کار می‌کند اینجا دیده می‌شود.',
      teamNone: 'هنوز ایجنتی نیست', teamNoneSub: 'از چت بخواهید کار را بین ساب‌ایجنت‌ها تقسیم کند و همزمان اجرا کند.',
      sameModel: 'ساب‌ایجنت‌ها از مدل همان چت استفاده کنند', sameModelSub: 'حتی اگر چت کمک‌کار «flash» یا «pro» بخواهد، همهٔ ساب‌ایجنت‌ها روی مدل گیت‌وی شما می‌مانند.',
      laneLbl: 'حداکثر درخواست همزمان برای هر مدل', laneHint: '۰ = بدون محدودیت', workingNow: 'در حال کار', agentsN: 'ایجنت', waitingN: 'در صف',
      lead: 'سرگروه', reqs: 'درخواست', tools: 'ابزار', handed: 'کار سپرده', ago: 'پیش', laneSaved: 'محدودیت همزمانی: {0}', noLimit: 'بدون محدودیت',
      sameOn: 'ساب‌ایجنت‌ها روی مدل چت می‌مانند', sameOff: 'ساب‌ایجنت‌ها می‌توانند مدل دیگری بگیرند'
    }
  };
  var lang = 'en';
  try { lang = localStorage.getItem('ara.lang') || ((navigator.language || '').indexOf('fa') === 0 ? 'fa' : 'en'); } catch (e) {}
  function t(k) {
    var s = (T[lang] && T[lang][k]) || T.en[k] || k;
    for (var i = 1; i < arguments.length; i++) s = s.split('{' + (i - 1) + '}').join(String(arguments[i]));
    return s;
  }
  function applyLang() {
    document.documentElement.lang = lang;
    $('firstRunGuide').href = 'https://github.com/parham7991/ara-antigravity-gateway/blob/main/docs/' + (lang === 'fa' ? 'QUICKSTART.fa.md' : 'QUICKSTART.md');
    document.body.dir = lang === 'fa' ? 'rtl' : 'ltr';
    [].forEach.call(document.querySelectorAll('[data-i18n]'), function (el) { el.textContent = t(el.getAttribute('data-i18n')); });
    [].forEach.call(document.querySelectorAll('[data-i18n-html]'), function (el) { el.innerHTML = t(el.getAttribute('data-i18n-html')); });
    [].forEach.call(document.querySelectorAll('[data-i18n-ph]'), function (el) { el.placeholder = t(el.getAttribute('data-i18n-ph')); });
    [].forEach.call(document.querySelectorAll('[data-i18n-title]'), function (el) { el.title = t(el.getAttribute('data-i18n-title')); });
    [].forEach.call(document.querySelectorAll('[data-i18n-aria]'), function (el) { el.setAttribute('aria-label', t(el.getAttribute('data-i18n-aria'))); });
    [].forEach.call(document.querySelectorAll('[data-lang]'), function (b) { b.className = b.getAttribute('data-lang') === lang ? 'on' : ''; });
  }
  [].forEach.call(document.querySelectorAll('[data-lang]'), function (b) {
    b.addEventListener('click', function () {
      lang = b.getAttribute('data-lang');
      try { localStorage.setItem('ara.lang', lang); } catch (e) {}
      applyLang(); render(); renderRouting(lastEvents); renderAutoState(autoToggle.checked); renderAraState(araToggle.checked); renderHealth(); applyProvider(); renderStats(); if (G) renderGuards(G);
    });
  });

  function ic(n) { return '<svg class="i" aria-hidden="true" viewBox="0 0 24 24">' + B.icons[n] + '</svg>'; }
  function esc(s) { var d = document.createElement('div'); d.textContent = s == null ? '' : String(s); return d.innerHTML; }
  function attr(s) { return esc(s).replace(/"/g, '&quot;').replace(/'/g, '&#39;'); }
  function avatar(p, extra) {
    var c = COLORS[p] || COLORS.custom;
    return '<div class="av" style="background:linear-gradient(135deg,' + c[0] + ',' + c[0] + 'cc)">' + esc(c[1]) + (extra || '') + '</div>';
  }
  function host(u) { try { return new URL(u).host; } catch (e) { return u || ''; } }

  var toastEl = $('toast'), toastTimer = null;
  function toast(msg, cls) {
    toastEl.textContent = msg;
    toastEl.className = 'show ' + (cls || '');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.className = ''; }, 3200);
  }
  var statusEl = $('status');
  function note(msg, cls) { statusEl.innerHTML = '<span class="' + (cls || '') + '">' + esc(msg) + '</span>'; }

  function fetchJSON(url, opts, tries) {
    opts = opts || {};
    var max = tries || 4;
    return new Promise(function (resolve, reject) {
      var attempt = 0;
      function go() {
        attempt++;
        var ctrl = typeof AbortController === 'function' ? new AbortController() : null;
        var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, 6000) : null;
        fetch(url, ctrl ? Object.assign({}, opts, { signal: ctrl.signal }) : opts).then(function (r) {
          if (timer) clearTimeout(timer);
          if (!r.ok) throw new Error('HTTP ' + r.status);
          return r.json();
        }).then(resolve).catch(function (e) {
          if (attempt >= max) { reject(e); return; }
          setTimeout(go, 700);
        });
      }
      go();
    });
  }
  function post(url, body) {
    return fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) })
      .then(function (r) { return r.json(); });
  }

  // ── health pill ──
  var health = null;
  function fmtDur(s) {
    s = Math.floor(s);
    if (s < 60) return s + 's';
    if (s < 3600) return Math.floor(s / 60) + 'm';
    if (s < 86400) return Math.floor(s / 3600) + 'h ' + Math.floor((s % 3600) / 60) + 'm';
    return Math.floor(s / 86400) + 'd ' + Math.floor((s % 86400) / 3600) + 'h';
  }
  function renderHealth() {
    var pill = $('health'), txt = $('healthText');
    if (!health) { pill.className = 'pill hide-sm off'; txt.textContent = t('offline'); $('stUp').innerHTML = '&nbsp;'; return; }
    pill.className = 'pill hide-sm on';
    txt.innerHTML = esc(t('online')) + ' <span class="sep">·</span> <bdi dir="ltr">127.0.0.1:' + esc(health.port) + (health.memory ? ' · ' + esc(health.memory.rssMB) + ' MB' : '') + '</bdi>';
    $('stUp').textContent = t('up') + ' ' + fmtDur(health.uptime || 0);
  }
  function loadHealth() {
    fetchJSON('/ara/health', {}, 1).then(function (h) { health = h; renderHealth(); }).catch(function () { health = null; renderHealth(); });
  }
  setInterval(loadHealth, 10000);
  loadHealth();

  // ── provider picker in the drawer ──
  var provider = $('provider'), idEl = $('id'), nameEl = $('displayName'), keyEl = $('apiKey'), urlEl = $('apiUrl'), keyReq = $('keyReq');
  var KNOWN_URLS = {}; B.providers.forEach(function (p) { KNOWN_URLS[p.url] = true; });
  $('provs').innerHTML = B.providers.map(function (p) {
    return '<button type="button" class="pv" data-p="' + attr(p.id) + '">' + avatar(p.id) + '<span>' + esc(p.label.replace(/ \(.*\)$/, '')) + '</span></button>';
  }).join('');
  $('provs').addEventListener('click', function (e) {
    var b = e.target.closest ? e.target.closest('.pv') : null;
    if (!b) return;
    provider.value = b.getAttribute('data-p');
    applyProvider();
  });
  function applyProvider() {
    var p = provider.value;
    var cur = (urlEl.value || '').trim();
    if (!cur || KNOWN_URLS[cur]) urlEl.value = (PROV[p] && PROV[p].url) || '';
    var needs = !PROV[p] || PROV[p].needsKey !== false;
    keyEl.placeholder = needs ? 'sk-…' : t('noKey');
    keyReq.style.display = needs ? 'inline' : 'none';
    [].forEach.call(document.querySelectorAll('.pv'), function (b) { b.className = 'pv' + (b.getAttribute('data-p') === p ? ' on' : ''); });
  }
  provider.addEventListener('change', applyProvider);

  // ── drawer ──
  var drawer = $('addPanel');
  function openAdd(focus) {
    document.body.classList.add('dr');
    drawer.setAttribute('aria-hidden', 'false');
    if (focus !== false) setTimeout(function () { idEl.focus(); }, 280);
  }
  function closeAdd() { document.body.classList.remove('dr'); drawer.setAttribute('aria-hidden', 'true'); }
  $('addBtn').addEventListener('click', function () { openAdd(); });
  $('firstRunAdd').addEventListener('click', function () { openAdd(); });
  $('closeAdd').addEventListener('click', closeAdd);
  $('scrim').addEventListener('click', closeAdd);
  document.addEventListener('keydown', function (e) {
    var typing = /INPUT|TEXTAREA|SELECT/.test((e.target && e.target.tagName) || '');
    if (e.key === 'Escape') closeAdd();
    else if (!typing && (e.key === 'n' || e.key === 'N')) { e.preventDefault(); openAdd(); }
    else if (!typing && e.key === '/') { e.preventDefault(); $('search').focus(); }
  });

  // ── models ──
  var list = $('list'), searchEl = $('search'), countEl = $('count');
  var testStatuses = {}, testInfo = {}, testingNames = {}, bulkRunning = false, models = [];

  function cardHtml(m, i) {
    var ts = testStatuses[m.name];
    var testing = testingNames[m.name];
    var hd = '<span class="hd ' + (testing ? 'run' : ts || '') + '"></span>';
    var chips = '';
    if (m.disabled) chips += '<span class="chip off">' + esc(t('chipOff')) + '</span>';
    if (!testing && ts === 'pass') chips += '<span class="chip pass" title="' + attr(testInfo[m.name] || '') + '">' + esc(t('chipPass')) + '</span>';
    if (!testing && ts === 'fail') chips += '<span class="chip fail" title="' + attr(testInfo[m.name] || '') + '">' + esc(t('chipFail')) + '</span>';
    if (testing) chips += '<span class="spin"></span>';
    var label = (PROV[m.provider] && PROV[m.provider].label.replace(/ \(.*\)$/, '')) || m.provider;
    return '<div class="card' + (testing ? ' testing' : '') + (m.disabled ? ' off' : '') + '" style="animation-delay:' + Math.min(i * 30, 300) + 'ms" data-name="' + attr(m.name) + '">' +
      avatar(m.provider, hd) +
      '<div class="mi"><div class="mn">' + esc(m.displayName) + ' <span class="chip">' + esc(label) + '</span>' + chips + '</div>' +
      '<div class="md" dir="ltr"><span title="' + attr(m.apiUrl) + '">' + ic('link') + esc(host(m.apiUrl)) + '</span>' +
      '<span>' + ic('cube') + esc(m.externalModelName) + '</span>' +
      (m.keyMasked ? '<span>' + ic('key') + esc(m.keyMasked) + '</span>' : '') + '</div></div>' +
      '<div class="acts">' +
      '<button class="ib" data-action="test" data-name="' + attr(m.name) + '" title="' + attr(t('tTest')) + '">' + ic('bolt') + '</button>' +
      '<button class="ib" data-action="reuse" data-name="' + attr(m.name) + '" data-provider="' + attr(m.provider) + '" data-url="' + attr(m.apiUrl) + '" data-extname="' + attr(m.externalModelName) + '" data-display="' + attr(m.displayName) + '" title="' + attr(t('tReuse')) + '">' + ic('copy') + '</button>' +
      '<button class="ib del" data-action="delete" data-name="' + attr(m.name) + '" title="' + attr(t('tDelete')) + '">' + ic('trash') + '</button>' +
      '<button class="tg' + (m.disabled ? '' : ' on') + '" data-action="toggle" data-name="' + attr(m.name) + '" data-disabled="' + (m.disabled ? '1' : '') + '" title="' + attr(m.disabled ? t('tOff') : t('tOn')) + '" aria-pressed="' + (m.disabled ? 'false' : 'true') + '"></button>' +
      '</div></div>';
  }

  function matches(m, q) {
    if (!q) return true;
    q = q.toLowerCase();
    return (m.displayName + ' ' + m.name + ' ' + m.provider + ' ' + m.apiUrl + ' ' + m.externalModelName).toLowerCase().indexOf(q) !== -1;
  }

  function render() {
    renderToolbar();
    renderStats();
    var q = (searchEl.value || '').trim();
    var shown = models.filter(function (m) { return matches(m, q); });
    countEl.textContent = models.length ? (q ? shown.length + ' / ' + models.length : String(models.length)) : '';
    if (!models.length) {
      list.innerHTML = '<div class="empty">' + ic('cube') + esc(t('noModels')) + '<p>' + esc(t('noModelsSub')) + '</p></div>';
      return;
    }
    if (!shown.length) {
      list.innerHTML = '<div class="empty">' + ic('search') + esc(t('noMatch')) + ' "' + esc(q) + '"</div>';
      return;
    }
    list.innerHTML = shown.map(cardHtml).join('');
  }

  function load() {
    fetchJSON('/api/models', {}, 6).then(function (data) {
      models = data.models || [];
      render();
    }).catch(function (e) {
      list.innerHTML = '<div class="empty">' + ic('pulse') + esc(t('loadFail')) + '<p>' + esc(e.message) + '</p></div>';
    });
  }
  searchEl.addEventListener('input', render);
  $('refreshBtn').addEventListener('click', function () { load(); loadRouting(); loadHealth(); });

  // ── stats ──
  var lastEvents = [];
  function renderStats() {
    var on = models.filter(function (m) { return !m.disabled; }).length;
    $('stModels').innerHTML = on + '<small>/ ' + models.length + '</small>';
    var tested = 0, pass = 0;
    models.forEach(function (m) { if (testStatuses[m.name]) { tested++; if (testStatuses[m.name] === 'pass') pass++; } });
    $('stModelsSub').textContent = tested ? (pass + ' ' + t('of') + ' ' + tested + ' ' + t('healthyOf')) : (on + ' ' + t('enabled') + ' · ' + (models.length - on) + ' ' + t('disabledN'));
    var ev = lastEvents;
    $('stReq').textContent = String(ev.length);
    if (!ev.length) { $('stOk').textContent = '—'; $('stLat').textContent = '—'; $('stOkSub').textContent = t('none'); $('spark').innerHTML = ''; return; }
    var ok = ev.filter(function (e) { return e.ok; }).length;
    $('stOk').innerHTML = Math.round((ok / ev.length) * 100) + '<small>%</small>';
    $('stOkSub').textContent = ok + ' / ' + ev.length;
    var avg = ev.reduce(function (a, e) { return a + (e.durationMs || 0); }, 0) / ev.length;
    $('stLat').innerHTML = (avg / 1000).toFixed(1) + '<small>s</small>';
    var last = ev.slice(0, 24).reverse();
    var max = Math.max.apply(null, last.map(function (e) { return e.durationMs || 1; }));
    $('spark').innerHTML = last.map(function (e) {
      return '<i class="' + (e.ok ? '' : 'f') + '" style="height:' + Math.max(4, Math.round(((e.durationMs || 1) / max) * 34)) + 'px"></i>';
    }).join('');
  }

  // ── routing activity ──
  var routingList = $('routingList');
  function fmtTime(ts) { return new Date(ts).toTimeString().slice(0, 8); }
  function renderRouting(events) {
    lastEvents = events || [];
    renderStats();
    if (!lastEvents.length) return;
    routingList.innerHTML = lastEvents.map(function (e, i) {
      var n = (e.attempts || []).length;
      var pct = e.ara && e.ara.tokensBefore > 0 ? Math.max(0, Math.round((1 - e.ara.tokensAfter / e.ara.tokensBefore) * 100)) : 0;
      var cls = !e.ok ? 'bad' : n ? 'sw' : '';
      var det = n ? '<div class="det">' + e.attempts.map(function (a) { return '<span class="x">' + esc(a.model) + '</span>: ' + esc(a.reason); }).join(' → ') + '</div>' : '';
      return '<div class="ev ' + cls + '" style="animation-delay:' + Math.min(i * 20, 200) + 'ms"><span class="bar"></span>' +
        '<div class="path"><span class="ask">' + esc(e.requested) + '</span>' + ic('arrow') + '<span class="fin">' + esc(e.final) + '</span>' +
        (e.ara ? '<span class="badge">ARA −' + pct + '%</span>' : '') +
        (e.notes || []).slice(0, 3).map(function (x) { return ' <span class="badge n" dir="ltr" title="' + attr(x) + '">' + esc(x.length > 28 ? x.slice(0, 27) + '…' : x) + '</span>'; }).join('') + '</div>' +
        '<div class="meta"><span>' + (n ? n + ' ' + esc(n > 1 ? t('switches') : t('sw1')) : esc(t('direct'))) + (e.isStream ? ' · stream' : '') + '</span>' +
        '<span class="lat">' + ((e.durationMs || 0) / 1000).toFixed(1) + 's</span><span>' + fmtTime(e.ts) + '</span></div>' + det + '</div>';
    }).join('');
  }
  function loadRouting() {
    fetchJSON('/api/routing/recent', {}, 2).then(function (d) { renderRouting(d.events || []); }).catch(function () {});
  }
  setInterval(loadRouting, 4000);
  loadRouting();

  // ── router switches ──
  var autoToggle = $('autoToggle'), autoState = $('autoState'), araToggle = $('araToggle'), araState = $('araState'), araStats = $('araStats'), noticeToggle = $('noticeToggle'), slimToggle = $('slimToggle'), accessToggle = $('accessToggle'), loopToggle = $('loopToggle');
  function fmtK(n) { return n >= 1000 ? Math.round(n / 1000) + 'k' : String(n); }
  function renderAraStats(s) {
    if (!s) { araStats.style.display = 'none'; return; }
    araStats.style.display = 'block';
    var sep = '<span class="sep">·</span>';
    araStats.innerHTML = s.fellBack
      ? esc(t('lastAra')) + ': ' + esc(t('fellBack')) + sep + esc(t('judge')) + ' ' + esc(s.judge)
      : esc(t('lastAra')) + ': ~' + fmtK(s.tokensBefore) + ' → ~' + fmtK(s.tokensAfter) + sep + s.callsKept + ' ' + esc(t('kept')) + ', ' + s.callsDropped + ' ' + esc(t('dropped')) + sep + esc(t('judge')) + ' ' + esc(s.judge) + sep + (s.durationMs / 1000).toFixed(1) + 's';
  }
  function renderAutoState(on) { autoToggle.checked = on; autoState.textContent = on ? 'ON' : 'OFF'; autoState.className = 'state ' + (on ? 'on' : 'off'); }
  function renderAraState(on) { araToggle.checked = on; araState.textContent = on ? 'ON' : 'OFF'; araState.className = 'state ' + (on ? 'on' : 'off'); }
  function loadAutoState() {
    fetchJSON('/api/router/status', {}, 5).then(function (s) {
      renderAutoState(!!s.autoRouter); renderAraState(!!s.araMode); renderAraStats(s.ara || null); noticeToggle.checked = !!s.switchNotice; slimToggle.checked = s.slimHistory !== false; accessToggle.checked = s.subagentAccess !== false; loopToggle.checked = s.loopGuard !== false;
    }).catch(function () {
      autoState.className = 'state unknown'; autoState.textContent = '?'; araState.className = 'state unknown'; araState.textContent = '?';
    });
  }
  function bindToggle(el, field, onMsg, offMsg, renderFn) {
    el.addEventListener('change', function () {
      var want = el.checked, body = {};
      body[field] = want;
      el.disabled = true;
      post('/api/router/toggle', body).then(function (s) {
        el.disabled = false;
        if (s.error) { toast(s.error, 'bad'); loadAutoState(); return; }
        var on = field === 'enabled' ? !!s.autoRouter : !!s[field];
        renderFn(on);
        toast(on ? t(onMsg) : t(offMsg), on ? 'ok' : '');
      }).catch(function () { el.disabled = false; toast(t('netErr'), 'bad'); loadAutoState(); });
    });
  }
  bindToggle(autoToggle, 'enabled', 'routerOn', 'routerOff', renderAutoState);
  bindToggle(araToggle, 'araMode', 'araOn', 'araOff', renderAraState);
  bindToggle(noticeToggle, 'switchNotice', 'noticeOn', 'noticeOff', function (on) { noticeToggle.checked = on; });
  bindToggle(slimToggle, 'slimHistory', 'slimOn', 'slimOff', function (on) { slimToggle.checked = on; });
  bindToggle(accessToggle, 'subagentAccess', 'accessOn', 'accessOff', function (on) { accessToggle.checked = on; });
  bindToggle(loopToggle, 'loopGuard', 'loopOn', 'loopOff', function (on) { loopToggle.checked = on; });
  loadAutoState();

  // ── guards ──
  var G = null;
  function fmtN(n) { n = n || 0; return n >= 1e6 ? (n / 1e6).toFixed(1).replace('.0', '') + 'M' : n >= 1000 ? Math.round(n / 1000) + 'k' : String(n); }
  function fillSelect(el, models, first, val) {
    el.innerHTML = '<option value="">' + esc(first) + '</option>' + models.map(function (m) {
      return '<option value="' + attr(m.name) + '">' + esc(m.name) + (m.free ? ' · ' + esc(t('free')) : '') + '</option>';
    }).join('');
    if (val && !models.some(function (m) { return m.name === val; })) el.innerHTML += '<option value="' + attr(val) + '">' + esc(val) + '</option>';
    el.value = val || '';
  }
  function perText(per) { return Object.keys(per || {}).map(function (k) { return k + ' = ' + per[k]; }).join('\n'); }
  function perParse(txt) {
    var out = {};
    String(txt || '').split('\n').forEach(function (line) {
      var i = line.lastIndexOf('=');
      if (i < 1) return;
      var k = line.slice(0, i).trim(), v = parseInt(line.slice(i + 1).trim(), 10);
      if (k && v > 0) out[k] = v;
    });
    return out;
  }
  function renderGuards(d) {
    if (!d || !d.settings) return;
    G = d;
    var g = d.settings;
    $('gBrake').checked = g.commandBrake; $('gLang').checked = g.languageGuard; $('gSlim').checked = g.slimPrompt; $('gCache').checked = g.promptCache;
    var hk = $('gHook'); hk.textContent = d.hookLive ? t('hookOn') : t('hookOff'); hk.title = t('hookHint'); hk.className = 'gstate' + (d.hookLive ? ' on' : '');
    if (document.activeElement !== $('gRulesTa')) $('gRulesTa').value = g.brakeRules || '';
    $('gBuiltSum').textContent = t('gBuilt', (d.builtins || []).length);
    $('gBuilt').innerHTML = (d.builtins || []).map(function (r) { return '<div class="' + r.kind + '"><b>' + esc(r.kind) + '</b> ' + esc(r.id) + ' <i>' + esc(r.why) + '</i></div>'; }).join('');
    var br = d.brakes || [];
    $('gBrakes').innerHTML = br.length ? br.slice(0, 8).map(function (b) {
      return '<div class="' + b.action + '"><b>' + esc(b.action) + '</b> ' + esc(b.target.length > 120 ? b.target.slice(0, 119) + '…' : b.target) + ' <i>· ' + esc(b.why) + ' · ' + esc(b.layer) + ' · ' + fmtTime(b.ts) + '</i></div>';
    }).join('') : '<div><i>' + esc(t('gNoBrakes')) + '</i></div>';
    var ms = d.models || [], r = g.routes || {};
    fillSelect($('rThink'), ms, t('rNone'), r.think); fillSelect($('rLong'), ms, t('rNone'), r.longContext);
    fillSelect($('rSub'), ms, t('rNone'), r.subagent); fillSelect($('rBg'), ms, t('rNone'), r.background); fillSelect($('rImg'), ms, t('rNone'), r.image);
    $('rLongT').value = String(r.longContextTokens || 60000);
    var b = g.budget || {}, bu = d.budget || {};
    fillSelect($('bFall'), ms.filter(function (m) { return m.free; }), t('bAuto'), b.fallback);
    $('bDaily').value = b.dailyTokens ? String(b.dailyTokens) : '';
    $('bAlert').value = String(Math.round((b.alertAt || 0.8) * 100));
    $('bTg').checked = b.telegram !== false; $('bHard').checked = !!b.hardStop;
    if (document.activeElement !== $('bPer')) $('bPer').value = perText(b.perModel);
    var pct = bu.limit ? Math.min(100, Math.round((bu.today / bu.limit) * 100)) : 0;
    var mt = $('bMeter'); mt.style.width = (bu.limit ? pct : 0) + '%'; mt.className = pct >= 100 ? 'over' : pct >= (b.alertAt || 0.8) * 100 ? 'warn' : '';
    $('bToday').textContent = t('bToday', fmtN(bu.today));
    $('bLimit').textContent = bu.limit ? t('bOf', fmtN(bu.limit)) + ' · ' + pct + '%' : t('bOff');
    var ev = (bu.events || []).slice(0, 5).map(function (e) { return '<div><i>' + fmtTime(e.ts) + '</i> ' + esc(e.text) + '</div>'; });
    (bu.perModel || []).forEach(function (p) { if (p.limit) ev.push('<div>' + esc(p.model) + ' <i>' + fmtN(p.used) + ' / ' + fmtN(p.limit) + '</i></div>'); });
    $('bEvents').innerHTML = ev.join('');
  }
  function loadGuards() { fetchJSON('/api/guards', {}, 3).then(renderGuards).catch(function () {}); }
  function saveGuards(patch, quiet) {
    return post('/api/guards', patch).then(function (d) {
      if (d.error) { toast(d.error, 'bad'); return; }
      renderGuards(d);
      if (!quiet) toast(t('gSaved'), 'ok');
    }).catch(function () { toast(t('netErr'), 'bad'); });
  }
  [['gBrake', 'commandBrake'], ['gLang', 'languageGuard'], ['gSlim', 'slimPrompt'], ['gCache', 'promptCache']].forEach(function (x) {
    $(x[0]).addEventListener('change', function () { var p = {}; p[x[1]] = $(x[0]).checked; saveGuards(p); });
  });
  $('gSave').addEventListener('click', function () {
    var alertPct = Math.max(10, Math.min(99, parseInt($('bAlert').value, 10) || 80));
    saveGuards({
      brakeRules: $('gRulesTa').value,
      routes: { think: $('rThink').value, longContext: $('rLong').value, longContextTokens: parseInt($('rLongT').value, 10) || 60000, subagent: $('rSub').value, background: $('rBg').value, image: $('rImg').value },
      budget: { dailyTokens: parseInt($('bDaily').value, 10) || 0, alertAt: alertPct / 100, fallback: $('bFall').value, telegram: $('bTg').checked, hardStop: $('bHard').checked, perModel: perParse($('bPer').value) },
    });
  });
  loadGuards();
  setInterval(loadGuards, 15000);

  // ── team work ──
  var teamList = $('teamList'), teamSum = $('teamSum'), sameModelToggle = $('sameModelToggle'), laneInput = $('laneInput');
  var teamEmpty = teamList.innerHTML;
  function ago(ts) { var s = Math.max(0, Math.round((Date.now() - ts) / 1000)); return s < 60 ? s + 's' : Math.round(s / 60) + 'm'; }
  function renderTeam(d) {
    var agents = (d && d.agents) || [];
    var waiting = 0; ((d && d.lanes) || []).forEach(function (l) { waiting += l.waiting || 0; });
    teamSum.innerHTML = '<span class="pill live"><b>' + (d ? d.workingNow : 0) + '</b> ' + esc(t('workingNow')) + '</span>' +
      '<span class="pill"><b>' + agents.length + '</b> ' + esc(t('agentsN')) + '</span>' +
      (waiting ? '<span class="pill"><b>' + waiting + '</b> ' + esc(t('waitingN')) + '</span>' : '');
    if (!agents.length) {
      teamList.innerHTML = teamEmpty;
      [].forEach.call(teamList.querySelectorAll('[data-i18n]'), function (el) { el.textContent = t(el.getAttribute('data-i18n')); });
      return;
    }
    teamList.innerHTML = agents.slice(0, 12).map(function (a) {
      var lead = a.delegations > 0 ? '<span class="lead">' + esc(t('lead')) + ' · ' + a.delegations + ' ' + esc(t('handed')) + '</span> · ' : '';
      return '<div class="agent' + (a.inFlight > 0 ? ' busy' : '') + '"><span class="dot"></span><div style="min-width:0">' +
        '<div class="lb" title="' + esc(a.label).replace(/"/g, '&quot;') + '">' + esc(a.label) + '</div>' +
        '<div class="sub">' + lead + esc(a.model) + '</div></div>' +
        '<div class="n">' + a.requests + ' ' + esc(t('reqs')) + ' · ' + a.toolCalls + ' ' + esc(t('tools')) + ' · ' + ago(a.lastSeen) + '</div></div>';
    }).join('');
  }
  function loadTeam() { fetchJSON('/api/team', {}, 2).then(renderTeam).catch(function () {}); }
  setInterval(loadTeam, 3000);
  loadTeam();
  fetchJSON('/api/router/status', {}, 5).then(function (s) {
    sameModelToggle.checked = s.teamSameModel !== false;
    laneInput.value = String(s.parallelLimit || 0);
  }).catch(function () {});
  sameModelToggle.addEventListener('change', function () {
    var want = sameModelToggle.checked;
    post('/api/router/toggle', { teamSameModel: want }).then(function (s) {
      if (s.error) { toast(s.error, 'bad'); return; }
      sameModelToggle.checked = s.teamSameModel !== false;
      toast(s.teamSameModel !== false ? t('sameOn') : t('sameOff'), 'ok');
    }).catch(function () { toast(t('netErr'), 'bad'); });
  });
  laneInput.addEventListener('change', function () {
    var n = Math.max(0, Math.min(32, parseInt(laneInput.value, 10) || 0));
    laneInput.value = String(n);
    post('/api/router/toggle', { parallelLimit: n }).then(function (s) {
      if (s.error) { toast(s.error, 'bad'); return; }
      laneInput.value = String(s.parallelLimit || 0);
      toast(t('laneSaved', s.parallelLimit ? s.parallelLimit : t('noLimit')), 'ok');
    }).catch(function () { toast(t('netErr'), 'bad'); });
  });

  // ── bulk actions ──
  var testAllBtn = $('testAllBtn'), disableFailedBtn = $('disableFailedBtn'), testDisabledBtn = $('testDisabledBtn');
  function renderToolbar() {
    var failed = 0, off = 0;
    models.forEach(function (m) { if (m.disabled) { off++; return; } if (testStatuses[m.name] === 'fail') failed++; });
    disableFailedBtn.textContent = t('disableFailed') + ' (' + failed + ')';
    disableFailedBtn.disabled = bulkRunning || failed === 0;
    testDisabledBtn.textContent = t('testDisabled') + ' (' + off + ')';
    testDisabledBtn.disabled = bulkRunning || off === 0;
    testAllBtn.disabled = bulkRunning || !models.length;
  }
  function runBulk(items, step, onDone, onProgress) {
    bulkRunning = true; renderToolbar();
    var i = 0, ok = 0;
    (function next() {
      if (i >= items.length) { bulkRunning = false; renderToolbar(); onDone(ok, items.length); return; }
      if (onProgress) onProgress(i + 1, items.length);
      var m = items[i++];
      step(m).then(function (good) { if (good) ok++; next(); }).catch(next);
    })();
  }
  function testModel(name) {
    testingNames[name] = true; render();
    return post('/api/models/test', { name: name }).then(function (res) {
      delete testingNames[name];
      testStatuses[name] = res.ok ? 'pass' : 'fail';
      if (res.message) testInfo[name] = res.message;
      render();
      return !!res.ok;
    }).catch(function () { delete testingNames[name]; testStatuses[name] = 'fail'; render(); return false; });
  }
  function setDisabled(name, disabled) {
    return post('/api/models/toggle', { name: name, disabled: disabled }).then(function (res) { if (res.error) throw new Error(res.error); return true; });
  }
  var testAllLabel = testAllBtn.innerHTML;
  testAllBtn.addEventListener('click', function () {
    if (bulkRunning || !models.length) return;
    runBulk(models, function (m) { return testModel(m.name); }, function (ok, total) {
      testAllBtn.innerHTML = testAllLabel; applyLang();
      toast(t('testAllDone', ok, total), ok === total ? 'ok' : 'bad');
      load();
    }, function (n, total) { testAllBtn.innerHTML = '<span class="spin"></span> ' + esc(t('testing')) + ' ' + n + '/' + total; });
  });
  disableFailedBtn.addEventListener('click', function () {
    if (bulkRunning) return;
    var targets = models.filter(function (m) { return !m.disabled && testStatuses[m.name] === 'fail'; });
    if (!targets.length || !confirm(t('confirmDisable', targets.length))) return;
    runBulk(targets, function (m) { return setDisabled(m.name, true); }, function (ok, total) {
      toast(t('disabledDone', ok, total), ok === total ? 'ok' : 'bad'); load();
    });
  });
  testDisabledBtn.addEventListener('click', function () {
    if (bulkRunning) return;
    var targets = models.filter(function (m) { return m.disabled; });
    if (!targets.length) return;
    runBulk(targets, function (m) {
      return testModel(m.name).then(function (passed) { return passed ? setDisabled(m.name, false).catch(function () { return false; }) : false; });
    }, function (ok, total) { toast(t('reenabled', ok, total), ok ? 'ok' : 'bad'); load(); });
  });

  list.addEventListener('click', function (ev) {
    var el = ev.target;
    while (el && el !== list && !(el.getAttribute && el.getAttribute('data-action'))) el = el.parentElement;
    if (!el || el === list) return;
    var action = el.getAttribute('data-action'), name = el.getAttribute('data-name');
    if (action === 'delete') {
      if (!confirm(t('confirmDelete', name))) return;
      post('/api/models/delete', { name: name }).then(function (res) {
        if (res.error) { toast(res.error, 'bad'); return; }
        toast(t('removed', name), 'ok'); load();
      });
    } else if (action === 'test') {
      if (bulkRunning) return;
      testModel(name).then(function (passed) { toast(passed ? t('testOk') : t('testFailMsg', testInfo[name] || '—'), passed ? 'ok' : 'bad'); });
    } else if (action === 'toggle') {
      var wasDisabled = el.getAttribute('data-disabled') === '1';
      el.className = 'tg' + (wasDisabled ? ' on' : '');
      setDisabled(name, !wasDisabled).then(function () {
        toast(wasDisabled ? t('backOn', name) : t('turnedOff', name), wasDisabled ? 'ok' : ''); load();
      }).catch(function (e) { toast(e.message || t('netErr'), 'bad'); load(); });
    } else if (action === 'reuse') {
      var p = el.getAttribute('data-provider') || 'custom';
      if (!PROV[p]) p = 'custom';
      provider.value = p; applyProvider();
      idEl.value = el.getAttribute('data-extname') || '';
      nameEl.value = el.getAttribute('data-display') || '';
      urlEl.value = el.getAttribute('data-url') || '';
      keyEl.value = '';
      openAdd(false);
      post('/api/models/key', { name: name }).then(function (res) {
        if (res.apiKey) { keyEl.value = res.apiKey; toast(t('reuseLoaded'), 'ok'); } else { keyEl.focus(); toast(t('reuseNoKey')); }
      }).catch(function () { keyEl.focus(); toast(t('reuseNoKey')); });
    }
  });

  // ── add form ──
  var testResult = $('testResult');
  function toggleVis(btn, input) {
    btn.addEventListener('click', function () {
      var show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      btn.setAttribute('data-i18n', show ? 'hide' : 'show');
      btn.textContent = t(show ? 'hide' : 'show');
    });
  }
  toggleVis($('keyToggle'), keyEl);
  function formBody() { return { provider: provider.value, id: idEl.value, apiKey: keyEl.value, apiUrl: urlEl.value, displayName: nameEl.value }; }
  $('testBtn').addEventListener('click', function () {
    var btn = this;
    if (btn.disabled) return;
    btn.disabled = true;
    testResult.innerHTML = '<span class="spin"></span>';
    post('/api/models/test', formBody()).then(function (res) {
      btn.disabled = false;
      testResult.innerHTML = '<span class="' + (res.ok ? 'ok' : 'bad') + '">' + (res.ok ? '✓ ' + esc(t('connected')) : '✕ ' + esc(t('failed'))) + ' · ' + esc(res.message || res.error || t('failed')) + '</span>';
    }).catch(function (e) { btn.disabled = false; testResult.innerHTML = '<span class="bad">✕ ' + esc(t('netErr')) + ': ' + esc(e.message) + '</span>'; });
  });
  // ── model list and local discovery ──
  var catBox = $('catBox'), catList = $('catList');
  function chip(id, free, extra) {
    return '<span class="mc' + (free ? ' free' : '') + '" data-id="' + attr(id) + '"' + (extra || '') + '>' + esc(id) + '</span>';
  }
  function pickModel(id, p, url) {
    if (p && PROV[p]) { provider.value = p; urlEl.value = url || PROV[p].url; applyProvider(); if (url) urlEl.value = url; }
    idEl.value = id;
    if (!nameEl.value) nameEl.value = id;
    toast(t('picked'), 'ok');
  }
  $('catBtn').addEventListener('click', function () {
    catBox.innerHTML = '<span class="spin"></span>';
    post('/api/models/catalog', { provider: provider.value, apiUrl: urlEl.value, apiKey: keyEl.value }).then(function (res) {
      if (!res.ok) { catBox.innerHTML = '<span class="bad">✕ ' + esc(res.message || t('failed')) + '</span>'; return; }
      var list = res.models || [];
      if (!list.length) { catBox.textContent = t('catNone'); return; }
      catList.innerHTML = list.map(function (m) { return '<option value="' + attr(m.id) + '">' + (m.free ? 'free' : '') + '</option>'; }).join('');
      var free = list.filter(function (m) { return m.free; });
      var show = (free.length ? free : list).slice(0, 24);
      catBox.innerHTML = esc(t('catCount', list.length, free.length)) + '<div>' + show.map(function (m) { return chip(m.id, m.free); }).join('') + '</div>';
    }).catch(function (e) { catBox.innerHTML = '<span class="bad">✕ ' + esc(t('netErr')) + ': ' + esc(e.message) + '</span>'; });
  });
  $('localBtn').addEventListener('click', function () {
    catBox.innerHTML = '<span class="spin"></span>';
    fetchJSON('/api/local/discover', {}, 1).then(function (res) {
      var servers = res.servers || [];
      if (!servers.length) { catBox.textContent = t('localNone'); return; }
      catBox.innerHTML = esc(t('localFound')) + servers.map(function (sv) {
        return '<div class="srv"><b>' + esc(sv.name) + '</b> <bdi dir="ltr">' + esc(host(sv.url)) + '</bdi><div>' +
          sv.models.slice(0, 30).map(function (m) { return chip(m, false, ' data-p="' + attr(sv.preset) + '" data-url="' + attr(sv.url) + '"'); }).join('') + '</div></div>';
      }).join('');
    }).catch(function (e) { catBox.innerHTML = '<span class="bad">✕ ' + esc(t('netErr')) + ': ' + esc(e.message) + '</span>'; });
  });
  catBox.addEventListener('click', function (e) {
    var c = e.target.closest ? e.target.closest('.mc') : null;
    if (!c) return;
    pickModel(c.getAttribute('data-id'), c.getAttribute('data-p'), c.getAttribute('data-url'));
  });

  $('saveBtn').addEventListener('click', function () {
    var btn = this;
    btn.disabled = true; btn.textContent = t('saving');
    post('/api/models', formBody()).then(function (res) {
      btn.disabled = false; btn.textContent = t('save');
      if (res.error) { toast(res.error, 'bad'); testResult.innerHTML = '<span class="bad">' + esc(res.error) + '</span>'; return; }
      toast(t('saved', res.saved), 'ok');
      idEl.value = ''; nameEl.value = ''; keyEl.value = ''; keyEl.type = 'password';
      testResult.innerHTML = '';
      closeAdd(); load();
    }).catch(function (e) { btn.disabled = false; btn.textContent = t('save'); toast(e.message, 'bad'); });
  });

  // ── unified gateway ──
  var gwBase = $('gwBase'), gwKey = $('gwKey'), gwSnippet = $('gwSnippet');
  function loadGateway() {
    fetchJSON('/api/gateway/key', {}, 5).then(function (s) {
      var base = location.origin + '/v1';
      gwBase.value = base;
      gwKey.value = s.key;
      gwSnippet.value = [
        'Windows (cmd), permanent:',
        'setx ANTHROPIC_BASE_URL ' + base,
        'setx ANTHROPIC_AUTH_KEY ' + s.key,
        '',
        'PowerShell, current session:',
        '$env:ANTHROPIC_BASE_URL = "' + base + '"',
        '$env:ANTHROPIC_AUTH_KEY = "' + s.key + '"',
        '',
        'bash:',
        'export ANTHROPIC_BASE_URL=' + base,
        'export ANTHROPIC_AUTH_KEY=' + s.key,
        '',
        'then run: claude'
      ].join(String.fromCharCode(10));
    }).catch(function () { gwBase.value = t('keyStoreError'); gwKey.value = ''; gwSnippet.value = ''; });
  }
  toggleVis($('gwShow'), gwKey);
  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text);
    var ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); } finally { document.body.removeChild(ta); }
    return Promise.resolve();
  }
  $('gwCopy').addEventListener('click', function () { copyText(gwSnippet.value).then(function () { toast(t('copied'), 'ok'); }); });
  [].forEach.call(document.querySelectorAll('[data-copy]'), function (b) {
    b.addEventListener('click', function () { copyText($(b.getAttribute('data-copy')).value).then(function () { toast(t('copied'), 'ok'); }); });
  });
  $('gwRegen').addEventListener('click', function () {
    if (!confirm(t('confirmRegen'))) return;
    fetch('/api/gateway/regenerate', { method: 'POST' }).then(function (r) { if (!r.ok) throw new Error('rotation failed'); loadGateway(); toast(t('newKey'), 'ok'); }).catch(function () { gwKey.value = ''; gwSnippet.value = ''; toast(t('keyStoreError'), 'bad'); });
  });

  // Firefox can restore form values across reloads; these marks are session-only.
  window.addEventListener('pageshow', function () {
    [].forEach.call(document.querySelectorAll('#firstRunProgress select'), function (select) { select.value = 'unknown'; });
  });

  applyLang();
  applyProvider();
  loadGateway();
  load();
})();
`;
