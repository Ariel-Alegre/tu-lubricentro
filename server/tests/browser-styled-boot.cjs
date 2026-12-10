// Runs against an existing dev server, with an isolated API/DB and browser.
const assert = require('node:assert/strict');
const { fork, spawn } = require('node:child_process');
const { once } = require('node:events');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');

(async () => {
  const fixture = fork(path.join(__dirname, 'fixtures/sales-server.cjs'), [], { env: { ...process.env, TEST_PORT: '0' }, stdio: ['ignore', 'ignore', 'inherit', 'ipc'] });
  let chrome, ws, profile;
  try {
    const [{ port }] = await once(fixture, 'message', { signal: AbortSignal.timeout(30000) });
    const api = `http://127.0.0.1:${port}`;
    const login = await fetch(`${api}/api/tenant/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'el-cano@example.test', password: '123456' }) });
    assert.equal(login.status, 200); const { token } = await login.json();
    profile = await fs.mkdtemp(path.join(os.tmpdir(), 'lubri-styled-boot-'));
    chrome = spawn(process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', '--no-first-run', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'], { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    const endpoint = await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(Error('Chrome did not start')), 15000);
      chrome.once('error', reject);
      chrome.stderr.on('data', (data) => { stderr += data; const match = stderr.match(/DevTools listening on (ws:\/\/[^\s]+)/); if (match) { clearTimeout(timeout); resolve(match[1]); } });
    });
    const tabs = await (await fetch(endpoint.replace(/^ws:/, 'http:').replace(/\/devtools\/browser\/.*/, '/json'))).json();
    ws = new WebSocket(tabs.find((tab) => tab.type === 'page').webSocketDebuggerUrl);
    await once(ws, 'open');
    let id = 0; const pending = new Map(); const errors = []; const requests = [];
    ws.onmessage = ({ data }) => { const message = JSON.parse(data); if (message.method === 'Network.requestWillBeSent') requests.push(message.params.request.url); if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails.text); const callback = pending.get(message.id); if (callback) { pending.delete(message.id); callback(message); } };
    async function call(method, params = {}) {
      const result = await new Promise((resolve) => { const key = ++id; pending.set(key, resolve); ws.send(JSON.stringify({ id: key, method, params })); });
      if (result.error) throw Error(result.error.message); return result.result;
    }
    async function ev(expression) {
      const result = await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
      if (result.exceptionDetails) throw Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
      return result.result.value;
    }
    async function wait(expression) {
      const end = Date.now() + 60000;
      while (Date.now() < end) { try { if (await ev(expression)) return; } catch {} await new Promise((r) => setTimeout(r, 200)); }
      throw Error(`Timed out: ${expression}`);
    }
    await call('Page.enable'); await call('Runtime.enable'); await call('Network.enable');
    await call('Page.addScriptToEvaluateOnNewDocument', { source: `window.TU_LUBRICENTRO_API_URL=${JSON.stringify(api)};localStorage.setItem('tulubricentro:token:tenant:el-cano',${JSON.stringify(token)});` });
    const site = process.env.TEST_WEB_URL || 'http://localhost:3000';
    await call('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
    // Hold application JavaScript while allowing the HTML and CSS to load.
    const held=[];
    const oldMessage=ws.onmessage;
    ws.onmessage=event=>{const message=JSON.parse(event.data);if(message.method==='Fetch.requestPaused'){held.push(message.params.requestId);return}oldMessage(event)};
    await call('Fetch.enable',{patterns:[{urlPattern:'*://*/_next/static/*.js*',requestStage:'Request'}]});
    await call('Page.navigate',{url:`${site}/el-cano/admin`});
    await wait('Boolean(document.querySelector(".static-app-shell[data-route-pending]"))');
    assert.equal(await ev('getComputedStyle(document.querySelector(".static-app-content")).display'),'none','wrong server-rendered landing is hidden before app JavaScript loads');
    assert.equal(await ev('getComputedStyle(document.querySelector(".static-app-boot")).display'),'flex');
    assert.equal(await ev('getComputedStyle(document.querySelector(".static-boot-bar")).backgroundColor'),'rgb(21, 95, 160)','the skeleton is already styled with scripts delayed');
    assert.equal(await ev('document.querySelector(".static-boot-bar").getBoundingClientRect().height'),68);
    await call('Fetch.disable');
    await wait('Boolean(document.querySelector(".customers-list")) && !document.querySelector(".static-app-shell[data-route-pending]")');
    assert.notEqual(await ev('getComputedStyle(document.querySelector(".static-app-content")).display'),'none');
    // Reload repeats the same protection rather than showing landing text.
    await call('Fetch.enable',{patterns:[{urlPattern:'*://*/_next/static/*.js*',requestStage:'Request'}]});
    await call('Page.reload',{ignoreCache:true});
    await wait('Boolean(document.querySelector(".static-app-shell[data-route-pending]"))');
    assert.equal(await ev('getComputedStyle(document.querySelector(".static-app-content")).display'),'none');
    await call('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
    assert.equal(await ev('getComputedStyle(document.querySelector(".static-boot-sidebar")).display'),'none');
    assert.equal(await ev('document.documentElement.scrollWidth<=innerWidth'),true);
    await call('Fetch.disable');
    await wait('Boolean(document.querySelector(".customers-list")) && !document.querySelector(".static-app-shell[data-route-pending]")');
    // Public pages must be styled before client JavaScript is allowed to run.
    await call('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});
    for(const path of ['/', '/lubricentros/', '/prueba-gratis/']) {
      await call('Fetch.enable',{patterns:[{urlPattern:'*://*/_next/static/*.js*',requestStage:'Request'}]});
      await call('Page.navigate',{url:site+path});
      await wait('Boolean(document.querySelector(".landing-header"))');
      await wait('getComputedStyle(document.querySelector(".landing-nav")).display==="flex"');
      assert.notEqual(await ev('getComputedStyle(document.querySelector(".static-app-content")).display'),'none','SSR public content is visible without client JavaScript');
      assert.notEqual(await ev('getComputedStyle(document.querySelector(".landing")).backgroundColor'),'rgba(0, 0, 0, 0)','public page background is already styled');
      assert.equal(await ev('getComputedStyle(document.querySelector(".landing-container")).maxWidth'), 'none');
      assert.ok(await ev('document.querySelector(".landing-header").getBoundingClientRect().height>40'));
      if(path==='/') assert.equal(await ev('getComputedStyle(document.querySelector(".landing-hero-grid")).display'),'grid');
      if(path==='/prueba-gratis/') assert.ok(await ev('Boolean(document.querySelector(".trial-page"))'));
      await call('Fetch.disable');
      await wait('!document.querySelector(".static-app-shell[data-route-pending]")');
    }
    assert.deepEqual(errors,[]);
    console.log('PASS: styled skeleton precedes JS on private deep links and reload; wrong SSR page stays hidden; mobile and pre-hydration styles on home, directory and trial; no hydration errors.');
  } finally {
    ws?.close();
    if (chrome && chrome.exitCode === null) { chrome.kill(); await once(chrome, 'exit').catch(() => {}); }
    fixture.kill();
    if (profile && path.dirname(path.resolve(profile)) === path.resolve(os.tmpdir()) && path.basename(profile).startsWith('lubri-styled-boot-')) await fs.rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
})().catch((error) => { console.error(error); process.exitCode = 1; });
