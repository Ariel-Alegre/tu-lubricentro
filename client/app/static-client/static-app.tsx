'use client';
import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import { Alert, Button } from 'antd';
import { apiFetch, API_ORIGIN, readToken, rememberTenant } from '../lib/static-api';
import { installStaticNavigation, usePathname, useRouter } from '../lib/static-navigation';
import { tenantView } from '../lib/tenant-navigation';
import type { Tenant } from '../lib/tenant-session';
import type { Comercio } from '../[slug]/business-profile';
import type { SharedHistory } from '../lib/shared-history';
import LoadingView from '../components/loading-view';
import StaticRouteShell from './static-route-shell';
import Link from '../components/static-link';
import './static-app.css';
import { updateClientSeo } from '../lib/seo';

const Home = lazy(() => import('../page'));
const Directory = lazy(() => import('../lubricentros/page'));
const Plans = lazy(() => import('../planes/page'));
const Trial = lazy(() => import('../prueba-gratis/page'));
const TenantLogin = lazy(() => import('../login/admin/tenant-login'));
const RootLogin = lazy(() => import('../root/login/login-form'));
const RootPanel = lazy(() => import('../dashboard'));
const TenantPanel = lazy(() => import('../[slug]/admin/tenant-panel'));
const TenantContent = lazy(() => import('../[slug]/admin/tenant-content'));
const PublicProfile = lazy(() => import('../[slug]/public-profile'));
const CustomerAccess = lazy(() => import('../[slug]/login/customer-access'));
const History = lazy(() => import('../historial/[token]/shared-history'));
const DemoHistory = lazy(() => import('../historial/demo/page'));
const WhatsApp = lazy(() => import('../components/landing-whatsapp'));

function Session({ slug, children }: { slug?: string; children?: ReactNode }) {
  const router = useRouter();
  const [account, setAccount] = useState<Tenant | { email: string } | null>(null);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const scope = slug ? `tenant:${slug}` : 'root';
    if (!readToken(scope)) { router.replace(slug ? '/login/admin' : '/'); return; }
    const controller = new AbortController();
    apiFetch(slug ? `/api/tenant/${slug}/session` : '/api/admin/session', { signal: controller.signal }).then(async (response) => {
      if (response.status === 401 || response.status === 403) { router.replace(slug ? '/login/admin?reason=revoked' : '/'); return; }
      if (!response.ok) throw Error('No se pudo consultar tu acceso.');
      const data = await response.json();
      if (!controller.signal.aborted) { if (slug) rememberTenant(slug); setAccount(data); setError(''); }
    }).catch(() => { if (!controller.signal.aborted) setError('No hay conexión con el servidor. Reintentá en unos instantes.'); });
    return () => controller.abort();
  }, [slug, retry, router]);
  if (error) return <div className="static-error"><Alert type="warning" showIcon title={error} action={<Button onClick={() => { setError(''); setRetry((value) => value + 1); }}>Reintentar</Button>} /></div>;
  if (!account) return <LoadingView variant="panel" />;
  return slug ? <TenantPanel tenant={account as Tenant}><TenantContent view={tenantView(window.location.pathname.replace(/\/$/, ''), slug) || 'customers'} /></TenantPanel> : children;
}

function PublicBusiness({ slug, access = false }: { slug: string; access?: boolean }) {
  const [business, setBusiness] = useState<Comercio | null>(null);
  const [error, setError] = useState('');
  const [missing, setMissing] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    apiFetch(`/api/public/lubricentros/${slug}`, { signal: controller.signal }).then(async (response) => {
      if (response.status === 404) { if (!controller.signal.aborted) setMissing(true); return; }
      if (!response.ok) throw Error();
      const data = await response.json();
      if (!controller.signal.aborted) { setBusiness(data); setError(''); }
    }).catch(() => { if (!controller.signal.aborted) setError('No pudimos conectar con el lubricentro.'); });
    return () => controller.abort();
  }, [slug, retry]);
  if (missing) return <Missing />;
  if (error) return <div className="static-error"><Alert type="warning" showIcon title={error} action={<Button onClick={() => { setError(''); setRetry((value) => value + 1); }}>Reintentar</Button>} /></div>;
  if (!business) return <LoadingView variant={access ? 'access' : 'profile'} />;
  return access ? <CustomerAccess slug={slug} nombre={business.nombre} /> : <PublicProfile initial={business} socketUrl={API_ORIGIN} />;
}

