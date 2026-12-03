// sales-server.cjs en 3101, Next en 3102 y Chrome CDP en 9449. Solo datos de prueba.
const assert = require('node:assert/strict');
(async () => {
  const tabs = await (await fetch('http://127.0.0.1:9449/json')).json();
  const ws = new WebSocket(tabs.find((tab) => tab.type === 'page').webSocketDebuggerUrl);
  await new Promise((resolve) => { ws.onopen = resolve; });
  const pending = new Map(); let id = 0; let dropResponse = false;
  ws.onmessage = ({ data }) => {
    const m = JSON.parse(data);
    if (m.method === 'Fetch.requestPaused') {
      if (dropResponse && m.params.request.method === 'POST') { dropResponse = false; void call('Fetch.failRequest', { requestId: m.params.requestId, errorReason: 'ConnectionReset' }); }
      else void call('Fetch.continueRequest', { requestId: m.params.requestId });
    }
    if (pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  };
  async function call(method, params = {}) { const m = await new Promise((resolve) => { const key = ++id; pending.set(key, resolve); ws.send(JSON.stringify({ id: key, method, params })); }); if (m.error) throw Error(m.error.message); return m.result; }
  async function ev(expression) { const r = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; }
  async function wait(expression) { for (let i = 0; i < 150; i++) { try { if (await ev(expression)) return; } catch {} await new Promise((resolve) => setTimeout(resolve, 200)); } throw Error(`No apareció: ${expression}`); }
  async function api(path, body) { return ev(`(async()=>{const r=await fetch(${JSON.stringify(path)},${body ? `{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(${JSON.stringify(body)})}` : '{}'});if(!r.ok)throw Error('API '+r.status);return r.json()})()`); }
  async function value(selector, text) { await ev(`(()=>{const input=document.querySelector(${JSON.stringify(selector)});Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,${JSON.stringify(text)});input.dispatchEvent(new Event('input',{bubbles:true}));input.dispatchEvent(new Event('change',{bubbles:true}));input.blur()})()`); }
  const add = (name) => ev(`[...document.querySelectorAll('.sales-catalog button')].find(x=>x.getAttribute('aria-label')===${JSON.stringify(`Vender ${name}`)}).click()`);
  const confirm = () => ev('document.querySelector(".sales-cart .ant-btn-primary").click()');
  const close = () => ev('document.querySelector(".ant-modal-footer button").click()');
  try {
    await call('Page.enable');
    await call('Page.navigate', { url: 'http://localhost:3102/login/admin' }); await wait('location.pathname==="/login/admin" && Boolean(document.querySelector("form"))');
    await api('/api/tenant/login', { email: 'el-cano@example.test', password: '123456' });
    const oil = await api('/api/tenant/el-cano/products', { nombre: 'Aceite venta', precio: '20.15', stock: 5, barcode: '0001' });
    const filter = await api('/api/tenant/el-cano/products', { nombre: 'Filtro venta', precio: '0.10', stock: 2, barcode: '0002' });
    await call('Page.navigate', { url: 'http://localhost:3102/el-cano/admin/ventas' });
    await wait('document.querySelector(".sales-catalog")?.innerText.includes("Aceite venta")');
    await value('.sales-catalog input', '0001'); await ev('document.querySelector(".sales-catalog input").focus()');
    await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
    await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
    await wait('document.querySelectorAll(".sales-item").length===1');
    await value('input[aria-label="Cantidad de Aceite venta"]', '6');
    await wait('document.querySelector(".sales-cart .ant-btn-primary").disabled');
    await value('input[aria-label="Cantidad de Aceite venta"]', '2');
    await add('Filtro venta'); await value('input[aria-label="Cantidad de Filtro venta"]', '2');
    assert.equal(await ev('document.querySelector(".sales-total").innerText.includes("40,50")'), true);
    await ev('document.querySelector("#sale-payment").focus()');
    await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'ArrowDown', code: 'ArrowDown', windowsVirtualKeyCode: 40 });
    await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'ArrowDown', code: 'ArrowDown', windowsVirtualKeyCode: 40 });
    await wait('[...document.querySelectorAll(".ant-select-item-option")].some(x=>x.textContent==="Transferencia")');
    await ev('[...document.querySelectorAll(".ant-select-item-option")].find(x=>x.textContent==="Transferencia").click()');
    await confirm(); await wait('document.querySelector(".ant-modal")?.innerText.includes("Total cobrado")');
    const history = await api('/api/tenant/el-cano/sales'); assert.equal(history.total, 1); assert.equal(history.rows[0].total, '40.50'); assert.equal(history.rows[0].metodoPago, 'transferencia');
    let products = await api('/api/tenant/el-cano/products'); assert.equal(products.find((p) => p.id === oil.id).stock, 3); assert.equal(products.find((p) => p.id === filter.id).stock, 0);
    await close(); await wait('!document.querySelector(".ant-modal")?.getBoundingClientRect().width');
    await add('Aceite venta');
    dropResponse = true;
    await call('Fetch.enable', { patterns: [{ urlPattern: '*://*/api/tenant/el-cano/sales*', requestStage: 'Response' }] });
    await confirm(); await wait('document.querySelector(".sales-cart .ant-btn-primary")?.textContent.includes("Reintentar confirmación")');
    assert.equal(await ev('document.querySelector(".sales-item input").disabled'), true);
    await call('Fetch.disable');
    await call('Page.reload');
    await wait('document.querySelector(".sales-cart .ant-btn-primary")?.textContent.includes("Reintentar confirmación")');
    assert.equal(await ev('document.querySelector(".sales-item input").disabled'), true, 'recargar recupera la confirmación pendiente');
    await confirm(); await wait('document.querySelector(".ant-modal")?.getBoundingClientRect().width>0');
    assert.equal((await api('/api/tenant/el-cano/sales')).total, 2, 'reintentar una respuesta perdida no duplica la venta');
    products = await api('/api/tenant/el-cano/products'); assert.equal(products.find((p) => p.id === oil.id).stock, 2);
    await close(); await wait('!document.querySelector(".ant-modal")?.getBoundingClientRect().width');
    await call('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: false });
    await wait('document.documentElement.scrollWidth<=innerWidth');
    assert.equal(await ev('[...document.querySelectorAll(".sales-catalog button")].find(x=>x.getAttribute("aria-label")==="Vender Aceite venta").getBoundingClientRect().right<=innerWidth'), true, 'agregar un producto está visible sin desplazamiento horizontal en móvil');
    await ev('[...document.querySelectorAll(".business-mobile-menu-button")][0].click()');
    await wait('document.querySelector(".ant-drawer")?.getBoundingClientRect().width>0');
    await ev('[...document.querySelectorAll(".ant-drawer [role=menuitem]")].find(x=>x.textContent==="Productos").click()');
    await wait('location.pathname==="/el-cano/admin/productos" && document.querySelector(".tenant-main h1")?.textContent==="Productos"');
    console.log('PASS: menú Ventas, lector de etiqueta, carrito, cantidades, total exacto, transferencia, descuento de stock, historial, reintento sin duplicados y móvil.');
  } finally { await call('Fetch.disable').catch(() => {}); ws.close(); }
})().catch((error) => { console.error(error); process.exitCode = 1; });
