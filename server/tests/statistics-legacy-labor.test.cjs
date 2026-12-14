const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const customers = require('../src/customers-store');
const { methods, normalizePeriod } = require('../src/statistics-store');

test('historical labor remains in statistics; new client records never duplicate Sales', async () => {
  const owner = { id: randomUUID(), estado: 'Activo', auth_version: 0, nombre: 'Uno', slug: 'uno' };
  const other = { ...owner, id: randomUUID(), slug: 'otro' };
  const { db } = await require('./fixtures/customers-db.cjs')([owner, other]);
  try {
    await db.exec(`CREATE TABLE lubricentro_productos (id UUID PRIMARY KEY,lubricentro_id UUID,nombre TEXT); ${require('../src/sales-store').schema}`);
    await db.exec("SET TIME ZONE 'Asia/Tokyo'");
    async function vehicle(account) {
      const customerId = randomUUID(), vehicleId = randomUUID();
      await db.query('INSERT INTO lubricentro_clientes (id,lubricentro_id,nombre) VALUES ($1,$2,$3)', [customerId, account.id, 'Cliente']);
      await db.query('INSERT INTO lubricentro_vehiculos (id,lubricentro_id,cliente_id,patente) VALUES ($1,$2,$3,$4)', [vehicleId, account.id, customerId, 'ABC123']);
      return vehicleId;
    }
    const vehicleId = await vehicle(owner), otherVehicle = await vehicle(other);
    async function visit(labor, method, legacy = false, account = owner, id = vehicleId, fecha = '2026-12-12') {
      const visitId = randomUUID();
      await db.query('INSERT INTO lubricentro_atenciones (id,lubricentro_id,vehiculo_id,solicitud_id,fecha,servicio,monto,mano_obra,metodo_pago,ingreso_historico,productos) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb)', [visitId, account.id, id, randomUUID(), fecha, 'Trabajo', '99999', labor, method, legacy, JSON.stringify(['Aceite informativo'])]);
      return visitId;
    }
    await visit('100.10', 'efectivo', true);
    const pending = await visit('50.20', null, true);
    await visit(null, 'efectivo', true); // Never guess labor from the full historical total.
    await visit('700', 'efectivo'); // Newly recorded, even though its service date is old.
    await visit('800', null);
    await visit('900', 'efectivo', true, other, otherVehicle);
    await visit('300', 'efectivo', true, owner, vehicleId, '2026-12-11');
    const items = [{ type: 'manual_product', manualId: randomUUID(), nombre: 'Filtro', precio: '20.30', cantidad: 2, subtotal: '40.60' }, { type: 'service', serviceId: randomUUID(), nombre: 'Mano de obra', precio: '700', cantidad: 1, subtotal: '700.00' }];
    await db.query('INSERT INTO lubricentro_ventas (id,lubricentro_id,solicitud_id,request_hash,fecha,total,metodo_pago,items) VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb)', [randomUUID(), owner.id, randomUUID(), 'fixture', '2026-12-13T02:59:59Z', '740.60', 'efectivo', JSON.stringify(items)]);
    const statistics = methods({ database: async () => db });
    const query = (from = '2026-12-12', to = from) => statistics.statistics(owner.id, normalizePeriod(from, to));
    let result = await query();
    assert.equal(Number(result.summary.income), 840.70);
    assert.equal(Number(result.summary.laborIncome), 800.10);
    assert.equal(Number(result.summary.productIncome), 40.60);
    assert.equal(Number(result.summary.pending), 50.20);
    assert.equal(Number(result.summary.pendingLabor), 50.20);
    assert.equal(result.summary.pendingCount, 1);
    assert.equal(result.summary.units, 2);
    assert.equal(Number(result.series[0].services), 800.10);
    assert.equal(Number(result.series[0].labor), 800.10);
    assert.equal(Number(result.payments[0].amount), 840.70);
    assert.equal(result.payments[0].operations, 2);
    assert.equal(Number((await query('2026-12-11')).summary.laborIncome), 300);
    assert.equal(Number((await query('2026-01-01', '2026-12-31')).series[11].labor), 1100.10);
    await db.query('UPDATE lubricentro_atenciones SET metodo_pago=$1 WHERE id=$2', ['transferencia', pending]);
    result = await query();
    assert.equal(Number(result.summary.income), 890.90);
    assert.equal(Number(result.summary.pending), 0);
    // Reinitialization must never turn a new client record into historical income.
    await db.exec(customers.schema);
    assert.equal(Number((await query()).summary.income), 890.90);
  } finally { await db.close(); }
});

