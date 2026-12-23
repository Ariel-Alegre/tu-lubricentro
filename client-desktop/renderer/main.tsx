import { createRoot } from 'react-dom/client';
import { useEffect, useState } from 'react';
import { Alert, Button, ConfigProvider, Form, Input, Spin } from 'antd';
import esES from 'antd/locale/es_ES';
import TenantPanel from '../../client/app/[slug]/admin/tenant-panel';
import TenantContent from '../../client/app/[slug]/admin/tenant-content';
import { apiFetch } from '../../client/app/lib/static-api';
import { installStaticNavigation, usePathname, useRouter } from '../../client/app/lib/static-navigation';
import { desktopTenantView } from '../../client/app/lib/tenant-navigation';
import type { DesktopSession } from '../../client/app/lib/desktop';
import '../../client/app/globals.css';
import '../../client/app/components/loading-view.css';
import './style.css';

function App() {
  const [session, setSession] = useState<DesktopSession | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const router = useRouter();
  const pathname = usePathname();
  useEffect(() => installStaticNavigation(), []);
  function enter(data: DesktopSession) {
    localStorage.setItem(`tulubricentro:token:tenant:${data.account.slug}`, data.token);
    localStorage.setItem('tulubricentro:last-tenant', data.account.slug);
    setSession(data);
    router.replace(desktopTenantView(location.pathname, data.account.slug) ? location.pathname : `/${data.account.slug}/admin`);
  }
  useEffect(() => {
    window.TU_LUBRICENTRO_DESKTOP!.bootstrap().then((data) => { if (data) enter(data); }).catch((cause) => setError(cause.message)).finally(() => setLoading(false));
  }, []); // La sesión local se reanuda al abrir la aplicación, sin consultar Railway.
  useEffect(() => {
    if (session && !pathname.startsWith('/login') && !desktopTenantView(pathname, session.account.slug)) router.replace(`/${session.account.slug}/admin`);
  }, [session, pathname, router]);
  async function login(values: { email: string; password: string }) {
    setBusy(true); setError('');
    try {
      if (!session) enter(await window.TU_LUBRICENTRO_DESKTOP!.activate(values.email, values.password));
      else {
        const response = await apiFetch('/api/tenant/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(values) });
        const data = await response.json(); if (!response.ok) throw new Error(data.message);
        enter({ account: session.account, token: data.token });
      }
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'No se pudo ingresar'); }
    finally { setBusy(false); }
  }
  if (loading) return <div className="desktop-welcome"><Spin size="large" description="Abriendo tus datos locales..." /></div>;
  if (!session || pathname.startsWith('/login')) return <div className="desktop-welcome"><main className="desktop-activation">
    <img src="/tu-lubricentro-logo.png" alt="" width="72" height="72" />
    <h1>{session ? 'Ingresá a tu lubricentro' : 'Tu lubricentro, en tu PC'}</h1>
    <p>{session ? 'Usá tu acceso local para continuar.' : 'Vinculá tu comercio una vez. Después podés trabajar sin Internet con tus clientes, productos y ventas.'}</p>
    {error && <Alert type="error" title={error} />}
    <Form layout="vertical" onFinish={login} disabled={busy} requiredMark={false}>
      <Form.Item label="Correo del comercio" name="email" rules={[{ required: true, type: 'email', message: 'Ingresá un correo válido' }]}><Input autoComplete="username" type="email" size="large" /></Form.Item>
      <Form.Item label="Contraseña" name="password" rules={[{ required: true, min: 6, message: 'Ingresá tu contraseña' }]}><Input.Password autoComplete="current-password" size="large" /></Form.Item>
      <Button type="primary" htmlType="submit" size="large" block loading={busy}>{session ? 'Ingresar' : 'Vincular y comenzar'}</Button>
    </Form>
    {!session && <><small>El administrador debe habilitar la versión de escritorio. La primera vinculación necesita Internet.</small><Button onClick={() => window.TU_LUBRICENTRO_DESKTOP!.restore().catch((cause) => setError(cause.message))}>Restaurar una copia de seguridad</Button></>}
  </main></div>;
  return <TenantPanel tenant={session.account}><TenantContent view="customers" /></TenantPanel>;
}
createRoot(document.getElementById('root')!).render(<ConfigProvider locale={esES} theme={{ token: { colorPrimary: '#155fa0', fontFamily: 'Arial, sans-serif', borderRadius: 8 } }}><App /></ConfigProvider>);
