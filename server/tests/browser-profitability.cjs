// Usa el frontend local y una API/base temporal. Nunca consulta datos de Railway.
const assert = require('node:assert/strict');
const { fork, spawn } = require('node:child_process');
const { once } = require('node:events');
const { randomUUID } = require('node:crypto');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');

(async () => {
  const fixture = fork(require.resolve('./fixtures/sales-server.cjs'), { env: { ...process.env, TEST_PORT: '0' }, stdio: ['ignore', 'ignore', 'inherit', 'ipc'] });
  let chrome, ws, profile;
  try {
    const [{ port }] = await once(fixture, 'message', { signal: AbortSignal.timeout(60000) });
    const api = `http://127.0.0.1:${port}`;
    const login = await fetch(`${api}/api/tenant/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'el-cano@example.test', password: '123456' }) });
    assert.equal(login.status, 200); const { token } = await login.json();
    async function request(url, body) {
      const response = await fetch(api + '/api/tenant/el-cano' + url, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify(body) });
      assert.ok(response.ok, `${url}: ${response.status}`); return response.json();
    }
    const product = await request('/products', { nombre: 'Producto con costo', precio: '100', costo: '50', pricingMode: 'sale', stock: 10 });
    await request('/sales', { solicitudId: randomUUID(), metodoPago: 'efectivo', items: [{ productId: product.id, precio: '100', cantidad: 2 }] });
    profile = await fs.mkdtemp(path.join(os.tmpdir(), 'lubri-profit-browser-'));
    chrome = spawn(process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', '--no-first-run', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'], { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] });
    const endpoint = await new Promise((resolve, reject) => {
      let output = ''; const timer = setTimeout(() => reject(new Error('Chrome no inició')), 15000);
      chrome.once('error', (error) => { clearTimeout(timer); reject(error); });
      chrome.stderr.on('data', (chunk) => { output += chunk; const match = output.match(/DevTools listening on (ws:\/\/[^\s]+)/); if (match) { clearTimeout(timer); resolve(match[1]); } });
    });
    const tabs = await (await fetch(endpoint.replace(/^ws:/, 'http:').replace(/\/devtools\/browser\/.*/, '/json'))).json();
    ws = new WebSocket(tabs.find((tab) => tab.type === 'page').webSocketDebuggerUrl); await once(ws, 'open');
    let id = 0; const pending = new Map();
    ws.onmessage = ({ data }) => { const message = JSON.parse(data); const done = pending.get(message.id); if (done) { pending.delete(message.id); done(message); } };
    async function call(method, params = {}) {
      const result = await new Promise((resolve) => { const key = ++id; pending.set(key, resolve); ws.send(JSON.stringify({ id: key, method, params })); });
      if (result.error) throw new Error(result.error.message); return result.result;
    }
    async function evaluate(expression) {
      const result = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
      return result.result.value;
    }
    async function wait(expression) {
      const end = Date.now() + 60000;
      while (Date.now() < end) { if (await evaluate(`Boolean(${expression})`)) return; await new Promise((resolve) => setTimeout(resolve, 200)); }
      throw new Error(`No apareció ${expression}; ${await evaluate('document.body.innerText.slice(-1800)')}`);
    }
    await call('Page.enable');
    await call('Page.addScriptToEvaluateOnNewDocument', { source: `
      window.TU_LUBRICENTRO_API_URL=${JSON.stringify(api)};
      localStorage.setItem('tulubricentro:token:tenant:el-cano',${JSON.stringify(token)});
      window.__olderStatistics=true;
      const originalFetch=window.fetch.bind(window);
      window.fetch=async(input, options)=>{
        const response=await originalFetch(input, options);
        if(window.__olderStatistics && String(input).includes('/statistics?') && response.ok){
          const data=await response.clone().json();delete data.profitability;
          return new Response(JSON.stringify(data),{status:200,headers:{'Content-Type':'application/json'}});
        }
        return response;
      };
    ` });
    await call('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
    await call('Page.navigate', { url: `${process.env.TEST_WEB_URL || 'http://localhost:3000'}/el-cano/admin/estadisticas` });
    await wait("document.querySelector('[data-stat=\"gross-profit\"]')?.textContent === 'No disponible'");
    assert.equal(await evaluate("document.body.textContent.includes('Actualización de rentabilidad pendiente')"), true);
    assert.equal(await evaluate("document.querySelector('[data-stat=\"income\"]').textContent.includes('200,00')"), true, 'los ingresos siguen disponibles con la respuesta anterior');
    await evaluate("window.__olderStatistics=false;[...document.querySelectorAll('button')].find(el=>el.textContent==='Hoy').click()");
    await wait("document.querySelector('[data-stat=\"gross-profit\"]')?.textContent.includes('100,00')");
    assert.equal(await evaluate("document.querySelector('[data-stat=\"merchandise-cost\"]').textContent.includes('100,00')"), true);
    assert.equal(await evaluate("document.querySelector('[data-stat=\"gross-margin\"]').textContent"), '50%');
    await request('/sales', { solicitudId: randomUUID(), metodoPago: 'efectivo', items: [{ type: 'manual_product', manualId: randomUUID(), nombre: 'Sin costo registrado', precio: '25', cantidad: 1 }] });
    await evaluate("[...document.querySelectorAll('button')].find(el=>el.textContent==='Hoy').click()");
    await wait("document.querySelector('.stats-profitability')?.textContent.includes('Cálculo parcial')");
    assert.equal(await evaluate("document.querySelector('[data-stat=\"gross-profit\"]').textContent.includes('100,00')"), true, 'no inventa un costo ni ganancia para el producto sin costo');
    await call('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    assert.equal(await evaluate('document.documentElement.scrollWidth<=innerWidth'), true);
    console.log('PASS web: rentabilidad visible con API anterior, importes con API actual, cálculo parcial y pantalla móvil.');
  } finally {
    ws?.close();
    if (chrome && chrome.exitCode === null) { const exited = once(chrome, 'exit'); chrome.kill(); await exited; }
    const stopped = once(fixture, 'exit'); fixture.kill(); await stopped;
    if (profile && path.dirname(path.resolve(profile)) === path.resolve(os.tmpdir()) && path.basename(profile).startsWith('lubri-profit-browser-')) await fs.rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
})().catch((error) => { console.error(error); process.exitCode = 1; });
