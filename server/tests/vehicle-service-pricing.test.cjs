const test = require('node:test');
const assert = require('node:assert/strict');
const { fork } = require('node:child_process');
const { once } = require('node:events');
const { randomUUID } = require('node:crypto');

test('tarifas por vehículo: auto, camioneta, sin tipo y sin tarifa de camioneta', async () => {
  const { serviceLaborTotal, servicePrice } = await import('../../client/app/lib/service-pricing.ts');
  const services = [{ nombre: 'Aceite', precio: '15000.10', precioCamioneta: '25000.20' }, { nombre: 'Filtro', precio: '5000', precioCamioneta: '8000' }];
  assert.equal(serviceLaborTotal(['Aceite', 'Filtro'], services, 'auto'), '20000.10');
  assert.equal(serviceLaborTotal(['Aceite', 'Filtro'], services, 'camioneta'), '33000.20');
  assert.equal(serviceLaborTotal(['Aceite'], services, null), null);
  assert.equal(servicePrice({ nombre: 'Sin tarifa', precio: '100' }, 'camioneta'), undefined);
  assert.equal(serviceLaborTotal(['Gratis'], [{ nombre: 'Gratis', precioCamioneta: '0' }], 'camioneta'), '0.00');
});

test('tipo persistente, tarifas independientes, cambios sin recalcular historial e aislamiento', async () => {
  const child = fork(require('node:path').join(__dirname, 'fixtures/sales-server.cjs'), [], { env: { ...process.env, TEST_PORT: '0' }, stdio: ['ignore', 'ignore', 'inherit', 'ipc'] });
  try {
    const [{ port }] = await once(child, 'message', { signal: AbortSignal.timeout(30000) });
    const base = `http://127.0.0.1:${port}`;
    const login = async (slug) => (await (await fetch(`${base}/api/tenant/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: `${slug}@example.test`, password: '123456' }) })).json()).token;
    const token = await login('el-cano'), other = await login('lorenzo');
    const request = (path, data, method = 'POST', auth = token) => fetch(base + path, { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${auth}` }, body: data === undefined ? undefined : JSON.stringify(data) });
    const root = '/api/tenant/el-cano';
    let response = await request(root + '/services', { nombre: 'Aceite', precio: '100', precioCamioneta: '200' });
    assert.equal(response.status, 201); const service = await response.json();
    assert.equal(service.precio, '100.00'); assert.equal(service.precioCamioneta, '200.00');
    response = await request(root + '/services/' + service.id, { nombre: service.nombre, precio: '110' }, 'PUT');
    assert.equal((await response.json()).precioCamioneta, '200.00');
    for (const precioCamioneta of ['-1', '1.234', true, '10000000000']) assert.equal((await request(root + '/services', { nombre: 'Inválido', precioCamioneta })).status, 400);
    const visit = { fecha: '2026-12-09', servicio: 'Aceite', monto: '110', manoObra: '110', metodoPago: 'efectivo' };
    response = await request(root + '/customers', { ...visit, solicitudId: randomUUID(), patente: 'ABC123', tipoVehiculo: 'auto' });
    assert.equal(response.status, 201); let vehicle = await response.json(); assert.equal(vehicle.tipoVehiculo, 'auto');
    const originalVisit = vehicle.visitas[0];
    const next = { ...visit, solicitudId: randomUUID(), tipoVehiculo: 'camioneta', monto: '180', manoObra: '180' };
    response = await request(`${root}/customers/vehicles/${vehicle.id}/visits`, next); assert.equal(response.status, 201);
    vehicle = await response.json(); assert.equal(vehicle.tipoVehiculo, 'camioneta');
    assert.equal(vehicle.visitas.find((item) => item.id === originalVisit.id).manoObra, '110.00');
    assert.equal((await (await request(`${root}/customers/vehicles/${vehicle.id}/visits`, next)).json()).visitas.length, 2);
    response = await request(`${root}/customers/vehicles/${vehicle.id}`, { tipoVehiculo: 'auto' }, 'PATCH'); assert.equal(response.status, 200);
    assert.equal((await response.json()).tipoVehiculo, 'auto');
    const list = await (await request(root + '/customers', undefined, 'GET')).json(); assert.equal(list.vehiculos[0].tipoVehiculo, 'auto');
    const catalog = await (await request(root + '/services', undefined, 'GET')).json(); assert.equal(catalog[0].precioCamioneta, '200.00');
    for (const tipoVehiculo of ['moto', null, 1, {}]) {
      assert.equal((await request(`${root}/customers/vehicles/${vehicle.id}/visits`, { ...next, solicitudId: randomUUID(), tipoVehiculo })).status, 400);
      assert.equal((await request(`${root}/customers/vehicles/${vehicle.id}`, { tipoVehiculo }, 'PATCH')).status, 400);
    }
    assert.equal((await request(`/api/tenant/lorenzo/customers/vehicles/${vehicle.id}`, { tipoVehiculo: 'camioneta' }, 'PATCH', other)).status, 404);
    response = await request(root + '/customers', { ...visit, solicitudId: randomUUID(), patente: 'DEF456' });
    assert.equal((await response.json()).tipoVehiculo, null, 'legacy data is not assumed to be an auto');
    const publicProfile = await (await fetch(`${base}/api/lubricentros/el-cano`)).json();
    assert.equal(Object.hasOwn(publicProfile.services[0], 'precioCamioneta'), false);
  } finally { child.kill(); }
});
