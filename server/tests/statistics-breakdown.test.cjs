const test = require('node:test');
const assert = require('node:assert/strict');
const { fork } = require('node:child_process');
const { once } = require('node:events');
const { randomUUID } = require('node:crypto');

test('estadísticas: solo Ventas; total, mano de obra y productos de Clientes informativos, pendientes y registros antiguos', async () => {
  const child = fork(require('node:path').join(__dirname, 'fixtures/sales-server.cjs'), [], { env: { ...process.env, TEST_PORT: '0' }, stdio: ['ignore', 'ignore', 'inherit', 'ipc'] });
  try {
    const [{ port }] = await once(child, 'message', { signal: AbortSignal.timeout(30000) });
    const base = `http://127.0.0.1:${port}`;
    const { token } = await (await fetch(`${base}/api/tenant/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'el-cano@example.test', password: '123456' }) })).json();
    const request = (url, data, method = 'POST') => fetch(base + '/api/tenant/el-cano' + url, { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: data === undefined ? undefined : JSON.stringify(data) });
    const fecha = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    const body = { solicitudId: randomUUID(), fecha, patente: 'ABC123', servicio: 'Aceite', productos: ['Aceite'], monto: '500', manoObra: '200', metodoPago: 'efectivo' };
    let response = await request('/customers', body); assert.equal(response.status, 201); const vehicle = await response.json();
    assert.equal(vehicle.visitas[0].manoObra, '200.00');
    response = await request('/customers', body); assert.equal(response.status, 201); assert.equal((await response.json()).visitas.length, 1);
    const visitPath = `/customers/vehicles/${vehicle.id}/visits`;
    response = await request(visitPath, { ...body, solicitudId: randomUUID(), monto: '900', manoObra: '400', metodoPago: null });
    assert.equal(response.status, 201); const pending = (await response.json()).visitas.find((v) => v.metodoPago === null);
    response = await request(visitPath, { ...body, solicitudId: randomUUID(), monto: '50', manoObra: null }); assert.equal(response.status, 201);
    for (const manoObra of ['501', '-1', '1.234', 'NaN', true]) assert.equal((await request(visitPath, { ...body, solicitudId: randomUUID(), manoObra })).status, 400);
    response = await request(`${visitPath}/${vehicle.visitas[0].id}`, { fecha, servicio: 'Aceite', productos: ['Aceite', 'Filtro usado', 'Otro producto informativo'] }, 'PATCH');
    assert.equal(response.status, 200);
    assert.deepEqual((await response.json()).visitas.find((visit) => visit.id === vehicle.visitas[0].id).productos, ['Aceite', 'Filtro usado', 'Otro producto informativo']);
    const product = await (await request('/products', { nombre: 'Filtro', precio: '100', stock: 3 })).json();
    response = await request('/sales', { solicitudId: randomUUID(), estado: 'pagado', metodoPago: 'efectivo', items: [{ productId: product.id, precio: '100', cantidad: 2 }, { type: 'service', serviceId: randomUUID(), nombre: 'Trabajo manual', precio: '50', cantidad: 1 }] });
    assert.equal(response.status, 201); const mixed = (await response.json()).sale;
    const stats = async () => (await (await request(`/statistics?from=${fecha}&to=${fecha}`, undefined, 'GET')).json());
    let result = await stats();
    assert.equal(Number(result.summary.sales), 200, 'mostrador excludes manual labor and products used in customer services');
    assert.equal(Number(result.summary.services), 50, 'services count only explicit labor, including manual services from Sales');
    assert.equal(Number(result.summary.sales) + Number(result.summary.services), Number(result.summary.income), 'the two sources account for all income without double counting');
    assert.equal(Number(result.series[0].sales), 200);
    assert.equal(Number(result.series[0].services), 50);
    for (const [key, value] of Object.entries({ income: 250, productIncome: 200, laborIncome: 50, unallocatedIncome: 0, pending: 0, pendingLabor: 0, pendingProducts: 0 })) assert.equal(Number(result.summary[key]), value, key);
    assert.equal(Number(result.series[0].products), 200); assert.equal(Number(result.series[0].labor), 50); assert.equal(Number(result.series[0].unallocated), 0);
    assert.equal(Number(result.payments[0].amount), 250); assert.equal(result.summary.units, 2);
    response = await request(`${visitPath}/${pending.id}/payment`, { monto: '900', metodoPago: 'transferencia' }); assert.equal(response.status, 200);
    result = await stats();
    for (const [key, value] of Object.entries({ income: 250, productIncome: 200, laborIncome: 50, unallocatedIncome: 0, pending: 0, pendingLabor: 0, pendingProducts: 0 })) assert.equal(Number(result.summary[key]), value, key);
    assert.equal(Number(result.summary.productIncome) + Number(result.summary.laborIncome) + Number(result.summary.unallocatedIncome), Number(result.summary.income));
    response = await request(`/sales/${mixed.id}/estado`, { estado: 'cancelado', estadoAnterior: 'pagado' }, 'PATCH'); assert.equal(response.status, 200);
    result = await stats();
    assert.equal(Number(result.summary.income), 0); assert.equal(Number(result.summary.productIncome), 0); assert.equal(Number(result.summary.laborIncome), 0);
    response = await request('/sales', { solicitudId: randomUUID(), estado: 'pendiente', metodoPago: 'efectivo', items: [{ type: 'service', serviceId: randomUUID(), nombre: 'Mano de obra pendiente', precio: '75.50', cantidad: 2 }] });
    assert.equal(response.status, 201); const laborSale = (await response.json()).sale;
    result = await stats();
    assert.equal(Number(result.summary.pending), 151); assert.equal(Number(result.summary.pendingLabor), 151);
    assert.equal(Number(result.summary.income), 0); assert.equal(result.summary.pendingCount, 1);
    response = await request(`/sales/${laborSale.id}/estado`, { estado: 'pagado', estadoAnterior: 'pendiente', metodoPago: 'transferencia' }, 'PATCH'); assert.equal(response.status, 200);
    result = await stats(); assert.equal(Number(result.summary.income), 151); assert.equal(Number(result.summary.laborIncome), 151); assert.equal(Number(result.summary.pending), 0);
    // Financial snapshots remain unchanged when editing the work description.
    response = await request(`${visitPath}/${pending.id}`, { fecha, servicio: 'Trabajo corregido', manoObra: '1', monto: '1' }, 'PATCH'); assert.equal(response.status, 200);
    assert.equal((await response.json()).visitas.find((v) => v.id === pending.id).manoObra, '400.00');
  } finally { child.kill(); }
});
