const test = require('node:test');
const assert = require('node:assert/strict');
const { fork } = require('node:child_process');
const { once } = require('node:events');
const { randomUUID } = require('node:crypto');
const { io } = require('socket.io-client');

test('socket escritorio: habilitación, desactivación, aislamiento por comercio y credenciales revocadas', async () => {
  const child = fork(require.resolve('./fixtures/sales-server.cjs'), { env: { ...process.env, TEST_PORT: '0' }, stdio: ['ignore', 'ignore', 'inherit', 'ipc'] });
  const sockets = [];
  try {
    const [ready] = await once(child, 'message', { signal: AbortSignal.timeout(30000) });
    const base = `http://127.0.0.1:${ready.port}`;
    const req = async (url, method = 'GET', body, token) => {
      const response = await fetch(base + url, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
      assert.ok(response.ok, `${method} ${url}: ${response.status}`); return response.json();
    };
    const root = await req('/api/admin/login', 'POST', { email: 'root@example.test', password: 'root-test-password' });
    const businesses = await req('/api/admin/lubricentros', 'GET', null, root.token);
    async function connect(token, event) {
      const socket = io(base + '/desktop', { auth: { token }, transports: ['websocket'], autoConnect: false, reconnection: false });
      sockets.push(socket);
      const result = new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(`No llegó ${event}`)), 5000);
        socket.once(event, (value) => { clearTimeout(timer); resolve(value); });
      });
      socket.connect();
      return { socket, data: await result };
    }
    const connections = [];
    for (const business of businesses) {
      await req(`/api/admin/lubricentros/${business.id}/desktop`, 'PATCH', { desktopEnabled: true, desktopHistoryEnabled: false }, root.token);
      const device = { email: `${business.slug}@example.test`, password: '123456', deviceId: randomUUID() };
      const activated = await req('/api/desktop/activate', 'POST', device);
      const connection = await connect(activated.token, 'desktop:access');
      assert.deepEqual(connection.data, { available: true, historyEnabled: false }, 'el plan básico también recibe cambios por socket');
      connections.push({ ...connection, business, device, token: activated.token });
    }
    const [first, second] = connections;
    const otherEvents = [];
    second.socket.on('desktop:access', (value) => otherEvents.push(value));
    const patch = (enabled) => req(`/api/admin/lubricentros/${first.business.id}/desktop`, 'PATCH', { desktopEnabled: true, desktopHistoryEnabled: enabled }, root.token);
    for (const enabled of [true, false, true]) {
      const event = once(first.socket, 'desktop:access', { signal: AbortSignal.timeout(5000) });
      await patch(enabled);
      assert.deepEqual((await event)[0], { available: true, historyEnabled: enabled });
    }
    assert.equal(otherEvents.length, 0, 'el segundo comercio no recibe los cambios del primero');
    const invalid = await connect('invalid-token', 'connect_error');
    assert.equal(invalid.data.data.status, 401);
    const revoked = once(first.socket, 'desktop:access', { signal: AbortSignal.timeout(5000) });
    await req('/api/desktop/activate', 'POST', first.device);
    assert.deepEqual((await revoked)[0], { available: false, historyEnabled: false });
    const old = await connect(first.token, 'connect_error');
    assert.equal(old.data.data.status, 403, 'rotar la credencial no mantiene sockets viejos activos');
    const inactive = once(second.socket, 'desktop:access', { signal: AbortSignal.timeout(5000) });
    await req(`/api/admin/lubricentros/${second.business.id}/estado`, 'PATCH', { estado: 'Inactivo' }, root.token);
    assert.deepEqual((await inactive)[0], { available: false, historyEnabled: false });
  } finally {
    for (const socket of sockets) socket.disconnect();
    const exited = once(child, 'exit'); child.kill(); await exited;
  }
});
