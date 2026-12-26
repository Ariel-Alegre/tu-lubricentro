const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { connectOnlineAccess } = require('../src/online-access.cjs');
const { createHistorySync } = require('../src/sync.cjs');

test('la revocación por socket prevalece sobre una consulta anterior todavía en vuelo', async () => {
  let resolveStatus;
  const changes = [];
  const sync = createHistorySync({
    credentials: () => ({ token: 'fixture', accountId: 'fixture' }),
    cloud: () => new Promise((resolve) => { resolveStatus = resolve; }),
    saveStatus: (status) => changes.push(status),
  });
  const running = sync.sync();
  const socket = new EventEmitter();
  socket.connect = () => {};
  let disconnected = 0;
  socket.disconnect = () => disconnected++;
  const stop = connectOnlineAccess({ origin: 'https://example.test', token: 'fixture', sync, socketFactory: (url, options) => {
    assert.equal(url, 'https://example.test/desktop');
    assert.deepEqual(options.auth, { token: 'fixture' });
    return socket;
  } });
  socket.emit('desktop:access', { available: true, historyEnabled: false });
  assert.equal(sync.status().historyEnabled, false);
  assert.equal(changes.at(-1).planDisabled, true, 'notifica al renderer antes de esperar HTTP');
  resolveStatus({ historyEnabled: true });
  await running;
  assert.equal(sync.status().historyEnabled, false, 'la respuesta antigua no rehabilita el plan');
  assert.equal(sync.status().planDisabled, true);
  stop();
  assert.equal(socket.listenerCount('desktop:access'), 0);
  assert.equal(disconnected, 1);
  await sync.stop();
});

test('un acceso inválido bloquea WhatsApp y corta la reconexión de la credencial revocada', () => {
  const socket = new EventEmitter();
  socket.connect = () => {};
  let disconnected = false, access;
  socket.disconnect = () => { disconnected = true; };
  const stop = connectOnlineAccess({ origin: 'https://example.test', token: 'fixture', sync: { applyAccess: (value) => { access = value; } }, socketFactory: () => socket });
  socket.emit('connect_error', { data: { status: 503 } });
  assert.equal(disconnected, false, 'los cortes temporales permiten reconectar');
  socket.emit('connect_error', { data: { status: 403 } });
  assert.deepEqual(access, { available: false, historyEnabled: false });
  assert.equal(disconnected, true);
  stop();
});
