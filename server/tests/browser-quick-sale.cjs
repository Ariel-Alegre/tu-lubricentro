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
    const response=await fetch(`${api}/api/tenant/el-cano/products`,{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${token}`},body:JSON.stringify({nombre:'Aceite prueba',precio:'8000',stock:3})});
    assert.equal(response.status,201);const product=await response.json();
    profile = await fs.mkdtemp(path.join(os.tmpdir(), 'lubri-quick-sale-'));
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
    const click = (selector) => ev(`document.querySelector(${JSON.stringify(selector)}).click()`);
    const add = () => click('button[aria-label="Vender Aceite prueba"]');
    const confirm = () => ev('[...document.querySelectorAll(".sales-checkout button")].find(el=>el.textContent.includes("Confirmar venta")||el.textContent.includes("Registrar venta pendiente")).click()');
    const apiSales=async()=> (await(await fetch(`${api}/api/tenant/el-cano/sales`,{headers:{Authorization:`Bearer ${token}`}})).json());

    async function input(selector,value){await ev('(()=>{const e=document.querySelector('+JSON.stringify(selector)+');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(e,'+JSON.stringify(value)+');e.dispatchEvent(new Event("input",{bubbles:true}));e.dispatchEvent(new Event("change",{bubbles:true}));e.dispatchEvent(new FocusEvent("blur",{bubbles:true}));})()');}
    await call('Page.navigate',{url:site+'/el-cano/admin/ventas'});
    await wait('Boolean(document.querySelector(".sales-quick-button")) && !document.querySelector(".sales-quick-button").disabled');
    assert.ok(await ev('document.querySelector(".sales-quick-button").nextElementSibling.classList.contains("sales-catalog-service-button")'));
    await click('.sales-quick-button');
    await wait('Boolean(document.querySelector(".sale-quick-modal input[id=nombre]"))');
    await click('.sale-quick-modal .ant-modal-footer .ant-btn-primary');
    await wait('document.querySelector(".sale-quick-modal").textContent.includes("Ingresá el nombre del producto")');
    await input('.sale-quick-modal input[id=nombre]','Filtro especial rápido');
    await input('.sale-quick-modal input[id=cantidad]','2');
    await input('.sale-quick-modal input[id=precio]','1250.25');
    await input('.sale-quick-modal input[id=cantidad]','5');
    await wait('document.querySelector(".sales-quick-total strong").textContent.includes("6.251,25")');
    await input('.sale-quick-modal input[id=cantidad]','2');
    await wait('document.querySelector(".sales-quick-total strong").textContent.includes("2.500,50")');
    await click('.sale-quick-modal .ant-modal-footer .ant-btn-primary');
    await wait('document.querySelectorAll(".sales-item").length===1');
    assert.ok(await ev('document.querySelector(".sales-item-type").textContent.includes("Venta rápida")'));
    await input('input[aria-label="Precio de venta de Filtro especial rápido"]','1300.50');
    await input('input[aria-label="Cantidad de Filtro especial rápido"]','3');
    await wait('document.querySelector(".sales-total").textContent.includes("3.901,50")');
    assert.equal(await ev('document.querySelector(".sales-confirm-button").disabled'),false);
    await confirm();
    await wait('document.querySelector(".sale-confirmation-content")?.textContent.includes("¡Venta realizada!")');
    const saved=(await apiSales()).rows[0];assert.equal(saved.total,'3901.50');assert.equal(saved.items[0].type,'manual_product');assert.equal(saved.items[0].cantidad,3);
    await ev('[...document.querySelectorAll(".sale-confirmation-actions button")].find(el=>el.textContent.includes("Ver ticket")).click()');
    await wait('document.querySelector(".sale-ticket-modal")?.getBoundingClientRect().width>0');
    assert.ok(await ev('document.querySelector(".sale-ticket-preview").textContent.includes("Filtro especial rápido")'));
    assert.ok(await ev('document.querySelector(".sale-ticket-preview").textContent.includes("3.901,50")'));
    const catalog=await(await fetch(api+'/api/tenant/el-cano/products',{headers:{Authorization:'Bearer '+token}})).json();assert.equal(catalog.length,1);assert.equal(catalog[0].stock,3);
    await ev('[...document.querySelectorAll(".sale-ticket-actions button")].find(el=>el.textContent==="Cerrar").click()');
    await call('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
    await click('.sales-quick-button');await wait('document.querySelector(".sale-quick-modal")?.getBoundingClientRect().width>0');assert.equal(await ev('document.documentElement.scrollWidth<=innerWidth'),true);
    await click('.sale-quick-modal .ant-modal-close');assert.deepEqual(errors,[]);
    console.log('PASS: quick-sale validation, manual product, editable quantity/price, confirmation and ticket, no catalog/stock changes, mobile, no runtime errors.');
  } finally {
    ws?.close();
    if (chrome && chrome.exitCode === null) { chrome.kill(); await once(chrome, 'exit').catch(() => {}); }
    fixture.kill();
    if (profile && path.dirname(path.resolve(profile)) === path.resolve(os.tmpdir()) && path.basename(profile).startsWith('lubri-quick-sale-')) await fs.rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
})().catch((error) => { console.error(error); process.exitCode = 1; });
