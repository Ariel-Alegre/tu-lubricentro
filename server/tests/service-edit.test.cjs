const test = require('node:test');
const assert = require('node:assert/strict');
const { fork } = require('node:child_process');
const { once } = require('node:events');
const { randomUUID } = require('node:crypto');

test('editar servicios: conserva identidad y cobro, actualiza historial público y aísla comercios', async () => {
  const child = fork(require('node:path').join(__dirname, 'fixtures/sales-server.cjs'), [], { env: { ...process.env, TEST_PORT: '0' }, stdio: ['ignore', 'ignore', 'inherit', 'ipc'] });
  try {
    const [{ port }] = await once(child, 'message', { signal: AbortSignal.timeout(30000) });
    const base = `http://127.0.0.1:${port}`;
    const req = (url, body, method = body ? 'POST' : 'GET', token = own.token) => fetch(base + url, { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: body ? JSON.stringify(body) : undefined });
    const login = async (slug) => (await (await fetch(base + '/api/tenant/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: `${slug}@example.test`, password: '123456' }) })).json());
    const own = await login('el-cano'), other = await login('lorenzo');
    const url = '/api/tenant/el-cano/customers';
    const initial = { solicitudId: randomUUID(), patente: 'ABC123', fecha: '2026-12-07', servicio: 'Cambio de aceite', productos: ['Aceite'], garantiaDias: 30, monto: '20000', metodoPago: 'efectivo' };
    let response = await req(url, initial); assert.equal(response.status, 201); const vehicle = await response.json();
    const id = vehicle.visitas[0].id;
    const endpoint = `${url}/vehicles/${vehicle.id}/visits/${id}`;
    const changes = { fecha: '2026-12-06', servicios: ['Alineación', 'Balanceo'], productos: ['Producto corregido'], kilometraje: 80000, observaciones: 'Extremo derecho reemplazado', garantiaDias: 60, monto: '0', metodoPago: null };
    assert.equal((await req(endpoint, changes, 'PATCH', '')).status, 401);
    assert.equal((await req(endpoint, changes, 'PATCH', other.token)).status, 403);
    assert.equal((await req(`${url}/vehicles/${randomUUID()}/visits/${id}`, changes, 'PATCH')).status, 404);
    assert.equal((await req(`${url}/vehicles/${vehicle.id}/visits/${randomUUID()}`, changes, 'PATCH')).status, 404);
    for (const invalid of [{ servicios: [] }, { fecha: '2026-02-30' }, { garantiaDias: -1 }, { kilometraje: -1 }, { productos: [null] }]) assert.equal((await req(endpoint, { ...changes, ...invalid }, 'PATCH')).status, 400);
    response = await req(endpoint, changes, 'PATCH'); assert.equal(response.status, 200);
    const edited = await response.json(); assert.equal(edited.visitas.length, 1);
    const visit = edited.visitas[0];
    assert.equal(visit.id, id); assert.equal(visit.servicio, 'Alineación · Balanceo'); assert.equal(visit.fecha, changes.fecha);
    assert.equal(visit.garantiaDias, 60); assert.equal(visit.observaciones, changes.observaciones); assert.equal(visit.kilometraje, 80000);
    assert.deepEqual(visit.productos, changes.productos); assert.equal(visit.monto, '20000.00'); assert.equal(visit.metodoPago, 'efectivo');
    assert.equal((await (await req(endpoint, changes, 'PATCH')).json()).visitas.length, 1, 'reintentar edita el mismo registro');
    const publicHistory = await (await fetch(base + '/api/history/vehicle/el-cano/ABC123')).json();
    assert.equal(publicHistory.visitas[0].observaciones, changes.observaciones); assert.equal(publicHistory.visitas[0].id, id); assert.equal(publicHistory.visitas[0].servicio, visit.servicio); assert.equal(publicHistory.visitas[0].garantiaDias, 60);
    const list = await (await req(url)).json(); assert.equal(list.vehiculos[0].totalVisitas, 1); assert.equal(list.vehiculos[0].ultimaVisita, changes.fecha);
    assert.equal((await (await req(url, initial)).json()).visitas.length, 1, 'conserva la solicitud original del alta');
    response = await req(endpoint, { ...changes, garantiaDias: null }, 'PATCH'); assert.equal((await response.json()).visitas[0].garantiaDias, null);
  } finally { child.kill(); }
});
