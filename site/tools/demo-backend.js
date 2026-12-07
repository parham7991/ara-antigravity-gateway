/* Website-only simulation. Never send a request or store data in this frame. */
(function () {
  'use strict';
  window.__demoStorage = { getItem: function () { return null; }, setItem: function () {} };
  var fa = new URLSearchParams(location.search).get('lang') === 'fa';
  var sampleMessage = fa ? 'فقط شبیه‌سازی است؛ به هیچ سرویسی متصل نشد.' : 'Simulation only; no provider was contacted.';
  var models = [
    { name:'models/kimi-k2', displayName:'Kimi K2', provider:'custom', apiUrl:'https://demo.invalid/v1', externalModelName:'kimi-k2', keyMasked:'(demo)', disabled:false },
    { name:'models/deepseek', displayName:'DeepSeek', provider:'deepseek', apiUrl:'https://demo.invalid/v1', externalModelName:'deepseek-v3', keyMasked:'(demo)', disabled:false },
    { name:'models/ollama', displayName:'Ollama', provider:'ollama', apiUrl:'http://demo.invalid/v1', externalModelName:'qwen', keyMasked:'(none)', disabled:true }
  ];
  var router = { autoRouter:true, araMode:true, slimHistory:true, subagentAccess:true, loopGuard:true, teamSameModel:true, parallelLimit:0 };
  var settings = { commandBrake:true, languageGuard:true, slimPrompt:true, promptCache:true, brakeRules:'', routes:{}, budget:{} };
  function guardState() { return {settings:settings, hookLive:false, builtins:[], brakes:[], models:models.map(function (m) {return {name:m.name,free:true};}), budget:{}}; }
  function response(data, status) { return Promise.resolve(new Response(JSON.stringify(data), {status:status || 200,headers:{'Content-Type':'application/json'}})); }
  window.fetch = function (url, options) {
    try {
      var parsed = new URL(String(url), location.href);
      if (parsed.origin !== location.origin) return response({error:'Demo cannot connect to external services.'}, 403);
      var path = parsed.pathname;
      var body = options && options.body ? JSON.parse(options.body) : {};
      if (path === '/api/models' && (!options || !options.method || options.method === 'GET')) return response({models:models});
      if (path === '/api/models' && options && options.method === 'POST') {
        var id = String(body.id || '').trim().slice(0,80).replace(/[^a-zA-Z0-9._-]/g, '-');
        if (!id) return response({error:fa ? 'شناسهٔ مدل را وارد کنید.' : 'Enter a model ID.'});
        var name = 'models/' + id;
        models = models.filter(function (m) {return m.name !== name;});
        models.push({name:name,displayName:String(body.displayName || id).slice(0,80),provider:body.provider || 'custom',apiUrl:'https://demo.invalid/v1',externalModelName:id,keyMasked:'(demo)',disabled:false});
        return response({saved:name});
      }
      if (path === '/api/models/test') return response({ok:true,message:sampleMessage});
      if (path === '/api/models/toggle') { models.forEach(function (m) {if(m.name === body.name) m.disabled=!!body.disabled;}); return response({ok:true}); }
      if (path === '/api/models/delete') { models=models.filter(function (m) {return m.name !== body.name;}); return response({ok:true}); }
      if (path === '/api/models/key') return response({apiKey:''});
      if (path === '/api/models/catalog') return response({ok:true,models:[]});
      if (path === '/api/local/discover') return response({servers:[]});
      if (path === '/ara/health') return response({port:'demo',uptime:0});
      if (path === '/api/router/status') return response(router);
      if (path === '/api/router/toggle') { Object.keys(body).forEach(function (k) {router[k === 'enabled' ? 'autoRouter' : k] = body[k];}); return response(router); }
      if (path === '/api/routing/recent') return response({events:[]});
      if (path === '/api/guards') { Object.keys(body).forEach(function (k) {settings[k]=body[k];}); return response(guardState()); }
      if (path === '/api/team') return response({workingNow:0,agents:[],lanes:[]});
      if (path === '/api/gateway/key') return response({key:'DEMO ONLY'});
      return response({error:'Unavailable in the demo.'}, 403);
    } catch (e) { return response({error:'Unavailable in the demo.'}, 400); }
  };
  document.addEventListener('DOMContentLoaded', function () {
    var b = document.querySelector('[data-lang="' + (fa ? 'fa' : 'en') + '"]');
    if (b) b.click();
    var key = document.getElementById('apiKey');
    if (key) key.disabled=true;
    var apiUrl = document.getElementById('apiUrl');
    if (apiUrl) apiUrl.disabled=true;
    var label = document.getElementById('demo-text');
    var reset = document.getElementById('demo-reset');
    function updateNotice() {
      if (key) key.placeholder=fa ? 'در نسخهٔ نمایشی کلید وارد نکنید' : 'Demo only — no keys';
      if (label) label.textContent = fa ? 'نمایش تعاملی با دادهٔ نمونه؛ هیچ ارتباط یا تغییری در دستگاه شما انجام نمی‌شود.' : 'Interactive preview with sample data. No connection or changes to your device.';
      if (reset) reset.textContent=fa?'شروع دوباره':'Reset demo';
    }
    updateNotice();
    if (reset) reset.addEventListener('click', function () {location.reload();});
    document.querySelectorAll('[data-lang]').forEach(function (button) {
      button.addEventListener('click', function () { fa = button.getAttribute('data-lang') === 'fa'; updateNotice(); });
    });
    // Do not let visitors leave the embedded product for unsupported app pages.
    document.addEventListener('click',function(e) {
      var a=e.target.closest && e.target.closest('a[href]');
      if (a && a.getAttribute('href').charAt(0)!=='#') e.preventDefault();
    });
  });
})();
