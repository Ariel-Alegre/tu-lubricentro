// Fixture local en 3101, Next en 3102, Chrome CDP en 9449. Sin datos reales.
const assert = require('node:assert/strict');
(async () => {
  const tabs = await (await fetch('http://127.0.0.1:9449/json')).json();
  const ws = new WebSocket(tabs.find((tab) => tab.type === 'page').webSocketDebuggerUrl);
  await new Promise((resolve) => { ws.onopen = resolve; });
  let id = 0; const pending = new Map();
  ws.onmessage = ({ data }) => { const m = JSON.parse(data); if (pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
  async function call(method, params = {}) {
    const m = await new Promise((resolve) => { const key = ++id; pending.set(key, resolve); ws.send(JSON.stringify({ id: key, method, params })); });
    if (m.error) throw Error(m.error.message); return m.result;
  }
  async function ev(expression) {
    const r = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value;
  }
  async function wait(expression) {
    for (let i = 0; i < 150; i++) { try { if (await ev(expression)) return; } catch {} await new Promise((resolve) => setTimeout(resolve, 200)); }
    throw Error(`No apareció: ${expression}`);
  }
  async function value(selector, text) {
    await ev(`(()=>{const x=document.querySelector(${JSON.stringify(selector)});Object.getOwnPropertyDescriptor(x instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype,'value').set.call(x,${JSON.stringify(text)});x.dispatchEvent(new Event('input',{bubbles:true}));x.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  }
  const button = (text) => ev(`[...document.querySelectorAll('button')].find(x=>x.textContent.includes(${JSON.stringify(text)})).click()`);
  try {
    await call('Page.enable');
    await call('Page.navigate', { url: 'http://localhost:3102/login/admin' });
    await wait('location.pathname==="/login/admin" && Boolean(document.querySelector("form"))');
    await ev(`(async()=>{const r=await fetch('/api/tenant/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:'el-cano@example.test',password:'123456'})});if(!r.ok)throw Error('login')})()`);
    await call('Page.navigate', { url: 'http://localhost:3102/el-cano/admin/productos' });
    await wait('Boolean(document.querySelector(".tenant-shell:not([hidden]) .tenant-products-title button:not([disabled])"))');
    await button('Agregar producto'); await wait('document.querySelector(".tenant-product-modal #nombre")?.getBoundingClientRect().width>0');
    await button('Generar código'); assert.match(await ev('document.querySelector(".tenant-product-modal #barcode").value'), /^TL-[A-F0-9]{12}$/);
    await value('.tenant-product-modal #nombre', 'Aceite etiqueta'); await value('.tenant-product-modal #precio', '1500.50'); await value('.tenant-product-modal #stock', '4'); await value('.tenant-product-modal #barcode', '0007791234567');
    await value('.tenant-product-modal #marca', 'MANN'); await value('.tenant-product-modal #modelo', 'W 712/95'); await value('.tenant-product-modal #compatibilidad', 'Ford · Fiesta · 1.6\nFord · Ka · 1.0');
    await ev('document.querySelector(".tenant-product-modal .ant-modal-footer .ant-btn-primary").click()');
    await wait('!document.querySelector(".tenant-product-modal") || !document.querySelector(".tenant-product-modal").getBoundingClientRect().width');
    await button('Escanear etiqueta'); await call('Input.insertText', { text: '0007791234567' }); await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 }); await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
    await wait('document.querySelectorAll(".tenant-products-table .ant-table-tbody tr.ant-table-row").length===1 && document.querySelector(".tenant-products-table").innerText.includes("Aceite etiqueta")');
    for (const query of ['mann', 'W712/95', 'Ford Fiesta 1.6']) {
      await value('input[aria-label="Buscar productos"]', query);
      await wait('document.querySelectorAll(".tenant-products-table .ant-table-tbody tr.ant-table-row").length===1 && document.querySelector(".tenant-products-table").innerText.includes("MANN · W 712/95")');
    }
    await ev('[...document.querySelectorAll(".tenant-products-table button")].find(x=>x.getAttribute("aria-label")==="Editar Aceite etiqueta").click()');
    await wait('document.querySelector(".tenant-product-modal #marca")?.value==="MANN"');
    assert.equal(await ev('document.querySelector(".tenant-product-modal #modelo").value'), 'W 712/95');
    assert.match(await ev('document.querySelector(".tenant-product-modal #compatibilidad").value'), /Ford · Fiesta · 1.6/);
    await button('Cancelar');
    await ev('[...document.querySelectorAll(".tenant-products-table button")].find(x=>x.getAttribute("aria-label")==="Etiqueta de Aceite etiqueta").click()');
    await wait('document.querySelectorAll(".product-label-preview svg rect").length>10');
    assert.equal(await ev('document.querySelector(".product-label-preview svg text").textContent'), '0007791234567');
    // Interceptar la impresión para inspeccionar la etiqueta sin abrir un diálogo nativo.
    await ev(`(()=>{const append=document.body.append.bind(document.body);document.body.append=(...nodes)=>{append(...nodes);for(const n of nodes)if(n instanceof HTMLIFrameElement)n.contentWindow.print=()=>{window.__printedLabel=n.contentDocument.body.innerHTML}}})()`);
    await button('Imprimir etiqueta'); await wait('Boolean(window.__printedLabel)');
    assert.match(await ev('window.__printedLabel'), /Aceite etiqueta/); assert.match(await ev('window.__printedLabel'), /0007791234567/);
    await call('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: false });
    await wait('document.documentElement.scrollWidth<=innerWidth');
    console.log('PASS: campos opcionales, edición con datos guardados, búsqueda por marca/referencia/compatibilidad;  generar y guardar código, escanear como teclado, encontrar producto, SVG con código correcto, impresión y móvil.');
  } finally { ws.close(); }
})().catch((error) => { console.error(error); process.exitCode = 1; });
