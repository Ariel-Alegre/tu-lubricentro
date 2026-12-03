declare global { interface Window { TU_LUBRICENTRO_API_URL?: string } }
export const API_ORIGIN = ((typeof window !== 'undefined' && window.TU_LUBRICENTRO_API_URL) || process.env.NEXT_PUBLIC_API_URL || 'https://tu-lubricentro-production.up.railway.app').replace(/\/$/, '');

export function apiUrl(path: string) {
  return `${API_ORIGIN}${path.replace(/^\/api\/public\/lubricentros/, '/api/lubricentros')}`;
}

const memory = new Map<string, string>();
const tokenKey = (scope: string) => `tulubricentro:token:${scope}`;
export function readToken(scope: string) {
  if (typeof window === 'undefined') return '';
  try { return localStorage.getItem(tokenKey(scope)) || sessionStorage.getItem(tokenKey(scope)) || memory.get(scope) || ''; }
  catch { return memory.get(scope) || ''; }
}
function saveToken(scope: string, token: string) {
  memory.set(scope, token);
  try { localStorage.setItem(tokenKey(scope), token); }
  catch { try { sessionStorage.setItem(tokenKey(scope), token); } catch { /* Disponible hasta cerrar esta pestaña. */ } }
}
export function clearToken(scope: string) {
  memory.delete(scope);
  try { localStorage.removeItem(tokenKey(scope)); sessionStorage.removeItem(tokenKey(scope)); } catch { /* Navegador sin almacenamiento. */ }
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
