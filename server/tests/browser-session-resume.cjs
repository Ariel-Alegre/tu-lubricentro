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
    assert.equal(Object.hasOwn(JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString()), 'exp'), false, 'session token has no time expiry');
    const rootResponse=await fetch(`${api}/api/admin/login`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:'root@example.test',password:'root-test-password'})});
    assert.equal(rootResponse.status,200);const root=await rootResponse.json();
    const account=await(await fetch(`${api}/api/tenant/el-cano/session`,{headers:{Authorization:`Bearer ${token}`}})).json();
    profile = await fs.mkdtemp(path.join(os.tmpdir(), 'lubri-session-resume-'));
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
    await call('Page.navigate',{url:`${site}/login/admin`});
    await wait('location.pathname.split("/").filter(Boolean).join("/")==="el-cano/admin" && Boolean(document.querySelector(".customers-list"))');
    assert.equal(await ev('localStorage.getItem("tulubricentro:last-tenant")'),'el-cano');
    assert.equal(requests.filter(url=>url.endsWith('/api/tenant/login')).length,0,'saved session does not submit credentials');
    // Opening the landing and clicking its existing entry link goes straight back in.
    await call('Page.navigate',{url:site});
    await wait('[...document.querySelectorAll("a")].some(el=>el.getAttribute("href")==="/login/admin")');
    await ev('[...document.querySelectorAll("a")].find(el=>el.getAttribute("href")==="/login/admin").click()');
    await wait('location.pathname.split("/").filter(Boolean).join("/")==="el-cano/admin" && Boolean(document.querySelector(".customers-list"))');
    await call('Page.reload');
    await wait('Boolean(document.querySelector(".customers-list"))');
    // Root revokes the existing token and the live socket removes this device.
    const revoked=await fetch(`${api}/api/admin/lubricentros/${account.id}/estado`,{method:'PATCH',headers:{'Content-Type':'application/json',Authorization:`Bearer ${root.token}`},body:JSON.stringify({estado:'Inactivo'})});
    assert.equal(revoked.status,200);
    await wait('location.pathname.split("/").filter(Boolean).join("/")==="login/admin" && Boolean(document.querySelector("form"))');
    assert.equal(await ev('localStorage.getItem("tulubricentro:last-tenant")'),'');
    assert.equal(await ev('localStorage.getItem("tulubricentro:token:tenant:el-cano")'),null);
    // The init script restores the stale token on this new document: it must still
    // be rejected by the API rather than granting access from local storage.
    await call('Page.navigate',{url:`${site}/el-cano/admin`});
    await wait('location.pathname.split("/").filter(Boolean).join("/")==="login/admin" && Boolean(document.querySelector("form"))');
    assert.equal(await ev('Boolean(document.querySelector(".customers-list"))'),false);
    assert.deepEqual(errors,[]);
    console.log('PASS: saved session resumes from login and landing without credentials; reload persists; root revocation closes panel and blocks stale tokens.');
  } finally {
    ws?.close();
    if (chrome && chrome.exitCode === null) { chrome.kill(); await once(chrome, 'exit').catch(() => {}); }
    fixture.kill();
    if (profile && path.dirname(path.resolve(profile)) === path.resolve(os.tmpdir()) && path.basename(profile).startsWith('lubri-session-resume-')) await fs.rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
})().catch((error) => { console.error(error); process.exitCode = 1; });
