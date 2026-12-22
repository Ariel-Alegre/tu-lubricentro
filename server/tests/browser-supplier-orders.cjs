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
    const request=(url,body)=>fetch(api+url,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify(body)});
    const products=[];
    for (let index=0;index<12;index++) {
      const response=await request('/api/tenant/el-cano/products',{nombre:index===0?'00 Filtro sin stock':'Aceite '+index,precio:'100',stock:index===0?0:8,marca:'MANN',modelo:'W 712/95',barcode:index===0?'0000123456789':'ORD'+index});
      assert.equal(response.status,201);products.push(await response.json());
    }
    profile = await fs.mkdtemp(path.join(os.tmpdir(), 'lubri-supplier-orders-'));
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
      throw Error(`Timed out: ${expression}; page: ${await ev("document.body.innerText.slice(-2000)")}; errors: ${JSON.stringify(errors)}`);
    }
    await call('Page.enable'); await call('Runtime.enable'); await call('Network.enable');
    await call('Page.addScriptToEvaluateOnNewDocument', { source: `window.TU_LUBRICENTRO_API_URL=${JSON.stringify(api)};localStorage.setItem('tulubricentro:token:tenant:el-cano',${JSON.stringify(token)});` });
    const site = process.env.TEST_WEB_URL || 'http://localhost:3000';
    await call('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
    const button = (text) => ev(`[...document.querySelectorAll('button')].find(el=>el.textContent===${JSON.stringify(text)}).click()`);
    async function input(selector, value) { await ev(`(()=>{const el=document.querySelector(${JSON.stringify(selector)});Object.getOwnPropertyDescriptor(el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype,'value').set.call(el,${JSON.stringify(value)});el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));el.blur()})()`); }
    await call('Page.navigate',{url:site+'/el-cano/admin/pedidos-proveedores'});
    await wait('document.querySelectorAll(".supplier-order-catalog tbody tr[data-row-key]").length===10');
    const select=(product)=>ev('document.querySelector('+JSON.stringify('.supplier-order-catalog tr[data-row-key="'+product.id+'"] input[type=checkbox]')+').click()');
    console.log('CHECK: catálogo cargado');
    await select(products[0]);await select(products[1]);
    await wait('document.querySelectorAll(".supplier-order-items tbody tr[data-row-key]").length===2');
    await input('input[aria-label="Cantidad a pedir de 00 Filtro sin stock"]','5');
    await input('#order-supplier','Proveedor de prueba');await input('#order-notes','Confirmar entrega');
    await ev('document.querySelector(".supplier-order-catalog-tools button").click()');
    await wait('document.querySelectorAll(".supplier-order-catalog tbody tr[data-row-key]").length===1');
    assert.equal(await ev('document.querySelectorAll(".supplier-order-items tbody tr[data-row-key]").length'),2,'filtering keeps the selected order');
    assert.equal(await ev('document.querySelector(".supplier-order-catalog tbody tr").textContent.includes("00 Filtro sin stock")'),true);
    await ev('document.querySelector(".supplier-order-catalog-tools button").click()');
    await wait('document.querySelectorAll(".supplier-order-catalog tbody tr[data-row-key]").length===10');
    await ev('document.querySelector(".supplier-order-catalog .ant-pagination-next button").click()');
    await wait('document.querySelectorAll(".supplier-order-catalog tbody tr[data-row-key]").length===2');
    await select(products[9]);await wait('document.querySelectorAll(".supplier-order-items tbody tr[data-row-key]").length===3');
    await ev('window.__orderExcelFiles=[];window.__realCreateObjectURL=URL.createObjectURL;URL.createObjectURL=function(blob){window.__orderExcelFiles.push(blob);return window.__realCreateObjectURL(blob)}');
    await call('Browser.setDownloadBehavior',{behavior:'deny'});
    await button('Exportar Excel');await wait('window.__orderExcelFiles.length===1');
    console.log('CHECK: selección, filtros y descarga');
    const bytes=await ev('(async()=>Array.from(new Uint8Array(await window.__orderExcelFiles[0].arrayBuffer())))()');
    const ExcelJS=require('../../client/node_modules/exceljs');const workbook=new ExcelJS.Workbook();await workbook.xlsx.load(Buffer.from(bytes));const sheet=workbook.worksheets[0];
    assert.equal(sheet.getCell('B2').value,'Proveedor de prueba');assert.equal(sheet.getCell('E7').value,5);assert.equal(sheet.getCell('D7').value,'0000123456789');assert.equal(sheet.rowCount,9);
    await ev('[...document.querySelectorAll(".tenant-sidebar .ant-menu-item")].find(el=>el.textContent==="Productos").click()');await wait('location.pathname.endsWith("/admin/productos")');
    await ev('[...document.querySelectorAll(".tenant-sidebar .ant-menu-item")].find(el=>el.textContent==="Pedidos a proveedores").click()');await wait('location.pathname.endsWith("/admin/pedidos-proveedores") && document.querySelectorAll(".supplier-order-items tbody tr[data-row-key]").length===3');
    assert.equal(await ev('[...document.querySelectorAll("input")].find(el=>el.getAttribute("aria-label")==="Cantidad a pedir de 00 Filtro sin stock").value'),'5');
    await call('Page.reload');await wait('document.querySelectorAll(".supplier-order-items tbody tr[data-row-key]").length===3');
    console.log('CHECK: Excel y borrador conservados tras recargar');
    await ev('navigator.canShare=()=>false');
    await button('WhatsApp');await wait('document.querySelector(".supplier-order-share").textContent.includes("1. Descargar Excel")');
    await input('#order-supplier-phone','+54 9 11 6136-1408');
    const whatsapp=await ev('document.querySelector(".supplier-order-share a[target=_blank]").href');const url=new URL(whatsapp);
    assert.equal(url.searchParams.get('phone'),'5491161361408');assert.ok(url.searchParams.get('text').includes('3 productos · 7 unidades'));
    await ev('document.querySelector(".supplier-order-share .ant-modal-close").click()');
    // Native file sharing is mocked: no message or file is actually sent.
    await ev('navigator.canShare=()=>true;navigator.share=async(data)=>{window.__sharedOrder={name:data.files[0].name,text:data.text,size:data.files[0].size}}');
    await button('WhatsApp');await wait('document.querySelector(".supplier-order-share").textContent.includes("Compartir Excel")');await button('Compartir Excel');await wait('Boolean(window.__sharedOrder)');
    assert.ok((await ev('window.__sharedOrder.name')).endsWith('.xlsx'));assert.ok(await ev('window.__sharedOrder.size>0'));
    await ev('document.querySelector(".supplier-order-share .ant-modal-close").click()');
    // Cancelling a native dialog is silent; a real failure exposes a working manual flow.
    await ev('navigator.share=async()=>{throw new DOMException("Cancelled","AbortError")}');
    await button('WhatsApp');await wait('document.querySelector(".supplier-order-share").textContent.includes("Compartir Excel")');await button('Compartir Excel');
    await wait('!document.querySelector(".supplier-order-share .ant-btn-loading")');
    assert.equal(await ev('Boolean(document.querySelector(".supplier-order-share .ant-alert-error"))'),false);
    assert.equal(await ev('Boolean(document.querySelector("#order-supplier-phone"))'),false);
    await ev('navigator.share=async()=>{throw new DOMException("Cannot share Excel","NotAllowedError")}');
    await button('Compartir Excel');await wait('Boolean(document.querySelector("#order-supplier-phone"))');
    assert.equal(await ev('Boolean(document.querySelector(".supplier-order-share .ant-alert-error"))'),false);
    assert.ok(await ev('document.querySelector(".supplier-order-share").textContent.includes("1. Descargar Excel")'));
    assert.ok(await ev('document.querySelector(".supplier-order-share a[target=_blank]").href.includes("api.whatsapp.com/send?")'));
    await input('#order-supplier-phone','+54 9 11 1234-5678');
    assert.equal(await ev('document.querySelector("#order-supplier-phone").value'),'+54 9 11 1234-5678');
    await ev('document.querySelector(".supplier-order-share .ant-modal-close").click()');
    await call('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});assert.equal(await ev('document.documentElement.scrollWidth<=innerWidth'),true);
    const headers={Authorization:'Bearer '+token};const unchanged=await(await fetch(api+'/api/tenant/el-cano/products',{headers})).json();assert.equal(unchanged.find(p=>p.id===products[0].id).stock,0);assert.equal(unchanged.find(p=>p.id===products[1].id).stock,8);
    const sales=await(await fetch(api+'/api/tenant/el-cano/sales',{headers})).json();assert.equal(sales.total,0);
    assert.deepEqual(errors,[]);console.log('PASS: supplier order selection across pages/filters, quantities, real Excel, draft persistence/navigation, WhatsApp fallback and native sharing, unchanged stock/sales, mobile.');
  } finally {
    ws?.close();
    if (chrome && chrome.exitCode === null) { chrome.kill(); await once(chrome, 'exit').catch(() => {}); }
    fixture.kill();
    if (profile && path.dirname(path.resolve(profile)) === path.resolve(os.tmpdir()) && path.basename(profile).startsWith('lubri-supplier-orders-')) await fs.rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
})().catch((error) => { console.error(error); process.exitCode = 1; });
