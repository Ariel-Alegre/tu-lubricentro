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
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    const past = new Date(`${today}T00:00:00Z`); past.setUTCDate(past.getUTCDate() - 2);
    const request = (url, body) => fetch(api + url, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ solicitudId: require('node:crypto').randomUUID(), monto: '0', ...body }) });
    const response = await request('/api/tenant/el-cano/customers', { fecha: today, patente: 'ABC123', nombre: 'Cliente de prueba', servicio: 'Garantia vigente', garantiaDias: 30, monto: '20000', manoObra: '10000', metodoPago: 'efectivo', tipoVehiculo: 'auto' });
    assert.equal(response.status, 201); const vehicle = await response.json();
    assert.equal((await request(`/api/tenant/el-cano/customers/vehicles/${vehicle.id}/visits`, { fecha: past.toISOString().slice(0, 10), servicio: 'Garantia anterior', garantiaDias: 1 })).status, 201);
    assert.equal((await request(`/api/tenant/el-cano/customers/vehicles/${vehicle.id}/visits`, { fecha: today, servicio: 'Sin garantia' })).status, 201);
    assert.equal((await request('/api/tenant/el-cano/services', { nombre: 'Alineacion y balanceo', precio: '15000', precioCamioneta: '25000' })).status, 201);
    assert.equal((await request('/api/tenant/el-cano/services', { nombre: 'Filtro adicional', precio: '3000', precioCamioneta: '5000' })).status, 201);
    profile = await fs.mkdtemp(path.join(os.tmpdir(), 'lubri-service-edit-'));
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
    await wait('document.querySelectorAll(".customers-list tbody tr[data-row-key]").length === 1');
    await ev('document.querySelector(".customer-history-button").click()');
    await wait('document.querySelectorAll(".customer-visit").length === 3');
    await ev('[...document.querySelectorAll(".customer-visit")].find(el=>el.querySelector("h3").textContent === "Garantia vigente").querySelector(".history-visit-actions button").click()');
    await wait('document.querySelector(".customer-modal #garantiaDias")?.getBoundingClientRect().width > 0');
    assert.equal(await ev('document.querySelector(".customer-modal #garantiaDias").value'), '30');
    assert.equal(await ev('document.querySelector(".customer-modal #monto").value'), '20000.00');
    assert.equal(await ev('document.querySelector(".customer-modal #manoObra").value'), '10000.00');
    await ev(`(()=>{const el=document.querySelector('.customer-modal #observaciones');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(el,'Observacion corregida');el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    await ev(`(()=>{const el=document.querySelector('.customer-modal #garantiaDias');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,'60');el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));el.blur();})()`);
    await ev('document.querySelector(".customer-modal #servicios").focus()');
    await call('Input.insertText', { text: 'Alineacion y balanceo' });
    await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
    await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
    await wait('document.querySelector(".customer-modal #manoObra").value==="15000.00" && document.querySelector(".customer-modal #monto").value==="25000.00"');
    // The saved 10,000 in products stays in the total when labor changes.
    await ev('document.querySelector(".customer-modal #tipoVehiculo").focus()');
    await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'ArrowDown', code: 'ArrowDown', windowsVirtualKeyCode: 40 });
    await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'ArrowDown', code: 'ArrowDown', windowsVirtualKeyCode: 40 });
    await wait(`Boolean(document.querySelector('.ant-select-item-option[title="Camioneta"]'))`);
    await ev(`document.querySelector('.ant-select-item-option[title="Camioneta"]').click()`);
    await wait('document.querySelector(".customer-modal #manoObra").value==="25000.00" && document.querySelector(".customer-modal #monto").value==="35000.00"');
    for (const [field, value] of [['monto', '30000'], ['manoObra', '18000']]) await ev(`(()=>{const el=document.querySelector('.customer-modal #'+${JSON.stringify(field)});Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,${JSON.stringify(value)});el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));el.blur()})()`);
    // Adding priced services must still update the amount after a manual override.
    await ev('document.querySelector(".customer-modal #servicios").focus()');
    await call('Input.insertText', { text: 'Filtro adicional' });
    await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
    await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
    await wait('document.querySelector(".customer-modal #manoObra").value==="30000.00" && document.querySelector(".customer-modal #monto").value==="42000.00"');
    await ev(`(()=>{const chip=[...document.querySelectorAll('.customer-modal .ant-select-selection-item')].find(el=>el.title==='Filtro adicional');chip.querySelector('.ant-select-selection-item-remove').click()})()`);
    await wait('document.querySelector(".customer-modal #manoObra").value==="25000.00" && document.querySelector(".customer-modal #monto").value==="37000.00"');
    for (const [field, value] of [['monto', '30000'], ['manoObra', '18000']]) await ev(`(()=>{const el=document.querySelector('.customer-modal #'+${JSON.stringify(field)});Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,${JSON.stringify(value)});el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));el.blur()})()`);
    await ev('document.querySelector(".customer-modal .ant-modal-footer .ant-btn-primary").click()');
    await wait('document.querySelector(".customer-history-content")?.getBoundingClientRect().width > 0 && document.querySelector(".customer-history-content").textContent.includes("Observacion corregida")');
    assert.ok(await ev('document.querySelector(".customer-history-content").textContent.includes("30.000,00")'));
    assert.equal(await ev('document.querySelectorAll(".customer-visit").length'), 3, 'editing does not add another service');
    assert.equal(await ev('document.querySelector(".customer-history-content").textContent.includes("Alineacion y balanceo")'), true);
    assert.equal(await ev('document.querySelector(".service-warranty.vigente").textContent.includes("60")'), true);
    await call('Page.navigate', { url: `${site}/el-cano/ABC123` });
    await wait('document.querySelector(".shared-history-visits")?.textContent.includes("Alineacion y balanceo") && document.querySelector(".service-warranty.vigente")?.textContent.includes("60")');
    assert.equal(await ev('document.querySelectorAll(".shared-history-visits > li").length'), 3);
    await call('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    assert.equal(await ev('document.documentElement.scrollWidth <= window.innerWidth'), true);
    assert.deepEqual(errors, []);
    console.log('Service editor reprices catalog services by vehicle type while preserving products and manual overrides; loads saved fields, updates manual/catalog tags, warranty and notes; no duplicate visits; public history updated; mobile no overflow; no JavaScript errors.');
  } finally {
    ws?.close();
    if (chrome && chrome.exitCode === null) { chrome.kill(); await once(chrome, 'exit').catch(() => {}); }
    fixture.kill();
    if (profile && path.dirname(path.resolve(profile)) === path.resolve(os.tmpdir()) && path.basename(profile).startsWith('lubri-service-edit-')) await fs.rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
})().catch((error) => { console.error(error); process.exitCode = 1; });
