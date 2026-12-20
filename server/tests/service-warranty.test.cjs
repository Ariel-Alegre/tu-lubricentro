const test = require('node:test');
const assert = require('node:assert/strict');
const { fork } = require('node:child_process');
const { once } = require('node:events');
const { randomUUID } = require('node:crypto');

test('garantía: días calendario, vencimiento inclusivo y datos opcionales', async () => {
  const { serviceWarranty } = await import('../../client/app/lib/service-warranty.ts');
  for (const [fecha, days, today, end, remaining, state] of [
    ['2026-12-07', 30, '2026-12-07', '2027-01-06', 30, 'vigente'],
    ['2026-12-07', 30, '2027-01-06', '2027-01-06', 0, 'vigente'],
    ['2026-12-07', 30, '2027-01-07', '2027-01-06', 0, 'vencida'],
    ['2024-02-28', 1, '2024-02-29', '2024-02-29', 0, 'vigente'],
    ['2026-02-28', 1, '2026-03-02', '2026-03-01', 0, 'vencida'],
    ['2026-12-08', 1, '2026-12-07', '2026-12-09', 2, 'pendiente'],
  ]) assert.deepEqual(serviceWarranty(fecha, days, today), { days, expiresOn: end, remainingDays: remaining, state });
  for (const value of [null, undefined, 0, -1, 1.5, 3651, '30', true]) assert.equal(serviceWarranty('2026-12-07', value, '2026-12-07'), null);
  assert.equal(serviceWarranty('2026-02-30', 30, '2026-12-07'), null);
  assert.deepEqual(serviceWarranty('2026-12-07', 30, ''), { days: 30, expiresOn: '2027-01-06', remainingDays: null, state: null }, 'render inicial estable sin consultar el reloj');
});

test('garantía: alta y nuevas visitas, historial público, reintentos y aislamiento', async () => {
  const child = fork(require('node:path').join(__dirname, 'fixtures/sales-server.cjs'), [], { env: { ...process.env, TEST_PORT: '0' }, stdio: ['ignore', 'ignore', 'inherit', 'ipc'] });
  try {
    const [{ port }] = await once(child, 'message', { signal: AbortSignal.timeout(30000) });
    const base = `http://127.0.0.1:${port}`;
    const login = async (slug) => (await (await fetch(`${base}/api/tenant/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: `${slug}@example.test`, password: '123456' }) })).json()).token;
    const token = await login('el-cano'); const other = await login('lorenzo');
    const req = (path, data, auth = token) => fetch(base + path, { method: data ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${auth}` }, body: data ? JSON.stringify(data) : undefined });
    const customers = '/api/tenant/el-cano/customers';
    const body = { solicitudId: randomUUID(), fecha: '2026-12-07', patente: 'ABC123', servicio: 'Cambio de aceite', garantiaDias: 30, monto: '20000', metodoPago: 'efectivo' };
    let response = await req(customers, body); assert.equal(response.status, 201);
    const vehicle = await response.json(); assert.equal(vehicle.visitas[0].garantiaDias, 30);
    response = await req(customers, body); assert.equal(response.status, 201); assert.equal((await response.json()).visitas.length, 1);
    const visits = `${customers}/vehicles/${vehicle.id}/visits`;
    assert.equal((await req(visits, { ...body, solicitudId: randomUUID() }, other)).status, 403);
    for (const garantiaDias of [0, -1, 1.5, '30', true, 3651]) assert.equal((await req(visits, { ...body, solicitudId: randomUUID(), garantiaDias })).status, 400);
    response = await req(visits, { solicitudId: randomUUID(), fecha: '2026-12-08', servicio: 'Sin garantía', monto: '0' }); assert.equal(response.status, 201);
    assert.equal((await response.json()).visitas[0].garantiaDias, null);
    response = await req(visits, { solicitudId: randomUUID(), fecha: '2026-12-09', servicio: 'Otra garantía', garantiaDias: 90, monto: '0' }); assert.equal(response.status, 201);
    const history = await response.json(); assert.deepEqual(history.visitas.map((visit) => visit.garantiaDias), [90, null, 30]);
    const shared = await (await fetch(base + '/api/history/vehicle/el-cano/ABC123')).json();
    assert.deepEqual(shared.visitas.map((visit) => visit.garantiaDias), [90, null, 30]);
    assert.equal(shared.visitas.some((visit) => 'monto' in visit || 'manoObra' in visit || 'metodoPago' in visit), false);
    assert.equal((await fetch(base + '/api/history/vehicle/lorenzo/ABC123')).status, 404);
    assert.equal((await req(visits, { solicitudId: randomUUID(), fecha: '2026-12-10', servicio: 'Vacío opcional', garantiaDias: null, monto: '0' })).status, 201);
  } finally { child.kill(); }
});