test('migration preserves existing labor once and excludes new/backdated client records after restart', async () => {
  const owner = { id: randomUUID(), estado: 'Activo', auth_version: 0, nombre: 'Uno', slug: 'uno' };
  const { db, methods: customerMethods } = await require('./fixtures/customers-db.cjs')([owner]);
  try {
    await db.exec(`CREATE TABLE lubricentro_productos (id UUID PRIMARY KEY,lubricentro_id UUID,nombre TEXT); ${require('../src/sales-store').schema}`);
    // Reproduce a production schema from before the historical marker existed.
    await db.exec('ALTER TABLE lubricentro_atenciones DROP COLUMN ingreso_historico');
    const customerId = randomUUID(), vehicleId = randomUUID();
    await db.query('INSERT INTO lubricentro_clientes (id,lubricentro_id,nombre) VALUES ($1,$2,$3)', [customerId, owner.id, 'Cliente']);
    await db.query('INSERT INTO lubricentro_vehiculos (id,lubricentro_id,cliente_id,patente) VALUES ($1,$2,$3,$4)', [vehicleId, owner.id, customerId, 'ABC123']);
    for (const [labor, method] of [['100.10', 'efectivo'], ['50.20', null], [null, 'efectivo']]) {
      await db.query('INSERT INTO lubricentro_atenciones (id,lubricentro_id,vehiculo_id,solicitud_id,fecha,servicio,monto,mano_obra,metodo_pago) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)', [randomUUID(), owner.id, vehicleId, randomUUID(), '2026-12-12', 'Anterior', '99999', labor, method]);
    }
    await db.exec(customers.schema);
    assert.equal((await db.query('SELECT COUNT(*)::int AS count FROM lubricentro_atenciones WHERE ingreso_historico')).rows[0].count, 3);
    const stats = methods({ database: async () => db });
    const query = () => stats.statistics(owner.id, normalizePeriod('2026-12-12', '2026-12-12'));
    let result = await query();
    assert.equal(Number(result.summary.laborIncome), 100.10);
    assert.equal(Number(result.summary.pendingLabor), 50.20);
    // New data cannot opt itself into historical income through an API payload.
    // Explicit FALSE also protects new records if a database has an old default.
    await db.exec('ALTER TABLE lubricentro_atenciones ALTER COLUMN ingreso_historico SET DEFAULT TRUE');
    const visit = { solicitudId: randomUUID(), fecha: '2026-12-12', servicio: 'Nuevo con fecha anterior', productos: [], kilometraje: null, observaciones: '', monto: '900', manoObra: '700', metodoPago: 'efectivo', ingreso_historico: true };
    await customerMethods.addCustomerVisit(owner, vehicleId, visit);
    await db.exec(customers.schema);
    result = await query();
    assert.equal(Number(result.summary.income), 100.10);
    assert.equal(Number(result.summary.pending), 50.20);
    const saved = (await db.query('SELECT ingreso_historico FROM lubricentro_atenciones WHERE solicitud_id=$1', [visit.solicitudId])).rows[0];
    assert.equal(saved.ingreso_historico, false);
    await customerMethods.payCustomerVisit(owner, vehicleId, (await db.query('SELECT id FROM lubricentro_atenciones WHERE solicitud_id=$1', [visit.solicitudId])).rows[0].id, { monto: '900.00', metodoPago: 'efectivo' });
    assert.equal(Number((await query()).summary.income), 100.10, 'paying a new client record never generates statistical income');
    assert.equal(result.summary.units, 0);
    const snapshots = (await db.query('SELECT monto::text,mano_obra::text FROM lubricentro_atenciones WHERE servicio=$1 ORDER BY mano_obra', ['Anterior'])).rows;
    assert.equal(Number(snapshots[0].monto), 99999);
    assert.deepEqual(snapshots.map((row) => row.mano_obra === null ? null : Number(row.mano_obra)).sort((a, b) => (a ?? Infinity) - (b ?? Infinity)), [50.20, 100.10, null]);
  } finally { await db.close(); }
});
