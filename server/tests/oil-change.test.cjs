const test = require('node:test');
const assert = require('node:assert/strict');
const { fork } = require('node:child_process');
const { once } = require('node:events');
const { randomUUID } = require('node:crypto');

test('aceite: alta, otras visitas, edición y último cambio exclusivo por vehículo y comercio', async () => {
  const child = fork(require('node:path').join(__dirname, 'fixtures/sales-server.cjs'), [], { env: { ...process.env, TEST_PORT: '0' }, stdio: ['ignore', 'ignore', 'inherit', 'ipc'] });
  try {
    const [{ port }] = await once(child, 'message', { signal: AbortSignal.timeout(30000) });
    const base = `http://127.0.0.1:${port}`;
    const login = async (slug) => (await (await fetch(base + '/api/tenant/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: `${slug}@example.test`, password: '123456' }) })).json()).token;
    const token = await login('el-cano'), other = await login('lorenzo');
    const req = (url, data, method = data ? 'POST' : 'GET', auth = token) => fetch(base + url, { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${auth}` }, body: data ? JSON.stringify(data) : undefined });
    const url = '/api/tenant/el-cano/customers';
    const data = (extra = {}) => ({ solicitudId: randomUUID(), patente: 'ABC123', fecha: '2026-01-07', servicio: 'Servicio completo', monto: '20000', metodoPago: 'efectivo', cambioAceite: true, ...extra });
    let response = await req(url, data()); assert.equal(response.status, 201); const vehicle = await response.json();
    assert.equal(vehicle.ultimoCambioAceite, '2026-01-07'); assert.equal(vehicle.visitas[0].cambioAceite, true);
    const oilId = vehicle.visitas[0].id;
    const visits = `${url}/vehicles/${vehicle.id}/visits`;
    response = await req(visits, data({ fecha: '2026-12-07', servicio: 'Alineación', cambioAceite: false })); assert.equal(response.status, 201);
    let history = await response.json(); assert.equal(history.ultimoCambioAceite, '2026-01-07'); assert.equal(history.visitas[0].cambioAceite, false);
    const alignmentId = history.visitas[0].id;
    let list = await (await req(url)).json();
    assert.equal(list.vehiculos[0].ultimaVisita, '2026-12-07'); assert.equal(list.vehiculos[0].ultimoCambioAceite, '2026-01-07');
    for (const cambioAceite of [1, 'true', null]) assert.equal((await req(visits, data({ cambioAceite }))).status, 400);
    const changes = { fecha: '2026-12-07', servicios: ['Alineación', 'Cambio de aceite'], cambioAceite: true };
    assert.equal((await req(`${visits}/${alignmentId}`, changes, 'PATCH', other)).status, 403);
    response = await req(`${visits}/${alignmentId}`, changes, 'PATCH'); assert.equal(response.status, 200);
    history = await response.json(); assert.equal(history.visitas.length, 2); assert.equal(history.ultimoCambioAceite, '2026-12-07');
    const { cambioAceite, ...oldClientEdit } = changes;
    response = await req(`${visits}/${alignmentId}`, oldClientEdit, 'PATCH'); assert.equal((await response.json()).ultimoCambioAceite, '2026-12-07', 'editar sin enviar la casilla conserva la marca');
    response = await req(`${visits}/${alignmentId}`, { ...changes, cambioAceite: false }, 'PATCH'); assert.equal((await response.json()).ultimoCambioAceite, '2026-01-07');
    response = await req(`${visits}/${oilId}`, { fecha: '2026-01-07', servicios: ['Servicio completo'], cambioAceite: false }, 'PATCH'); assert.equal((await response.json()).ultimoCambioAceite, null);
    list = await (await req(url)).json(); assert.equal(list.vehiculos[0].ultimoCambioAceite, null);
    response = await req(url, data({ patente: 'ZZZ999', fecha: '2026-12-07', cambioAceite: undefined }));
    assert.equal(response.status, 201); const legacy = await response.json(); assert.equal(legacy.ultimoCambioAceite, null); assert.equal(legacy.visitas[0].cambioAceite, false);
    assert.equal((await req('/api/tenant/lorenzo/customers', undefined, 'GET', other)).status, 200);
    const foreign = await (await req('/api/tenant/lorenzo/customers', undefined, 'GET', other)).json(); assert.equal(foreign.vehiculos.length, 0);
  } finally { child.kill(); }
});
