const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { PGlite } = require('@electric-sql/pglite');

test('edición web/escritorio: selección actual, reparación de marcas antiguas y reinicio', async () => {
  const db = new PGlite();
  const adapter = {
    async query(sql, values) {
      const result = values ? await db.query(sql, values) : (await db.exec(sql)).at(-1);
      return { ...result, rows: result.rows || [], rowCount: result.affectedRows || result.rows?.length || 0 };
    },
    async connect() { return { query: adapter.query, release() {} }; },
    async end() {}, // Conservar el motor al reinicializar el store en esta prueba.
  };
  const store = require('../src/lubricentros-store');
  try {
    store.useDatabase(adapter);
    await store.initialize();
    const business = await store.create({ nombre: 'Prueba de edición', slug: 'prueba-edicion', email: 'edicion@example.test', telefono: '1161234567', responsable: 'Prueba' }, 'test-only-unused-password-hash');
    assert.equal((await store.publicDirectory()).total, 1);
    await store.setDesktopAccess(business.id, true, true);
    await db.query('INSERT INTO desktop_devices(id,lubricentro_id) VALUES($1,$2)', [randomUUID(), business.id]);
    assert.equal((await store.publicDirectory()).total, 0);
    assert.equal(await store.findBySlug(business.slug), undefined);
    const web = await store.setDesktopAccess(business.id, false, false);
    assert.equal(web.desktopEdition, false);
    assert.equal(web.desktopEnabled, false);
    assert.equal(web.desktopHistoryEnabled, false);
    assert.equal((await store.publicDirectory()).total, 1);
    assert.equal((await store.findBySlug(business.slug)).nombre, business.nombre);
    assert.equal((await db.query('SELECT revoked FROM desktop_devices WHERE lubricentro_id=$1', [business.id])).rows[0].revoked, true);

    // Simular exactamente el estado antiguo reportado: web elegida, marca pegada y dispositivo previo.
    await db.query('UPDATE panel_lubricentros SET desktop_edition=TRUE WHERE id=$1', [business.id]);
    await store.close(); store.useDatabase(adapter); await store.initialize();
    assert.equal((await store.findAccountById(business.id)).desktopEdition, false);
    assert.equal((await store.publicDirectory()).total, 1, 'la migración repara casos ya afectados sin volver a tocar el switch');
    await store.close(); store.useDatabase(adapter); await store.initialize();
    assert.equal((await store.publicDirectory()).total, 1, 'los dispositivos anteriores no vuelven a ocultarlo al reiniciar');

    await store.updateStatus(business.id, 'Inactivo');
    assert.equal((await store.publicDirectory()).total, 0, 'un comercio inactivo sigue oculto');
  } finally { await store.close(); await db.close(); }
});
