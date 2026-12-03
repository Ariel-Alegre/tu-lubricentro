// API aislada con PostgreSQL en memoria. Nunca se conecta a Railway.
process.env.ADMIN_JWT_SECRET = 'test-only-sales-secret';
process.env.admin_panel = 'root@example.test';
process.env.admin_password = 'root-test-password';
process.env.DB_HOST = 'test-in-memory';
const { PGlite } = require('@electric-sql/pglite');
const db = new PGlite();
let turn = Promise.resolve();
const adapter = {
  async query(sql, values) { const r = values ? await db.query(sql, values) : (await db.exec(sql)).at(-1); return { ...r, rowCount: r.rows?.length || r.affectedRows || 0 }; },
  async connect() {
    const previous = turn; let unlock; turn = new Promise((resolve) => { unlock = resolve; }); await previous;
    return { query: adapter.query, release: unlock };
  },
  async end() {},
};
Object.defineProperty(require('pg'), 'Pool', { configurable: true, value: class { constructor() { return adapter; } } });
const store = require('../../src/lubricentros-store');
const { hashPassword } = require('../../src/tenant-auth');
const server = require('node:http').createServer(require('../../src/app'));
require('../../src/realtime').attachRealtime(server);
(async () => {
  await store.initialize();
  const password = await hashPassword('123456');
  for (const slug of ['el-cano', 'lorenzo']) await store.create({ nombre: slug === 'el-cano' ? 'El Cano' : 'Lorenzo', slug, email: `${slug}@example.test`, telefono: '1161234567', responsable: 'Prueba' }, password);
  server.listen(Number(process.env.TEST_PORT ?? 3101), '127.0.0.1', () => { console.log(`Servidor de ventas de prueba: ${server.address().port}`); process.send?.({ port: server.address().port }); });
})().catch((error) => { console.error(error); process.exitCode = 1; });
