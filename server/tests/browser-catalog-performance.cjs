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
    const products = Array.from({ length: 1435 }, (_, i) => ({ id: '', nombre: `Producto ${String(i).padStart(4, '0')}`, precio: '1200', stock: 10, barcode: `TEST-${i}` }));
    const imported = await fetch(`${api}/api/tenant/el-cano/products/import`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ products }) });
    assert.equal(imported.status, 200);
    for (let i = 0; i < 21; i++) {
      const sale = await fetch(`${api}/api/tenant/el-cano/sales`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ solicitudId: require('node:crypto').randomUUID(), metodoPago: 'efectivo', items: [{ type: 'service', serviceId: require('node:crypto').randomUUID(), nombre: `Servicio ${i}`, precio: '100', cantidad: 1 }] }) });
      assert.equal(sale.status, 201);
    }
    profile = await fs.mkdtemp(path.join(os.tmpdir(), 'lubri-catalog-perf-'));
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
    await call('Page.navigate', { url: `${site}/el-cano/admin/productos` });
    await wait('document.querySelectorAll(".tenant-products-table tbody tr[data-row-key]").length === 10');
    assert.equal(await ev('document.querySelectorAll(".tenant-product-card").length'), 0, 'desktop does not mount hidden mobile cards');
    await call('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    await wait('document.querySelectorAll(".tenant-product-card").length === 10');
    assert.equal(await ev('document.querySelectorAll(".tenant-products-table").length'), 0);
    await ev(`(()=>{const el=document.querySelector('.tenant-products-toolbar input');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,'TEST-1434');el.dispatchEvent(new Event('input',{bubbles:true}));})()`);
    await wait('document.querySelectorAll(".tenant-product-card").length === 1 && document.querySelector(".tenant-product-card").textContent.includes("Producto 1434")');
    assert.equal(await ev('document.documentElement.scrollWidth <= window.innerWidth'), true);
    await call('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
    await call('Page.navigate', { url: `${site}/el-cano/admin/ventas` });
    await wait('document.querySelectorAll(".sales-history tbody tr[data-row-key]").length === 20 && document.querySelectorAll(".sales-catalog tbody tr[data-row-key]").length > 0');
    await new Promise((resolve) => setTimeout(resolve, 1000));
    const catalogRequests = () => requests.filter((url) => url === `${api}/api/tenant/el-cano/products`).length;
    const beforePageChange = catalogRequests();
    await ev('document.querySelector(".sales-history .ant-pagination-next button").click()');
    await wait('document.querySelectorAll(".sales-history tbody tr[data-row-key]").length === 1');
    assert.equal(catalogRequests(), beforePageChange, 'sales history pagination does not download the catalog again');
    await call('Page.navigate', { url: `${site}/el-cano` });
    await wait('[...document.querySelectorAll("[role=tab]")].some(el=>el.textContent.includes("Productos"))');
    await ev('[...document.querySelectorAll("[role=tab]")].find(el=>el.textContent.includes("Productos")).click()');
    await wait('document.querySelectorAll(".public-products .business-product").length === 12');
    assert.equal(await ev('document.querySelector(".public-products-results").textContent.includes("1435")'), true);
    await ev('document.querySelector(".public-products .ant-pagination-next button").click()');
    await wait('document.querySelector(".public-products .business-product h3")?.textContent === "Producto 0012"');
    assert.deepEqual(errors, []);
    console.log('1435 products: desktop 10 rows/0 hidden cards; mobile 10 cards; exact scan finds last product; public profile 12 cards/page; sales pagination does not download catalog; no overflow or JS errors.');
  } finally {
    ws?.close();
    if (chrome && chrome.exitCode === null) { chrome.kill(); await once(chrome, 'exit').catch(() => {}); }
    fixture.kill();
    if (profile && path.dirname(path.resolve(profile)) === path.resolve(os.tmpdir()) && path.basename(profile).startsWith('lubri-catalog-perf-')) await fs.rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
})().catch((error) => { console.error(error); process.exitCode = 1; });
