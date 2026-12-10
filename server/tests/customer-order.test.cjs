const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');

test('clientes: última actividad, altas sin servicio y servicios nuevos primero', async () => {
  const account = { id: randomUUID(), estado: 'Activo', auth_version: 0, nombre: 'Prueba', slug: 'prueba' };
  const other = { ...account, id: randomUUID(), slug: 'otro' };
  const { db, methods } = await require('./fixtures/customers-db.cjs')([account, other]);
  const visit = (fecha) => ({ solicitudId: randomUUID(), fecha, servicio: 'Servicio', productos: [], kilometraje: null, observaciones: '', monto: '100', metodoPago: null });
  try {
    const vehicles = [];
    for (const [patente, nombre, fecha, created] of [
      ['AAA123', 'Ana', '2026-12-07', '2000-01-01T14:00:00Z'],
      ['BBB123', 'Beatriz', '2026-12-07', '2000-01-01T15:00:00Z'],
      ['CCC123', 'Zulema', '2026-12-08', '2000-01-01T09:00:00Z'],
    ]) {
      const vehicle = await methods.registerCustomerVehicle(account, { ...visit(fecha), patente, nombre, telefono: '', marca: '', modelo: '' });
      await db.query('UPDATE lubricentro_vehiculos SET registrado_en=$2 WHERE id=$1', [vehicle.id, '2000-01-01T00:00:00Z']);
      await db.query('UPDATE lubricentro_atenciones SET creada=$2 WHERE vehiculo_id=$1', [vehicle.id, created]);
      vehicles.push(vehicle);
    }
    const ordered = async () => (await methods.listCustomers(account.id)).vehiculos.map((v) => v.patente);
    assert.deepEqual(await ordered(), ['BBB123', 'AAA123', 'CCC123']);
    const registration = { solicitudId: randomUUID(), registrarServicio: false, patente: 'EEE123', nombre: 'Nuevo sin servicios', telefono: '', marca: '', modelo: '' };
    const clientOnly = await methods.registerCustomerVehicle(account, registration);
    assert.deepEqual(clientOnly.visitas, []);
    assert.deepEqual(await ordered(), ['EEE123', 'BBB123', 'AAA123', 'CCC123']);
    await db.query('UPDATE lubricentro_vehiculos SET registrado_en=$2 WHERE id=$1', [clientOnly.id, '2000-01-02T00:00:00Z']);
    const a = vehicles[0];
    await methods.addCustomerVisit(account, a.id, visit('2026-12-01'));
    assert.deepEqual(await ordered(), ['AAA123', 'EEE123', 'BBB123', 'CCC123'], 'a newly recorded service is new activity even with a backdated service date');
    const latest = visit('2026-12-09');
    const updated = await methods.addCustomerVisit(account, a.id, latest);
    assert.deepEqual(await ordered(), ['AAA123', 'EEE123', 'BBB123', 'CCC123']);
    await methods.registerCustomerVehicle(account, registration);
    await methods.addCustomerVisit(account, a.id, latest);
    assert.deepEqual(await ordered(), ['AAA123', 'EEE123', 'BBB123', 'CCC123'], 'retry does not change the order');
    const last = updated.visitas.find((v) => v.fecha === latest.fecha);
    await methods.updateCustomerVisit(account, a.id, last.id, { ...visit('2026-12-06'), servicio: 'Fecha corregida' });
    assert.deepEqual(await ordered(), ['AAA123', 'EEE123', 'BBB123', 'CCC123'], 'editing the service date does not move old clients above new activity');
    await methods.registerCustomerVehicle(other, { ...visit('2027-01-01'), patente: 'DDD123', nombre: '', telefono: '', marca: '', modelo: '' });
    await db.query('INSERT INTO lubricentro_vehiculos (id,lubricentro_id,cliente_id,patente) VALUES ($1,$2,$3,$4)', [randomUUID(), account.id, a.clienteId, 'GGG123']);
    await db.exec(require('../src/customers-store').schema);
    assert.deepEqual(await ordered(), ['GGG123', 'AAA123', 'EEE123', 'BBB123', 'CCC123'], 'new vehicle registrations go first, including those without services; other businesses stay isolated');
  } finally { await db.close(); }
});
