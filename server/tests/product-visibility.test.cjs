const test = require('node:test');
const assert = require('node:assert/strict');
const { fork } = require('node:child_process');
const { once } = require('node:events');
const { io } = require('socket.io-client');

test('visibilidad: preferencias por comercio, API pública sin datos ocultos y notificación en tiempo real', async () => {
  const child = fork(require('node:path').join(__dirname, 'fixtures/sales-server.cjs'), [], { env: { ...process.env, TEST_PORT: '0' }, stdio: ['ignore', 'ignore', 'inherit', 'ipc'] });
  let socket;
  try {
    const [{ port }] = await once(child, 'message', { signal: AbortSignal.timeout(30000) });
    const base = `http://127.0.0.1:${port}`;
    const login = async (slug) => (await (await fetch(base + '/api/tenant/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: `${slug}@example.test`, password: '123456' }) })).json());
    const own = await login('el-cano'), other = await login('lorenzo');
    const req = (url, data, token = own.token) => fetch(base + url, { method: data ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: data ? JSON.stringify(data) : undefined });
    const endpoint = '/api/tenant/el-cano/product-visibility';
    assert.equal(own.showProductPrices, undefined); // Login only exposes token + slug.
    await req('/api/tenant/el-cano/products', { nombre: 'Aceite', precio: '1234.50', costo: '1000', pricingMode: 'sale', stock: 7 });
    let profile = await (await fetch(base + '/api/lubricentros/el-cano')).json();
    assert.equal(profile.showProductPrices, true); assert.equal(profile.showProductStock, false);
    assert.equal(profile.products[0].precio, '1234.50'); assert.equal('stock' in profile.products[0], false);
    for (const bad of [{}, { showProductPrices: 'false' }, { showProductStock: null }, { showProductPrices: false, showProductStock: 1 }]) assert.equal((await req(endpoint, bad)).status, 400);
    assert.equal((await req(endpoint, { showProductPrices: false }, '')).status, 401);
    assert.equal((await req(endpoint, { showProductPrices: false }, other.token)).status, 403);
    socket = io(base + '/public', { auth: { slug: 'el-cano' }, transports: ['websocket'], autoConnect: false });
    const ready = once(socket, 'profile:ready', { signal: AbortSignal.timeout(5000) }); socket.connect(); await ready;
    const changed = once(socket, 'profile:changed', { signal: AbortSignal.timeout(5000) });
    let response = await req(endpoint, { showProductPrices: false }); assert.equal(response.status, 200); await changed;
    const account = await response.json(); assert.equal(account.showProductPrices, false); assert.equal(account.showProductStock, false); assert.equal('password_hash' in account, false);
    profile = await (await fetch(base + '/api/lubricentros/el-cano')).json();
    assert.equal('precio' in profile.products[0], false); assert.equal('stock' in profile.products[0], false);
    assert.equal(profile.products[0].nombre, 'Aceite'); assert.equal('costo' in profile.products[0], false);
    response = await req(endpoint, { showProductStock: true }); assert.equal(response.status, 200);
    const stockOnly = await response.json(); assert.equal(stockOnly.showProductPrices, false); assert.equal(stockOnly.showProductStock, true);
    profile = await (await fetch(base + '/api/lubricentros/el-cano')).json();
    assert.equal('precio' in profile.products[0], false); assert.equal(profile.products[0].stock, 7);
    response = await req(endpoint, { showProductPrices: true }); assert.equal(response.status, 200);
    profile = await (await fetch(base + '/api/lubricentros/el-cano')).json();
    assert.equal(profile.products[0].precio, '1234.50'); assert.equal(profile.products[0].stock, 7);
    const privateProducts = await (await req('/api/tenant/el-cano/products')).json();
    assert.equal(privateProducts[0].precio, '1234.50'); assert.equal(privateProducts[0].stock, 7); assert.equal(privateProducts[0].costo, '1000.00');
    const session = await (await req('/api/tenant/el-cano/session')).json(); assert.equal(session.showProductStock, true);
    const another = await (await req('/api/tenant/lorenzo/session', undefined, other.token)).json(); assert.equal(another.showProductPrices, true); assert.equal(another.showProductStock, false);
  } finally { socket?.disconnect(); child.kill(); }
});
