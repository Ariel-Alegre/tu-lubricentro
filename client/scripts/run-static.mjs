import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { cp, mkdir, readFile, writeFile, rm, lstat } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const project = path.join(root, 'static-app');
const require = createRequire(import.meta.url);
require('@next/env').loadEnvConfig(root);
const mode = process.argv[2] || 'build';
if (!['build', 'dev'].includes(mode)) throw Error('Modo inválido');
await mkdir(path.join(project, 'public'), { recursive: true });
const sharedAssets = path.join(root, 'app', 'public');
if (await lstat(sharedAssets).catch(() => null)) await cp(sharedAssets, path.join(project, 'public'), { recursive: true });
await cp(path.join(root, 'public'), path.join(project, 'public'), { recursive: true });
const child = spawn(process.execPath, [require.resolve('next/dist/bin/next'), mode, project, ...process.argv.slice(3)], { cwd: root, stdio: 'inherit', env: process.env });
const code = await new Promise((resolve, reject) => { child.on('error', reject); child.on('exit', (value) => resolve(value ?? 1)); });
if (code !== 0) process.exit(code);
if (mode === 'build') {
  const source = path.join(project, 'out');
  const destination = path.resolve(root, 'out');
  if (path.dirname(destination) !== root || path.basename(destination) !== 'out') throw Error('Destino fuera del proyecto');
  const current = await lstat(destination).catch(() => null);
  if (current?.isSymbolicLink()) throw Error('La carpeta out no puede ser un enlace simbólico');
  await readFile(path.join(source, 'index.html'));
  await rm(destination, { recursive: true, force: true });
  await cp(source, destination, { recursive: true });
  const html = await readFile(path.join(destination, 'index.html'));
  const missingHtml = html.toString().replace(/<link\b[^>]*rel="canonical"[^>]*>/g, '').replace(/<meta\b[^>]*name="robots"[^>]*>/g, '').replace('</head>', '<meta name="robots" content="noindex, nofollow" /></head>');
  await writeFile(path.join(destination, '404.html'), missingHtml);
  await writeFile(path.join(destination, '.htaccess'), 'Options -MultiViews\nDirectoryIndex index.html\n<IfModule mod_headers.c>\n<IfModule mod_setenvif.c>\nSetEnvIf Request_URI "^/(admin|root|login|historial)(/|$)|^/[^/]+/(admin|login)(/|$)|^/[^/]+/[A-Za-z0-9]{5,10}/?$" private_page\nHeader set X-Robots-Tag "noindex, nofollow, nosnippet" env=private_page\n</IfModule>\n</IfModule>\nRewriteEngine On\nRewriteCond %{REQUEST_FILENAME} -f [OR]\nRewriteCond %{REQUEST_FILENAME} -d\nRewriteRule ^ - [L]\nRewriteRule ^historial/[a-f0-9]{64}/?$ historial/index.html [L]\nRewriteRule ^(?!root/|login/|api/|admin/|historial/|lubricentros/|prueba-gratis/|planes/)[a-z0-9]+(?:-[a-z0-9]+)*/(?!admin/?$|login/?$)[A-Za-z0-9]{5,10}/?$ historial/index.html [L]\nRewriteRule ^ index.html [L]\n');
  for (const route of ['lubricentros', 'prueba-gratis', 'planes', 'login', 'login/admin', 'root/login', 'admin']) {
    const target = path.resolve(destination, route);
    if (!target.startsWith(destination + path.sep)) throw Error('Ruta fuera de out');
    await mkdir(target, { recursive: true });
    if (!await lstat(path.join(target, 'index.html')).catch(() => null)) await writeFile(path.join(target, 'index.html'), html);
  }
  console.log(`\nExportación estática lista: ${destination}\nSubí el contenido completo, incluida la carpeta _next y .htaccess.`);
}
