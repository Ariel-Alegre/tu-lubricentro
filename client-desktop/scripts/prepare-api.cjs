const fs = require('node:fs/promises');
const path = require('node:path');
async function prepare() {
  const root = path.resolve(__dirname, '..');
  const destination = path.join(root, 'runtime', 'api');
  await fs.mkdir(destination, { recursive: true });
  // Solo código del API; nunca .env, credenciales, bases de datos o archivos de producción.
  await fs.cp(path.resolve(root, '../server/src'), destination, {
    recursive: true,
    filter: (source) => !['app.js', 'db.js'].includes(path.basename(source)),
  });
  const assets = path.join(root, 'runtime/public');
  await fs.mkdir(assets, { recursive: true });
  await fs.cp(path.resolve(root, '../client/app/public'), assets, { recursive: true });
  await fs.cp(path.resolve(root, '../client/public'), assets, { recursive: true });
  const png = await require('sharp')(path.join(assets, 'tu-lubricentro-logo.png')).resize(256, 256).png().toBuffer();
  const header = Buffer.alloc(22);
  header.writeUInt16LE(1, 2); header.writeUInt16LE(1, 4);
  header.writeUInt16LE(1, 10); header.writeUInt16LE(32, 12);
  header.writeUInt32LE(png.length, 14); header.writeUInt32LE(22, 18);
  await fs.writeFile(path.join(root, 'runtime/icon.ico'), Buffer.concat([header, png]));
}
if (require.main === module) prepare().catch((error) => { console.error(error); process.exitCode = 1; });
module.exports = prepare;
