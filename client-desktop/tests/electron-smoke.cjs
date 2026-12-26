const { app, BrowserWindow, ipcMain } = require('electron');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { startLocalApi } = require('../src/local-api.cjs');
let root, runtime, window, failed = false;
app.on('window-all-closed', () => {});
async function wait(expression) {
  const end = Date.now() + 20000;
  while (Date.now() < end) { if (await window.webContents.executeJavaScript(`Boolean(${expression})`)) return; await new Promise((resolve) => setTimeout(resolve, 150)); }
  throw new Error(`No se encontró: ${expression}`);
}
app.whenReady().then(async () => {
  const errors = [], urls = [];
  let credential, connected = true, historyEnabled = true;
  const uploads = [], shared = [];
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'tulubricentro-electron-test-'));
  runtime = await startLocalApi({ directory: root, apiRoot: path.resolve(__dirname, '../runtime/api'), rendererRoot: path.resolve(__dirname, '../renderer-dist'), secret: 'only-a-headless-electron-fixture', cloud: async (url, token, data) => {
    if (!connected) throw new Error('sin Internet');
    if (url === '/status') return { historyEnabled };
    uploads.push(data); return { ok: true };
  }, credentials: () => credential, saveStatus: (status) => { if (window && !window.isDestroyed()) window.webContents.send('desktop:status-changed', status); } });
  const { hashPassword, signAccount, publicAccount } = require('../runtime/api/tenant-auth');
  const owner = await runtime.store.create({ nombre: 'Lubricentro de prueba', slug: 'local-prueba', email: 'local@example.test', telefono: '1161234567', responsable: 'Prueba' }, await hashPassword('123456'));
  const account = await runtime.store.findAccountById(owner.id);
  credential = { accountId: owner.id, token: 'only-a-test-sync-token' };
  const registration = await fetch(`${runtime.origin}/api/tenant/local-prueba/customers`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Desktop-Capability': runtime.capability, Authorization: `Bearer ${signAccount(account)}` }, body: JSON.stringify({ solicitudId: randomUUID(), patente: 'AB123CD', nombre: 'Juan', telefono: '1161234567', marca: 'Ford', modelo: 'Fiesta', fecha: '2026-12-26', servicio: 'Cambio de aceite', productos: ['Aceite'], kilometraje: 80000, observaciones: 'Observación inicial', monto: '90000', manoObra: '30000', metodoPago: 'efectivo' }) });
  assert.equal(registration.status, 201);
  const customer = await registration.json();
  await runtime.sync.sync();
  await runtime.db.query('UPDATE lubricentro_atenciones SET observaciones=$1 WHERE lubricentro_id=$2 AND vehiculo_id=$3', ['Servicio actualizado antes de compartir', owner.id, customer.id]);
  runtime.sync.markDirty();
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
  ipcMain.handle('desktop:open-whatsapp', (event, url) => { shared.push(url); });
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
  await wait("document.querySelector('button[aria-label=\"Enviar WhatsApp al cliente de patente AB123CD\"]')");
  async function sendMessage(label = 'Agradecer la visita') {
    await wait("!document.querySelector('button[aria-label=\"Enviar WhatsApp al cliente de patente AB123CD\"]').disabled");
    await window.webContents.executeJavaScript("document.querySelector('button[aria-label=\"Enviar WhatsApp al cliente de patente AB123CD\"]').click()");
    await wait("[...document.querySelectorAll('.ant-dropdown-menu-item')].some(el=>el.textContent.includes('Agradecer la visita'))");
    assert.equal(await window.webContents.executeJavaScript("[...document.querySelectorAll('.ant-dropdown-menu-item')].some(el=>el.textContent.includes('Enviar historial'))"), false);
    await window.webContents.executeJavaScript(`[...document.querySelectorAll('.ant-dropdown-menu-item')].find(el=>el.textContent.includes(${JSON.stringify(label)})).click()`);
  }
  await sendMessage();
  const deadline = Date.now() + 20000;
  while (!shared.length && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 100));
  assert.equal(shared.length, 1, 'abre WhatsApp después de sincronizar');
  const whatsapp = new URL(shared[0]);
  assert.equal(whatsapp.hostname, 'api.whatsapp.com');
  assert.equal(whatsapp.searchParams.get('phone'), '5491161234567');
  assert.ok(whatsapp.searchParams.get('text').includes('https://www.tulubricentro.com/local-prueba/AB123CD'));
  assert.ok(whatsapp.searchParams.get('text').includes('¡Gracias por elegir'));
  assert.equal(uploads.at(-1).visitas[0].observaciones, 'Servicio actualizado antes de compartir');
  assert.equal(uploads.at(-1).visitas[0].monto, undefined);
  assert.equal(uploads.at(-1).telefono, undefined);
  await wait("!document.querySelector('button.ant-btn-loading')");
  await sendMessage('Recordar próximo servicio');
  const reminderDeadline = Date.now() + 5000;
  while (shared.length < 2 && Date.now() < reminderDeadline) await new Promise((resolve) => setTimeout(resolve, 100));
  assert.equal(shared.length, 2, 'recordatorios disponibles con el servicio habilitado');
  connected = false;
  await wait("!document.querySelector('button.ant-btn-loading')");
  await sendMessage();
  await wait("document.body.textContent.includes('Sin Internet: tus datos están guardados en esta PC')");
  assert.equal(shared.length, 2, 'sin conexión no comparte un enlace sin verificar');
  connected = true;
  historyEnabled = false;
  await wait("!document.querySelector('button.ant-btn-loading')");
  await sendMessage();
  await wait("document.body.textContent.includes('Hablá con tu proveedor y actualizá tu plan')");
  await wait("document.querySelector('button[aria-label=\"Enviar WhatsApp al cliente de patente AB123CD\"]').disabled");
  assert.equal(shared.length, 2, 'una desactivación reciente bloquea el envío antes de abrir WhatsApp');
  assert.equal(await window.webContents.executeJavaScript("Boolean(document.querySelector('.ant-modal-confirm'))"), false, 'no permite enviar sin enlace');
  await wait("document.querySelector('.ant-alert')?.textContent.includes('Hablá con tu proveedor y actualizá tu plan')");
  historyEnabled = true;
  runtime.sync.applyAccess({ available: true, historyEnabled: true });
  await wait("!document.querySelector('button[aria-label=\"Enviar WhatsApp al cliente de patente AB123CD\"]').disabled && !document.querySelector('.ant-alert')?.textContent.includes('Hablá con tu proveedor')");
  historyEnabled = false;
  runtime.sync.applyAccess({ available: true, historyEnabled: false });
  await wait("document.querySelector('button[aria-label=\"Enviar WhatsApp al cliente de patente AB123CD\"]').disabled && document.querySelector('.ant-alert')?.textContent.includes('Hablá con tu proveedor')");
  await window.webContents.executeJavaScript("[...document.querySelectorAll('.tenant-navigation-menu .ant-menu-item')].find(n=>n.textContent==='Productos').click()");
  await wait("document.body.textContent.includes('Aceite de prueba')");
  await window.webContents.executeJavaScript("[...document.querySelectorAll('.tenant-navigation-menu .ant-menu-item')].find(n=>n.textContent==='Ventas').click()");
  await wait("document.body.textContent.includes('Confirmar venta')");
  assert.ok(urls.filter((url) => /^https?:/.test(url)).every((url) => url.startsWith(runtime.origin)), 'toda la gestión se resuelve en la PC');
  assert.deepEqual(errors.filter((error) => !error.includes('409 (Conflict)')), []);
  console.log('OK Electron: gestión local y WhatsApp con historial actualizado; bloqueo al estar sin conexión.');
}).catch((error) => { console.error(error); failed = true; }).finally(async () => {
  window?.destroy(); if (runtime) await runtime.close();
  if (root && path.dirname(root) === os.tmpdir() && path.basename(root).startsWith('tulubricentro-electron-test-')) await fs.rm(root, { recursive: true, force: true });
  app.exit(failed ? 1 : 0);
});
