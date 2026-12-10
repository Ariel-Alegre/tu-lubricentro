const test = require('node:test');
const assert = require('node:assert/strict');
const { fork } = require('node:child_process');
const { once } = require('node:events');
const { randomUUID } = require('node:crypto');

test('editar importes: mano de obra, total, estadísticas, reintentos y pagos concurrentes', async () => {
  const child = fork(require('node:path').join(__dirname, 'fixtures/sales-server.cjs'), [], { env: { ...process.env, TEST_PORT: '0' }, stdio: ['ignore', 'ignore', 'inherit', 'ipc'] });
  try {
    const [{ port }] = await once(child, 'message', { signal: AbortSignal.timeout(30000) });
    const base = `http://127.0.0.1:${port}`;
    const { token } = await (await fetch(`${base}/api/tenant/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'el-cano@example.test', password: '123456' }) })).json();
    const req = (path, data, method = 'POST') => fetch(base + '/api/tenant/el-cano' + path, { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: data === undefined ? undefined : JSON.stringify(data) });
    const initial = { solicitudId: randomUUID(), fecha: '2026-12-09', servicio: 'Aceite', patente: 'ABC123', monto: '20000', manoObra: '10000', metodoPago: 'efectivo' };
    const created = await (await req('/customers', initial)).json(), original = created.visitas[0];
    const path = `/customers/vehicles/${created.id}/visits/${original.id}`;
    const previous = (visit) => ({ monto: visit.monto, manoObra: visit.manoObra, metodoPago: visit.metodoPago });
    const body = { fecha: initial.fecha, servicio: 'Aceite corregido', actualizarImportes: true, monto: '25000', manoObra: '15000', metodoPago: 'efectivo', importesAnteriores: previous(original) };
    let response = await req(path, body, 'PATCH'); assert.equal(response.status, 200);
    let vehicle = await response.json(), visit = vehicle.visitas[0];
    assert.equal(vehicle.visitas.length, 1); assert.equal(visit.id, original.id); assert.equal(visit.monto, '25000.00'); assert.equal(visit.manoObra, '15000.00');
    const stats = async () => (await (await req('/statistics?from=2026-12-09&to=2026-12-09', undefined, 'GET')).json()).summary;
    let summary = await stats(); assert.equal(Number(summary.income), 25000); assert.equal(Number(summary.laborIncome), 15000); assert.equal(Number(summary.productIncome), 10000);
    response = await req(path, body, 'PATCH'); assert.equal(response.status, 200, 'a lost-response retry is safe');
    response = await req(path, { ...body, monto: '27000' }, 'PATCH'); assert.equal(response.status, 409, 'stale form cannot overwrite new amounts');
    for (const invalid of [{ monto: '-1' }, { manoObra: '30000' }, { metodoPago: 'invalid' }, { importesAnteriores: null }]) assert.equal((await req(path, { ...body, importesAnteriores: previous(visit), ...invalid }, 'PATCH')).status, 400);
    response = await req(path, { ...body, importesAnteriores: previous(visit), metodoPago: null }, 'PATCH'); assert.equal(response.status, 200);
    visit = (await response.json()).visitas[0];
    summary = await stats(); assert.equal(Number(summary.income), 0); assert.equal(Number(summary.pending), 25000); assert.equal(Number(summary.pendingLabor), 15000);
    response = await req(path + '/payment', { monto: '25000', metodoPago: 'transferencia' }); assert.equal(response.status, 200);
    response = await req(path, { ...body, importesAnteriores: previous(visit), monto: '26000', metodoPago: null }, 'PATCH'); assert.equal(response.status, 409, 'concurrent payment is protected');
    response = await req(path, { fecha: initial.fecha, servicio: 'Solo descripción', monto: '1', manoObra: '1', metodoPago: null }, 'PATCH'); assert.equal(response.status, 200);
    visit = (await response.json()).visitas[0]; assert.equal(visit.monto, '25000.00'); assert.equal(visit.manoObra, '15000.00'); assert.equal(visit.metodoPago, 'transferencia');
  } finally { child.kill(); }
});
