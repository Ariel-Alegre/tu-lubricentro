const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { methods, normalizePeriod } = require('../src/statistics-store');

test('unidades vendidas: suma cantidades de Ventas por fecha argentina; excluye historial, servicios, pendientes y cancelados', async () => {
  const owner = { id: randomUUID(), estado: 'Activo', auth_version: 0, nombre: 'Prueba', slug: 'prueba' };
  const other = { ...owner, id: randomUUID(), slug: 'otro' };
  const { db } = await require('./fixtures/customers-db.cjs')([owner, other]);
  try {
    await db.exec(`CREATE TABLE lubricentro_productos (id UUID PRIMARY KEY,lubricentro_id UUID,nombre TEXT); ${require('../src/sales-store').schema}`);
    await db.exec("SET TIME ZONE 'Asia/Tokyo'");
    const productId = randomUUID();
    await db.query('INSERT INTO lubricentro_productos VALUES ($1,$2,$3)', [productId, owner.id, 'Aceite']);
    const product = (cantidad, id = productId, precio = '10.10') => ({ productId: id, nombre: 'Aceite', precio, cantidad, subtotal: (cantidad * Number(precio)).toFixed(2) });
    async function sale(fecha, items, estado = 'pagado', account = owner) {
      const total = items.reduce((sum, item) => sum + Math.round(Number(item.subtotal) * 100), 0);
      await db.query('INSERT INTO lubricentro_ventas (id,lubricentro_id,solicitud_id,request_hash,fecha,total,metodo_pago,items,estado) VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9)', [randomUUID(), account.id, randomUUID(), 'fixture', fecha, (total / 100).toFixed(2), 'efectivo', JSON.stringify(items), estado]);
    }
    await sale('2026-12-12T02:59:59Z', [product(7)]); // Previous day in Argentina.
    await sale('2026-12-12T03:00:00Z', [product(5)]);
    await sale('2026-12-12T15:00:00Z', [product(2)]);
    await sale('2026-12-13T02:59:59.999Z', [{ type: 'manual_product', manualId: randomUUID(), nombre: 'Filtro rápido', cantidad: 3, precio: '2.50', subtotal: '7.50' }]);
    await sale('2026-12-13T03:00:00Z', [product(9)]); // Next day.
    await sale('2026-12-12T12:00:00Z', [product(4)], 'pendiente');
    await sale('2026-12-12T12:00:00Z', [product(1000)], 'cancelado');
    await sale('2026-12-12T12:00:00Z', [product(999)], 'pagado', other);
    await sale('2026-12-12T12:00:00Z', [{ type: 'service', serviceId: randomUUID(), nombre: 'Trabajo manual', cantidad: 99, precio: '1', subtotal: '99.00' }]);
    const stats = methods({ database: async () => db });
    const query = (from, to = from) => stats.statistics(owner.id, normalizePeriod(from, to));
    let today = await query('2026-12-12');
    assert.equal(Number(today.summary.units), 10, '5 + 2 units of the same product plus 3 quick-sale units');
    assert.equal(Number(today.summary.salesCount), 3, 'operations and quantities are different metrics');
    assert.equal(Number(today.summary.sales), 78.20);
    assert.equal(Number(today.summary.averageSale), 26.07);
    assert.equal(Number(today.summary.laborIncome), 99);
    assert.equal(Number(today.summary.pending), 40.40);
    assert.equal(Number((await query('2026-12-11')).summary.units), 7);
    assert.equal(Number((await query('2026-12-13')).summary.units), 9);
    assert.equal(Number((await query('2026-12-11', '2026-12-13')).summary.units), 26);
    assert.equal(Number((await query('2026-12-14')).summary.units), 0);
    const customer = randomUUID(), vehicle = randomUUID();
    await db.query('INSERT INTO lubricentro_clientes (id,lubricentro_id,nombre) VALUES ($1,$2,$3)', [customer, owner.id, 'Cliente']);
    await db.query('INSERT INTO lubricentro_vehiculos (id,lubricentro_id,cliente_id,patente) VALUES ($1,$2,$3,$4)', [vehicle, owner.id, customer, 'ABC123']);
    await db.query('INSERT INTO lubricentro_atenciones (id,lubricentro_id,vehiculo_id,solicitud_id,fecha,servicio,productos,monto,mano_obra,metodo_pago) VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9,$10)', [randomUUID(), owner.id, vehicle, randomUUID(), '2026-12-12', 'Cambio de aceite', JSON.stringify(Array.from({ length: 12 }, (_, i) => `Producto informativo ${i}`)), '99999', '200', 'efectivo']);
    today = await query('2026-12-12');
    assert.equal(Number(today.summary.units), 10, 'customer-history products never add sold units');
    assert.equal(Number(today.summary.sales), 78.20, 'customer-history products never add product revenue');
    assert.equal(Number(today.summary.laborIncome), 99);
    assert.equal(Number(today.summary.income), 177.20, 'only Sales count; client labor is informational');
    for (let i = 0; i < 13; i++) await sale('2026-12-12T15:00:00Z', [product(1, randomUUID(), '1')]);
    today = await query('2026-12-12');
    assert.equal(today.topProducts.length, 10);
    assert.equal(Number(today.summary.units), 23, 'total includes all products, beyond the Top 10');
    assert.equal(Number(today.summary.sales), 91.20);
    assert.equal(Number(today.summary.averageSale), 5.70);
  } finally { await db.close(); }
});
