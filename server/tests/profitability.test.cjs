const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { PGlite } = require('@electric-sql/pglite');

test('rentabilidad: costos históricos, precios personalizados, filtros, cobros, faltantes y aislamiento', async () => {
  const db = new PGlite();
  let turn = Promise.resolve();
  const adapter = {
    async query(sql, values) { return values ? db.query(sql, values) : (await db.exec(sql)).at(-1); },
    async connect() { const previous = turn; let unlock; turn = new Promise((resolve) => { unlock = resolve; }); await previous; return { query: adapter.query, release: unlock }; },
    async end() {},
  };
  const store = require('../src/lubricentros-store');
  const { normalizeSale, normalizeSaleState } = require('../src/sales-store');
  const { normalizePeriod } = require('../src/statistics-store');
  store.useDatabase(adapter);
  try {
    await store.initialize();
    const data = { nombre: 'Prueba', slug: 'el-cano', email: 'costos@example.test', responsable: 'Prueba', telefono: '1161234567' };
    const own = await store.create(data, 'test');
    const other = await store.create({ ...data, slug: 'lorenzo', email: 'otro@example.test' }, 'test');
    const account = await store.findAccountById(own.id);
    const product = await store.createProduct(account, { nombre: 'Aceite', descripcion: '', precio: '10', costo: '7', stock: 100 });
    const unknown = await store.createProduct(account, { nombre: 'Sin costo', descripcion: '', precio: '5', stock: 100 });
    const free = await store.createProduct(account, { nombre: 'Costo cero', descripcion: '', precio: '2', costo: '0', stock: 100 });
    const body = (items, estado = 'pagado') => ({ solicitudId: randomUUID(), metodoPago: 'efectivo', estado, items });
    const manual = (precio, cantidad, costoUnitario) => ({ type: 'manual_product', manualId: randomUUID(), nombre: 'Pieza suelta', precio, cantidad, ...(costoUnitario === undefined ? {} : { costoUnitario }) });
    async function sell(request, day = '2026-12-29', owner = account) {
      const result = await store.createSale(owner, normalizeSale(request));
      await db.query('UPDATE lubricentro_ventas SET fecha=$1 WHERE id=$2', [`${day}T15:00:00Z`, result.sale.id]);
      return result.sale;
    }
    const original = body([{ productId: product.id, precio: '10', cantidad: 2, costoUnitario: '0.01' }]);
    const first = await sell(original);
    assert.equal(first.items[0].costoUnitario, '7.00', 'el catálogo determina el costo; el cliente no lo puede falsificar');
    const quickBody = body([manual('4', 2, '2.25')]);
    const quick = await sell(quickBody);
    assert.equal(quick.items[0].costoUnitario, '2.25');
    await sell(body([{ productId: free.id, precio: '2', cantidad: 1 }]));
    const custom = await sell(body([{ productId: product.id, precio: '9', cantidad: 1, precioManual: true }]));
    assert.equal(custom.items[0].precio, '9.00'); assert.equal(custom.items[0].costoUnitario, '7.00');
    await sell(body([{ productId: unknown.id, precio: '5', cantidad: 3 }]));
    const noCost = await sell(body([manual('6', 1)]));
    assert.equal(noCost.items[0].costoUnitario, undefined, 'omitir el costo no significa costo cero');
    await sell(body([{ type: 'service', serviceId: randomUUID(), nombre: 'Mano de obra', precio: '50', cantidad: 1, costoUnitario: '1' }]));
    const pending = await sell(body([manual('40', 1, '30')], 'pendiente'));
    const cancelled = await sell(body([{ productId: product.id, precio: '10', cantidad: 1 }]));
    await store.updateSaleState(account, cancelled.id, normalizeSaleState({ estado: 'cancelado', estadoAnterior: 'pagado' }));
    await db.query(`INSERT INTO lubricentro_ventas(id,lubricentro_id,solicitud_id,request_hash,fecha,total,metodo_pago,items)
      VALUES($1,$2,$3,'historica','2026-12-29T15:00:00Z',20,'efectivo',$4::jsonb)`, [randomUUID(), own.id, randomUUID(), JSON.stringify([{ productId: product.id, nombre: 'Venta antigua', precio: '10', cantidad: 2, subtotal: '20' }])]);
    await sell(body([manual('1000', 1, '1')]), '2026-12-29', await store.findAccountById(other.id));
    const losing = await sell(body([{ productId: product.id, precio: '5', cantidad: 1, precioManual: true }]), '2026-12-28');
    // 02:59:59 UTC todavía corresponde al día anterior en Argentina.
    await db.query('UPDATE lubricentro_ventas SET fecha=$1 WHERE id=$2', ['2026-12-29T02:59:59Z', losing.id]);
    const stats = (from = '2026-12-29', to = from) => store.statistics(own.id, normalizePeriod(from, to));
    const result = await stats();
    assert.equal(Number(result.summary.productIncome), 80); assert.equal(Number(result.summary.laborIncome), 50); assert.equal(Number(result.summary.income), 130);
    const expected = { costedRevenue: '39.00', merchandiseCost: '25.50', grossProfit: '13.50', grossMargin: '34.62', costedUnits: 6, missingCostRevenue: '41.00', missingCostUnits: 6 };
    assert.deepEqual(result.profitability, expected);
    await db.query('UPDATE lubricentro_productos SET costo=700 WHERE id=$1', [product.id]);
    assert.deepEqual((await stats()).profitability, expected, 'cambiar el costo actual nunca recalcula ventas anteriores');
    const retry = await store.createSale(account, normalizeSale(original));
    assert.equal(retry.created, false); assert.equal(retry.sale.items[0].costoUnitario, '7.00');
    assert.deepEqual((await stats()).profitability, expected, 'reintentar una venta no duplica ingresos ni costos');
    await assert.rejects(store.createSale(account, normalizeSale({ ...quickBody, items: [{ ...quickBody.items[0], costoUnitario: '3' }] })), (error) => error.status === 409);
    await db.query('DELETE FROM lubricentro_productos WHERE id=$1', [product.id]);
    assert.deepEqual((await stats()).profitability, expected, 'eliminar el producto no elimina el costo histórico');
    const loss = (await stats('2026-12-28')).profitability;
    assert.equal(Number(loss.grossProfit), -2); assert.equal(Number(loss.grossMargin), -40);
    await store.updateSaleState(account, pending.id, normalizeSaleState({ estado: 'pagado', estadoAnterior: 'pendiente' }));
    const paid = (await stats()).profitability;
    assert.equal(Number(paid.costedRevenue), 79); assert.equal(Number(paid.merchandiseCost), 55.5); assert.equal(Number(paid.grossProfit), 23.5);
    await store.updateSaleState(account, pending.id, normalizeSaleState({ estado: 'cancelado', estadoAnterior: 'pagado' }));
    assert.deepEqual((await stats()).profitability, expected);
    await sell(body([manual('0.30', 3, '0.10')]), '2026-12-30');
    const decimals = (await stats('2026-12-30')).profitability;
    assert.equal(Number(decimals.merchandiseCost), .3); assert.equal(Number(decimals.grossProfit), .6); assert.equal(decimals.grossMargin, '66.67');
    await sell(body([manual('3', 1)]), '2026-12-27');
    const missing = (await stats('2026-12-27')).profitability;
    assert.equal(missing.merchandiseCost, null); assert.equal(missing.grossProfit, null); assert.equal(missing.grossMargin, null); assert.equal(missing.missingCostUnits, 1);
    const empty = (await stats('2027-01-01')).profitability;
    assert.equal(Number(empty.merchandiseCost), 0); assert.equal(Number(empty.grossProfit), 0); assert.equal(empty.missingCostUnits, 0);
    const monthly = await stats('2026-01-01', '2026-12-31');
    assert.equal(Number(monthly.profitability.grossProfit), 12.1);
    for (const cost of ['-1', '1.234', true, 5, 'NaN', '1e2']) assert.throws(() => normalizeSale(body([manual('10', 1, cost)])), (error) => error.status === 400);
  } finally { await store.close(); await db.close(); }
});
