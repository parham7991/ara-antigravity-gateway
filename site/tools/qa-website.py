from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from threading import Thread
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright
import os
from pathlib import Path

# Optional standalone check: Python Playwright plus a compatible browser.
# No remote providers, keys, or production services are contacted.
os.chdir(Path(__file__).resolve().parent.parent)
class H(SimpleHTTPRequestHandler):
 def log_message(self,*a): pass
server=ThreadingHTTPServer(('127.0.0.1',0),H); Thread(target=server.serve_forever,daemon=True).start(); port=server.server_port
fail=[]; outbound=[]
with sync_playwright() as p:
 browser_name=os.environ.get('ARA_QA_BROWSER','chromium')
 if browser_name not in ('chromium','firefox','webkit'): raise ValueError('ARA_QA_BROWSER must be chromium, firefox or webkit')
 launch = {'headless': True}
 if browser_name=='chromium' and os.environ.get('CHROMIUM_PATH'): launch['executable_path'] = os.environ['CHROMIUM_PATH']
 if browser_name=='chromium' and os.environ.get('CHROMIUM_NO_SANDBOX') == '1': launch['args'] = ['--no-sandbox']
 b=getattr(p,browser_name).launch(**launch)
 print('BROWSER',browser_name,b.version)
 def context(width,js=True,reduced='no-preference',blockrules=False,blockthree=False):
  c=b.new_context(viewport={'width':width,'height':900},locale='en-US',java_script_enabled=js,reduced_motion=reduced)
  def routing(r):
   u=urlparse(r.request.url)
   if u.hostname=='127.0.0.1' and u.port==port:
    if (blockrules and u.path.endswith('/assets/brake-rules.js')) or (blockthree and '/assets/vendor/three/' in u.path):r.abort()
    else:r.continue_()
   else:outbound.append(u.hostname);r.abort()
  c.route('**/*',routing);return c
 for lang in ('en','fa'):
  for width in (320,768,1440):
   c=context(width);page=c.new_page();err=[];page.on('pageerror',lambda e:err.append(str(e)))
   try:
    page.goto(f'http://127.0.0.1:{port}/'+('fa/' if lang=='fa' else '?lang=en'),wait_until='networkidle',timeout=20000)
    assert page.locator('html').get_attribute('lang')==lang
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth+1'), 'horizontal overflow'
    assert page.locator('#vTitle').inner_text() == ('Built-in rule matched (simulation)' if lang=='en' else 'قانون پیش‌فرض منطبق شد (شبیه‌سازی)')
    page.locator('[data-route="fallback"]').focus();page.keyboard.press('Enter');assert page.locator('[data-route-panel="fallback"]').is_visible()
    page.locator('#cmdIn').fill('harmless fixture input');assert ('No built-in rule matched' if lang=='en' else 'هیچ قانون پیش‌فرضی منطبق نشد') in page.locator('#vTitle').inner_text()
    if width<1024:
     page.locator('.nav__toggle').click(); assert page.locator('.nav__toggle').get_attribute('aria-expanded')=='true'
     assert ('Show' if lang=='en' else 'نمایش') in page.locator('.nav__expand').get_attribute('aria-label')
     page.keyboard.press('Escape');assert page.locator('.nav__toggle').get_attribute('aria-expanded')=='false'
    demo=page.locator('iframe.demo-frame'); demo.scroll_into_view_if_needed();frame=page.frame_locator('iframe.demo-frame'); frame.locator('#firstRunAdd').click(timeout=10000);assert frame.locator('#addPanel').get_attribute('aria-hidden')=='false'
    frame.locator('#firstRunProgress summary').focus(); page.keyboard.press('Enter')
    select=frame.locator('#firstStatus-backup'); assert select.is_visible() and select.input_value()=='unknown'
    select.focus(); page.keyboard.press('ArrowDown'); assert select.input_value()=='done'
    assert frame.locator('#firstStatus-install').input_value()=='unknown'
    assert ('Manually marked only' if lang=='en' else 'صرفاً ثبت دستی') in frame.locator('#firstRunProgress').inner_text()
    assert frame.locator('#firstStatus-reply').input_value()=='unknown'
    assert page.locator('iframe.demo-frame').get_attribute('sandbox')=='allow-scripts allow-modals'
    assert not err, str(err)
    print('PASS',lang,width,'navigation, routing, brake, sandboxed demo, no overflow')
   except Exception as e:fail.append((lang,width,str(e)))
   finally:c.close()
 # The progress panel is manual, independent and reset on reload, including direct demo use.
 for lang in ('en','fa'):
  c=context(390); page=c.new_page()
  try:
   page.goto(f'http://127.0.0.1:{port}/demo/?lang='+lang,wait_until='networkidle',timeout=20000)
   page.locator('#firstRunProgress summary').click()
   page.locator('#firstStatus-backup').select_option('done')
   assert page.locator('#firstStatus-reply').input_value()=='unknown'
   page.reload(wait_until='networkidle',timeout=20000)
   assert page.locator('#firstStatus-backup').input_value()=='unknown'
   print('PASS',lang,'manual progress reset on reload')
  except Exception as e: fail.append((lang,'progress-reload',str(e)))
  finally: c.close()
 for lang in ('en','fa'):
  for mode in ('blocked-rules','no-js','reduced-motion','no-webgl-module','no-webgl'):
   c=context(390,js=mode!='no-js',reduced='reduce' if mode=='reduced-motion' else 'no-preference',blockrules=mode=='blocked-rules',blockthree=mode=='no-webgl-module');page=c.new_page()
   try:
    if mode=='no-webgl':
     page.add_init_script("const old=HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext=function(k,...a){return (k==='webgl'||k==='webgl2'||k==='experimental-webgl') ? null : old.call(this,k,...a)}")
    page.goto(f'http://127.0.0.1:{port}/'+('fa/' if lang=='fa' else '?lang=en'),wait_until='networkidle',timeout=20000)
    if mode in ('blocked-rules','no-js'):
     assert ('unavailable' if lang=='en' else 'در دسترس نیست') in page.locator('#vTitle').inner_text().lower()
     assert 'is-ok' not in page.locator('#verdict').get_attribute('class')
    if mode=='no-js':assert page.locator('.nojs-nav').is_visible() and page.locator('.nojs-nav a[href="#install"]').is_visible()
    if mode in ('no-webgl-module','no-webgl'):assert page.locator('.route-stage').get_attribute('data-scene')=='fallback' and page.locator('.route-stage__fallback').is_visible()
    if mode=='reduced-motion':assert page.evaluate("matchMedia('(prefers-reduced-motion: reduce)').matches")
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth+1')
    print('PASS',lang,mode)
   except Exception as e:fail.append((lang,mode,str(e)))
   finally:c.close()
 # Cold local page load, no network throttling, resource entry sizes include body as decoded bytes.
 for lang in ('en','fa'):
  c=context(1440);page=c.new_page()
  page.goto(f'http://127.0.0.1:{port}/'+('fa/' if lang=='fa' else '?lang=en'),wait_until='networkidle',timeout=20000)
  stats=page.evaluate("""() => { let r=performance.getEntriesByType('resource'); let n=performance.getEntriesByType('navigation')[0];return {resources:r.length,resourceBytes:r.reduce((a,x)=>a+x.decodedBodySize,0),docBytes:n.decodedBodySize,domMs:Math.round(n.domContentLoadedEventEnd),loadMs:Math.round(n.loadEventEnd),scene:document.querySelector('.route-stage')?.dataset.scene}; }""")
  print('LOCAL_COLD_MEASUREMENT',lang,stats)
  if stats['resourceBytes'] + stats['docBytes'] > 1600000 or stats['resources'] > 30: fail.append((lang,'performance-budget',str(stats)))
  c.close()
 b.close()
server.shutdown();server.server_close(); print('BLOCKED_EXTERNAL',len(outbound))
for f in fail: print('FAIL',f)
if fail:raise SystemExit(1)
