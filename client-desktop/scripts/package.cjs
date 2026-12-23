const { spawn } = require('node:child_process');
const fs = require('node:fs/promises');
const path = require('node:path');

const root = path.resolve(__dirname, '..');

function run(file, args) {
  return new Promise((resolve, reject) => {
    // Ejecutar los CLI con Node evita depender de cadenas de archivos .cmd en Windows.
    const child = spawn(process.execPath, [file, ...args], { cwd: root, stdio: 'inherit', windowsHide: true });
    child.once('error', reject);
    child.once('exit', (code, signal) => {
      if (code === 0) resolve();
      else reject(new Error(`${path.basename(file)} terminó con ${signal || `código ${code}`}`));
    });
  });
}

async function main() {
  console.log('\n[1/3] Preparando el API y las imágenes de escritorio...');
  await require('./prepare-api.cjs')();
  console.log('\n[2/3] Compilando la interfaz de escritorio...');
  const vite = path.join(path.dirname(require.resolve('vite/package.json')), 'bin/vite.js');
  await run(vite, ['build']);
  console.log('\n[3/3] Generando el instalador de Windows. Esta etapa puede descargar herramientas la primera vez...');
  const builder = path.join(path.dirname(require.resolve('electron-builder/package.json')), 'cli.js');
  await run(builder, ['--win', 'nsis', '--x64', '--publish', 'never']);
  const { version } = require('../package.json');
  const installer = path.join(root, 'release', `Tu-Lubricentro-${version}-Instalador.exe`);
  const artifact = await fs.stat(installer).catch(() => null);
  if (!artifact?.isFile() || artifact.size === 0) throw new Error('El empaquetado terminó sin generar el instalador esperado. Revisá los mensajes anteriores.');
  console.log(`\nInstalador listo:\n${installer}\n`);
}

if (require.main === module) main().catch((error) => {
  console.error(`\nNo se pudo generar el instalador: ${error.message}`);
  process.exitCode = 1;
});

module.exports = { run };
