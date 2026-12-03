// Fixture --customers 3101, Next 3102, Chrome CDP 9449. Solo datos locales.
const assert = require('node:assert/strict');

(async () => {
  const tabs = await (await fetch('http://127.0.0.1:9449/json')).json();
  const ws = new WebSocket(tabs.find((tab) => tab.type === 'page' && tab.url.includes('3102')).webSocketDebuggerUrl);
  await new Promise((resolve) => { ws.onopen = resolve; });
  let id = 0; let sockets = 0; let tickets = 0; let serverNavigations = 0; let sessionReady = false;
  const pending = new Map();
  ws.onmessage = (event) => {
    const m = JSON.parse(event.data);
    if (m.method === 'Network.webSocketCreated') sockets++;
    if (m.method === 'Network.webSocketFrameReceived' && m.params.response.payloadData.includes('session:ready')) sessionReady = true;
    if (m.method === 'Network.requestWillBeSent' && m.params.request.url.includes('/api/tenant/el-cano/socket')) tickets++;
    if (m.method === 'Network.requestWillBeSent') {
      const url = new URL(m.params.request.url);
      if (url.pathname.startsWith('/el-cano/admin') && url.searchParams.has('_rsc')) serverNavigations++;
    }
    if (pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  };
  async function call(method, params = {}) {
    const m = await new Promise((resolve) => { const key = ++id; pending.set(key, resolve); ws.send(JSON.stringify({ id: key, method, params })); });
    if (m.error) throw Error(m.error.message);
    return m.result;
  }
  async function ev(expression) {
    const r = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  }
  async function wait(expression) {
    for (let i = 0; i < 150; i++) {
      try { if (await ev(expression)) return; } catch {}
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
    throw Error(`No apareció: ${expression}`);
  }
  async function menu(label, path) {
    const previousNavigations = serverNavigations;
    await ev(`[...document.querySelectorAll('.tenant-admin-sidebar [role=menuitem]')].find(x=>x.textContent.includes(${JSON.stringify(label)})).click()`);
    const ready = label === 'Mi lubricentro' ? 'Boolean(document.querySelector(".business-name h1"))' : `document.querySelector('.tenant-main h1')?.textContent.includes(${JSON.stringify(label)})`;
    await wait(`location.pathname===${JSON.stringify(path)} && (${ready})`);
    assert.equal(await ev('document.querySelector(".tenant-admin-sidebar")===window.__sidebar'), true);
    assert.equal(await ev('window.__verificationFlashes'), 0);
    assert.equal(sockets, initialSockets);
    assert.equal(tickets, initialTickets);
    assert.equal(serverNavigations, previousNavigations, 'cambiar de sección no espera otra respuesta RSC');
  }
  let initialSockets; let initialTickets;
  try {
    await call('Network.enable');
    await call('Page.navigate', { url: 'http://localhost:3102/login/admin' });
    await wait('location.pathname==="/login/admin" && Boolean(document.querySelector("form #email")) && Object.keys(document.querySelector("form #email")).some(k=>k.startsWith("__reactProps"))');
    await ev(`(()=>{for(const [name,value] of [['email','el-cano@example.test'],['password','123456']]){const input=document.querySelector('form #'+name);Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,value);input.dispatchEvent(new Event('input',{bubbles:true}));input.dispatchEvent(new Event('change',{bubbles:true}));}document.querySelector('form button[type=submit]').click()})()`);
    await wait('location.pathname==="/el-cano/admin" && document.querySelector(".tenant-main h1")?.textContent.includes("Clientes")');
    await wait('document.querySelector(".tenant-admin-sidebar")?.getBoundingClientRect().width>0');
    assert.equal(await ev(`(async()=>{const html=await (await fetch('/el-cano/admin')).text();const doc=new DOMParser().parseFromString(html,'text/html');const panel=doc.querySelector('.tenant-shell');return Boolean(panel)&&!panel.hasAttribute('hidden')&&!panel.hasAttribute('inert')&&html.includes('class="tenant-main"')})()`), true, 'el servidor entrega el panel visible después de validar la sesión');
    for (let i = 0; i < 100 && !sessionReady; i++) await new Promise((resolve) => setTimeout(resolve, 100));
    assert.ok(sessionReady);
    initialSockets = sockets; initialTickets = tickets;
    await ev(`window.__sidebar=document.querySelector('.tenant-admin-sidebar');window.__verificationFlashes=0;window.__observer=new MutationObserver(records=>{for(const r of records)for(const n of r.addedNodes)if(n.nodeType===1&&(n.matches('.tenant-pending,.dashboard-loading')||n.querySelector('.tenant-pending,.dashboard-loading')))window.__verificationFlashes++});window.__observer.observe(document.body,{childList:true,subtree:true})`);
    await call('Network.emulateNetworkConditions', { offline: false, latency: 1000, downloadThroughput: -1, uploadThroughput: -1 });
    const immediate = await ev(`(async()=>{const start=performance.now();[...document.querySelectorAll('.tenant-admin-sidebar [role=menuitem]')].find(x=>x.textContent==='Productos').click();while(document.querySelector('.tenant-main h1')?.textContent!=='Productos'&&performance.now()-start<2500)await new Promise(r=>requestAnimationFrame(r));return {ms:performance.now()-start,path:location.pathname,title:document.querySelector('.tenant-main h1')?.textContent}})()`);
    assert.equal(immediate.path, '/el-cano/admin/productos'); assert.equal(immediate.title, 'Productos');
    assert.ok(immediate.ms < 800, 'la sección cambia antes de la respuesta de red de 1000 ms');
    console.log(`Cambio a Productos: ${Math.round(immediate.ms)} ms con 1000 ms de latencia de red simulada.`);
    await call('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
    await menu('Contactanos y encontranos', '/el-cano/admin/contacto');
    assert.equal(await ev('document.querySelector(".tenant-main h1").textContent'), 'Contactanos y encontranos');
    await menu('Horario de atención', '/el-cano/admin/horarios');
    assert.equal(await ev('document.querySelector(".tenant-main h1").textContent'), 'Horario de atención');
    await menu('Productos', '/el-cano/admin/productos');
    await wait('Boolean(document.querySelector(".tenant-products-title button"))');
    await menu('Clientes', '/el-cano/admin');
    await menu('Servicios', '/el-cano/admin/servicios');
    await wait('Boolean(document.querySelector(".tenant-service-heading button")) && !document.querySelector(".tenant-service-heading button").disabled');
    await ev('document.querySelector(".tenant-service-heading button").click()');
    await wait('document.querySelector(".tenant-service-modal #nombre")?.getBoundingClientRect().width>0');
    await ev(`(()=>{const input=document.querySelector('.tenant-service-modal #nombre');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'Cambio de aceite');input.dispatchEvent(new Event('input',{bubbles:true}));input.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    await ev('document.querySelector(".tenant-service-modal .ant-modal-footer .ant-btn-primary").click()');
    await wait('document.querySelector(".tenant-service-list")?.innerText.includes("Cambio de aceite")');
    await wait('!document.querySelector(".tenant-service-modal") || document.querySelector(".tenant-service-modal").getBoundingClientRect().width===0');
    await menu('Mi lubricentro', '/el-cano/admin/mi-lubricentro');
    await menu('Productos', '/el-cano/admin/productos');
    await ev('history.back()');
    await wait('location.pathname==="/el-cano/admin/mi-lubricentro"');
    assert.equal(await ev('document.querySelector(".tenant-admin-sidebar")===window.__sidebar'), true);
    assert.equal(await ev('window.__verificationFlashes'), 0);
    assert.equal(sockets, initialSockets); assert.equal(tickets, initialTickets);
    const root = await (await fetch('http://127.0.0.1:3101/api/admin/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'root@example.test', password: 'root-test-password' }) })).json();
    const list = await (await fetch('http://127.0.0.1:3101/api/admin/lubricentros', { headers: { Authorization: `Bearer ${root.token}` } })).json();
    const tenant = list.find((t) => t.slug === 'el-cano');
    const response = await fetch(`http://127.0.0.1:3101/api/admin/lubricentros/${tenant.id}/estado`, { method: 'PATCH', headers: { Authorization: `Bearer ${root.token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ estado: 'Inactivo' }) });
    assert.equal(response.status, 200);
    await wait('location.pathname==="/login/admin"');
    await call('Page.navigate', { url: 'http://localhost:3102/el-cano/admin/clientes' });
    await wait('location.pathname==="/login/admin" && Boolean(document.querySelector("form"))');
    console.log('PASS: cambio inmediato con red lenta y sin peticiones RSC; menú, socket, formularios y volver atrás funcionan; desactivación y acceso directo protegidos.');
  } finally { ws.close(); }
})().catch((error) => { console.error(error); process.exitCode = 1; });