function VehicleHistory({ slug, plate, token }: { slug?: string; plate?: string; token?: string }) {
  const [initial, setInitial] = useState<{ data: SharedHistory | null; error: string } | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    const path = token || `vehicle/${slug}/${plate!.toUpperCase()}`;
    apiFetch(`/api/history/${path}`, { signal: controller.signal }).then(async (response) => {
      if (response.status === 404) { if (!controller.signal.aborted) setInitial({ data: null, error: '' }); return; }
      if (!response.ok) throw Error();
      const data = await response.json();
      if (!controller.signal.aborted) setInitial({ data, error: '' });
    }).catch(() => { if (!controller.signal.aborted) setInitial({ data: null, error: 'No se pudo cargar el historial. Reintentá en unos instantes.' }); });
    return () => controller.abort();
  }, [slug, plate, token]);
  if (!initial) return <LoadingView variant="history" />;
  return <History slug={slug} plate={plate?.toUpperCase()} token={token} initial={initial.data} initialError={initial.error} socketUrl={API_ORIGIN} />;
}

function RootAccess() {
  const router = useRouter();
  useEffect(() => {
    if (!readToken('root')) return;
    const controller = new AbortController();
    apiFetch('/api/admin/session', { signal: controller.signal }).then((response) => { if (response.ok && !controller.signal.aborted) router.replace('/admin'); }).catch(() => {});
    return () => controller.abort();
  }, [router]);
  return <RootLogin />;
}

function Missing() {
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      updateClientSeo('/404');
      document.title = 'Página no encontrada | Tu Lubricentro';
      document.head.querySelector('meta[name="robots"]')?.setAttribute('content', 'noindex, nofollow');
    });
    return () => cancelAnimationFrame(frame);
  }, []);
  return <div className="static-missing"><h1>Página no encontrada</h1><p>Revisá la dirección o volvé al inicio.</p><Link href="/">Volver al inicio</Link></div>;
}

export default function StaticApp({ initialPath = '' }: { initialPath?: string }) {
  const path = usePathname(initialPath);
  useEffect(installStaticNavigation, []);
  useEffect(() => {
    if (!path) return;
    updateClientSeo(path);
    const privateTitles: Record<string, string> = { '/login/admin': 'Acceso de lubricentros | Tu Lubricentro', '/root/login': 'Acceso de administrador raíz | Tu Lubricentro', '/admin': 'Panel raíz | Tu Lubricentro' };
    if (privateTitles[path]) document.title = privateTitles[path];
    if (path === '/historial/demo') document.title = 'Historial de demostración | Tu Lubricentro';
    if (window.location.hash) requestAnimationFrame(() => requestAnimationFrame(() => document.getElementById(decodeURIComponent(window.location.hash.slice(1)))?.scrollIntoView()));
  }, [path]);
  if (!path) return <StaticRouteShell initialPath={initialPath} path={path}><LoadingView /></StaticRouteShell>;
  let content: ReactNode;
  let variant: 'site' | 'profile' | 'panel' | 'login' | 'access' | 'history' = 'site';
  if (path === '/') content = <Home />;
  else if (path === '/lubricentros') content = <Directory />;
  else if (path === '/planes') content = <Plans />;
  else if (path === '/prueba-gratis') content = <Trial />;
  else if (path === '/historial/demo') { variant = 'history'; content = <DemoHistory />; }
  else if (path === '/login/admin') { variant = 'login'; content = <><TenantLogin /><WhatsApp /></>; }
  else if (path === '/root/login') { variant = 'access'; content = <RootAccess />; }
  else if (path === '/admin') { variant = 'panel'; content = <Session key="root"><RootPanel /></Session>; }
  else {
    const parts = path.split('/').filter(Boolean);
    const slug = parts[0];
    const valid = /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug || '') && slug.length <= 63 && !['root', 'login', 'api', 'admin', 'lubricentros', 'prueba-gratis', 'planes', 'historial'].includes(slug);
    if (parts[0] === 'historial' && parts.length === 2 && /^[a-f0-9]{64}$/.test(parts[1])) { variant = 'history'; content = <VehicleHistory key={parts[1]} token={parts[1]} />; }
    else if (valid && parts[1] === 'admin' && tenantView(path, slug)) { variant = 'panel'; content = <Session key={slug} slug={slug} />; }
    else if (valid && parts.length === 1) { variant = 'profile'; content = <PublicBusiness key={slug} slug={slug} />; }
    else if (valid && parts[1] === 'login' && parts.length === 2) { variant = 'access'; content = <PublicBusiness key={`${slug}:login`} slug={slug} access />; }
    else if (valid && parts.length === 2 && /^[a-z0-9]{5,10}$/i.test(parts[1])) { variant = 'history'; content = <VehicleHistory key={`${slug}:${parts[1]}`} slug={slug} plate={parts[1]} />; }
    else content = <Missing />;
  }
  return <StaticRouteShell initialPath={initialPath} path={path}><Suspense fallback={<LoadingView variant={variant} />}>{content}</Suspense></StaticRouteShell>;
}
