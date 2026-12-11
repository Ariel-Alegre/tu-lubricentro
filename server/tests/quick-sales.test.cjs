const test = require('node:test');
const assert = require('node:assert/strict');
const { fork } = require('node:child_process');
const { once } = require('node:events');
const { randomUUID } = require('node:crypto');

test('venta rápida: productos sin catálogo, importes, reintentos, estadísticas y cancelación', async () => {
  const child = fork(require('node:path').join(__dirname, 'fixtures/sales-server.cjs'), [], { env: { ...process.env, TEST_PORT: '0' }, stdio: ['ignore', 'ignore', 'inherit', 'ipc'] });
  try {
    const [{ port }] = await once(child, 'message', { signal: AbortSignal.timeout(30000) });
    const origin = `http://127.0.0.1:${port}`;
    const { token } = await (await fetch(origin + '/api/tenant/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'el-cano@example.test', password: '123456' }) })).json();
    const request = (url, body, method = body === undefined ? 'GET' : 'POST') => fetch(origin + '/api/tenant/el-cano' + url, { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: body === undefined ? undefined : JSON.stringify(body) });
    const manual = (nombre = 'Filtro especial', cantidad = 2, precio = '1250.25') => ({ type: 'manual_product', manualId: randomUUID(), nombre, cantidad, precio });
    const body = (items, estado = 'pagado') => ({ solicitudId: randomUUID(), metodoPago: 'efectivo', estado, items });
    for (const invalid of [{ nombre: ' ' }, { nombre: 'a'.repeat(121) }, { manualId: 'bad' }, { cantidad: 0 }, { cantidad: 1.5 }, { precio: '-1' }, { precio: '1.234' }]) {
      assert.equal((await request('/sales', body([{ ...manual(), ...invalid }]))).status, 400);
    }
    const duplicated = manual();
    assert.equal((await request('/sales', body([duplicated, duplicated]))).status, 400);
    assert.equal((await request('/sales', body([manual('Excesivo', 1000000, '9999999999.99')]))).status, 400);
    const paidBody = body([manual()]);
    const concurrent = await Promise.all([request('/sales', paidBody), request('/sales', paidBody)]);
    assert.deepEqual(concurrent.map((response) => response.status).sort(), [200, 201]);
    const [first, retry] = await Promise.all(concurrent.map((response) => response.json()));
    assert.equal(first.sale.id, retry.sale.id);
    assert.equal(first.sale.total, '2500.50');
    assert.equal(first.sale.items[0].nombre, 'Filtro especial');
    assert.equal(first.sale.items[0].type, 'manual_product');
    assert.equal(first.sale.items[0].subtotal, '2500.50');
    assert.deepEqual(await (await request('/products')).json(), [], 'quick sales never create catalog products');
    const product = await (await request('/products', { nombre: 'Aceite', precio: '100', stock: 5 })).json();
    const mixedBody = body([{ productId: product.id, precio: '100', cantidad: 1 }, manual('Filtro especial', 1, '500'), manual('Otra pieza', 1, '75'), { type: 'service', serviceId: randomUUID(), nombre: 'Mano de obra', cantidad: 1, precio: '50' }]);
    const mixedResponse = await request('/sales', mixedBody); assert.equal(mixedResponse.status, 201);
    const mixed = (await mixedResponse.json()).sale; assert.equal(mixed.total, '725.00');
    const pendingResponse = await request('/sales', body([manual('Pendiente', 1, '300')], 'pendiente'));
    assert.equal(pendingResponse.status, 201); const pending = (await pendingResponse.json()).sale;
    const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    const stats = async () => (await (await request(`/statistics?from=${day}&to=${day}`)).json());
    let result = await stats();
    assert.equal(Number(result.summary.income), 3225.5);
    assert.equal(Number(result.summary.productIncome), 3175.5);
    assert.equal(Number(result.summary.laborIncome), 50);
    assert.equal(Number(result.summary.pendingProducts), 300);
    assert.equal(Number(result.summary.units), 5);
    assert.equal(result.topProducts.filter((row) => row.nombre === 'Filtro especial').length, 1);
    assert.equal(Number(result.topProducts.find((row) => row.nombre === 'Filtro especial').units), 3);
    assert.equal(Number(result.topProducts.find((row) => row.nombre === 'Otra pieza').amount), 75);
    const change = (sale, estado, estadoAnterior) => request(`/sales/${sale.id}/estado`, { estado, estadoAnterior }, 'PATCH');
    assert.equal((await change(pending, 'pagado', 'pendiente')).status, 200);
    result = await stats(); assert.equal(Number(result.summary.productIncome), 3475.5);
    assert.equal((await change(mixed, 'cancelado', 'pagado')).status, 200);
    assert.equal((await change(mixed, 'cancelado', 'pagado')).status, 200, 'cancellation retry is safe');
    const catalog = await (await request('/products')).json();
    assert.equal(catalog.length, 1); assert.equal(catalog[0].stock, 5, 'only catalog stock is returned');
    result = await stats(); assert.equal(Number(result.summary.productIncome), 2800.5); assert.equal(Number(result.summary.laborIncome), 0);
    const changedBody = { ...paidBody, items: [{ ...paidBody.items[0], precio: '1' }] };
    assert.equal((await request('/sales', changedBody)).status, 409);
    const otherLogin = await (await fetch(origin + '/api/tenant/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'lorenzo@example.test', password: '123456' }) })).json();
    const otherSales = await (await fetch(origin + '/api/tenant/lorenzo/sales', { headers: { Authorization: `Bearer ${otherLogin.token}` } })).json();
    assert.equal(otherSales.total, 0);
  } finally { child.kill(); }
});
