const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { once } = require('node:events');
const { io } = require('socket.io-client');
const { startLocalApi } = require('../src/local-api.cjs');

test('panel local offline: clientes, ventas, stock, imágenes y sync público sin duplicar cobros', async () => {
  await require('../scripts/prepare-api.cjs')();
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'tulubricentro-desktop-api-'));
  let runtime, socket, credential;
  let connected = false, enabled = true;
  const uploads = [];
  const cloud = async (url, token, data) => {
    if (!connected) throw new Error('Offline');
    if (url === '/status') return { historyEnabled: enabled };
    if (!enabled) { const error = new Error('Deshabilitado'); error.status = 403; throw error; }
    uploads.push(data); return { ok: true };
  };
  try {
    runtime = await startLocalApi({ directory: root, apiRoot: path.resolve(__dirname, '../runtime/api'), rendererRoot: path.resolve(__dirname, '../renderer-dist'), secret: 'only-an-isolated-local-test-secret', cloud, credentials: () => credential });
    const { hashPassword } = require('../runtime/api/tenant-auth');
    const owner = await runtime.store.create({ nombre: 'Local de prueba', slug: 'local-prueba', email: 'local@example.test', telefono: '1161234567', responsable: 'Local' }, await hashPassword('123456'));
    credential = { accountId: owner.id, token: 'solo-prueba' };
    assert.equal((await fetch(runtime.origin + '/api/tenant/login')).status, 403);
    const req = (url, method = 'GET', body, token) => fetch(runtime.origin + url, { method, headers: { 'X-Desktop-Capability': runtime.capability, 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
    const login = await (await req('/api/tenant/login', 'POST', { email: 'local@example.test', password: '123456' })).json();
    assert.ok(login.token, 'inicia sesión sin tocar Internet');
    const prefix = '/api/tenant/local-prueba';
    const token = login.token;
    assert.equal((await req('/api/admin/lubricentros', 'GET', null, token)).status, 404);
    const products = await req(prefix + '/products', 'POST', { nombre: 'Aceite', precio: '100.50', stock: 10 }, token);
    assert.equal(products.status, 201); const product = await products.json();
    const visit = { solicitudId: randomUUID(), patente: 'AB123CD', nombre: 'Cliente Privado', telefono: '1161234567', marca: 'Ford', modelo: 'Fiesta', fecha: '2026-12-22', servicio: 'Cambio de aceite', productos: ['Aceite'], kilometraje: 80000, observaciones: 'Revisar nivel', monto: '90000', manoObra: '30000', metodoPago: 'efectivo', garantiaDias: 30, cambioAceite: true };
    let response = await req(prefix + '/customers', 'POST', visit, token);
    assert.equal(response.status, 201); const customer = await response.json();
    const sale = { solicitudId: randomUUID(), metodoPago: 'efectivo', items: [{ productId: product.id, cantidad: 2, precio: '100.50' }] };
    response = await req(prefix + '/sales', 'POST', sale, token);
    assert.equal(response.status, 201); assert.equal((await response.json()).sale.total, '201.00');
    const stock = await (await req(prefix + '/products', 'GET', null, token)).json();
    assert.equal(stock.find((row) => row.id === product.id).stock, 8, 'el historial no descuenta productos; solo la venta');
    const ticket = await (await req(prefix + '/socket', 'POST', {}, token)).json();
    socket = io(runtime.origin, { auth: { ticket: ticket.ticket }, transports: ['websocket'], extraHeaders: { 'X-Desktop-Capability': runtime.capability }, autoConnect: false, reconnection: false });
    const ready = once(socket, 'session:ready', { signal: AbortSignal.timeout(5000) }); socket.connect(); await ready;
    const state = await runtime.sync.sync(); assert.equal(state.online, false); assert.equal(uploads.length, 0);
    response = await req(`${prefix}/customers/vehicles/${customer.id}/share`, 'POST', {}, token);
    assert.equal(response.status, 409, 'sin Internet no ofrece un QR sin publicar');
    connected = true;
    assert.equal((await runtime.sync.sync()).pending, false);
    assert.equal(uploads.length, 1);
    assert.deepEqual(Object.keys(uploads[0]).sort(), ['vehicleId', 'token', 'patente', 'marca', 'modelo', 'visitas'].sort());
    assert.equal(uploads[0].visitas[0].monto, undefined); assert.equal(uploads[0].visitas[0].manoObra, undefined);
    assert.equal(uploads[0].nombre, undefined); assert.equal(uploads[0].telefono, undefined);
    await runtime.sync.sync(); assert.equal(uploads.length, 1, 'no reenvía vehículos sin cambios');
    connected = false; await runtime.sync.sync(); connected = true;
    assert.equal((await runtime.sync.sync()).pending, false, 'recupera el estado después de una caída sin cambios pendientes');
    response = await req(`${prefix}/customers/vehicles/${customer.id}/share`, 'POST', {}, token); assert.equal(response.status, 200);
    const file = new FormData();
    const image = await require('sharp')({ create: { width: 4, height: 4, channels: 3, background: '#155fa0' } }).png().toBuffer();
    file.append('image', new Blob([image], { type: 'image/png' }), 'foto.png');
    response = await fetch(`${runtime.origin}${prefix}/products/${product.id}/image`, { method: 'POST', headers: { 'X-Desktop-Capability': runtime.capability, Authorization: `Bearer ${token}` }, body: file });
    assert.equal(response.status, 200, 'sube la imagen a la PC sin bucket ni Internet');
    enabled = false; await runtime.sync.sync();
    assert.equal(runtime.sync.status().historyEnabled, false);
    response = await req(prefix + '/sales', 'POST', { ...sale, solicitudId: randomUUID() }, token);
    assert.equal(response.status, 201, 'desactivar QR no interrumpe ventas locales');
    socket.disconnect(); socket = null;
    await runtime.close(); runtime = null;
    runtime = await startLocalApi({ directory: root, apiRoot: path.resolve(__dirname, '../runtime/api'), rendererRoot: path.resolve(__dirname, '../renderer-dist'), secret: 'only-an-isolated-local-test-secret', cloud, credentials: () => credential });
    response = await req(prefix + '/products', 'GET', null, token);
    assert.equal(response.status, 200);
    assert.equal((await response.json()).find((row) => row.id === product.id).stock, 6, 'conserva ventas y stock después de cerrar y abrir');
    response = await fetch(`${runtime.origin}${prefix}/products/import`, {
      method: 'POST', headers: { 'Content-Type': 'application/x-ndjson', 'X-Desktop-Capability': runtime.capability, Authorization: `Bearer ${token}` },
      body: JSON.stringify({ id: '', nombre: 'Importación por flujo local', descripcion: '', precio: '5', stock: 0 }) + '\n',
    });
    assert.equal(response.status, 200); assert.deepEqual(await response.json(), { created: 1, updated: 0 }, 'la app de escritorio también admite la importación por flujo sin Railway');
  } finally {
    socket?.disconnect(); if (runtime) await runtime.close();
    if (path.dirname(root) === os.tmpdir() && path.basename(root).startsWith('tulubricentro-desktop-api-')) await fs.rm(root, { recursive: true, force: true });
  }
});
