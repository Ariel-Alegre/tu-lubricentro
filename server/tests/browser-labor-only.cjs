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
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    const past = new Date(`${today}T00:00:00Z`); past.setUTCDate(past.getUTCDate() - 2);
    const request = (url, body) => fetch(api + url, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ solicitudId: require('node:crypto').randomUUID(), monto: '0', ...body }) });
    const response = await request('/api/tenant/el-cano/customers', { fecha: today, patente: 'ABC123', nombre: 'Cliente de prueba', servicio: 'Garantia vigente', garantiaDias: 30 });
    assert.equal(response.status, 201); const vehicle = await response.json();
    assert.equal((await request(`/api/tenant/el-cano/customers/vehicles/${vehicle.id}/visits`, { fecha: past.toISOString().slice(0, 10), servicio: 'Garantia anterior', garantiaDias: 1 })).status, 201);
    assert.equal((await request(`/api/tenant/el-cano/customers/vehicles/${vehicle.id}/visits`, { fecha: today, servicio: 'Sin garantia' })).status, 201);
    for (const [nombre, precio] of [['Aceite', '15000.10'], ['Filtro', '5000.20']]) assert.equal((await request('/api/tenant/el-cano/services', { nombre, precio, precioCamioneta: nombre === 'Aceite' ? '25000.20' : '8000' })).status, 201);
    profile = await fs.mkdtemp(path.join(os.tmpdir(), 'lubri-labor-only-'));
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
      throw Error(`Timed out: ${expression}; page: ${await ev("document.body.innerText.slice(-2000)")}; errors: ${JSON.stringify(errors)}`);
    }
    await call('Page.enable'); await call('Runtime.enable'); await call('Network.enable');
    await call('Page.addScriptToEvaluateOnNewDocument', { source: `window.TU_LUBRICENTRO_API_URL=${JSON.stringify(api)};localStorage.setItem('tulubricentro:token:tenant:el-cano',${JSON.stringify(token)});` });
    const site = process.env.TEST_WEB_URL || 'http://localhost:3000';
    await call('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
    const button = (text) => ev(`[...document.querySelectorAll('button')].find(el=>el.textContent===${JSON.stringify(text)}).click()`);
    async function input(selector, value) { await ev(`(()=>{const el=document.querySelector(${JSON.stringify(selector)});Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,${JSON.stringify(value)});el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));el.blur()})()`); }
    async function service(name) {
      await ev('document.querySelector(".customer-modal #servicios").focus()');
      await call('Input.insertText', { text: name });
      await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
      await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
    }
    async function pickType(label) {
      await ev('document.querySelector(".customer-modal #tipoVehiculo").focus()');
      await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'ArrowDown', code: 'ArrowDown', windowsVirtualKeyCode: 40 });
      await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'ArrowDown', code: 'ArrowDown', windowsVirtualKeyCode: 40 });
      await wait(`Boolean(document.querySelector('.ant-select-item-option[title="${label}"]'))`);
      await ev(`document.querySelector('.ant-select-item-option[title="${label}"]').click()`);
    }

    const productResponse=await request('/api/tenant/el-cano/products',{nombre:'Aceite utilizado',precio:'1000.50',stock:5});assert.equal(productResponse.status,201);const product=await productResponse.json();
    assert.equal((await request('/api/tenant/el-cano/sales',{metodoPago:'efectivo',items:[{productId:product.id,precio:'1000.50',cantidad:2}]})).status,201);
    await call('Page.navigate',{url:site+'/el-cano/admin'});await wait('document.querySelectorAll(".customers-list tbody tr[data-row-key]").length===1');
    await button('Registrar cliente / servicio');await wait('Boolean(document.querySelector(".customer-modal #patente"))');await input('.customer-modal #patente','XYZ987');await pickType('Auto');
    await service('Aceite');await wait('document.querySelector(".customer-modal #manoObra").value==="15000.10"');
    await ev('document.querySelector(".customer-modal #productos").focus()');await call('Input.insertText',{text:'Aceite utilizado'});await call('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter',code:'Enter',windowsVirtualKeyCode:13});await call('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13});
    assert.equal(await ev('document.querySelector(".customer-modal #manoObra").value'),'15000.10');
    assert.notEqual(await ev('getComputedStyle(document.querySelector(".customer-modal #monto").closest(".ant-form-item")).display'),'none');
    await service('Filtro');await wait('document.querySelector(".customer-modal #manoObra").value==="20000.30"');
    await input('.customer-modal #manoObra','2500');await wait('Number(document.querySelector(".customer-modal #monto").value)===2500');await input('.customer-modal #monto','12000');
    await ev('document.querySelector(".customer-modal #metodoPago").focus()');await call('Input.dispatchKeyEvent',{type:'keyDown',key:'ArrowDown',code:'ArrowDown',windowsVirtualKeyCode:40});await call('Input.dispatchKeyEvent',{type:'keyUp',key:'ArrowDown',code:'ArrowDown',windowsVirtualKeyCode:40});await wait('Boolean(document.querySelector(".ant-select-item-option[title=Efectivo]"))');await ev('document.querySelector(".ant-select-item-option[title=Efectivo]").click()');
    await ev('document.querySelector(".customer-modal .ant-modal-footer .ant-btn-primary").click()');await wait('!document.querySelector(".customer-modal")?.getBoundingClientRect().width');
    const headers={Authorization:'Bearer '+token};const saved=await(await fetch(api+'/api/tenant/el-cano/customers/plate/XYZ987',{headers})).json();assert.equal(saved.visitas[0].manoObra,'2500.00');assert.equal(saved.visitas[0].monto,'12000.00');assert.deepEqual(saved.visitas[0].productos,['Aceite utilizado']);
    const catalog=await(await fetch(api+'/api/tenant/el-cano/products',{headers})).json();assert.equal(catalog.find(p=>p.id===product.id).stock,3);
    const shared=await(await fetch(api+'/api/history/vehicle/el-cano/XYZ987')).json();assert.deepEqual(shared.visitas[0].productos,['Aceite utilizado']);
    const beforeStats=await(await fetch(api+'/api/tenant/el-cano/statistics?from='+today+'&to='+today,{headers})).json();
    assert.equal(Number(beforeStats.summary.income),2001);assert.equal(Number(beforeStats.summary.laborIncome),0,'client total and labor do not count');
    await call('Page.navigate',{url:site+'/el-cano/admin/ventas'});await wait('Boolean(document.querySelector(".sales-catalog-service-button"))');
    await ev('document.querySelector(".sales-catalog-service-button").click()');
    await wait('Boolean(document.querySelector(".sale-service-modal #catalogId")) && !document.querySelector(".sale-service-modal .ant-btn-primary").disabled');
    async function pickSale(selector,label){
      await ev('document.querySelector('+JSON.stringify(selector)+').focus()');
      await call('Input.dispatchKeyEvent',{type:'keyDown',key:'ArrowDown',code:'ArrowDown',windowsVirtualKeyCode:40});
      await call('Input.dispatchKeyEvent',{type:'keyUp',key:'ArrowDown',code:'ArrowDown',windowsVirtualKeyCode:40});
      await wait('Boolean([...document.querySelectorAll(".ant-select-item-option")].find(el=>el.getAttribute("title")==='+JSON.stringify(label)+'))');
      await ev('[...document.querySelectorAll(".ant-select-item-option")].find(el=>el.getAttribute("title")==='+JSON.stringify(label)+').click()');
    }
    await pickSale('.sale-service-modal #catalogId','Aceite');await wait('document.querySelector(".sale-service-modal #precio").value==="15000.10"');
    await pickSale('.sale-service-modal #tipoVehiculo','Camioneta');await wait('document.querySelector(".sale-service-modal #precio").value==="25000.20"');
    await input('.sale-service-modal #precio','3333.33');await ev('document.querySelector(".sale-service-modal .ant-btn-primary").click()');
    await wait('document.querySelector(".sales-item")?.textContent.includes("Aceite")');
    await wait('!document.querySelector(".sales-confirm-button").disabled');await ev('document.querySelector(".sales-confirm-button").click()');
    await wait('Boolean(document.querySelector(".sale-confirmation-modal"))');
    const unchangedServices=await(await fetch(api+'/api/tenant/el-cano/services',{headers})).json();
    assert.equal(unchangedServices.find(service=>service.nombre==='Aceite').precioCamioneta,'25000.20');
    await call('Page.navigate',{url:site+'/el-cano/admin/estadisticas'});await wait('Boolean(document.querySelector("[data-stat=labor]"))');
    assert.equal(await ev('document.querySelectorAll(".stats-kpi").length'),6);
    for(const [key,amount] of Object.entries({income:'5.334,33',sales:'2.001,00',labor:'3.333,33',units:'2'}))assert.ok(await ev('document.querySelector('+JSON.stringify('[data-stat='+key+']')+').textContent.includes('+JSON.stringify(amount)+')'),key);
    assert.ok(await ev('document.querySelector(".stats-chart-legend").textContent.includes("Mano de obra")'));
    await button('Hoy');
    await wait(''+JSON.stringify(today)+'===new URL([...performance.getEntriesByType("resource")].filter(entry=>entry.name.includes("/statistics?")).at(-1).name).searchParams.get("from")');
    await wait('document.querySelector("[data-stat=units]")?.textContent==="2"');
    const todayRequest=requests.filter(url=>url.includes('/statistics?')).at(-1);
    assert.equal(new URL(todayRequest).searchParams.get('from'),today);
    assert.equal(new URL(todayRequest).searchParams.get('to'),today);
    const weekStart=new Date(today+'T00:00:00Z');weekStart.setUTCDate(weekStart.getUTCDate()-6);
    await button('Últimos 7 días');
    await wait(''+JSON.stringify(weekStart.toISOString().slice(0,10))+'===new URL([...performance.getEntriesByType("resource")].filter(entry=>entry.name.includes("/statistics?")).at(-1).name).searchParams.get("from")');
    await wait('document.querySelector("[data-stat=units]")?.textContent==="2"');

    await call('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});assert.equal(await ev('document.documentElement.scrollWidth<=innerWidth'),true);assert.deepEqual(errors,[]);console.log('PASS: products sold once in Sales; customer products informational/public, no duplicate stock or income, independent client total, Sales catalog Auto/Camioneta and custom labor prices, exactly six statistics cards and correct chart, mobile.');
  } finally {
    ws?.close();
    if (chrome && chrome.exitCode === null) { chrome.kill(); await once(chrome, 'exit').catch(() => {}); }
    fixture.kill();
    if (profile && path.dirname(path.resolve(profile)) === path.resolve(os.tmpdir()) && path.basename(profile).startsWith('lubri-labor-only-')) await fs.rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
})().catch((error) => { console.error(error); process.exitCode = 1; });
