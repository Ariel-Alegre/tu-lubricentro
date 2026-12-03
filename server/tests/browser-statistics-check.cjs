// sales-server.cjs en 3101, Next en 3102 y Chrome CDP en 9449. Solo datos de prueba.
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
(async () => {
  const tabs = await (await fetch('http://127.0.0.1:9449/json')).json();
  const ws = new WebSocket(tabs.find((tab) => tab.type === 'page').webSocketDebuggerUrl);
  await new Promise((resolve) => { ws.onopen = resolve; });
  const pending = new Map(); let id = 0; let query = '';
  ws.onmessage = ({ data }) => { const m = JSON.parse(data); if (m.method === 'Network.requestWillBeSent' && m.params.request.url.includes('/statistics?')) query = m.params.request.url; if (pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
  async function call(method, params = {}) { const m = await new Promise((resolve) => { const key = ++id; pending.set(key, resolve); ws.send(JSON.stringify({ id: key, method, params })); }); if (m.error) throw Error(m.error.message); return m.result; }
  async function ev(expression) { const r = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; }
  async function wait(expression) { for (let i = 0; i < 150; i++) { try { if (await ev(expression)) return; } catch {} await new Promise((resolve) => setTimeout(resolve, 200)); } throw Error(`No apareció: ${expression}`); }
  async function api(path, body) { return ev(`(async()=>{const r=await fetch(${JSON.stringify(path)},${body ? `{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(${JSON.stringify(body)})}` : '{}'});if(!r.ok)throw Error('API '+r.status);return r.json()})()`); }
  const button = (text) => ev(`[...document.querySelectorAll('button')].find(x=>x.textContent===${JSON.stringify(text)}).click()`);
  const stat = (name) => `document.querySelector('[data-stat=${name}]')?.textContent`;
  try {
    await call('Page.enable'); await call('Network.enable');
    await call('Page.navigate', { url: 'http://localhost:3102/login/admin' }); await wait('location.pathname==="/login/admin" && Boolean(document.querySelector("form"))');
    await api('/api/tenant/login', { email: 'el-cano@example.test', password: '123456' });
    const dateInfo = await ev(`(()=>{const p=new Intl.DateTimeFormat('en',{timeZone:'America/Argentina/Buenos_Aires',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());const get=t=>p.find(x=>x.type===t).value;const today=get('year')+'-'+get('month')+'-'+get('day');const d=new Date(today+'T12:00:00Z');d.setUTCDate(d.getUTCDate()-1);return {today,yesterday:d.toISOString().slice(0,10)}})()`);
    const p = await api('/api/tenant/el-cano/products', { nombre: 'Producto estadísticas', precio: '40.25', stock: 10 });
    await api('/api/tenant/el-cano/sales', { solicitudId: randomUUID(), metodoPago: 'efectivo', items: [{ productId: p.id, cantidad: 2, precio: '40.25' }] });
    const vehicle = await api('/api/tenant/el-cano/customers', { solicitudId: randomUUID(), nombre: 'Cliente estadísticas', patente: 'ST123QA', fecha: dateInfo.yesterday, servicio: 'Servicio cobrado', productos: [], monto: '100.10', metodoPago: 'transferencia' });
    const history = await api(`/api/tenant/el-cano/customers/vehicles/${vehicle.id}/visits`, { solicitudId: randomUUID(), fecha: dateInfo.today, servicio: 'Servicio pendiente', productos: [], monto: '50', metodoPago: null });
    const unpaid = history.visitas.find((visit) => !visit.metodoPago);
    await call('Page.navigate', { url: 'http://localhost:3102/el-cano/admin/estadisticas' });
    await wait('Boolean(document.querySelector("[data-stat=income]"))');
    await button('Últimos 7 días');
    await wait(`${stat('income')}?.includes('180,60')`);
    assert.equal(await ev(`${stat('pending')}?.includes('50,00')`), true);
    assert.equal(await ev(stat('units')), '2');
    assert.ok(await ev('document.querySelectorAll(".stats-income-chart rect").length>0'));
    assert.ok(await ev('document.querySelector(".stats-payments").innerText.includes("Transferencia")'));
    await button('Hoy'); await wait(`${stat('income')}?.includes('80,50')`);
    await ev('document.querySelector(".stats-filter .ant-picker-input input").click()');
    await wait('document.querySelector(".stats-date-dropdown")?.getBoundingClientRect().width>0');
    async function pick(date) { await ev(`[...document.querySelectorAll('.stats-date-dropdown td')].find(x=>x.getAttribute('title')===${JSON.stringify(date)}&&!x.classList.contains('ant-picker-cell-disabled')).click()`); }
    await pick(dateInfo.yesterday); await pick(dateInfo.today); await button('Aplicar filtro');
    await wait(`${stat('income')}?.includes('180,60')`);
    assert.equal(new URL(query).searchParams.get('from'), dateInfo.yesterday); assert.equal(new URL(query).searchParams.get('to'), dateInfo.today);
    await ev('window.__sameStatistics=true');
    await api('/api/tenant/el-cano/sales', { solicitudId: randomUUID(), metodoPago: 'efectivo', items: [{ productId: p.id, cantidad: 1, precio: '40.25' }] });
    await wait(`${stat('income')}?.includes('220,85')`); assert.equal(await ev(stat('units')), '3');
    await api(`/api/tenant/el-cano/customers/vehicles/${vehicle.id}/visits/${unpaid.id}/payment`, { monto: '50', metodoPago: 'debito' });
    await wait(`${stat('income')}?.includes('270,85') && ${stat('pending')}?.includes('0,00')`);
    assert.equal(await ev('window.__sameStatistics'), true, 'actualiza estadísticas por socket sin recargar la página');
    await call('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: false });
    await wait('document.documentElement.scrollWidth<=innerWidth');
    await ev('document.querySelector(".stats-filter .ant-picker-input input").click()');
    await wait('document.querySelector(".stats-date-dropdown")?.getBoundingClientRect().width>0');
    await wait('document.documentElement.scrollWidth<=innerWidth');
    const bounds = await ev('(()=>{const r=document.querySelector(".stats-date-dropdown").getBoundingClientRect();return {left:r.left,right:r.right,width:innerWidth}})()'); assert.ok(bounds.left>=-1 && bounds.right<=bounds.width+1, 'calendario dentro de la pantalla móvil');
    console.log('PASS: calendarios Desde/Hasta, presets, ingresos exactos, pendientes separados, gráficos, top productos, cambios de ventas/cobros por socket y móvil.');
  } finally { ws.close(); }
})().catch((error) => { console.error(error); process.exitCode = 1; });
