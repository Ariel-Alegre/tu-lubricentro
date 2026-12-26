const { app, BrowserWindow, ipcMain, dialog, shell, safeStorage, Menu } = require('electron');
const fs = require('node:fs/promises');
const path = require('node:path');
const { randomBytes, randomUUID } = require('node:crypto');
const { startLocalApi } = require('./local-api.cjs');
const { createBackup, readBackup, applyPendingRestore } = require('./backups.cjs');
const { connectOnlineAccess } = require('./online-access.cjs');
const CLOUD = 'https://tu-lubricentro-production.up.railway.app/api/desktop';
let runtime, window, config, userData, closing = false;
let credentials = null;
let stopOnlineAccess;
function watchOnlineAccess() {
  stopOnlineAccess?.();
  stopOnlineAccess = credentials ? connectOnlineAccess({ origin: new URL(CLOUD).origin, token: credentials.token, sync: runtime.sync }) : null;
}
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (window) { if (window.isMinimized()) window.restore(); window.focus(); } });
  app.whenReady().then(start).catch(async (error) => {
    dialog.showErrorBox('No se pudo iniciar Tu Lubricentro', error.message);
    if (runtime) await runtime.close().catch(() => {});
    app.exit(1);
  });
}
async function saveConfig() {
  const file = path.join(userData, 'installation.json');
  await fs.writeFile(`${file}.tmp`, JSON.stringify(config), { mode: 0o600 });
  await fs.rename(`${file}.tmp`, file);
}
async function cloud(endpoint, token, payload, options = {}) {
  const timeout = AbortSignal.timeout(15000);
  const response = await fetch(`${CLOUD}${endpoint}`, { method: endpoint === '/activate' ? 'POST' : payload ? 'PUT' : 'GET', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, ...(payload ? { body: JSON.stringify(payload) } : {}), signal: options.signal ? AbortSignal.any([timeout, options.signal]) : timeout, redirect: 'error' });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) { const error = new Error(data.message || 'El servicio online no está disponible. Actualizá el servidor antes de vincular esta versión.'); error.status = response.status; throw error; }
  return data;
}
function external(url) {
  try {
    const parsed = new URL(url);
    if (runtime && parsed.origin === runtime.origin && /^\/[a-z0-9-]+(?:\/[A-Z0-9]{5,10})?\/?$/.test(parsed.pathname)) {
      void shell.openExternal(`https://www.tulubricentro.com${parsed.pathname}`); return;
    }
    if (parsed.protocol === 'https:' && !parsed.username && !parsed.password) void shell.openExternal(parsed.href);
  } catch {}
}
function handler(channel, work) {
  ipcMain.handle(channel, async (event, ...args) => {
    if (event.sender !== window?.webContents || event.senderFrame !== window.webContents.mainFrame || new URL(event.senderFrame.url).origin !== runtime.origin) throw new Error('Ventana no autorizada');
    return work(...args);
  });
}
async function bootstrap() {
  const record = await runtime.account();
  if (!record) return null;
  const auth = require('../runtime/api/tenant-auth');
  const account = await runtime.store.findAccountById(record.id);
  return { account: auth.publicAccount(account), token: auth.signAccount(account) };
}
async function activate(input) {
  if (!input || typeof input.email !== 'string' || input.email.length > 320 || typeof input.password !== 'string' || input.password.length < 6 || input.password.length > 128) throw new Error('Ingresá el correo y la contraseña de tu comercio');
  const remote = await cloud('/activate', '', { email: input.email, password: input.password, deviceId: config.deviceId });
  if (!remote.account || !/^[0-9a-f-]{36}$/i.test(remote.account.id) || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(remote.account.slug) || typeof remote.token !== 'string') throw new Error('La respuesta de vinculación no es válida');
  const existing = await runtime.account();
  if (existing && existing.id !== remote.account.id) throw new Error('Esta PC ya está configurada para otro lubricentro');
  if (!await safeStorage.isAsyncEncryptionAvailable()) throw new Error('Windows no pudo proteger la credencial online. Revisá la sesión del equipo.');
  const { hashPassword } = require('../runtime/api/tenant-auth');
  if (!existing) {
    const data = remote.account;
    await runtime.db.query(`INSERT INTO panel_lubricentros(id,nombre,slug,email,telefono,responsable,direccion,ciudad,provincia,password_hash) VALUES($1,$2,$3,$4,$5,$6,'','','',$7)`, [data.id, data.nombre, data.slug, data.email, data.telefono || '', data.responsable || '', await hashPassword(input.password)]);
  }
  credentials = { accountId: remote.account.id, token: remote.token };
  config.onlineCredential = (await safeStorage.encryptStringAsync(JSON.stringify(credentials))).toString('base64');
  await saveConfig();
  watchOnlineAccess();
  void runtime.sync.sync();
  return bootstrap();
}
async function backupTo(destination) {
  const account = await runtime.account();
  if (!account) throw new Error('Primero configurá tu lubricentro');
  const buffer = await createBackup(runtime.db, path.join(userData, 'workspace'), account.id);
  await fs.writeFile(`${destination}.tmp`, buffer, { mode: 0o600 });
  await fs.rename(`${destination}.tmp`, destination);
}
async function automaticBackup() {
  const folder = path.join(userData, 'backups');
  await fs.mkdir(folder, { recursive: true });
  const filename = `copia-${new Date().toISOString().slice(0, 10)}.tlbak`;
  if (!await fs.stat(path.join(folder, filename)).catch(() => null) && await runtime.account()) await backupTo(path.join(folder, filename));
  const backups = (await fs.readdir(folder)).filter((name) => /^copia-\d{4}-\d{2}-\d{2}\.tlbak$/.test(name)).sort().reverse();
  for (const name of backups.slice(7)) await fs.unlink(path.join(folder, name));
}
async function start() {
  userData = app.getPath('userData');
  await fs.mkdir(userData, { recursive: true });
  config = JSON.parse(await fs.readFile(path.join(userData, 'installation.json'), 'utf8').catch((error) => { if (error.code === 'ENOENT') return '{}'; throw error; }));
  config.secret ||= randomBytes(48).toString('hex'); config.deviceId ||= randomUUID();
  const restoredAccount = await applyPendingRestore(userData);
  if (restoredAccount) { delete config.onlineCredential; config.deviceId = randomUUID(); }
  await saveConfig();
  if (config.onlineCredential && await safeStorage.isAsyncEncryptionAvailable()) {
    try {
      const decrypted = await safeStorage.decryptStringAsync(Buffer.from(config.onlineCredential, 'base64'));
      credentials = JSON.parse(decrypted.result);
      if (decrypted.shouldReEncrypt) { config.onlineCredential = (await safeStorage.encryptStringAsync(decrypted.result)).toString('base64'); await saveConfig(); }
    } catch { credentials = null; }
  }
  runtime = await startLocalApi({ directory: path.join(userData, 'workspace'), apiRoot: path.resolve(__dirname, '../runtime/api'), rendererRoot: path.resolve(__dirname, '../renderer-dist'), secret: config.secret, cloud, credentials: () => credentials,
    saveStatus: (status) => { if (window && !window.isDestroyed()) window.webContents.send('desktop:status-changed', status); },
    port: Number.isInteger(config.port) && config.port >= 1024 && config.port <= 65535 ? config.port : 0 });
  // Conservar el origen también conserva las preferencias de impresión y los borradores.
  config.port = Number(new URL(runtime.origin).port); await saveConfig();
  window = new BrowserWindow({ width: 1380, height: 900, minWidth: 900, minHeight: 620, show: false, icon: path.resolve(__dirname, '../runtime/public/tu-lubricentro-logo.png'), backgroundColor: '#f3f6f5', title: 'Tu Lubricentro', webPreferences: { preload: path.join(__dirname, 'preload.cjs'), nodeIntegration: false, contextIsolation: true, sandbox: true, webSecurity: true } });
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: 'Archivo', submenu: [{ label: 'Cerrar', role: 'quit' }] },
    { label: 'Ver', submenu: [{ role: 'reload' }, { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { role: 'togglefullscreen' }, ...(!app.isPackaged ? [{ role: 'toggleDevTools' }] : [])] },
  ]));
  const session = window.webContents.session;
  session.webRequest.onBeforeSendHeaders({ urls: [`${runtime.origin}/*`, `${runtime.origin.replace('http:', 'ws:')}/*`] }, (details, done) => done({ requestHeaders: { ...details.requestHeaders, 'X-Desktop-Capability': runtime.capability } }));
  session.setPermissionRequestHandler((webContents, permission, callback) => callback(false));
  window.webContents.setWindowOpenHandler(({ url }) => { external(url); return { action: 'deny' }; });
  window.webContents.on('will-navigate', (event, url) => { if (new URL(url).origin !== runtime.origin) { event.preventDefault(); external(url); } });
  handler('desktop:bootstrap', bootstrap);
  handler('desktop:activate', activate);
  handler('desktop:status', () => runtime.sync.status());
  handler('desktop:sync', () => runtime.sync.sync());
  handler('desktop:open-whatsapp', async (url) => {
    let parsed;
    try {
      if (typeof url !== 'string' || url.length > 20000) throw new Error();
      parsed = new URL(url);
      if (parsed.origin !== 'https://api.whatsapp.com' || parsed.pathname !== '/send' || parsed.username || parsed.password || parsed.hash || !/^[1-9]\d{9,14}$/.test(parsed.searchParams.get('phone') || '') || !(parsed.searchParams.get('text') || '').trim() || (parsed.searchParams.get('text') || '').length > 10000) throw new Error();
    } catch { throw new Error('El enlace de WhatsApp no es válido'); }
    const access = await runtime.sync.sync();
    if (!access.online) throw new Error(access.message || 'No se pudo verificar el acceso online');
    if (!access.historyEnabled) throw new Error('Hablá con tu proveedor y actualizá tu plan para habilitar el historial online, QR y WhatsApp.');
    await shell.openExternal(parsed.href);
  });
  handler('desktop:backup', async () => {
    const result = await dialog.showSaveDialog(window, { title: 'Guardar copia de seguridad', defaultPath: `Tu-Lubricentro-${new Date().toISOString().slice(0, 10)}.tlbak`, filters: [{ name: 'Copia de Tu Lubricentro', extensions: ['tlbak'] }] });
    if (result.canceled || !result.filePath) return false;
    await backupTo(result.filePath); return true;
  });
  handler('desktop:restore', async () => {
    const result = await dialog.showOpenDialog(window, { title: 'Restaurar copia de seguridad', properties: ['openFile'], filters: [{ name: 'Copia de Tu Lubricentro', extensions: ['tlbak'] }] });
    if (result.canceled || !result.filePaths[0]) return false;
    const buffer = await fs.readFile(result.filePaths[0]);
    await readBackup(buffer);
    const confirmed = await dialog.showMessageBox(window, { type: 'warning', title: 'Restaurar copia', message: 'La copia reemplazará los datos locales y reiniciará la aplicación.', detail: 'Se conservará una copia de los datos actuales antes de reemplazarlos. El historial online deberá volver a vincularse.', buttons: ['Cancelar', 'Restaurar y reiniciar'], defaultId: 0, cancelId: 0 });
    if (confirmed.response !== 1) return false;
    if (await runtime.account()) await backupTo(path.join(userData, `antes-de-restaurar-${Date.now()}.tlbak`));
    await fs.writeFile(path.join(userData, 'pending-restore.tlbak'), buffer);
    app.relaunch(); app.quit(); return true;
  });
  await window.loadURL(runtime.origin);
  watchOnlineAccess();
  window.show();
  void runtime.sync.sync();
  void automaticBackup().catch(() => console.warn('No se pudo crear la copia automática; usá Guardar copia de seguridad.'));
  const backupTimer = setInterval(() => void automaticBackup().catch(() => {}), 60 * 60 * 1000); backupTimer.unref();
}
app.on('window-all-closed', () => app.quit());
app.on('before-quit', (event) => {
  if (closing || !runtime) return;
  event.preventDefault(); closing = true;
  stopOnlineAccess?.();
  runtime.close().then(() => app.quit(), () => app.exit(1));
});
