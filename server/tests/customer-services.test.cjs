const test = require('node:test');
const assert = require('node:assert/strict');
const { fork } = require('node:child_process');
const { once } = require('node:events');
const { randomUUID } = require('node:crypto');

test('clientes: combinar varios servicios y texto manual, conservar historial y reintentos', async () => {
  const child = fork(require('node:path').join(__dirname, 'fixtures/sales-server.cjs'), [], { env: { ...process.env, TEST_PORT: '0' }, stdio: ['ignore', 'ignore', 'inherit', 'ipc'] });
  try {
    const [{ port }] = await once(child, 'message', { signal: AbortSignal.timeout(30000) });
    const base = `http://127.0.0.1:${port}`;
    const login = await fetch(base + '/api/tenant/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'el-cano@example.test', password: '123456' }) });
    const { token } = await login.json();
    const request = (url, data) => fetch(base + url, { method: data ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: data ? JSON.stringify(data) : undefined });
    const customers = '/api/tenant/el-cano/customers';
    const body = { solicitudId: randomUUID(), fecha: '2026-12-04', patente: 'ABC123', servicios: [' Cambio de aceite ', 'Cambio de filtros', 'Revisión manual de mangueras', 'Cambio de filtros'], monto: '10000', metodoPago: 'efectivo' };
    let response = await request(customers, body); assert.equal(response.status, 201);
    const vehicle = await response.json();
    const summary = 'Cambio de aceite · Cambio de filtros · Revisión manual de mangueras';
    assert.equal(vehicle.visitas[0].servicio, summary); assert.equal(vehicle.visitas[0].monto, '10000.00');
    response = await request(customers, body); assert.equal(response.status, 201); assert.equal((await response.json()).visitas.length, 1);
    for (const servicios of [[], ['   '], ['x'.repeat(121)], Array(13).fill('Cambio'), 'Cambio', [null]]) {
      response = await request(`${customers}/vehicles/${vehicle.id}/visits`, { ...body, solicitudId: randomUUID(), servicios });
      assert.equal(response.status, 400);
    }
    const many = Array.from({ length: 12 }, (_, i) => `${i}: ${'x'.repeat(116)}`);
    response = await request(`${customers}/vehicles/${vehicle.id}/visits`, { ...body, solicitudId: randomUUID(), servicios: many }); assert.equal(response.status, 201);
    const expanded = await response.json(); assert.equal(expanded.visitas[0].servicio, many.join(' · ')); assert.ok(expanded.visitas[0].servicio.length > 120);
    const legacy = { solicitudId: randomUUID(), fecha: '2026-12-05', servicio: 'Servicio escrito manualmente', monto: '0', metodoPago: null };
    response = await request(`${customers}/vehicles/${vehicle.id}/visits`, legacy); assert.equal(response.status, 201);
    const history = await response.json(); assert.equal(history.visitas.length, 3); assert.equal(history.visitas[0].servicio, legacy.servicio);
    const shared = await (await fetch(base + '/api/history/vehicle/el-cano/ABC123')).json();
    assert.ok(shared.visitas.some((visit) => visit.servicio === summary));
    assert.ok(shared.visitas.some((visit) => visit.servicio === many.join(' · ')));
  } finally { child.kill(); }
});
