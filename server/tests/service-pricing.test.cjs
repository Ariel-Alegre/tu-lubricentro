const test = require('node:test');
const assert = require('node:assert/strict');
const { fork } = require('node:child_process');
const { once } = require('node:events');
const { randomUUID } = require('node:crypto');

test('mano de obra: suma exacta, servicios manuales, sin precio y valores cero', async () => {
  const { serviceLaborTotal } = await import('../../client/app/lib/service-pricing.ts');
  const services = [{ nombre: 'Aceite', precio: '15000.10' }, { nombre: 'Filtro', precio: '5000.20' }, { nombre: 'Gratis', precio: '0.00' }, { nombre: 'Sin precio', precio: null }];
  assert.equal(serviceLaborTotal(['Aceite', 'Filtro', 'Aceite'], services), '20000.30');
  assert.equal(serviceLaborTotal(['Aceite', 'Trabajo manual'], services), '15000.10');
  assert.equal(serviceLaborTotal(['Gratis'], services), '0.00');
  assert.equal(serviceLaborTotal(['Sin precio', 'Trabajo manual'], services), null);
  assert.equal(serviceLaborTotal([], services), null);
});

test('precio de servicio persistente, validado y aislado; monto manual de la visita no altera catálogo', async () => {
  const child = fork(require('node:path').join(__dirname, 'fixtures/sales-server.cjs'), [], { env: { ...process.env, TEST_PORT: '0' }, stdio: ['ignore', 'ignore', 'inherit', 'ipc'] });
  try {
    const [{ port }] = await once(child, 'message', { signal: AbortSignal.timeout(30000) });
    const base = `http://127.0.0.1:${port}`;
    const login = async (slug) => (await (await fetch(`${base}/api/tenant/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: `${slug}@example.test`, password: '123456' }) })).json()).token;
    const token = await login('el-cano'), other = await login('lorenzo');
    const request = (url, method = 'GET', data, auth = token) => fetch(base + url, { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${auth}` }, body: data === undefined ? undefined : JSON.stringify(data) });
    const path = '/api/tenant/el-cano/services';
    let response = await request(path, 'POST', { nombre: 'Cambio de aceite', precio: '15000.10' });
    assert.equal(response.status, 201); const service = await response.json();
    assert.equal(service.precio, '15000.10');
    assert.equal((await (await request(path)).json())[0].precio, '15000.10');
    response = await request(`${path}/${service.id}`, 'PUT', { nombre: service.nombre });
    assert.equal((await response.json()).precio, '15000.10', 'legacy edits preserve price');
    for (const precio of [-1, '-1', '1.234', 'NaN', '10000000000', '', {}, true]) assert.equal((await request(path, 'POST', { nombre: 'Inválido', precio })).status, 400);
    assert.equal((await request(`/api/tenant/lorenzo/services/${service.id}`, 'PUT', { nombre: 'Ajeno', precio: '1' }, other)).status, 404);
    assert.deepEqual(await (await request('/api/tenant/lorenzo/services', 'GET', undefined, other)).json(), []);
    const customer = await request('/api/tenant/el-cano/customers', 'POST', { solicitudId: randomUUID(), fecha: '2026-12-09', patente: 'ABC123', servicios: [service.nombre, 'Trabajo manual'], monto: '18000.25', metodoPago: 'efectivo' });
    assert.equal(customer.status, 201); const vehicle = await customer.json();
    assert.equal(vehicle.visitas[0].monto, '18000.25');
    response = await request(`${path}/${service.id}`, 'PUT', { nombre: service.nombre, precio: '20000' });
    assert.equal((await response.json()).precio, '20000.00');
    assert.equal((await (await request(`/api/tenant/el-cano/customers/vehicles/${vehicle.id}`)).json()).visitas[0].monto, '18000.25', 'catalog change does not reprice historical visits');
    const profile = await (await fetch(`${base}/api/lubricentros/el-cano`)).json();
    assert.equal(Object.hasOwn(profile.services[0], 'precio'), false, 'administrative labor pricing stays private');
    response = await request(`${path}/${service.id}`, 'PUT', { nombre: service.nombre, precio: null });
    assert.equal((await response.json()).precio, null);
    response = await request(`${path}/${service.id}`, 'PUT', { nombre: service.nombre, precio: '0' });
    assert.equal((await response.json()).precio, '0.00');
  } finally { child.kill(); }
});
