// Fixture aislada en 3101, Next en 3102 y Chrome CDP en 9449.
const assert = require('node:assert/strict');
(async () => {
  const api = async (path, body, token) => {
    const response = await fetch('http://127.0.0.1:3101' + path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });
    assert.ok(response.ok, `API ${path}: ${response.status}`); return response.json();
  };
  const { token } = await api('/api/tenant/login', { email: 'el-cano@example.test', password: '123456' });
  const create = (data) => api('/api/tenant/el-cano/products', { precio: '100', stock: 3, ...data }, token);
  await create({ nombre: 'Filtro de aceite', marca: 'MANN', modelo: 'W 712/95', compatibilidad: 'Ford Fiesta 1.6', precio: '300' });
  await create({ nombre: 'Filtro de aire', marca: 'FRAM', precio: '200' });
  await create({ nombre: 'Aceite sintético', precio: '100' });
  const tabs = await (await fetch('http://127.0.0.1:9449/json')).json();
  const ws = new WebSocket(tabs.find((tab) => tab.type === 'page').webSocketDebuggerUrl);
  await new Promise((resolve) => { ws.onopen = resolve; });
  let id = 0; const pending = new Map();
  ws.onmessage = ({ data }) => { const message = JSON.parse(data); if (pending.has(message.id)) { pending.get(message.id)(message); pending.delete(message.id); } };
  async function call(method, params = {}) {
    const message = await new Promise((resolve) => { const key = ++id; pending.set(key, resolve); ws.send(JSON.stringify({ id: key, method, params })); });
    if (message.error) throw Error(message.error.message); return message.result;
  }
  async function ev(expression) {
    const result = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (result.exceptionDetails) throw Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text); return result.result.value;
  }
  async function wait(expression) {
    for (let i = 0; i < 120; i++) { try { if (await ev(expression)) return; } catch {} await new Promise((resolve) => setTimeout(resolve, 150)); }
    throw Error(`No apareció: ${expression}`);
  }
  async function search(text) {
    await ev(`(()=>{const input=document.querySelector('.public-products-search input');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,${JSON.stringify(text)});input.dispatchEvent(new Event('input',{bubbles:true}));})()`);
  }
  async function select(label, option) {
    await ev(`document.querySelector(${JSON.stringify(`input[aria-label="${label}"]`)}).closest('.ant-select').dispatchEvent(new MouseEvent('mousedown',{bubbles:true}))`);
    await wait(`[...document.querySelectorAll('.ant-select-dropdown:not(.ant-select-dropdown-hidden) .ant-select-item-option')].some(x=>x.textContent===${JSON.stringify(option)})`);
    await ev(`[...document.querySelectorAll('.ant-select-dropdown:not(.ant-select-dropdown-hidden) .ant-select-item-option')].find(x=>x.textContent===${JSON.stringify(option)}).click()`);
  }
  const names = () => ev(`[...document.querySelectorAll('.public-products .business-product h3')].map(x=>x.textContent)`);
  try {
    await call('Page.enable');
    await call('Page.navigate', { url: 'http://localhost:3102/el-cano' });
    await wait(`Boolean(document.querySelector('.business-tabs [role="tab"]')) && Object.keys(document.querySelector('.business-tabs [role="tab"]')).some(key=>key.startsWith('__reactProps'))`);
    await ev(`[...document.querySelectorAll('.business-tabs [role="tab"]')].find(x=>x.textContent==='Productos').click()`);
    await wait(`document.querySelectorAll('.public-products .business-product').length===3`);
    for (const query of ['MANN', 'W712/95', 'ford fiesta', 'sintetico']) {
      await search(query); await wait(`document.querySelectorAll('.public-products .business-product').length===1`);
      assert.equal((await names())[0], query === 'sintetico' ? 'Aceite sintético' : 'Filtro de aceite');
    }
    await search(''); await select('Filtrar productos por marca', 'MANN'); await wait(`document.querySelectorAll('.public-products .business-product').length===1`);
    await search('aire'); await wait(`document.querySelector('.public-products .ant-empty')?.innerText.includes('No encontramos')`);
    await ev(`[...document.querySelectorAll('.public-products button')].find(x=>x.textContent.includes('Ver todos los productos')).click()`);
    await wait(`document.querySelectorAll('.public-products .business-product').length===3`);
    await select('Ordenar productos', 'Mayor precio'); await wait(`document.querySelector('.public-products .business-product h3')?.textContent==='Filtro de aceite'`);
    assert.deepEqual(await names(), ['Filtro de aceite', 'Filtro de aire', 'Aceite sintético']);
    await select('Ordenar productos', 'Menor precio'); await wait(`document.querySelector('.public-products .business-product h3')?.textContent==='Aceite sintético'`);
    await select('Filtrar productos por marca', 'MANN');
    await create({ nombre: 'Filtro nuevo', marca: 'MANN', precio: '150' });
    await wait(`document.querySelectorAll('.public-products .business-product').length===2 && document.querySelector('.public-products-results').innerText.includes('2 de 4')`);
    for (const width of [390, 360]) {
      await call('Emulation.setDeviceMetricsOverride', { width, height: 844, deviceScaleFactor: 1, mobile: false });
      await wait('document.documentElement.scrollWidth<=innerWidth');
    }
    console.log('PASS: búsqueda por nombre/marca/referencia/vehículo, combinación de filtros, sin resultados, limpiar, orden por precio, actualización por socket y móvil.');
  } finally { ws.close(); }
})().catch((error) => { console.error(error); process.exitCode = 1; });
