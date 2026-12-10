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
    profile = await fs.mkdtemp(path.join(os.tmpdir(), 'lubri-registration-only-'));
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
    await call('Page.navigate', { url: `${site}/el-cano/admin` });
    await wait('[...document.querySelectorAll("button")].some(el=>el.textContent==="Registrar cliente / servicio" && !el.disabled)');
    await ev('[...document.querySelectorAll("button")].find(el=>el.textContent==="Registrar cliente / servicio").click()');
    await wait('Boolean(document.querySelector(".customer-modal #servicios")) && Boolean(document.querySelector(".customer-modal #monto"))');
    await ev('[...document.querySelectorAll(".customer-modal .ant-modal-footer button")].find(el=>el.textContent.includes("Cancelar")).click()');
    await ev('[...document.querySelectorAll("button")].find(el=>el.textContent==="Registrar cliente").click()');
    await wait('document.querySelector(".customer-modal #patente")?.getBoundingClientRect().width>0');
    assert.equal(await ev('Boolean(document.querySelector(".customer-modal #servicios"))'), false);
    assert.equal(await ev('Boolean(document.querySelector(".customer-modal #monto"))'), false);
    await ev(`(()=>{const el=document.querySelector('.customer-modal #patente');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,'ABC123');el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    await ev('document.querySelector(".customer-modal #tipoVehiculo").focus()');
    await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'ArrowDown', code: 'ArrowDown', windowsVirtualKeyCode: 40 });
    await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'ArrowDown', code: 'ArrowDown', windowsVirtualKeyCode: 40 });
    await wait(`Boolean(document.querySelector('.ant-select-item-option[title="Auto"]'))`);
    await ev(`document.querySelector('.ant-select-item-option[title="Auto"]').click()`);
    await ev('document.querySelector(".customer-modal .ant-modal-footer .ant-btn-primary").click()');
    await wait('document.querySelectorAll(".customers-list tbody tr[data-row-key]").length===1 && document.querySelector(".customer-history-content")?.textContent.includes("Todavía no hay servicios")');
    const response=await fetch(`${api}/api/tenant/el-cano/customers/plate/ABC123`, {headers:{Authorization:`Bearer ${token}`}});
    const vehicle=await response.json(); assert.deepEqual(vehicle.visitas, []); assert.equal(vehicle.tipoVehiculo,'auto');
    await ev('[...document.querySelectorAll("button")].find(el=>el.textContent==="Cerrar historial").click()');
    await ev(`document.querySelector('button[aria-label="Agregar servicio a patente ABC123"]').click()`);
    await wait('Boolean(document.querySelector(".customer-modal #servicios"))');
    assert.ok(await ev('document.querySelector(".customer-modal #tipoVehiculo").closest(".ant-select").textContent.includes("Auto")'));
    await call('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    assert.equal(await ev('document.documentElement.scrollWidth<=innerWidth'),true);
    assert.deepEqual(errors, []);
    console.log('PASS: client registration without service or payment; separate registration buttons; empty history; subsequent service available; mobile and no JS errors.');
  } finally {
    ws?.close();
    if (chrome && chrome.exitCode === null) { chrome.kill(); await once(chrome, 'exit').catch(() => {}); }
    fixture.kill();
    if (profile && path.dirname(path.resolve(profile)) === path.resolve(os.tmpdir()) && path.basename(profile).startsWith('lubri-registration-only-')) await fs.rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
})().catch((error) => { console.error(error); process.exitCode = 1; });
