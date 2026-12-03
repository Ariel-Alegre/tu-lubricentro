const test = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { randomUUID } = require('node:crypto');

test('importación: validación, transacción, aislamiento, fotos y notificación en tiempo real', async () => {
  process.env.ADMIN_JWT_SECRET = 'test-only-product-import';
  const db = new (require('@electric-sql/pglite').PGlite)();
  const pg = require('pg'); const descriptor = Object.getOwnPropertyDescriptor(pg, 'Pool');
  const host = process.env.DB_HOST; process.env.DB_HOST = 'test-in-memory';
  const adapter = { async query(sql, values) { return values ? db.query(sql, values) : (await db.exec(sql)).at(-1); }, async connect() { return { query: adapter.query, release() {} }; } };
  Object.defineProperty(pg, 'Pool', { configurable: true, value: class { constructor() { return adapter; } } });
  const path = require.resolve('../src/lubricentros-store'); delete require.cache[path];
  const store = require(path);
  const { signAccount } = require('../src/tenant-auth');
  const server = require('node:http').createServer(require('../src/app'));
  const realtime = require('../src/realtime').attachRealtime(server); let socket;
  try {
    const data = { nombre: 'Prueba', email: 'uno@example.test', slug: 'uno', telefono: '1161234567', responsable: 'Responsable' };
    const own = await store.create(data, 'test'); const other = await store.create({ ...data, slug: 'dos', email: 'dos@example.test' }, 'test');
    const account = await store.findAccountById(own.id); const token = signAccount(account);
    const product = await store.createProduct(account, { nombre: 'Aceite', descripcion: '', precio: '10', stock: 5 });
    await db.query('UPDATE lubricentro_productos SET image_key=$1 WHERE id=$2', ['existing-photo.webp', product.id]);
    const foreign = await store.createProduct(await store.findAccountById(other.id), { nombre: 'Ajeno', descripcion: '', precio: '20', stock: 2 });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const base = `http://127.0.0.1:${server.address().port}`;
    const req = (products, auth = token) => fetch(base + '/api/tenant/uno/products/import', { method: 'POST', headers: { 'Content-Type': 'application/json', ...(auth ? { Authorization: `Bearer ${auth}` } : {}) }, body: JSON.stringify({ products }) });
    const fresh = { id: '', nombre: 'Filtro', descripcion: 'Nuevo', precio: '120.50', stock: 4, barcode: 'FILTRO-1' };
    assert.equal((await req([fresh], '')).status, 401);
    assert.equal((await req([fresh], signAccount(await store.findAccountById(other.id)))).status, 403);
    for (const rows of [[], Array(1001).fill(fresh), [{ ...fresh, stock: -1 }], [{ ...fresh, precio: '2.123' }], [{ ...fresh, nombre: '' }], [{ ...fresh, id: product.id }, { ...fresh, id: product.id }]]) assert.equal((await req(rows)).status, 400);
    const update = { ...fresh, id: product.id, nombre: 'Aceite actualizado', stock: 0, barcode: '0007791234567' };
    assert.equal((await req([update, fresh, { ...fresh, id: foreign.id }])).status, 400);
    assert.equal((await store.listProducts(own.id)).length, 1, 'rollback de altas parciales');
    assert.equal((await store.findOwnedProduct(own.id, product.id)).nombre, 'Aceite', 'rollback de ediciones parciales');
    assert.equal((await req([{ ...fresh, id: randomUUID() }])).status, 400);
    socket = require('socket.io-client').io(base + '/public', { auth: { slug: 'uno' }, transports: ['websocket'], autoConnect: false });
    const ready = once(socket, 'profile:ready', { signal: AbortSignal.timeout(5000) }); socket.connect(); await ready;
    const changed = once(socket, 'profile:changed', { signal: AbortSignal.timeout(5000) });
    const response = await req([update, fresh]); assert.equal(response.status, 200); assert.deepEqual(await response.json(), { created: 1, updated: 1 }); await changed;
    assert.equal((await store.listProducts(own.id)).length, 2);
    const edited = await store.findOwnedProduct(own.id, product.id); assert.equal(edited.stock, 0); assert.equal(edited.hasImage, true);
    assert.equal(edited.barcode, '0007791234567');
    assert.equal((await req([{ ...fresh, barcode: 'OTRO-CODIGO' }, { ...fresh, barcode: update.barcode }])).status, 409);
    assert.equal((await store.listProducts(own.id)).length, 2, 'un código repetido revierte toda la importación');
    const { barcode, ...oldFormat } = update;
    await store.importProducts(account, [oldFormat]);
    assert.equal((await store.findOwnedProduct(own.id, product.id)).barcode, barcode, 'Excel anterior sin columna código conserva la etiqueta');
    assert.equal((await store.findOwnedProduct(other.id, foreign.id)).nombre, 'Ajeno');
    await db.query('UPDATE panel_lubricentros SET auth_version=auth_version+1 WHERE id=$1', [own.id]);
    await assert.rejects(store.importProducts(account, [fresh]), /acceso cambió/);
  } finally {
    socket?.disconnect(); await new Promise((resolve) => realtime.close(resolve)); if (server.listening) await new Promise((resolve) => server.close(resolve));
    Object.defineProperty(pg, 'Pool', descriptor); if (host === undefined) delete process.env.DB_HOST; else process.env.DB_HOST = host;
    delete require.cache[path]; await db.close();
  }
});

test('Excel real: exportación e importación con decimales, stock cero, fórmulas y errores de fila', async () => {
  const { productWorkbook, readProductWorkbook } = await import('../../client/app/lib/product-excel.ts');
  const products = [{ id: randomUUID(), nombre: '=texto literal', descripcion: 'Aceite ñ', precio: '1234.50', stock: 0, barcode: '0007791234567' }];
  const exported = await productWorkbook(products);
  const parsed = await readProductWorkbook(exported);
  assert.deepEqual(parsed.errors, []); assert.equal(parsed.products[0].precio, '1234.5'); assert.equal(parsed.products[0].stock, 0); assert.equal(parsed.products[0].nombre, '=texto literal');
  assert.equal(parsed.products[0].barcode, '0007791234567', 'Excel conserva ceros iniciales del código');
  const { searchProducts } = await import('../../client/app/lib/products.ts');
  assert.equal(searchProducts(products, '0007791234567')[0].id, products[0].id);
  assert.deepEqual(searchProducts(products, 'no-existe'), []);
  const { Workbook } = require('../../client/node_modules/exceljs'); const book = new Workbook();
  await book.xlsx.load(exported); const sheet = book.getWorksheet('Productos');
  sheet.addRow(['', 'Nuevo', '', '15,25', 8]);
  let result = await readProductWorkbook(await book.xlsx.writeBuffer()); assert.equal(result.products[1].precio, '15.25');
  sheet.addRow(['', 'Inválido', '', { formula: '1+1', result: 2 }, 1]);
  result = await readProductWorkbook(await book.xlsx.writeBuffer()); assert.match(result.errors[0], /Fila 4.*fórmulas/);
  sheet.getCell('E2').value = -1; result = await readProductWorkbook(await book.xlsx.writeBuffer()); assert.match(result.errors[0], /Fila 2.*stock/);
  const empty = await productWorkbook([]); await assert.rejects(readProductWorkbook(empty), /no contiene productos/);
});
