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
    const setting = (data) => fetch(api + '/api/tenant/el-cano/product-visibility', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify(data) });
    const created = await fetch(api + '/api/tenant/el-cano/products', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ nombre: 'Filtro de prueba', precio: '1234.50', stock: 7 }) });
    assert.equal(created.status, 201);
    for (const nombre of ['Filtro secundario', 'Otro filtro']) {
      const extra = await fetch(api + '/api/tenant/el-cano/products', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ nombre, precio: '1500', stock: 2 }) });
      assert.equal(extra.status, 201);
    }
    profile = await fs.mkdtemp(path.join(os.tmpdir(), 'lubri-product-visibility-'));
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
    async function openProfileProducts() {
      await call('Page.navigate', { url: `${site}/el-cano/admin/mi-lubricentro` });
      await wait('[...document.querySelectorAll("[role=tab]")].some(el=>el.textContent.includes("Productos"))');
      await ev('[...document.querySelectorAll("[role=tab]")].find(el=>el.textContent.includes("Productos")).click()');
      await wait('document.querySelector("#show-product-prices") && !document.querySelector("#show-product-prices").disabled');
      assert.equal((await ev('location.pathname')).split('/').filter(Boolean).join('/'), 'el-cano/admin/mi-lubricentro', 'public settings stay in Mi lubricentro');
    }
    await call('Page.navigate', { url: `${site}/el-cano/admin/productos` });
    await wait('document.querySelectorAll(".tenant-products-table tbody tr[data-row-key]").length === 3');
    assert.equal(await ev('document.querySelectorAll(".product-visibility").length'), 0, 'catalog has no public-profile settings');
    await openProfileProducts();
    await wait('document.querySelector("#show-product-prices") && !document.querySelector("#show-product-prices").disabled');
    await wait('document.querySelector(".product-visibility-preview .business-product h3")?.textContent === "Filtro de prueba"');
    assert.equal(await ev('document.querySelectorAll(".product-visibility-preview .business-product").length'), 2);
    assert.equal(await ev('document.querySelectorAll(".product-visibility-preview .business-product-price").length'), 2);
    assert.equal(await ev('document.querySelectorAll(".product-visibility-preview .business-product-stock").length'), 0);
    assert.equal(await ev('document.querySelector("#show-product-prices").getAttribute("aria-checked")'), 'true');
    assert.equal(await ev('document.querySelector("#show-product-stock").getAttribute("aria-checked")'), 'false');
    await ev('document.querySelector("#show-product-prices").click()');
    await wait('document.querySelector("#show-product-prices").getAttribute("aria-checked") === "false" && !document.querySelector("#show-product-stock").disabled');
    assert.equal(await ev('document.querySelectorAll(".product-visibility-preview .business-product-price").length'), 0);
    await ev('document.querySelector("#show-product-stock").click()');
    await wait('document.querySelector("#show-product-stock").getAttribute("aria-checked") === "true" && !document.querySelector("#show-product-stock").disabled');
    assert.equal(await ev('document.querySelector(".product-visibility-preview .business-product-stock").textContent'), 'Stock: 7 unidades');
    await call('Page.navigate', { url: `${site}/el-cano` });
    await wait('[...document.querySelectorAll("[role=tab]")].some(el=>el.textContent.includes("Productos"))');
    await ev('[...document.querySelectorAll("[role=tab]")].find(el=>el.textContent.includes("Productos")).click()');
    await wait('document.querySelectorAll(".public-products .business-product").length === 3');
    assert.equal(await ev('document.querySelectorAll(".business-product-price").length'), 0);
    assert.equal(await ev('document.querySelector(".business-product-stock").textContent'), 'Stock: 7 unidades');
    assert.equal((await setting({ showProductPrices: true, showProductStock: false })).status, 200);
    await wait('document.querySelector(".business-product-price") && !document.querySelector(".business-product-stock")');
    assert.equal(await ev('document.querySelector(".business-product-price").textContent.includes("1.234,50")'), true);
    assert.equal((await setting({ showProductPrices: false, showProductStock: false })).status, 200);
    await wait('!document.querySelector(".business-product-price") && !document.querySelector(".business-product-stock")');
    assert.equal(await ev('document.querySelectorAll(".public-products .business-product").length'), 3, 'hidden fields do not hide the product');
    await call('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    assert.equal(await ev('document.documentElement.scrollWidth <= window.innerWidth'), true);
    await openProfileProducts();
    await wait('document.querySelector("#show-product-prices") && !document.querySelector("#show-product-prices").disabled');
    assert.equal(await ev('document.querySelector("#show-product-prices").getAttribute("aria-checked")'), 'false');
    assert.equal(await ev('document.querySelector("#show-product-stock").getAttribute("aria-checked")'), 'false');
    assert.equal(await ev('document.documentElement.scrollWidth <= window.innerWidth'), true);
    await wait('document.querySelector(".product-visibility-preview .business-product h3")?.textContent === "Filtro de prueba"');
    await ev(`window.__originalFetch=window.fetch;window.fetch=(input,init)=>String(input).includes('/product-visibility')?new Promise(resolve=>setTimeout(()=>resolve(Response.json({message:'Error de prueba'},{status:503})),1500)):window.__originalFetch(input,init);`);
    await ev('document.querySelector("#show-product-stock").click()');
    await wait('document.querySelector(".product-visibility-preview .business-product-stock")?.textContent === "Stock: 7 unidades"');
    await wait('document.querySelector(".product-visibility .ant-alert") && !document.querySelector("#show-product-stock").disabled');
    assert.equal(await ev('document.querySelector("#show-product-stock").getAttribute("aria-checked")'), 'false');
    assert.equal(await ev('document.querySelectorAll(".product-visibility-preview .business-product-stock").length'), 0, 'preview rolls back on save failure');
    await ev('window.fetch=window.__originalFetch');
    assert.deepEqual(errors, []);
    console.log('Product visibility switches persist; price and stock can be hidden separately; public profile updates live; products remain visible; mobile no overflow; no JavaScript errors.');
  } finally {
    ws?.close();
    if (chrome && chrome.exitCode === null) { chrome.kill(); await once(chrome, 'exit').catch(() => {}); }
    fixture.kill();
    if (profile && path.dirname(path.resolve(profile)) === path.resolve(os.tmpdir()) && path.basename(profile).startsWith('lubri-product-visibility-')) await fs.rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
})().catch((error) => { console.error(error); process.exitCode = 1; });
