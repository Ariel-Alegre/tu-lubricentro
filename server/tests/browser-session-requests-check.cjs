// Fixture local en 3101, Next en 3102 y Chrome CDP en 9449. Sin datos reales.
const assert = require('node:assert/strict');
(async () => {
  const tabs = await (await fetch('http://127.0.0.1:9449/json')).json();
  const ws = new WebSocket(tabs.find((tab) => tab.type === 'page').webSocketDebuggerUrl);
  await new Promise((resolve) => { ws.onopen = resolve; });
  let id = 0; const pending = new Map(); let sessionRequests = 0; let tickets = 0; let socketReady = false; let heldTicket;
  ws.onmessage = ({ data }) => {
    const m = JSON.parse(data);
    if (m.method === 'Network.requestWillBeSent') {
      if (m.params.request.url.includes('/api/tenant/el-cano/session')) sessionRequests++;
      if (m.params.request.url.includes('/api/tenant/el-cano/socket')) tickets++;
    }
    if (m.method === 'Network.webSocketFrameReceived' && m.params.response.payloadData.includes('session:ready')) socketReady = true;
    if (m.method === 'Fetch.requestPaused') heldTicket = m.params.requestId;
    if (pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  };
  async function call(method, params = {}) {
    const m = await new Promise((resolve) => { const key = ++id; pending.set(key, resolve); ws.send(JSON.stringify({ id: key, method, params })); });
    if (m.error) throw Error(m.error.message); return m.result;
  }
  async function ev(expression) {
    const r = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value;
  }
  async function wait(expression) {
    for (let i = 0; i < 150; i++) { try { if (await ev(expression)) return; } catch {} await new Promise((resolve) => setTimeout(resolve, 200)); }
    throw Error(`No apareció: ${expression}`);
  }
  try {
    await call('Page.enable'); await call('Network.enable');
    await call('Page.navigate', { url: 'http://localhost:3102/login/admin' });
    await wait('location.pathname==="/login/admin" && Boolean(document.querySelector("form"))');
    await ev(`(async()=>{const r=await fetch('/api/tenant/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:'el-cano@example.test',password:'123456'})});if(!r.ok)throw Error('login')})()`);
    await call('Fetch.enable', { patterns: [{ urlPattern: '*://*/api/tenant/el-cano/socket', requestStage: 'Request' }] });
    await call('Page.navigate', { url: 'http://localhost:3102/el-cano/admin/productos' });
    await wait('document.querySelector(".tenant-shell:not([hidden]) .tenant-main h1")?.textContent==="Productos"');
    assert.equal(await ev('document.body.innerText.includes("Verificando")'), false);
    assert.equal(socketReady, false, 'el panel se muestra sin esperar al socket');
    for (let i = 0; i < 100 && !heldTicket; i++) await new Promise((resolve) => setTimeout(resolve, 100));
    assert.ok(heldTicket); await call('Fetch.continueRequest', { requestId: heldTicket }); await call('Fetch.disable');
    for (let i = 0; i < 100 && !socketReady; i++) await new Promise((resolve) => setTimeout(resolve, 100));
    assert.ok(socketReady);
    assert.equal(tickets, 1, 'un solo ticket inicial, reutilizado en el handshake');
    const before = sessionRequests;
    await ev('for(let i=0;i<20;i++)window.dispatchEvent(new Event("focus"))');
    // Cubrir el antiguo intervalo de 30 segundos sin modificar el reloj del navegador.
    await new Promise((resolve) => setTimeout(resolve, 35000));
    assert.equal(sessionRequests, before, 'sin consultas periódicas ni por foco con el socket conectado');
    assert.equal(await ev('Boolean(document.querySelector(".tenant-shell:not([hidden])"))'), true);
    console.log('PASS: panel visible antes del socket, sin Verificando, un ticket inicial y cero consultas de sesión durante 35 s y 20 eventos de foco.');
  } finally { await call('Fetch.disable').catch(() => {}); ws.close(); }
})().catch((error) => { console.error(error); process.exitCode = 1; });
