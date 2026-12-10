const test = require('node:test');
const assert = require('node:assert/strict');

test('sesión recordada: token persistente, migración, revocación, logout y almacenamiento alternativo', async () => {
  function storage() { const data = new Map(); return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, String(v)), removeItem: (k) => data.delete(k), key: (i) => [...data.keys()][i] ?? null, get length() { return data.size; } }; }
  const local = storage(), session = storage(), originalFetch = globalThis.fetch;
  const original = Object.fromEntries(['window', 'localStorage', 'sessionStorage'].map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  const tokenKey = (slug) => `tulubricentro:token:tenant:${slug}`;
  const lastKey = 'tulubricentro:last-tenant';
  try {
    globalThis.window = { localStorage: local, sessionStorage: session, TU_LUBRICENTRO_API_URL: 'http://fixture' };
    globalThis.localStorage = local; globalThis.sessionStorage = session;
    const { apiFetch, readToken, rememberedTenant, rememberTenant } = await import('../../client/app/lib/static-api.ts');
    assert.equal(rememberedTenant(), '');
    local.setItem('tulubricentro:token:root', 'root-token'); assert.equal(rememberedTenant(), '', 'root login is never auto-selected');
    local.setItem(tokenKey('el-cano'), 'legacy-token'); assert.equal(rememberedTenant(), 'el-cano', 'one existing saved session resumes without re-login');
    rememberTenant('el-cano'); assert.equal(local.getItem(lastKey), 'el-cano');
    globalThis.fetch = async () => Response.json({ token: 'lorenzo-token', slug: 'lorenzo' });
    await apiFetch('/api/tenant/login', { method: 'POST' });
    assert.equal(local.getItem(tokenKey('lorenzo')), 'lorenzo-token'); assert.equal(rememberedTenant(), 'lorenzo');
    globalThis.fetch = async (_url, options) => { assert.equal(options.headers.get('Authorization'), 'Bearer lorenzo-token'); return Response.json({}, { status: 503 }); };
    await apiFetch('/api/tenant/lorenzo/session'); assert.equal(rememberedTenant(), 'lorenzo', 'network/service failures do not forget credentials');
    globalThis.fetch = async () => Response.json({}, { status: 403 });
    await apiFetch('/api/tenant/lorenzo/session');
    assert.equal(readToken('tenant:lorenzo'), ''); assert.equal(rememberedTenant(), '', 'revocation cannot fall back into another business');
    assert.equal(readToken('tenant:el-cano'), 'legacy-token');
    globalThis.fetch = async () => Response.json({ token: 'new-token', slug: 'el-cano' });
    await apiFetch('/api/tenant/login', { method: 'POST' }); assert.equal(rememberedTenant(), 'el-cano');
    await apiFetch('/api/tenant/el-cano/logout', { method: 'POST' }); assert.equal(readToken('tenant:el-cano'), ''); assert.equal(rememberedTenant(), '');
    local.setItem(lastKey, '../../root/login'); assert.equal(rememberedTenant(), '', 'saved routes cannot escape the tenant panel');
    const denied = { getItem() { throw Error('denied'); }, setItem() { throw Error('denied'); }, removeItem() { throw Error('denied'); }, get length() { throw Error('denied'); } };
    globalThis.window.localStorage = denied; globalThis.localStorage = denied;
    await apiFetch('/api/tenant/login', { method: 'POST' });
    assert.equal(session.getItem(tokenKey('el-cano')), 'new-token'); assert.equal(rememberedTenant(), 'el-cano');
    await apiFetch('/api/tenant/el-cano/logout', { method: 'POST' }); assert.equal(rememberedTenant(), '');
  } finally {
    globalThis.fetch = originalFetch;
    for (const [key, descriptor] of Object.entries(original)) { if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete globalThis[key]; }
  }
});
