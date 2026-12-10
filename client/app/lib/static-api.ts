declare global { interface Window { TU_LUBRICENTRO_API_URL?: string } }
export const API_ORIGIN = ((typeof window !== 'undefined' && window.TU_LUBRICENTRO_API_URL) || process.env.NEXT_PUBLIC_API_URL || 'https://tu-lubricentro-production.up.railway.app').replace(/\/$/, '');

export function apiUrl(path: string) {
  return `${API_ORIGIN}${path.replace(/^\/api\/public\/lubricentros/, '/api/lubricentros')}`;
}

const memory = new Map<string, string>();
const tokenKey = (scope: string) => `tulubricentro:token:${scope}`;
const lastTenantKey = 'tulubricentro:last-tenant';
let lastTenant: string | null = null;
const validSlug = (value: unknown): value is string => typeof value === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value) && value.length <= 120;
function storedValue(key: string): string | null {
  if (typeof window === 'undefined') return null;
  for (const storage of ['localStorage', 'sessionStorage'] as const) {
    try { const value = window[storage].getItem(key); if (value !== null) return value; } catch {}
  }
  return null;
}
function rememberSlug(slug: string) {
  lastTenant = slug;
  try { localStorage.setItem(lastTenantKey, slug); }
  catch { try { sessionStorage.setItem(lastTenantKey, slug); } catch {} }
}
export function rememberTenant(slug: string) {
  if (validSlug(slug) && readToken(`tenant:${slug}`)) rememberSlug(slug);
}
export function rememberedTenant(): string {
  if (typeof window === 'undefined') return '';
  const saved = storedValue(lastTenantKey) ?? lastTenant;
  // An empty saved value marks an explicit logout/revocation. Do not resume
  // another account on a shared device in that case.
  if (saved !== null) return validSlug(saved) && readToken(`tenant:${saved}`) ? saved : '';
  const candidates = new Set<string>();
  for (const location of ['localStorage', 'sessionStorage'] as const) {
    try {
      const storage = window[location];
      for (let index = 0; index < storage.length; index++) {
        const key = storage.key(index) || '', prefix = tokenKey('tenant:');
        const slug = key.startsWith(prefix) ? key.slice(prefix.length) : '';
        if (validSlug(slug) && readToken(`tenant:${slug}`)) candidates.add(slug);
      }
    } catch {}
  }
  for (const scope of memory.keys()) {
    const slug = scope.startsWith('tenant:') ? scope.slice(7) : '';
    if (validSlug(slug) && readToken(scope)) candidates.add(slug);
  }
  // Existing users with one stored session can resume without signing in again.
  return candidates.size === 1 ? [...candidates][0] : '';
}
export function readToken(scope: string) {
  if (typeof window === 'undefined') return '';
  return storedValue(tokenKey(scope)) || memory.get(scope) || '';
}
function saveToken(scope: string, token: string) {
  memory.set(scope, token);
  try { localStorage.setItem(tokenKey(scope), token); }
  catch { try { sessionStorage.setItem(tokenKey(scope), token); } catch { /* Disponible hasta cerrar esta pestaña. */ } }
  if (scope.startsWith('tenant:')) rememberTenant(scope.slice(7));
}
export function clearToken(scope: string) {
  memory.delete(scope);
  for (const location of ['localStorage', 'sessionStorage'] as const) {
    try { window[location].removeItem(tokenKey(scope)); } catch { /* Navegador sin almacenamiento. */ }
  }
  if (scope.startsWith('tenant:')) {
    const saved = storedValue(lastTenantKey) ?? lastTenant;
    if (!saved || saved === scope.slice(7)) rememberSlug('');
  }
}

export async function apiFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const path = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
  if (!path.startsWith('/api/')) return globalThis.fetch(input, init);
  const tenant = path.match(/^\/api\/tenant\/([^/?]+)\//)?.[1];
  const scope = path.startsWith('/api/admin/') ? 'root' : tenant ? `tenant:${tenant}` : '';
  const method = (init?.method || 'GET').toUpperCase();
  if (method === 'POST' && /\/logout$/.test(path) && scope) {
    clearToken(scope);
    return Response.json({ ok: true });
  }
  const headers = new Headers(init?.headers);
  const token = scope ? readToken(scope) : '';
  if (token && !headers.has('Authorization')) headers.set('Authorization', `Bearer ${token}`);
  const response = await globalThis.fetch(apiUrl(path), { ...init, headers, credentials: 'omit' });
  if (response.ok && method === 'POST' && /\/login$/.test(path)) {
    const data = await response.clone().json();
    if (typeof data.token === 'string') saveToken(path.startsWith('/api/admin/') ? 'root' : `tenant:${data.slug || tenant}`, data.token);
  }
  if (scope && (response.status === 401 || response.status === 403)) clearToken(scope);
  if (scope && response.ok && method === 'POST' && /\/password$/.test(path)) clearToken(scope);
  if (response.ok && /\/socket$/.test(path)) {
    const data = await response.json();
    return Response.json({ ...data, url: API_ORIGIN }, { status: response.status });
  }
  return response;
}
