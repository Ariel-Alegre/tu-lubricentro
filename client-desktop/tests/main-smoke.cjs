// Arranca el entrypoint real con una carpeta temporal y nube simulada.
const { app, BrowserWindow, dialog, shell } = require('electron');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const phase = process.argv.at(-1);
const shared = [];
let historyEnabled = false;
const { EventEmitter } = require('node:events');
const remoteSockets = [];
// Sustituir el transporte antes de cargar main: nunca conecta con Railway.
require('socket.io-client').io = () => {
  const socket = new EventEmitter();
  socket.connect = () => {};
  socket.disconnect = () => {};
  remoteSockets.push(socket);
  return socket;
};
shell.openExternal = async (url) => { shared.push(url); };
app.setPath('userData', process.env.DESKTOP_TEST_DATA);
BrowserWindow.prototype.show = function () {};
dialog.showErrorBox = (title, detail) => { console.error(title, detail); app.exit(1); };
const remote = { id: randomUUID(), nombre: 'Comercio de prueba', slug: 'desktop-test', email: 'desktop@example.test', telefono: '1161234567', responsable: 'Prueba' };
globalThis.fetch = async (url) => {
  if (url === 'https://tu-lubricentro-production.up.railway.app/api/desktop/activate') return Response.json({ account: remote, token: 'simulated-online-credential', historyEnabled: false });
  if (url === 'https://tu-lubricentro-production.up.railway.app/api/desktop/status') return Response.json({ historyEnabled, slug: remote.slug });
  throw new Error('La prueba no permite conexiones externas');
};
require('../src/main.cjs');
async function wait(expression) {
  const deadline = Date.now() + 25000;
  while (Date.now() < deadline) {
    const window = BrowserWindow.getAllWindows()[0];
    if (window && !window.webContents.isLoadingMainFrame()) {
      try { if (await window.webContents.executeJavaScript(expression)) return window; } catch {}
    }
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  throw new Error(`No se encontró ${expression}`);
}
(async () => {
  if (phase === 'first') {
    const window = await wait("document.body.textContent.includes('Vincular y comenzar')");
    const activated = await window.webContents.executeJavaScript("window.TU_LUBRICENTRO_DESKTOP.activate('desktop@example.test','123456')");
    assert.equal(activated.account.nombre, 'Comercio de prueba');
    await window.webContents.executeJavaScript('location.reload()');
  }
  const window = await wait("document.body.textContent.includes('Clientes e historial')");
  const result = await window.webContents.executeJavaScript(`(async()=>{
    const session=await window.TU_LUBRICENTRO_DESKTOP.bootstrap();
    const headers={'Content-Type':'application/json',Authorization:'Bearer '+session.token};
    ${phase === 'first' ? "await fetch(window.TU_LUBRICENTRO_API_URL+'/api/tenant/desktop-test/products',{method:'POST',headers,body:JSON.stringify({nombre:'Persistente',precio:'50.25',stock:4})});" : ''}
    const products=await (await fetch(window.TU_LUBRICENTRO_API_URL+'/api/tenant/desktop-test/products',{headers})).json();
    return {products,origin:location.origin,node:typeof require};
  })()`);
  assert.equal(result.node, 'undefined');
  assert.equal(result.products.find((row) => row.nombre === 'Persistente').stock, 4);
  assert.equal(await window.webContents.executeJavaScript("document.body.textContent.includes('Hablá con tu proveedor y actualizá tu plan')"), false, 'el aviso no aparece al entrar');
  historyEnabled = true;
  remoteSockets.at(-1).emit('desktop:access', { available: true, historyEnabled: true });
  await wait("!document.querySelector('.ant-alert')?.textContent.includes('Hablá con tu proveedor y actualizá tu plan') && document.body.textContent.includes('Historial online conectado')");
  historyEnabled = false;
  remoteSockets.at(-1).emit('desktop:access', { available: true, historyEnabled: false });
  await wait("document.body.textContent.includes('Modo local') && !document.body.textContent.includes('Historial online conectado')");
  assert.equal(await window.webContents.executeJavaScript("document.body.textContent.includes('Hablá con tu proveedor y actualizá tu plan')"), false, 'el cambio por socket no muestra un aviso sin tocar WhatsApp');
  const whatsapp = 'https://api.whatsapp.com/send?phone=5491161234567&text=' + encodeURIComponent('Historial: https://www.tulubricentro.com/desktop-test/AB123CD');
  await assert.rejects(() => window.webContents.executeJavaScript(`window.TU_LUBRICENTRO_DESKTOP.openWhatsApp(${JSON.stringify(whatsapp)})`), /Hablá con tu proveedor/);
  assert.equal(shared.length, 0, 'el canal nativo también exige la habilitación de root');
  historyEnabled = true;
  await window.webContents.executeJavaScript(`window.TU_LUBRICENTRO_DESKTOP.openWhatsApp(${JSON.stringify(whatsapp)})`);
  assert.deepEqual(shared, [whatsapp], 'el canal nativo abre únicamente el borrador solicitado');
  await assert.rejects(() => window.webContents.executeJavaScript("window.TU_LUBRICENTRO_DESKTOP.openWhatsApp('https://example.invalid/send?phone=5491161234567&text=hola')"), /WhatsApp no es válido/);
  assert.equal(shared.length, 1);
  historyEnabled = false;
  await assert.rejects(() => window.webContents.executeJavaScript(`window.TU_LUBRICENTRO_DESKTOP.openWhatsApp(${JSON.stringify(whatsapp)})`), /Hablá con tu proveedor/);
  assert.equal(shared.length, 1, 'la revocación bloquea el canal aunque antes se hubiera habilitado');
  console.log(`OK main ${phase}: vinculación protegida y datos locales persistentes en ${result.origin}.`);
  app.quit();
})().catch((error) => { console.error(error); app.exit(1); });
