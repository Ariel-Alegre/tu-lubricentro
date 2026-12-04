const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { PGlite } = require('@electric-sql/pglite');

test('stock persistente: migración de productos existentes, enteros, aislamiento y ediciones compatibles', async () => {
  const db = new PGlite();
  const pg = require('pg');
  const descriptor = Object.getOwnPropertyDescriptor(pg, 'Pool');
  const previousHost = process.env.DB_HOST;
  process.env.DB_HOST = 'test-in-memory';
  const adapter = {
    async query(sql, values) {
      if (values) return db.query(sql, values);
      const results = await db.exec(sql);
      return results.at(-1);
    },
  };
  Object.defineProperty(pg, 'Pool', { configurable: true, value: class { constructor() { return adapter; } } });
  const modulePath = require.resolve('../src/lubricentros-store');
  delete require.cache[modulePath];
  let store = require(modulePath);
  const own = { id: randomUUID(), auth_version: 0 };
  const other = { id: randomUUID(), auth_version: 0 };
  const values = { nombre: 'Aceite', descripcion: '', precio: '100' };
  try {
    await store.listProducts(own.id);
    for (const [index, account] of [own, other].entries()) {
      await db.query(`INSERT INTO panel_lubricentros (id,nombre,slug,email,telefono,direccion,ciudad,provincia,responsable,password_hash) VALUES ($1,'Comercio',$2,$2,'','','','','','test')`, [account.id, `comercio-${index}`]);
    }
    const legacy = await store.createProduct(own, values);
    await db.exec('ALTER TABLE lubricentro_productos DROP COLUMN stock');
    delete require.cache[modulePath]; store = require(modulePath);
    assert.equal((await store.listProducts(own.id))[0].stock, 0, 'migrar conserva el producto y agrega cero');
    let product = await store.updateProduct(own, legacy.id, { ...values, stock: 15 });
    assert.equal(product.stock, 15);
    product = await store.updateProduct(own, legacy.id, { ...values, precio: '150' });
    assert.equal(product.stock, 15, 'editar sin enviar stock conserva unidades');
    assert.equal((await store.findOwnedProduct(own.id, product.id)).stock, 15);
    assert.equal(await store.updateProduct(other, product.id, { ...values, stock: 999 }), undefined);
    assert.deepEqual(await store.listProducts(other.id), []);
    product = await store.updateProduct(own, legacy.id, { ...values, stock: 0 });
    assert.equal(product.stock, 0);
    assert.equal((await store.createProduct(own, { ...values, stock: 7 })).stock, 7);
    await assert.rejects(store.updateProduct(own, legacy.id, { ...values, stock: -1 }));
    const publicProducts = await store.publicProducts('comercio-0');
    assert.equal(publicProducts.length, 2); assert.equal('stock' in publicProducts[0], false);
    product = await store.updateProduct(own, legacy.id, { ...values, barcode: '0007791234567' });
    assert.equal(product.barcode, '0007791234567');
    product = await store.updateProduct(own, legacy.id, values);
    assert.equal(product.barcode, '0007791234567', 'editar sin código conserva la etiqueta');
    await assert.rejects(store.createProduct(own, { ...values, barcode: '0007791234567' }), /duplicate|unique/i);
    assert.equal((await store.createProduct(other, { ...values, barcode: '0007791234567' })).barcode, '0007791234567', 'código independiente por comercio');
    await store.createProduct(own, values); await store.createProduct(own, values);
    assert.equal('barcode' in (await store.publicProducts('comercio-0'))[0], false);
    const details = { marca: 'MANN', modelo: 'W 712/95', compatibilidad: 'Ford · Fiesta · 1.6\nFord · Ka · 1.0' };
    const filter = await store.createProduct(own, { ...values, ...details });
    const pricing = { costo: '1000.00', porcentaje: '50.00', precio: '1500.00' };
    const priced = await store.createProduct(own, { ...values, ...pricing });
    assert.equal(priced.costo, pricing.costo);
    assert.equal(priced.porcentaje, pricing.porcentaje);
    const changed = await store.updateProduct(own, priced.id, { ...values, costo: '2000', porcentaje: '50', precio: '3000' });
    assert.equal(changed.costo, '2000.00'); assert.equal(changed.precio, '3000.00');
    const reloaded = await store.findOwnedProduct(own.id, priced.id);
    assert.equal(reloaded.porcentaje, '50.00');
    const publicPriced = (await store.publicProducts('comercio-0')).find((p) => p.id === priced.id);
    assert.equal(publicPriced.precio, '3000.00');
    assert.equal('costo' in publicPriced, false); assert.equal('porcentaje' in publicPriced, false);
    const loss = await store.updateProduct(own, priced.id, { ...values, costo: '1000', porcentaje: '-10', precio: '900' });
    assert.equal(loss.porcentaje, '-10.00'); assert.equal(loss.precio, '900.00');
    const manual = await store.updateProduct(own, priced.id, { ...values, costo: null, porcentaje: null });
    assert.equal(manual.costo, null); assert.equal(manual.porcentaje, null);
    for (const [key, value] of Object.entries(details)) assert.equal(filter[key], value);
    const preserved = await store.updateProduct(own, filter.id, values);
    for (const [key, value] of Object.entries(details)) assert.equal(preserved[key], value, 'omitir datos opcionales los conserva');
    const published = (await store.publicProducts('comercio-0')).find((p) => p.id === filter.id);
    for (const [key, value] of Object.entries(details)) assert.equal(published[key], value);
    assert.equal((await store.updateProduct(own, filter.id, { ...values, marca: '' })).marca, '', 'vaciar permite quitar la marca');
    await db.exec('ALTER TABLE lubricentro_productos DROP COLUMN marca, DROP COLUMN modelo, DROP COLUMN compatibilidad');
    delete require.cache[modulePath]; store = require(modulePath);
    const migrated = (await store.listProducts(own.id))[0];
    for (const key of Object.keys(details)) assert.equal(migrated[key], '', 'migración agrega campos opcionales sin perder productos');
    await db.exec('ALTER TABLE lubricentro_productos DROP COLUMN barcode');
    delete require.cache[modulePath]; store = require(modulePath);
    assert.equal((await store.listProducts(own.id))[0].barcode, '', 'migración compatible con productos existentes');
  } finally {
    Object.defineProperty(pg, 'Pool', descriptor);
    if (previousHost === undefined) delete process.env.DB_HOST; else process.env.DB_HOST = previousHost;
    delete require.cache[modulePath];
    await db.close();
  }
});
