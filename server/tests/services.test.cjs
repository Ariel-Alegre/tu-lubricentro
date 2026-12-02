const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { once } = require('node:events');

test('servicios privados por comercio y catálogo público', async () => {
  process.env.ADMIN_JWT_SECRET = 'test-only-services-secret';
  const store = require('../src/lubricentros-store');
  const { signAccount } = require('../src/tenant-auth');
  const accounts = ['el-cano', 'lorenzo'].map((slug) => ({ id: randomUUID(), slug, nombre: slug, auth_version: 0, estado: 'Activo' }));
  const records = new Map();
  const methods = ['findAccountById', 'findBySlug', 'listServices', 'publicServices', 'publicProducts', 'createService', 'updateService', 'deleteService'];
  const originals = Object.fromEntries(methods.map((key) => [key, store[key]]));
  store.findAccountById = async (id) => accounts.find((item) => item.id === id);
  store.findBySlug = async (slug) => accounts.find((item) => item.slug === slug && item.estado === 'Activo');
  store.publicProducts = async () => [];
  store.listServices = async (id) => [...records.values()].filter((item) => item.owner === id).map(({ owner, ...data }) => data);
  store.publicServices = async (slug) => {
    const account = await store.findBySlug(slug);
    return account ? store.listServices(account.id) : [];
  };
  store.createService = async (account, data) => {
    const id = randomUUID(); records.set(id, { ...data, id, owner: account.id }); return { ...data, id };
  };
  store.updateService = async (account, id, data) => {
    if (records.get(id)?.owner !== account.id) return undefined;
    const updated = { ...records.get(id), ...data, id, owner: account.id };
    records.set(id, updated); const { owner, ...result } = updated; return result;
  };
  store.deleteService = async (account, id) => {
    if (records.get(id)?.owner !== account.id) return undefined;
    records.delete(id); return { id };
  };
  const app = require('../src/app');
  const server = app.listen(0, '127.0.0.1'); await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  const tokens = accounts.map((account) => signAccount(account));
  const req = (slug, method = 'GET', data, id = '', token = tokens[0]) => fetch(`${base}/api/tenant/${slug}/services${id ? '/' + id : ''}`, {
    method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: data ? JSON.stringify(data) : undefined,
  });
  try {
    let response = await req('el-cano', 'POST', { nombre: 'Cambio de aceite', descripcion: 'Aceite y filtros' });
    assert.equal(response.status, 201); const service = await response.json();
    assert.equal(service.emoji, '🔧');
    response = await req('el-cano'); assert.deepEqual(await response.json(), [service]);
    response = await req('lorenzo', 'GET', undefined, '', tokens[1]); assert.deepEqual(await response.json(), []);
    response = await req('lorenzo', 'POST', { nombre: 'Falso' }); assert.equal(response.status, 403);
    response = await req('lorenzo', 'PUT', { nombre: 'Falso' }, service.id, tokens[1]); assert.equal(response.status, 404);
    response = await req('lorenzo', 'DELETE', undefined, service.id, tokens[1]); assert.equal(response.status, 404);
    response = await req('el-cano', 'PUT', { nombre: 'Cambio de filtros', descripcion: '', emoji: '🛢️' }, service.id); assert.equal(response.status, 200); assert.equal((await response.json()).emoji, '🛢️');
    response = await fetch(`${base}/api/lubricentros/el-cano`); const profile = await response.json(); assert.equal(profile.services[0].nombre, 'Cambio de filtros');
    assert.equal(profile.services[0].emoji, '🛢️');
    for (const emoji of [null, '', 'texto', '🚀', 123, '<script>']) {
      response = await req('el-cano', 'POST', { nombre: 'Prueba', emoji }); assert.equal(response.status, 400);
    }
    response = await req('el-cano', 'PUT', { nombre: 'Cambio de filtros' }, service.id); assert.equal((await response.json()).emoji, '🛢️');
    response = await fetch(`${base}/api/lubricentros/lorenzo`); assert.deepEqual((await response.json()).services, []);
    response = await req('el-cano', 'POST', { nombre: '   ' }); assert.equal(response.status, 400);
    response = await req('el-cano', 'POST', { nombre: 'Servicio', descripcion: 'x'.repeat(1001) }); assert.equal(response.status, 400);
    response = await req('el-cano', 'DELETE', undefined, service.id); assert.equal(response.status, 200);
    response = await req('el-cano'); assert.deepEqual(await response.json(), []);
    accounts[0].estado = 'Inactivo';
    response = await req('el-cano', 'POST', { nombre: 'Servicio' }); assert.equal(response.status, 403);
    response = await fetch(`${base}/api/lubricentros/el-cano`); assert.equal(response.status, 404);
  } finally { server.close(); Object.assign(store, originals); }
});

test('emoji persistente: migración, catálogo público y conservación al editar sin emoji', async () => {
  const db = new (require('@electric-sql/pglite').PGlite)();
  const pg = require('pg'); const descriptor = Object.getOwnPropertyDescriptor(pg, 'Pool');
  const previousHost = process.env.DB_HOST; process.env.DB_HOST = 'test-in-memory';
  const adapter = { async query(sql, values) { return values ? db.query(sql, values) : (await db.exec(sql)).at(-1); } };
  Object.defineProperty(pg, 'Pool', { configurable: true, value: class { constructor() { return adapter; } } });
  const modulePath = require.resolve('../src/lubricentros-store'); delete require.cache[modulePath];
  let store = require(modulePath);
  try {
    const own = await store.create({ nombre: 'Prueba', email: 'emoji@example.test', slug: 'emoji', telefono: '1161234567', responsable: 'Prueba' }, 'test');
    const account = await store.findAccountById(own.id);
    const service = await store.createService(account, { nombre: 'Cambio de aceite', descripcion: '' });
    await db.exec('ALTER TABLE lubricentro_servicios DROP COLUMN emoji');
    delete require.cache[modulePath]; store = require(modulePath);
    assert.equal((await store.listServices(own.id))[0].emoji, '🔧');
    assert.equal((await store.updateService(account, service.id, { nombre: 'Lubricación', descripcion: '', emoji: '🛢️' })).emoji, '🛢️');
    assert.equal((await store.publicServices('emoji'))[0].emoji, '🛢️');
    assert.equal((await store.updateService(account, service.id, { nombre: 'Otro nombre', descripcion: '' })).emoji, '🛢️');
    assert.equal(await store.updateService({ ...account, id: randomUUID() }, service.id, { nombre: 'Ajeno', descripcion: '', emoji: '🚗' }), undefined);
    const created = await store.createService(account, { nombre: 'Batería', descripcion: '', emoji: '🔋' });
    assert.equal(created.emoji, '🔋');
  } finally {
    Object.defineProperty(pg, 'Pool', descriptor);
    if (previousHost === undefined) delete process.env.DB_HOST; else process.env.DB_HOST = previousHost;
    delete require.cache[modulePath]; await db.close();
  }
});
