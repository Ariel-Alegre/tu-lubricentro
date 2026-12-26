const path = require('node:path');
const http = require('node:http');
const express = require('express');
const { randomBytes } = require('node:crypto');
const { openDatabase } = require('./database.cjs');
const { localBucket } = require('./local-bucket.cjs');
const { createHistorySync } = require('./sync.cjs');

async function startLocalApi({ directory, apiRoot, rendererRoot, secret, cloud, credentials, saveStatus, port = 0, capability = randomBytes(32).toString('hex') }) {
  const db = await openDatabase(path.join(directory, 'database'));
  const store = require(path.join(apiRoot, 'lubricentros-store'));
  store.useDatabase(db);
  process.env.ADMIN_JWT_SECRET = secret; // Único para esta instalación. No se empaqueta el .env web.
  const bucket = require(path.join(apiRoot, 'bucket'));
  Object.assign(bucket, localBucket(path.join(directory, 'images')));
  await store.initialize();
  await db.query('CREATE TABLE IF NOT EXISTS desktop_sync_state(vehicle_id UUID PRIMARY KEY, fingerprint TEXT NOT NULL)');
  const sync = createHistorySync({ db, store, cloud, credentials, saveStatus });
  const api = express();
  api.disable('x-powered-by');
  // La API no escucha en la red y solo la sesión de Electron conoce esta capacidad.
  api.use((req, res, next) => {
    if (req.headers['x-desktop-capability'] !== capability) return res.status(403).json({ message: 'Acceso local privado' });
    if (req.headers.origin && req.headers.origin !== `http://${req.headers.host}`) return res.status(403).end();
    res.set('X-Content-Type-Options', 'nosniff');
    res.set('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' ws://127.0.0.1:*; frame-src 'self' blob:; object-src 'none'; base-uri 'self'");
    next();
  });
  api.use(express.json({ limit: '8mb' }));
  // Los cambios locales disparan una sincronización acotada, con reintento al reconectar.
  let debounce;
  api.use('/api/tenant', (req, res, next) => {
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method) && req.path.includes('/customers') && !req.path.endsWith('/share')) {
      res.on('finish', () => { if (res.statusCode < 300) { sync.markDirty(); clearTimeout(debounce); debounce = setTimeout(() => void sync.sync(), 1500); } });
    }
    next();
  });
  api.post('/api/tenant/:slug/customers/vehicles/:id/share', async (req, res, next) => {
    try {
      const { requireTenant } = require(path.join(apiRoot, 'tenant-auth'));
      requireTenant(req, res, async () => {
        try {
          await store.shareCustomerHistory(req.tenant, req.params.id);
          const state = await sync.sync();
          if (!state.online || !state.historyEnabled || state.pending) return res.status(409).json({ message: state.message });
          next();
        } catch (cause) { next(cause); }
      });
    } catch (cause) { next(cause); }
  });
  api.use('/api/tenant', require(path.join(apiRoot, 'routes/tenant')));
  api.use('/api/lubricentros', require(path.join(apiRoot, 'routes/public-lubricentros')));
  api.use('/api/history', require(path.join(apiRoot, 'routes/shared-history')));
  api.use('/api', (req, res) => res.status(404).json({ message: 'Ruta no disponible en la aplicación de escritorio' }));
  api.use(express.static(rendererRoot, { index: false }));
  api.get('*', (req, res) => res.sendFile(path.join(rendererRoot, 'index.html')));
  api.use((cause, req, res, next) => { // eslint-disable-line no-unused-vars
    console.error('Error local:', cause.code || cause.name);
    res.status(cause.status || 500).json({ message: cause.status ? cause.message : 'No se pudo completar la operación local' });
  });
  const server = http.createServer(api);
  const io = require(path.join(apiRoot, 'realtime')).attachRealtime(server);
  io.engine.opts.allowRequest = (req, done) => done(null, req.headers['x-desktop-capability'] === capability);
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(port, '127.0.0.1', resolve); });
  const origin = `http://127.0.0.1:${server.address().port}`;
  const timer = setInterval(() => void sync.sync(), 60000);
  timer.unref();
  return {
    origin, capability, db, store, sync,
    async account() { return (await db.query('SELECT id FROM panel_lubricentros LIMIT 1')).rows[0]; },
    async close() {
      clearInterval(timer); clearTimeout(debounce);
      await sync.stop();
      await new Promise((resolve) => io.close(resolve));
      await store.close();
    },
  };
}
module.exports = { startLocalApi };
