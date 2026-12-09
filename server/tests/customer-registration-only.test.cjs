const test = require('node:test');
const assert = require('node:assert/strict');
const { fork } = require('node:child_process');
const { once } = require('node:events');
const { randomUUID } = require('node:crypto');

test('registrar cliente sin servicio: historial vacío, sin cobros, reintentos y próximo servicio', async () => {
  const child = fork(require('node:path').join(__dirname, 'fixtures/sales-server.cjs'), [], { env: { ...process.env, TEST_PORT: '0' }, stdio: ['ignore', 'ignore', 'inherit', 'ipc'] });
  try {
    const [{ port }] = await once(child, 'message', { signal: AbortSignal.timeout(30000) });
    const base = `http://127.0.0.1:${port}`;
    const { token } = await (await fetch(`${base}/api/tenant/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'el-cano@example.test', password: '123456' }) })).json();
    const request = (path, data, method = 'POST') => fetch(base + path, { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: data === undefined ? undefined : JSON.stringify(data) });
    const root = '/api/tenant/el-cano/customers';
    const body = { solicitudId: randomUUID(), registrarServicio: false, nombre: 'Cliente de siempre', telefono: '1161234567', patente: 'ABC123', marca: 'Ford', modelo: 'Fiesta', tipoVehiculo: 'auto' };
    let response = await request(root, body); assert.equal(response.status, 201); const vehicle = await response.json();
    assert.deepEqual(vehicle.visitas, []); assert.equal(vehicle.tipoVehiculo, 'auto'); assert.equal(vehicle.ultimoCambioAceite, null);
    for (let i = 0; i < 2; i++) { response = await request(root, body); assert.equal(response.status, 201); assert.equal((await response.json()).id, vehicle.id); }
    let list = await (await request(root, undefined, 'GET')).json();
    assert.equal(list.vehiculos.length, 1); assert.equal(list.clientes.length, 1); assert.equal(list.vehiculos[0].totalVisitas, 0); assert.equal(list.vehiculos[0].ultimaVisita, null);
    assert.equal((await request(root, { ...body, patente: 'DEF456' })).status, 409, 'same request cannot create another vehicle');
    assert.equal((await request(root, { ...body, solicitudId: randomUUID() })).status, 409, 'a new request cannot duplicate a plate');
    for (const registrarServicio of [null, 'false', 0]) assert.equal((await request(root, { ...body, solicitudId: randomUUID(), registrarServicio })).status, 400);
    assert.equal((await request(root, { ...body, solicitudId: 'invalid' })).status, 400);
    const publicHistory = await (await fetch(`${base}/api/history/vehicle/el-cano/ABC123`)).json(); assert.deepEqual(publicHistory.visitas, []);
    const stats = await (await request('/api/tenant/el-cano/statistics?from=2026-01-01&to=2026-12-31', undefined, 'GET')).json();
    for (const key of ['income', 'pending', 'servicesCount', 'pendingCount']) assert.equal(Number(stats.summary[key]), 0, key);
    const visit = { solicitudId: randomUUID(), fecha: '2026-12-09', servicio: 'Cambio de aceite', productos: [], monto: '15000', manoObra: '15000', metodoPago: null, tipoVehiculo: 'auto' };
    response = await request(`${root}/vehicles/${vehicle.id}/visits`, visit); assert.equal(response.status, 201); assert.equal((await response.json()).visitas.length, 1);
    response = await request(root, body); assert.equal((await response.json()).visitas.length, 1, 'registration retry after a service does not duplicate anything');
    list = await (await request(root, undefined, 'GET')).json(); assert.equal(list.clientes.length, 1); assert.equal(list.vehiculos[0].totalVisitas, 1);
    response = await request(root, { ...body, ...visit, solicitudId: randomUUID(), patente: 'DEF456', registrarServicio: true }); assert.equal(response.status, 201);
    assert.equal((await response.json()).visitas.length, 1, 'registering with a first service still works');
  } finally { child.kill(); }
});
