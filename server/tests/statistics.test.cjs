const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');

test('estadísticas: fechas inclusivas en Argentina, importes exactos, pendientes, gráficos e aislamiento', async () => {
  process.env.ADMIN_JWT_SECRET = 'test-only-statistics';
  const db = new (require('@electric-sql/pglite').PGlite)();
  const pg = require('pg'); const descriptor = Object.getOwnPropertyDescriptor(pg, 'Pool'); const previousHost = process.env.DB_HOST; process.env.DB_HOST = 'test-memory';
  const adapter = { async query(sql, values) { return values ? db.query(sql, values) : (await db.exec(sql)).at(-1); } };
  Object.defineProperty(pg, 'Pool', { configurable: true, value: class { constructor() { return adapter; } } });
  const modulePath = require.resolve('../src/lubricentros-store'); delete require.cache[modulePath]; const store = require(modulePath);
  const { normalizePeriod } = require('../src/statistics-store'); const { signAccount } = require('../src/tenant-auth');
  const server = require('node:http').createServer(require('../src/app'));
  try {
    const data = { nombre: 'Prueba', slug: 'el-cano', email: 'uno@example.test', responsable: 'Prueba', telefono: '1161234567' };
    const own = await store.create(data, 'test'); const other = await store.create({ ...data, slug: 'lorenzo', email: 'dos@example.test' }, 'test');
    await db.exec("SET TIME ZONE 'Asia/Tokyo'");
    const p = await store.createProduct(await store.findAccountById(own.id), { nombre: 'Aceite actual', precio: '0.10', descripcion: '', stock: 10 });
    const deleted = randomUUID();
    async function sale(owner, fecha, total, quantity, method = 'efectivo', product = p.id) {
      await db.query('INSERT INTO lubricentro_ventas (id,lubricentro_id,solicitud_id,request_hash,fecha,total,metodo_pago,items) VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb)', [randomUUID(), owner, randomUUID(), 'test', fecha, total, method, JSON.stringify([{ productId: product, nombre: product === deleted ? 'Filtro eliminado' : 'Aceite anterior', precio: total, cantidad: quantity, subtotal: total }])]);
    }
    await sale(own.id, '2026-11-20T02:59:59Z', '100', 1);
    await sale(own.id, '2026-11-20T03:00:00Z', '0.30', 3);
    await sale(own.id, '2026-11-21T01:00:00Z', '2.20', 2, 'transferencia');
    await sale(own.id, '2026-11-23T02:59:59Z', '10', 1, 'debito', deleted);
    await sale(own.id, '2026-11-23T03:00:00Z', '200', 1);
    await sale(other.id, '2026-11-20T10:00:00Z', '9999', 999);
    const customer = randomUUID(); const vehicle = randomUUID();
    await db.query('INSERT INTO lubricentro_clientes (id,lubricentro_id,nombre) VALUES ($1,$2,$3)', [customer, own.id, 'Cliente']);
    await db.query('INSERT INTO lubricentro_vehiculos (id,lubricentro_id,cliente_id,patente) VALUES ($1,$2,$3,$4)', [vehicle, own.id, customer, 'ABC123']);
    for (const [fecha, monto, method] of [['2026-11-20', '100.10', 'efectivo'], ['2026-11-22', '50', 'transferencia'], ['2026-11-21', '40.20', null], ['2026-11-22', null, null], ['2026-11-23', '1000', 'efectivo']]) await db.query('INSERT INTO lubricentro_atenciones (id,lubricentro_id,vehiculo_id,solicitud_id,fecha,servicio,monto,metodo_pago) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)', [randomUUID(), own.id, vehicle, randomUUID(), fecha, 'Servicio', monto, method]);
    const period = normalizePeriod('2026-11-20', '2026-11-22');
    const result = await store.statistics(own.id, period);
    assert.equal(result.summary.income, '162.60'); assert.equal(result.summary.sales, '12.50'); assert.equal(result.summary.services, '150.10');
    assert.equal(result.summary.salesCount, 3); assert.equal(result.summary.units, 6); assert.equal(result.summary.averageSale, '4.17');
    assert.equal(result.summary.servicesCount, 4); assert.equal(result.summary.paidServicesCount, 2); assert.equal(result.summary.pendingCount, 2); assert.equal(result.summary.unpricedCount, 1); assert.equal(result.summary.pending, '40.20');
    assert.equal(result.series.length, 3); assert.deepEqual(result.series.map((point) => point.date), ['2026-11-20','2026-11-21','2026-11-22']);
    assert.equal(result.series[0].sales, '2.50'); assert.equal(result.series[0].services, '100.10'); assert.equal(Number(result.series[1].sales), 0); assert.equal(result.series[2].sales, '10.00');
    assert.equal(result.payments.find((m) => m.method === 'efectivo').amount, '100.40');
    assert.equal(result.payments.find((m) => m.method === 'transferencia').amount, '52.20');
    assert.equal(result.topProducts[0].nombre, 'Aceite actual'); assert.equal(result.topProducts[0].units, 5); assert.equal(result.topProducts[0].amount, '2.50');
    assert.equal(result.topProducts[1].nombre, 'Filtro eliminado');
    const empty = await store.statistics(own.id, normalizePeriod('2028-02-01', '2028-02-29')); assert.equal(Number(empty.summary.income), 0); assert.equal(empty.series.length, 29); assert.deepEqual(empty.payments, []);
    const long = await store.statistics(own.id, normalizePeriod('2026-01-01', '2026-12-31')); assert.equal(long.grouping, 'month'); assert.equal(long.series.length, 12);
    await db.query('INSERT INTO lubricentro_ventas (id,lubricentro_id,solicitud_id,request_hash,fecha,total,metodo_pago,items) VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb)', [randomUUID(), own.id, randomUUID(), 'manual', '2028-03-01T12:00:00Z', '1500.50', 'efectivo', JSON.stringify([{ type: 'service', serviceId: randomUUID(), nombre: 'Mano de obra', precio: '1500.50', cantidad: 1, subtotal: '1500.50' }])]);
    const manualStats = await store.statistics(own.id, normalizePeriod('2028-03-01', '2028-03-01'));
    assert.equal(Number(manualStats.summary.sales), 0); assert.equal(manualStats.summary.income, '1500.50');
    assert.equal(manualStats.summary.services, '1500.50'); assert.equal(manualStats.summary.salesCount, 0);
    assert.equal(manualStats.summary.paidServicesCount, 1); assert.equal(manualStats.summary.servicesCount, 1);
    assert.equal(manualStats.series[0].services, '1500.50'); assert.equal(Number(manualStats.series[0].sales), 0);
    assert.equal(manualStats.summary.units, 0); assert.deepEqual(manualStats.topProducts, [], 'los servicios manuales no cuentan como unidades de productos');
    const mixedItems = [{ productId: p.id, nombre: 'Producto', precio: '19.99', precioManual: true, cantidad: 1, subtotal: '19.99' }, { type: 'service', serviceId: randomUUID(), nombre: 'Mano de obra', precio: '300.25', cantidad: 2, subtotal: '600.50' }];
    await db.query('INSERT INTO lubricentro_ventas (id,lubricentro_id,solicitud_id,request_hash,fecha,total,metodo_pago,items) VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb)', [randomUUID(), own.id, randomUUID(), 'mixed', '2028-03-02T02:59:59Z', '620.49', 'efectivo', JSON.stringify(mixedItems)]);
    for (const [monto, method] of [['100.10', 'efectivo'], ['50', null]]) await db.query('INSERT INTO lubricentro_atenciones (id,lubricentro_id,vehiculo_id,solicitud_id,fecha,servicio,monto,metodo_pago) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)', [randomUUID(), own.id, vehicle, randomUUID(), '2028-03-01', 'Cambio de aceite', monto, method]);
    await sale(other.id, '2028-03-01T12:00:00Z', '9999', 999);
    const combined = await store.statistics(own.id, normalizePeriod('2028-03-01', '2028-03-01'));
    assert.equal(combined.summary.income, '2221.09'); assert.equal(combined.summary.sales, '19.99'); assert.equal(combined.summary.services, '2201.10');
    assert.equal(combined.summary.salesCount, 1); assert.equal(combined.summary.averageSale, '19.99');
    assert.equal(combined.summary.paidServicesCount, 4); assert.equal(combined.summary.servicesCount, 5); assert.equal(combined.summary.pending, '50.00'); assert.equal(combined.summary.pendingCount, 1);
    assert.equal(combined.summary.units, 1); assert.equal(combined.topProducts[0].amount, '19.99');
    assert.equal(combined.series[0].sales, '19.99'); assert.equal(combined.series[0].services, '2201.10');
    assert.equal(combined.payments[0].amount, '2221.09'); assert.equal(combined.payments[0].operations, 3, 'la venta mixta cuenta como un cobro, sin duplicar operaciones');
    const monthly = await store.statistics(own.id, normalizePeriod('2028-01-01', '2028-12-31'));
    assert.equal(monthly.series[2].sales, '19.99'); assert.equal(monthly.series[2].services, '2201.10');
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve)); const base = `http://127.0.0.1:${server.address().port}`;
    const token = signAccount(await store.findAccountById(own.id));
    const req = (query, auth = token, slug = 'el-cano') => fetch(`${base}/api/tenant/${slug}/statistics?${query}`, { headers: auth ? { Authorization: `Bearer ${auth}` } : {} });
    assert.equal((await req('from=2026-11-20&to=2026-11-22', '')).status, 401);
    assert.equal((await req('from=2026-11-20&to=2026-11-22', token, 'lorenzo')).status, 403);
    for (const query of ['', 'from=2026-02-30&to=2026-03-01', 'from=2026-11-22&to=2026-11-20', 'from=2000-01-01&to=2026-11-20', 'from=x&to=x']) assert.equal((await req(query)).status, 400);
    const response = await req('from=2026-11-20&to=2026-11-22'); assert.equal(response.status, 200); assert.equal((await response.json()).summary.income, '162.60');
    await db.query("UPDATE panel_lubricentros SET estado='Inactivo' WHERE id=$1", [own.id]); assert.equal((await req('from=2026-11-20&to=2026-11-22')).status, 403);
  } finally {
    if (server.listening) await new Promise((resolve) => server.close(resolve)); Object.defineProperty(pg, 'Pool', descriptor); if (previousHost === undefined) delete process.env.DB_HOST; else process.env.DB_HOST = previousHost; delete require.cache[modulePath]; await db.close();
  }
});
