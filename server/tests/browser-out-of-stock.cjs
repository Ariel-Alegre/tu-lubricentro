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
    profile = await fs.mkdtemp(path.join(os.tmpdir(), 'lubri-out-of-stock-'));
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

    const zeroResponse=await fetch(api+'/api/tenant/el-cano/products',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify({nombre:'Agotado de prueba',precio:'2500',stock:0})});assert.equal(zeroResponse.status,201);const zero=await zeroResponse.json();
    await call('Page.navigate',{url:site+'/el-cano/admin/productos'});
    await wait('document.querySelectorAll(".tenant-products-table tbody tr[data-row-key]").length===4');
    await ev('[...document.querySelectorAll(".tenant-products-title a")].find(el=>el.textContent.includes("Ver productos sin stock")).click()');
    await wait('document.querySelector(".tenant-products-title h1")?.textContent==="Productos sin stock" && document.querySelectorAll(".tenant-products-table tbody tr[data-row-key]").length===1');
    assert.equal(await ev('location.pathname.split("/").filter(Boolean).slice(-2).join("/")'),'productos/sin-stock');
    assert.ok(await ev('document.querySelector(".tenant-products-table tbody").textContent.includes("Agotado de prueba")'));
    await call('Page.reload',{ignoreCache:true});await wait('document.querySelectorAll(".tenant-products-table tbody tr[data-row-key]").length===1');
    await ev('[...document.querySelectorAll("button")].find(el=>el.getAttribute("aria-label")==="Editar Agotado de prueba").click()');
    await wait('Boolean(document.querySelector(".tenant-product-modal input[id=stock]"))');
    await ev('(()=>{const e=document.querySelector(".tenant-product-modal input[id=stock]");Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(e,"4");e.dispatchEvent(new Event("input",{bubbles:true}));e.dispatchEvent(new Event("change",{bubbles:true}));})()');
    await ev('document.querySelector(".tenant-product-modal .ant-modal-footer .ant-btn-primary").click()');
    await wait('document.querySelectorAll(".tenant-products-table tbody tr[data-row-key]").length===0 && document.querySelector(".tenant-products-list").textContent.includes("No hay productos sin stock")');
    await ev('[...document.querySelectorAll(".tenant-products-title a")].find(el=>el.textContent.includes("Ver todos los productos")).click()');
    await wait('document.querySelector(".tenant-products-title h1")?.textContent==="Productos" && document.querySelectorAll(".tenant-products-table tbody tr[data-row-key]").length===4');
    assert.equal((await(await fetch(api+'/api/tenant/el-cano/products',{headers:{Authorization:'Bearer '+token}})).json()).find(p=>p.id===zero.id).stock,4);
    await call('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});await wait('document.querySelectorAll(".tenant-product-card").length===4');
    assert.equal(await ev('document.documentElement.scrollWidth<=innerWidth'),true);
    assert.deepEqual(errors,[]);console.log('PASS: out-of-stock route/button, only zero-stock products, direct reload, edit/restock removes row, back to full catalog, mobile no overflow, no runtime errors.');
  } finally {
    ws?.close();
    if (chrome && chrome.exitCode === null) { chrome.kill(); await once(chrome, 'exit').catch(() => {}); }
    fixture.kill();
    if (profile && path.dirname(path.resolve(profile)) === path.resolve(os.tmpdir()) && path.basename(profile).startsWith('lubri-out-of-stock-')) await fs.rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
})().catch((error) => { console.error(error); process.exitCode = 1; });
