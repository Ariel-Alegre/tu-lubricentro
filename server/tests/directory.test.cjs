const test = require('node:test');
const assert = require('node:assert/strict');
const { fork } = require('node:child_process');
const { once } = require('node:events');

test('directorio público: paginación, búsquedas literales, datos públicos y comercios activos', async () => {
  const child = fork(require('node:path').join(__dirname, 'fixtures/sales-server.cjs'), [], { env: { ...process.env, TEST_PORT: '0' }, stdio: ['ignore', 'ignore', 'inherit', 'ipc'] });
  try {
    const [{ port }] = await once(child, 'message', { signal: AbortSignal.timeout(30000) });
    const base = `http://127.0.0.1:${port}`;
    const read = (query = '') => fetch(`${base}/api/lubricentros${query}`);
    const first = await (await read()).json();
    assert.equal(first.total, 2); assert.equal(first.rows[0].nombre, 'El Cano');
    assert.deepEqual(Object.keys(first.rows[0]).sort(), ['nombre', 'slug', 'ciudad', 'provincia', 'hasCover', 'hasProfile'].sort(), 'no publica credenciales, correos ni datos del responsable');
    assert.equal(first.rows[0].hasCover, false); assert.equal(first.rows[0].hasProfile, false);
    assert.equal((await (await read('?q=CANO')).json()).total, 1);
    assert.equal((await (await read('?q=no-existe')).json()).total, 0);
    for (const query of ['?page=0', '?page=-1', '?page=1.2', '?page=1000000', '?q[]=algo', `?q=${'x'.repeat(101)}`]) assert.equal((await read(query)).status, 400);
    const root = await (await fetch(base + '/api/admin/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'root@example.test', password: 'root-test-password' }) })).json();
    const mutate = (path, body, method = 'POST') => fetch(base + path, { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${root.token}` }, body: JSON.stringify(body) });
    for (let i = 0; i < 12; i++) {
      const response = await mutate('/api/admin/lubricentros', { nombre: `Taller ${i}`, slug: `taller-${i}`, email: `taller${i}@example.test`, telefono: '1161234567', responsable: 'Privado', password: '123456', ciudad: 'Rosario', provincia: 'Santa Fe' });
      assert.equal(response.status, 201);
    }
    const page1 = await (await read()).json(); const page2 = await (await read('?page=2')).json();
    assert.equal(page1.rows.length, 12); assert.equal(page2.rows.length, 2); assert.equal(page1.total, 14);
    assert.equal(new Set([...page1.rows, ...page2.rows].map((business) => business.slug)).size, 14);
    assert.equal((await (await read('?q=rosario')).json()).total, 12);
    assert.equal((await (await read('?q=Santa%20Fe')).json()).total, 12);
    assert.equal((await (await read('?q=%25')).json()).total, 0, 'porcentaje se busca literalmente');
    assert.equal((await (await read('?q=_')).json()).total, 0, 'guion bajo se busca literalmente');
    const all = await (await fetch(base + '/api/admin/lubricentros', { headers: { Authorization: `Bearer ${root.token}` } })).json();
    const cano = all.find((business) => business.slug === 'el-cano');
    assert.equal((await mutate(`/api/admin/lubricentros/${cano.id}/estado`, { estado: 'Inactivo' }, 'PATCH')).status, 200);
    assert.equal((await (await read('?q=cano')).json()).total, 0, 'inactivos no aparecen');
    assert.equal((await (await read()).json()).total, 13);
  } finally { child.kill(); }
});
