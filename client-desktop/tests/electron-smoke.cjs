const { app, BrowserWindow, ipcMain } = require('electron');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { startLocalApi } = require('../src/local-api.cjs');
let root, runtime, window;
async function wait(expression) {
  const end = Date.now() + 20000;
  while (Date.now() < end) { if (await window.webContents.executeJavaScript(expression)) return; await new Promise((resolve) => setTimeout(resolve, 150)); }
  throw new Error(`No se encontró: ${expression}`);
}
app.whenReady().then(async () => {
  const errors = [], urls = [];
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'tulubricentro-electron-test-'));
  runtime = await startLocalApi({ directory: root, apiRoot: path.resolve(__dirname, '../runtime/api'), rendererRoot: path.resolve(__dirname, '../renderer-dist'), secret: 'only-a-headless-electron-fixture', cloud: async () => { throw new Error('sin Internet'); }, credentials: () => null });
  const { hashPassword, signAccount, publicAccount } = require('../runtime/api/tenant-auth');
  const owner = await runtime.store.create({ nombre: 'Lubricentro de prueba', slug: 'local-prueba', email: 'local@example.test', telefono: '1161234567', responsable: 'Prueba' }, await hashPassword('123456'));
  const account = await runtime.store.findAccountById(owner.id);
  await runtime.store.createProduct(account, { nombre: 'Aceite de prueba', descripcion: '', precio: '100.50', stock: 10, barcode: 'PRUEBA123' });
  window = new BrowserWindow({ show: false, width: 1380, height: 900, webPreferences: { preload: path.resolve(__dirname, '../src/preload.cjs'), sandbox: true, contextIsolation: true, nodeIntegration: false, partition: `test-${Date.now()}` } });
  window.webContents.session.webRequest.onBeforeSendHeaders((details, done) => {
    urls.push(details.url);
    done({ requestHeaders: { ...details.requestHeaders, ...(details.url.startsWith(runtime.origin) || details.url.startsWith(runtime.origin.replace('http:', 'ws:')) ? { 'X-Desktop-Capability': runtime.capability } : {}) } });
  });
  window.webContents.on('console-message', (event) => { if (event.level === 'error') errors.push(event.message); });
  window.webContents.on('preload-error', (event, file, error) => errors.push(error.message));
  ipcMain.handle('desktop:bootstrap', () => ({ account: publicAccount(account), token: signAccount(account) }));
  ipcMain.handle('desktop:status', () => runtime.sync.status());
  ipcMain.handle('desktop:sync', () => runtime.sync.sync());
  await window.loadURL(runtime.origin);
  await wait("document.body.textContent.includes('Clientes e historial')");
  assert.equal(await window.webContents.executeJavaScript("typeof require"), 'undefined');
  assert.equal(await window.webContents.executeJavaScript("Boolean(window.TU_LUBRICENTRO_DESKTOP)"), true);
  const menu = await window.webContents.executeJavaScript("document.querySelector('.tenant-admin-sidebar').textContent");
  for (const label of ['Contactanos y encontranos', 'Horario de atención', 'Mi lubricentro']) assert.equal(menu.includes(label), false, `escritorio no incluye ${label}`);
  assert.equal(await window.webContents.executeJavaScript("[...document.querySelectorAll('.business-admin-link')].some(el=>el.getClientRects().length>0)"), false, 'no ofrece un perfil público');
  for (const route of ['contacto', 'horarios', 'mi-lubricentro']) {
    await window.webContents.executeJavaScript(`history.pushState(null,'','/local-prueba/admin/${route}');window.dispatchEvent(new Event('tulubricentro:navigation'))`);
    await wait("location.pathname === '/local-prueba/admin' && document.body.textContent.includes('Clientes e historial')");
  }
  await window.webContents.executeJavaScript("[...document.querySelectorAll('.tenant-navigation-menu .ant-menu-item')].find(n=>n.textContent==='Productos').click()");
  await wait("document.body.textContent.includes('Aceite de prueba')");
  await window.webContents.executeJavaScript("[...document.querySelectorAll('.tenant-navigation-menu .ant-menu-item')].find(n=>n.textContent==='Ventas').click()");
  await wait("document.body.textContent.includes('Confirmar venta')");
  assert.ok(urls.filter((url) => /^https?:/.test(url)).every((url) => url.startsWith(runtime.origin)), 'toda la gestión se resuelve en la PC');
  assert.deepEqual(errors, []);
  console.log('OK Electron: preload aislado, clientes, productos, ventas y navegación totalmente local.');
}).catch((error) => { console.error(error); process.exitCode = 1; }).finally(async () => {
  window?.destroy(); if (runtime) await runtime.close();
  if (root && path.dirname(root) === os.tmpdir() && path.basename(root).startsWith('tulubricentro-electron-test-')) await fs.rm(root, { recursive: true, force: true });
  app.exit(process.exitCode || 0);
});
