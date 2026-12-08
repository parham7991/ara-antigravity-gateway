import os,tempfile,subprocess,socket,select,time
from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path.cwd()
with tempfile.TemporaryDirectory(prefix='ara-unified-ui-') as h:
 data=Path(h)/'data';data.mkdir();key=Path(h)/'unified.json';key.write_text('{bad-synthetic-key')
 with socket.socket() as probe:probe.bind(('127.0.0.1',0));port=probe.getsockname()[1]
 env=os.environ.copy();env.update({'ARA_HOME_OVERRIDE':h,'ARA_DATA_DIR':str(data),'ARA_UNIFIED_KEY_FILE':str(key),'ARA_PORT':str(port),'HOME':h})
 script="const s=require('./dist/gateway/server');s.startProxy().then(()=>console.log('READY'));"
 proc=subprocess.Popen(['node','-e',script],cwd=root,env=env,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True,bufsize=1)
 try:
  deadline=time.monotonic()+15;ready=False
  while time.monotonic()<deadline:
   if select.select([proc.stdout],[],[],1)[0]:
    line=proc.stdout.readline()
    if 'READY' in line:ready=True;break
   if proc.poll() is not None:break
  assert ready,'gateway failed to start'
  with sync_playwright() as p:
   b=p.chromium.launch(headless=True,args=['--no-sandbox'] if os.environ.get('CHROMIUM_NO_SANDBOX')=='1' else []); page=b.new_page()
   page.route('**/*',lambda r:r.continue_() if r.request.url.startswith('http://127.0.0.1:'+str(port)+'/') else r.abort())
   page.on('dialog',lambda d:d.accept())
   page.goto('http://127.0.0.1:'+str(port)+'/dashboard',wait_until='domcontentloaded')
   page.locator('a[href="#gatewayPanel"]').click()
   page.locator('#gwRegen').click()
   page.get_by_text('Unified key unavailable or request failed.',exact=False).first.wait_for(timeout=10000)
   assert page.locator('#gwKey').input_value()==''
   assert page.locator('#gwSnippet').input_value()==''
   assert key.read_text()=='{bad-synthetic-key'
   print('PASS Chromium: storage error visible; no false rotation success; no stale key; file unchanged')
   b.close()
 finally:
  proc.terminate()
  try:proc.wait(timeout=5)
  except subprocess.TimeoutExpired:proc.kill();proc.wait()
