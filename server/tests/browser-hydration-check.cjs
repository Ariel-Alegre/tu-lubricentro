// Fixture --customers en 3101, Next en 3102 y Chrome CDP en 9449. Solo datos locales.
const assert = require('node:assert/strict');
(async () => {
  const tabs = await (await fetch('http://127.0.0.1:9449/json')).json();
  const ws = new WebSocket(tabs.find((tab) => tab.type === 'page').webSocketDebuggerUrl);
  await new Promise((resolve) => { ws.onopen = resolve; });
  const pending = new Map(); const errors = []; let id = 0;
  ws.onmessage = ({ data }) => {
    const m = JSON.parse(data);
    if (m.method === 'Runtime.consoleAPICalled') {
      const text = m.params.args.map((arg) => arg.value ?? arg.description ?? '').join(' ');
      if (/hydration|server rendered HTML|not connected to any Form|Minified React error #(?:418|423|425)/i.test(text)) errors.push(text);
    }
    if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
    if (pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  };
  async function call(method, params = {}) {
    const m = await new Promise((resolve) => { const key = ++id; pending.set(key, resolve); ws.send(JSON.stringify({ id: key, method, params })); });
    if (m.error) throw Error(m.error.message); return m.result;
  }
  async function ev(expression) {
    const r = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value;
  }
  async function wait(expression) {
    for (let i = 0; i < 150; i++) { if (await ev(expression)) return; await new Promise((resolve) => setTimeout(resolve, 200)); }
    throw Error(`No apareció: ${expression}`);
  }
  async function navigate(path, ready) {
    const marker = require('node:crypto').randomUUID();
    await call('Page.addScriptToEvaluateOnNewDocument', { source: `window.__hydrationCheck=${JSON.stringify(marker)}` });
    await call('Page.navigate', { url: 'http://localhost:3102' + path });
    await wait(`window.__hydrationCheck===${JSON.stringify(marker)} && (${ready})`);
  }
  async function api(path, data) {
    return ev(`(async()=>{const r=await fetch(${JSON.stringify(path)},{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(${JSON.stringify(data)})});if(!r.ok)throw Error('API '+r.status);return r.json()})()`);
  }
  try {
    await call('Page.enable'); await call('Runtime.enable');
    await navigate('/login/admin', 'Boolean(document.querySelector("form"))');
    await api('/api/tenant/login', { email: 'el-cano@example.test', password: '123456' });
    await navigate('/el-cano/admin', 'Boolean(document.querySelector(".tenant-shell:not([hidden]) .tenant-products-title button:not([disabled])"))');
    assert.equal(await ev('Boolean(document.querySelector(".customer-modal,.customer-payment-modal"))'), false);
    await ev('document.querySelector(".tenant-products-title button").click()');
    await wait('document.querySelector(".customer-modal #fecha")?.getBoundingClientRect().width>0');
    assert.match(await ev('document.querySelector(".customer-modal #fecha").value'), /^\d{4}-\d{2}-\d{2}$/);
    assert.equal(await ev('document.querySelector(".customer-modal").innerText.includes("Pendiente de pago")'), true);
    const product = await api('/api/tenant/el-cano/products', { nombre: 'Producto hidratación', precio: '123.50', stock: 7 });
    await navigate('/el-cano/admin/productos', '[...document.querySelectorAll(".tenant-shell:not([hidden]) button")].some(x=>x.getAttribute("aria-label")==="Editar Producto hidratación")');
    assert.equal(await ev('Boolean(document.querySelector(".tenant-product-modal"))'), false);
    await ev('[...document.querySelectorAll("button")].find(x=>x.getAttribute("aria-label")==="Editar Producto hidratación").click()');
    await wait('document.querySelector(".tenant-product-modal #nombre")?.getBoundingClientRect().width>0');
    assert.equal(await ev('document.querySelector(".tenant-product-modal #nombre").value'), product.nombre);
    assert.equal(await ev('document.querySelector(".tenant-product-modal #stock").value'), '7');
    await api('/api/tenant/el-cano/services', { nombre: 'Servicio hidratación', descripcion: 'Prueba', emoji: '🔋' });
    await navigate('/el-cano/admin/servicios', '[...document.querySelectorAll(".tenant-shell:not([hidden]) button")].some(x=>x.getAttribute("aria-label")==="Editar Servicio hidratación")');
    assert.equal(await ev('Boolean(document.querySelector(".tenant-service-modal"))'), false);
    await ev('[...document.querySelectorAll("button")].find(x=>x.getAttribute("aria-label")==="Editar Servicio hidratación").click()');
    await wait('document.querySelector(".tenant-service-modal #nombre")?.getBoundingClientRect().width>0');
    assert.equal(await ev('document.querySelector(".tenant-service-modal #nombre").value'), 'Servicio hidratación');
    assert.equal(await ev('document.querySelector(".tenant-service-modal input[type=radio]:checked").value'), '🔋');
    await api('/api/admin/login', { email: 'root@example.test', password: 'root-test-password' });
    await navigate('/admin', '[...document.querySelectorAll("button")].some(x=>x.textContent.includes("Nuevo lubricentro")&&Object.keys(x).some(k=>k.startsWith("__reactProps")))');
    await ev('[...document.querySelectorAll("button")].find(x=>x.textContent.includes("Nuevo lubricentro")).click()');
    await wait('document.querySelector(".ant-drawer #nombre")?.getBoundingClientRect().width>0');
    await ev('document.querySelector(".ant-drawer-close").click()');
    await wait('!document.querySelector(".ant-drawer #nombre")?.getBoundingClientRect().width');
    await ev('[...document.querySelectorAll("button")].find(x=>x.getAttribute("aria-label")?.startsWith("Editar ")).click()');
    await wait('document.querySelector(".ant-drawer #nombre")?.getBoundingClientRect().width>0');
    assert.ok(await ev('document.querySelector(".ant-drawer #nombre").value'));
    assert.deepEqual(errors, [], 'sin errores de hidratación ni formularios desconectados');
    console.log('PASS: cargas completas de Clientes, Productos, Servicios y panel raíz sin errores de hidratación; formularios abren y conservan fecha, valores y emoji.');
  } finally { ws.close(); }
})().catch((error) => { console.error(error); process.exitCode = 1; });
