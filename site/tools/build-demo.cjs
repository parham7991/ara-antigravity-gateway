/* Generate a safe, static demo of the real Gateway dashboard UI from the compiled source. */
const fs = require('fs');
const path = require('path');
const root = path.resolve(__dirname, '../..');
const { renderDashboardPage } = require(path.join(root, 'dist/gateway/dashboardPage.js'));
const { PROVIDERS } = require(path.join(root, 'dist/gateway/dashboard.js'));
const backend = fs.readFileSync(path.join(__dirname, 'demo-backend.js'), 'utf8');
if (backend.includes('</script')) throw new Error('Unsafe script terminator in demo backend');
let page = renderDashboardPage(PROVIDERS, '3.7.0 · main preview');
page = page.replace(/localStorage/g, 'window.__demoStorage');
for (const [from, to] of [
  ["testOk: 'Connection works'", "testOk: 'Simulated test complete'"],
  ["connected: 'Connected'", "connected: 'Simulated'"],
  ["Test sends a real request; saving does not prove a connection.", "In the product, test sends a request; here it is simulated."],
  ["Testing sends a generation request and may cost money. An HTTP success without reply text is not proof of a working model. Saving does not test connectivity.", "Demo only: no request is sent. A real product test can incur provider charges."],
  ["تست درخواست واقعی می‌فرستد؛ ذخیره اثبات اتصال نیست.", "در محصول تست درخواست واقعی می‌فرستد؛ اینجا شبیه‌سازی است."],
  ["تست درخواست تولید پاسخ می‌فرستد و ممکن است هزینه داشته باشد. موفقیت HTTP بدون متن پاسخ، اثبات کارکرد مدل نیست. ذخیره اتصال را تست نمی‌کند.", "فقط دمو: درخواستی ارسال نمی‌شود. تست محصول واقعی ممکن است هزینه داشته باشد."],
  ["saved: 'Saved \"{0}\". Check the model picker and try a reply in Antigravity.'", "saved: 'Saved \"{0}\" in the demo only.'"],
  ["testOk: 'اتصال برقرار است'", "testOk: 'تست شبیه‌سازی شد'"],
  ["connected: 'متصل شد'", "connected: 'شبیه‌سازی شد'"],
  ["saved: '«{0}» ذخیره شد. فهرست مدل‌ها و پاسخ را در Antigravity بررسی کنید.'", "saved: '«{0}» فقط در دمو ذخیره شد.'"],
]) { if (!page.includes(from)) throw new Error('Dashboard translation changed: ' + from); page = page.split(from).join(to); }
const csp = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; font-src data:; connect-src 'none'; form-action 'none'; base-uri 'none'; object-src 'none'";
page = page.replace('<head>', `<head>\n<meta http-equiv="Content-Security-Policy" content="${csp}">`);
page = page.replace('<body>', `<body>\n<style>
.demo-notice{display:flex;align-items:center;justify-content:center;gap:12px;flex-wrap:wrap;padding:9px 14px;background:#f1dfaa;color:#1b3440;font:600 12px/1.45 system-ui,sans-serif;text-align:center}
.demo-notice button{border:1px solid #45636a;background:transparent;border-radius:6px;padding:5px 9px;color:#102e34;font:inherit;cursor:pointer}
.demo-notice button:focus-visible{outline:3px solid #125f67;outline-offset:2px}
#health,#stUp,#gatewayPanel,.side__link[href="#gatewayPanel"],#custLink,#phoneLink,.side__link--external,#catBtn,#localBtn{display:none!important}
#apiKey,#apiUrl{opacity:.8;cursor:not-allowed}
#keyToggle,[data-action="reuse"]{display:none!important}
</style>\n<div class="demo-notice" role="note"><span id="demo-text">Interactive preview with sample data. No connection or changes to your device.</span><button type="button" id="demo-reset">Reset demo</button></div>\n<script>${backend}</script>`);
fs.mkdirSync(path.join(root,'site/demo'), {recursive:true});
fs.writeFileSync(path.join(root,'site/demo/index.html'), page);
console.log('Generated site/demo/index.html from dashboard source');
process.exit(0); // dashboard module owns background timers; no server should remain running
