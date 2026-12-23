const { PGlite } = require('@electric-sql/pglite');

// PGlite conserva las mismas consultas y transacciones de PostgreSQL en un archivo local.
// Un único dueño de la conexión evita que una consulta ajena entre en otra transacción.
async function openDatabase(directory, options) {
  await require('node:fs/promises').mkdir(require('node:path').dirname(directory), { recursive: true });
  const db = await PGlite.create(directory, options);
  let tail = Promise.resolve();
  async function acquire() {
    const previous = tail;
    let unlock;
    tail = new Promise((resolve) => { unlock = resolve; });
    await previous;
    return unlock;
  }
  async function raw(sql, values) {
    const result = values ? await db.query(sql, values) : (await db.exec(sql)).at(-1);
    return { ...result, rows: result?.rows || [], rowCount: result?.affectedRows || result?.rows?.length || 0 };
  }
  async function exclusive(work) {
    const unlock = await acquire();
    try { return await work(); } finally { unlock(); }
  }
  return {
    query: (sql, values) => exclusive(() => raw(sql, values)),
    async connect() {
      const unlock = await acquire(); let released = false;
      return { query: raw, release() { if (!released) { released = true; unlock(); } } };
    },
    dump: () => exclusive(() => db.dumpDataDir('gzip')),
    end: () => exclusive(() => db.close()),
  };
}
module.exports = { openDatabase };
