const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { openDatabase } = require('../src/database.cjs');
const { createBackup, readBackup, applyPendingRestore } = require('../src/backups.cjs');
const { localBucket } = require('../src/local-bucket.cjs');

test('base local persistente, aislamiento de transacciones, imágenes y restauración validada', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'tulubricentro-desktop-test-'));
  const directory = path.join(root, 'workspace');
  let db;
  try {
    db = await openDatabase(path.join(directory, 'database'));
    const owner = randomUUID();
    await db.query('CREATE TABLE panel_lubricentros(id UUID PRIMARY KEY); CREATE TABLE items(id INT PRIMARY KEY, stock INT NOT NULL CHECK(stock>=0));');
    await db.query('INSERT INTO panel_lubricentros VALUES($1)', [owner]);
    await db.query('INSERT INTO items VALUES(1,5)');
    const connection = await db.connect();
    await connection.query('BEGIN'); await connection.query('UPDATE items SET stock=2 WHERE id=1');
    let outsideFinished = false;
    const outside = db.query('SELECT stock FROM items WHERE id=1').then((result) => { outsideFinished = true; return result; });
    await new Promise((resolve) => setTimeout(resolve, 30));
    assert.equal(outsideFinished, false, 'otra petición no entra en una transacción abierta');
    await connection.query('ROLLBACK'); connection.release();
    assert.equal((await outside).rows[0].stock, 5);
    await db.end(); db = await openDatabase(path.join(directory, 'database'));
    assert.equal((await db.query('SELECT stock FROM items')).rows[0].stock, 5, 'conserva los datos al reiniciar');
    const bucket = localBucket(path.join(directory, 'images'));
    const image = await bucket.putImage(owner, 'profile', Buffer.from('imagen-de-prueba'));
    assert.equal((await bucket.getImage(image)).toString(), 'imagen-de-prueba');
    await assert.rejects(() => bucket.getImage('../secreto'), /Imagen inválida/);
    const backup = await createBackup(db, directory, owner);
    assert.equal((await readBackup(backup)).manifest.accountId, owner);
    await assert.rejects(() => readBackup(Buffer.from('invalido')));
    await db.query('UPDATE items SET stock=1'); await db.end(); db = null;
    await fs.writeFile(path.join(root, 'pending-restore.tlbak'), backup);
    assert.equal(await applyPendingRestore(root), owner);
    db = await openDatabase(path.join(directory, 'database'));
    assert.equal((await db.query('SELECT stock FROM items')).rows[0].stock, 5);
    assert.equal((await bucket.getImage(image)).toString(), 'imagen-de-prueba');
    assert.ok((await fs.readdir(root)).some((name) => name.startsWith('before-restore-')), 'se conserva la base anterior');
  } finally {
    if (db) await db.end();
    if (path.dirname(root) === os.tmpdir() && path.basename(root).startsWith('tulubricentro-desktop-test-')) await fs.rm(root, { recursive: true, force: true });
  }
});
