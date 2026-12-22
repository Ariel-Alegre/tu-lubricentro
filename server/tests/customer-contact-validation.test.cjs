const test = require('node:test');
const assert = require('node:assert/strict');
const { fork } = require('node:child_process');
const { once } = require('node:events');
const { randomUUID } = require('node:crypto');
const { pathToFileURL } = require('node:url');
const path = require('node:path');

test('customer inputs: names keep accents and punctuation; phones reject letters including pasted text', async () => {
  const { normalizeCustomerName, normalizeCustomerPhone, customerNamePattern, customerPhonePattern } = await import(pathToFileURL(path.resolve(__dirname, '../../client/app/lib/customers.ts')));
  assert.equal(normalizeCustomerName('Jose\u0301 Muñoz 123'), 'José Muñoz ');
  assert.equal(normalizeCustomerName('Ana-María O’Connor'), 'Ana-María O’Connor');
  assert.equal(normalizeCustomerPhone('+54 (11) 6136-1408abc'), '+54 (11) 6136-1408');
  assert.equal(customerNamePattern.test('Juan １２'), false);
  assert.equal(customerPhonePattern.test('11José61361408'), false);
  assert.ok(customerNamePattern.test(''));
  assert.ok(customerPhonePattern.test(''));
});

test('customer API validates contact on registration, client editing and vehicle editing without storing invalid data', async () => {
  const child = fork(path.join(__dirname, 'fixtures/sales-server.cjs'), [], { env: { ...process.env, TEST_PORT: '0' }, stdio: ['ignore', 'ignore', 'inherit', 'ipc'] });
  try {
    const [{ port }] = await once(child, 'message', { signal: AbortSignal.timeout(30000) });
    const base = `http://127.0.0.1:${port}`;
    const { token } = await (await fetch(`${base}/api/tenant/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'el-cano@example.test', password: '123456' }) })).json();
    const request = (suffix, body, method = 'POST') => fetch(`${base}/api/tenant/el-cano/customers${suffix}`, { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: body === undefined ? undefined : JSON.stringify(body) });
    const registration = { registrarServicio: false, solicitudId: randomUUID(), patente: 'ABC123', tipoVehiculo: 'auto', nombre: 'José Muñoz', telefono: '+54 (11) 6136-1408' };
    const invalid = [{ nombre: 'Juan123' }, { nombre: 'Juan １２' }, { telefono: '116136abcd' }, { telefono: '11ñ6136' }, { nombre: 123 }, { telefono: 1161361408 }];
    for (const values of invalid) assert.equal((await request('', { ...registration, ...values })).status, 400);
    let response = await request('', registration);
    assert.equal(response.status, 201); const saved = await response.json();
    assert.equal(saved.nombre, registration.nombre); assert.equal(saved.telefono, registration.telefono);
    assert.equal(saved.visitas.length, 0);
    for (const suffix of [`/${saved.clienteId}`, `/vehicles/${saved.id}`]) {
      for (const values of invalid) assert.equal((await request(suffix, values, 'PATCH')).status, 400);
      response = await request(suffix, { nombre: "Ana-María O'Connor", telefono: '+54 9 11 6136-1408' }, 'PATCH');
      assert.equal(response.status, 200);
      assert.equal((await response.json()).nombre, "Ana-María O'Connor");
    }
    response = await request(`/vehicles/${saved.id}`, undefined, 'GET');
    assert.equal((await response.json()).telefono, '+54 9 11 6136-1408');
    assert.equal((await request(`/vehicles/${saved.id}`, { nombre: '', telefono: '' }, 'PATCH')).status, 200);
    response = await request('', { ...registration, solicitudId: randomUUID(), patente: 'XYZ987', nombre: '', telefono: '' });
    assert.equal(response.status, 201, 'both fields remain optional');
    response = await request('', { ...registration, solicitudId: randomUUID(), patente: 'AAA111', registrarServicio: true, fecha: '2026-12-22', servicio: 'Aceite', monto: '0', nombre: 'Juan1' });
    assert.equal(response.status, 400, 'the combined client/service form also rejects invalid names');
    const list = await (await request('', undefined, 'GET')).json();
    assert.equal(list.clientes.length, 2, 'rejected requests never create clients');
  } finally { child.kill(); }
});
