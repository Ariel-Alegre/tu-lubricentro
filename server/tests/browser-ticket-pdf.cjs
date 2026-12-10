// Runs against an existing dev server, with an isolated API/DB and browser.
const assert = require('node:assert/strict');
const { fork, spawn } = require('node:child_process');
const { once } = require('node:events');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');

(async () => {
  const fixture = fork(path.join(__dirname, 'fixtures/sales-server.cjs'), [], { env: { ...process.env, TEST_PORT: '0' }, stdio: ['ignore', 'ignore', 'inherit', 'ipc'] });
  let chrome, ws, profile;
  try {
    const [{ port }] = await once(fixture, 'message', { signal: AbortSignal.timeout(30000) });
    const api = `http://127.0.0.1:${port}`;
    const login = await fetch(`${api}/api/tenant/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'el-cano@example.test', password: '123456' }) });
    assert.equal(login.status, 200); const { token } = await login.json();
    const response = await fetch(`${api}/api/tenant/el-cano/sales`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ solicitudId: require('node:crypto').randomUUID(), metodoPago: 'efectivo', estado: 'pagado', items: [{ type: 'service', serviceId: require('node:crypto').randomUUID(), nombre: 'Alineacion PDF', precio: '20000.00', cantidad: 1 }] }) });
    assert.equal(response.status, 201);
    profile = await fs.mkdtemp(path.join(os.tmpdir(), 'lubri-ticket-pdf-'));
    chrome = spawn(process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', '--no-first-run', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'], { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    const endpoint = await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(Error('Chrome did not start')), 15000);
      chrome.once('error', reject);
      chrome.stderr.on('data', (data) => { stderr += data; const match = stderr.match(/DevTools listening on (ws:\/\/[^\s]+)/); if (match) { clearTimeout(timeout); resolve(match[1]); } });
    });
    const tabs = await (await fetch(endpoint.replace(/^ws:/, 'http:').replace(/\/devtools\/browser\/.*/, '/json'))).json();
    ws = new WebSocket(tabs.find((tab) => tab.type === 'page').webSocketDebuggerUrl);
    await once(ws, 'open');
    let id = 0; const pending = new Map(); const errors = []; const requests = [];
    ws.onmessage = ({ data }) => { const message = JSON.parse(data); if (message.method === 'Network.requestWillBeSent') requests.push(message.params.request.url); if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails.text); const callback = pending.get(message.id); if (callback) { pending.delete(message.id); callback(message); } };
    async function call(method, params = {}) {
      const result = await new Promise((resolve) => { const key = ++id; pending.set(key, resolve); ws.send(JSON.stringify({ id: key, method, params })); });
      if (result.error) throw Error(result.error.message); return result.result;
    }
    async function ev(expression) {
      const result = await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
      if (result.exceptionDetails) throw Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
      return result.result.value;
    }
    async function wait(expression) {
      const end = Date.now() + 60000;
      while (Date.now() < end) { try { if (await ev(expression)) return; } catch {} await new Promise((r) => setTimeout(r, 200)); }
      throw Error(`Timed out: ${expression}`);
    }
    await call('Page.enable'); await call('Runtime.enable'); await call('Network.enable');
    await call('Page.addScriptToEvaluateOnNewDocument', { source: `window.TU_LUBRICENTRO_API_URL=${JSON.stringify(api)};localStorage.setItem('tulubricentro:token:tenant:el-cano',${JSON.stringify(token)});` });
    const site = process.env.TEST_WEB_URL || 'http://localhost:3000';
    await call('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
    await call('Page.navigate', { url: `${site}/el-cano/admin/ventas` });
    await wait('[...document.querySelectorAll("button")].some(el=>el.textContent.includes("Ver ticket"))');
    await ev('[...document.querySelectorAll("button")].find(el=>el.textContent.includes("Ver ticket")).click()');
    await wait('[...document.querySelectorAll(".sale-ticket-actions button")].some(el=>el.textContent.includes("Compartir PDF") && !el.disabled)');
    const standardWidth = await ev('document.querySelector(".sale-ticket-preview .sale-ticket").getBoundingClientRect().width');
    assert.ok(Math.abs(standardWidth - 54 * 96 / 25.4) < 1, 'default 58mm format keeps the original 54mm content width');
    await ev('document.querySelector(".sale-ticket-width-settings summary").click()');
    await ev(`(()=>{const el=document.querySelector('#ticket-printable-width');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,'48');el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));el.blur()})()`);
    await wait('localStorage.getItem("lubricentro:ticket-width:58")==="48"');
    assert.ok(Math.abs(await ev('document.querySelector(".sale-ticket-preview .sale-ticket").getBoundingClientRect().width') - 44 * 96 / 25.4) < 1);
    // A real reload must restore this PC's printer setting.
    await call('Page.reload');
    await wait('[...document.querySelectorAll("button")].some(el=>el.textContent.includes("Ver ticket"))');
    await ev('[...document.querySelectorAll("button")].find(el=>el.textContent.includes("Ver ticket")).click()');
    await wait('document.querySelector("#ticket-printable-width")?.value==="48"');
    await wait('[...document.querySelectorAll(".sale-ticket-actions button")].some(el=>el.textContent.includes("Compartir PDF") && !el.disabled)');
    await ev(`(()=>{[...document.querySelectorAll('.sale-ticket-actions button')].find(el=>el.textContent.includes('Imprimir ticket')).click();const f=document.querySelector('iframe[title="Imprimir ticket de venta"]');f.contentWindow.print=()=>{const d=f.contentDocument,r=d.querySelector('.sale-ticket').getBoundingClientRect();window.printedTicket={top:r.top,left:r.left,width:r.width,maxTextRight:(()=>{let right=0;const walker=d.createTreeWalker(d.querySelector('.sale-ticket'),NodeFilter.SHOW_TEXT);while(walker.nextNode()){const node=walker.currentNode;if(!node.textContent.trim())continue;const range=d.createRange();range.selectNodeContents(node);for(const rect of range.getClientRects())right=Math.max(right,rect.right)}return right})(),css:d.querySelector('style').textContent,text:d.body.textContent}}})()`);
    await wait('Boolean(window.printedTicket)');
    const printed = await ev('window.printedTicket');
    assert.ok(printed.top >= 0 && printed.top < 9, 'ticket starts at the top with a 2mm safe area');
    assert.ok(printed.left >= 0 && printed.left < 9, 'ticket is left aligned');
    assert.ok(Math.abs(printed.width - 44 * 96 / 25.4) < 1, `configured 48mm area leaves 44mm for content: ${JSON.stringify(printed)}`);
    assert.ok(printed.maxTextRight <= 48 * 96 / 25.4, 'all text, totals and footer stay inside the 48mm printable area');
    assert.ok(printed.css.includes('size:auto'), 'driver paper size avoids centering a tiny CSS page on Letter');
    assert.ok(printed.text.includes('Alineacion PDF') && printed.text.includes('TOTAL'));
    await ev(`document.querySelector('iframe[title="Imprimir ticket de venta"]').remove()`);
    await ev(`window.pdfDownloads=[];window.originalCreateURL=URL.createObjectURL;URL.createObjectURL=(blob)=>{window.pdfDownloads.push(blob);return window.originalCreateURL(blob)};window.nativeAnchorClick=HTMLAnchorElement.prototype.click;HTMLAnchorElement.prototype.click=function(){if(this.download){window.downloadName=this.download;return}return window.nativeAnchorClick.call(this)}`);
    await ev('[...document.querySelectorAll(".sale-ticket-actions button")].find(el=>el.textContent.includes("Descargar PDF")).click()');
    await wait('window.pdfDownloads.length===1');
    assert.equal(await ev('window.pdfDownloads[0].type'), 'application/pdf');
    assert.equal(await ev('window.downloadName.endsWith(".pdf")'), true);
    assert.equal(await ev('window.pdfDownloads[0].text().then(t=>t.startsWith("%PDF-"))'), true);
    await ev('Object.defineProperty(navigator,"canShare",{configurable:true,value:()=>false})');
    await ev('[...document.querySelectorAll(".sale-ticket-actions button")].find(el=>el.textContent.includes("Compartir PDF")).click()');
    await wait('document.querySelector(".sale-ticket-modal .ant-alert")?.textContent.includes("Descargamos el PDF")');
    assert.equal(await ev('window.pdfDownloads.length'), 2);
    await ev('Object.defineProperty(navigator,"canShare",{configurable:true,value:({files})=>files.length===1&&files[0].type==="application/pdf"});Object.defineProperty(navigator,"share",{configurable:true,value:async(data)=>{window.sharedTicket=data}})');
    await ev('[...document.querySelectorAll(".sale-ticket-actions button")].find(el=>el.textContent.includes("Compartir PDF")).click()');
    await wait('window.sharedTicket?.files.length===1');
    assert.equal(await ev('window.sharedTicket.files[0].name===window.downloadName'), true);
    // Cancellation should not download another copy or display an error.
    await ev('Object.defineProperty(navigator,"share",{configurable:true,value:async()=>{throw new DOMException("Cancelled","AbortError")}})');
    await ev('[...document.querySelectorAll(".sale-ticket-actions button")].find(el=>el.textContent.includes("Compartir PDF")).click()');
    await wait('!document.querySelector(".sale-ticket-actions .ant-btn-loading")');
    assert.equal(await ev('window.pdfDownloads.length'), 2);
    assert.equal(await ev('Boolean(document.querySelector(".sale-ticket-modal .ant-alert"))'), false);
    await call('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    assert.equal(await ev('document.documentElement.scrollWidth <= window.innerWidth'), true);
    assert.equal(await ev('[...document.querySelectorAll(".sale-ticket-actions button")].every(el=>{const r=el.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth})'), true);
    assert.deepEqual(errors, []);
    console.log('PASS: real ticket PDF, download, sharing file, fallback, cancellation, mobile buttons and no JavaScript errors.');
  } finally {
    ws?.close();
    if (chrome && chrome.exitCode === null) { chrome.kill(); await once(chrome, 'exit').catch(() => {}); }
    fixture.kill();
    if (profile && path.dirname(path.resolve(profile)) === path.resolve(os.tmpdir()) && path.basename(profile).startsWith('lubri-ticket-pdf-')) await fs.rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
})().catch((error) => { console.error(error); process.exitCode = 1; });
