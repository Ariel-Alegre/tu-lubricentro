const fs = require('node:fs/promises');
const path = require('node:path');
const JSZip = require('jszip');
const { createHash } = require('node:crypto');
const { openDatabase } = require('./database.cjs');
const sha = (value) => createHash('sha256').update(value).digest('hex');
const imagePath = /^images\/lubricentros\/[0-9a-f-]{36}\/(?:cover|profile|products\/[0-9a-f-]{36})\/[0-9a-f-]{36}\.webp$/i;
async function createBackup(db, directory, accountId) {
  const zip = new JSZip();
  const dump = Buffer.from(await (await db.dump()).arrayBuffer());
  zip.file('database.tar.gz', dump);
  zip.file('manifest.json', JSON.stringify({ format: 'tu-lubricentro-backup', version: 1, engine: 'pglite-0.5.17', accountId, createdAt: new Date().toISOString(), sha256: sha(dump) }));
  async function images(folder, prefix) {
    for (const entry of await fs.readdir(folder, { withFileTypes: true }).catch((error) => { if (error.code === 'ENOENT') return []; throw error; })) {
      const name = `${prefix}/${entry.name}`;
      if (entry.isDirectory()) await images(path.join(folder, entry.name), name);
      else if (entry.isFile() && imagePath.test(name)) zip.file(name, await fs.readFile(path.join(folder, entry.name)));
    }
  }
  await images(path.join(directory, 'images'), 'images');
  return zip.generateAsync({ type: 'nodebuffer', compression: 'STORE' });
}
async function readBackup(buffer) {
  if (buffer.length > 512 * 1024 * 1024) throw new Error('La copia supera los 512 MB admitidos');
  const zip = await JSZip.loadAsync(buffer, { checkCRC32: true });
  const manifest = JSON.parse(await zip.file('manifest.json')?.async('string') || '{}');
  const dump = await zip.file('database.tar.gz')?.async('nodebuffer');
  if (manifest.format !== 'tu-lubricentro-backup' || manifest.version !== 1 || manifest.engine !== 'pglite-0.5.17' || !/^[0-9a-f-]{36}$/i.test(manifest.accountId || '') || !dump || sha(dump) !== manifest.sha256) throw new Error('La copia de seguridad no es válida o está dañada');
  for (const entry of Object.values(zip.files)) if (!entry.dir && !['manifest.json', 'database.tar.gz'].includes(entry.name) && !imagePath.test(entry.name)) throw new Error('La copia contiene archivos no admitidos');
  return { zip, manifest, dump };
}
// Se ejecuta antes de abrir la base. Primero validar en un directorio nuevo;
// conservar la carpeta anterior permite volver atrás si el equipo se interrumpe.
async function applyPendingRestore(userData) {
  const pending = path.join(userData, 'pending-restore.tlbak');
  const buffer = await fs.readFile(pending).catch((error) => { if (error.code === 'ENOENT') return null; throw error; });
  if (!buffer) return false;
  const { zip, manifest, dump } = await readBackup(buffer);
  const candidate = path.join(userData, `restore-${Date.now()}`);
  await fs.mkdir(candidate, { recursive: true });
  const db = await openDatabase(path.join(candidate, 'database'), { loadDataDir: new Blob([dump]) });
  try {
    const rows = (await db.query('SELECT id FROM panel_lubricentros')).rows;
    if (rows.length !== 1 || rows[0].id !== manifest.accountId) throw new Error('La copia no corresponde a una instalación válida');
  } finally { await db.end(); }
  for (const entry of Object.values(zip.files)) if (!entry.dir && imagePath.test(entry.name)) {
    const target = path.join(candidate, ...entry.name.split('/'));
    await fs.mkdir(path.dirname(target), { recursive: true }); await fs.writeFile(target, await entry.async('nodebuffer'));
  }
  const workspace = path.join(userData, 'workspace');
  const previous = path.join(userData, `before-restore-${Date.now()}`);
  let moved = false;
  try {
    await fs.rename(workspace, previous).then(() => { moved = true; }).catch((error) => { if (error.code !== 'ENOENT') throw error; });
    await fs.rename(candidate, workspace);
  } catch (error) { if (moved) await fs.rename(previous, workspace); throw error; }
  await fs.unlink(pending);
  return manifest.accountId;
}
module.exports = { createBackup, readBackup, applyPendingRestore };
