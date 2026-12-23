'use client';
import { apiFetch as fetch } from '../../lib/static-api';
import { Alert, Button, ConfigProvider, Drawer, Menu } from 'antd';
import { AppstoreOutlined, ShoppingOutlined, ShoppingCartOutlined, UnorderedListOutlined, BarChartOutlined, TeamOutlined, ToolOutlined, LockOutlined, SettingOutlined, EnvironmentOutlined, ClockCircleOutlined } from '@ant-design/icons';
import Image from 'next/image';
import { useEffect, useState, type ReactNode } from 'react';
import { usePathname, useRouter } from '../../lib/static-navigation';
import { io, Socket } from 'socket.io-client';
import type { Tenant } from '../../lib/tenant-session';
import './tenant-panel.css';
import '../lubricentro.css';
import { TenantPanelContext } from './tenant-panel-context';
import ChangePassword from './change-password';
import DesktopControls from '../../components/desktop-controls';
import { desktopTenantView, tenantView } from '../../lib/tenant-navigation';

export default function TenantPanel({ tenant: initialTenant, children }: { tenant: Tenant; children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [tenant, setTenant] = useState(initialTenant);
  const [imageVersion, setImageVersion] = useState(0);
  const [customersVersion, setCustomersVersion] = useState(0);
  const [catalogVersion, setCatalogVersion] = useState(0);
  const [activeTab, setActiveTab] = useState('servicios');
  const [createProductRequested, setCreateProductRequested] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);
  // El acceso se valida contra la API antes de montar el panel.
  const [accessAllowed, setAccessAllowed] = useState(true);
  const [error, setError] = useState('');
  const slug = initialTenant.slug;
  const desktop = typeof window !== 'undefined' && Boolean(window.TU_LUBRICENTRO_DESKTOP);
  const viewFor = desktop ? desktopTenantView : tenantView;
  const view = viewFor(pathname, slug) ?? (desktop ? 'customers' : 'profile');

  function navigate(path: string) {
    // Todas las secciones comparten el panel y consultan sus datos con la sesión vigente.
    // La navegación local conserva el panel y su conexión en tiempo real.
    if (!viewFor(path, slug)) return;
    if (window.location.pathname !== path) router.push(path, { scroll: false });
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  useEffect(() => {
    let cancelled = false;
    let revoked = false;
    let temporaryError = false;
    let validating = false;
    let validateAgain = false;
    let socket: Socket | undefined;
    async function revoke(reason = 'revoked') {
      if (cancelled || revoked) return;
      revoked = true;
      setAccessAllowed(false);
      socket?.disconnect();
      try { await fetch(`/api/tenant/${slug}/logout`, { method: 'POST' }); }
      catch { /* El servidor ya invalidó la sesión; continuar fuera del panel. */ }
      finally { if (!cancelled) { router.replace(`/login/admin?reason=${reason === 'password-changed' ? reason : 'revoked'}`); router.refresh(); } }
    }
    async function ticket() {
      const response = await fetch(`/api/tenant/${slug}/socket`, { method: 'POST', cache: 'no-store' });
      if (response.status === 401 || response.status === 403) { await revoke(); throw new Error('Acceso revocado'); }
      if (!response.ok) throw new Error('No se pudo verificar la conexión');
      return response.json() as Promise<{ ticket: string; url: string }>;
    }
    async function start() {
      try {
        const initial = await ticket();
        if (cancelled || revoked) return;
        let firstTicket = initial.ticket;
        socket = io(initial.url, {
          transports: ['websocket'], autoConnect: false,
          auth: async (callback) => {
            try {
              const data = firstTicket ? { ticket: firstTicket } : await ticket();
              firstTicket = ''; temporaryError = false;
              if (!cancelled && !revoked) callback({ ticket: data.ticket });
            } catch {
              temporaryError = true;
              if (!cancelled && !revoked) callback({ ticket: '' });
            }
          },
        });
        socket.on('session:ready', (account: Tenant) => {
          if (!cancelled && !revoked && account.id === initialTenant.id && account.slug === slug) {
            setTenant(account); setError('');
            setCustomersVersion((value) => value + 1);
            setCatalogVersion((value) => value + 1); setImageVersion((value) => value + 1);
          }
        });
        socket.on('session:revoked', revoke);
        socket.on('customers:changed', () => { if (!cancelled && !revoked) setCustomersVersion((value) => value + 1); });
        socket.on('catalog:changed', () => { if (!cancelled && !revoked) setCatalogVersion((value) => value + 1); });
        socket.on('profile:changed', async () => { await validate(); if (!cancelled && !revoked) setImageVersion((value) => value + 1); });
        socket.on('disconnect', () => { if (!cancelled && !revoked) setError('Reconectando las actualizaciones en tiempo real...'); });
        socket.on('connect_error', (cause) => {
          if (cancelled || revoked) return;
          const status = (cause as Error & { data?: { status?: number } }).data?.status;
          if (!temporaryError && (status === 401 || status === 403)) { void revoke(); return; }
          setError('No hay conexión en tiempo real. Reintentando...');
        });
        socket.connect();
      } catch {
        if (!cancelled && !revoked) setError('No se pudieron conectar las actualizaciones en tiempo real. Recargá para reintentar.');
      }
    }
    // Consultar al cambiar el perfil, o como respaldo si el socket está desconectado.
    async function validate() {
      if (cancelled || revoked) return;
      if (validating) { validateAgain = true; return; }
      validating = true;
      try {
        const response = await fetch(`/api/tenant/${slug}/session`, { cache: 'no-store' });
        if (response.status === 401 || response.status === 403) { await revoke(); return; }
        if (!response.ok) return;
        const account: Tenant = await response.json();
        if (!cancelled && !revoked) setTenant(account);
      } catch { /* Una caída temporal no invalida la sesión ya validada por el servidor. */ }
      finally {
        validating = false;
        if (validateAgain) { validateAgain = false; void validate(); }
      }
    }
    const validateDisconnected = () => { if (!socket?.connected) void validate(); };
    void start();
    const timer = window.setInterval(validateDisconnected, 60000);
    window.addEventListener('focus', validateDisconnected);
    return () => { cancelled = true; clearInterval(timer); window.removeEventListener('focus', validateDisconnected); socket?.disconnect(); };
  }, [slug, initialTenant.id, router]);

  async function logout() {
    setAccessAllowed(false);
    try {
      const response = await fetch(`/api/tenant/${slug}/logout`, { method: 'POST' });
      if (!response.ok) throw new Error();
      router.replace('/login/admin'); router.refresh();
    } catch { setAccessAllowed(true); setError('No se pudo cerrar sesión. Reintentá.'); }
  }

  const navigation = <>
    <div className="tenant-brand"><Image src="/tu-lubricentro-logo.png" alt="" width={44} height={44} /><strong>Tu Lubricentro</strong></div>
    <Menu theme="light" className="tenant-navigation-menu" mode="inline" selectedKeys={view === 'profile' ? [] : [view === 'products' ? 'productos' : view === 'orders' ? 'orders' : view === 'statistics' ? 'estadisticas' : view === 'sales' ? 'ventas' : view === 'customers' ? 'clientes' : view === 'contact' ? 'contacto' : view === 'hours' ? 'horarios' : 'servicios']} onClick={({ key }) => {
      setMobileMenuOpen(false);
      if (key === 'productos') navigate(`/${slug}/admin/productos`);
      else if (key === 'orders') navigate(`/${slug}/admin/pedidos-proveedores`);
      else if (key === 'ventas') navigate(`/${slug}/admin/ventas`);
      else if (key === 'estadisticas') navigate(`/${slug}/admin/estadisticas`);
      else if (key === 'clientes') navigate(`/${slug}/admin`);
      else if (key === 'servicios') navigate(`/${slug}/admin/servicios`);
      else if (key === 'contacto') navigate(`/${slug}/admin/contacto`);
      else if (key === 'horarios') navigate(`/${slug}/admin/horarios`);
      else if (key === 'password') setPasswordOpen(true);
    }} items={[
      { key: 'clientes', label: 'Clientes', icon: <TeamOutlined /> },
      { key: 'productos', label: 'Productos', icon: <ShoppingOutlined /> },
      { key: 'orders', label: 'Pedidos a proveedores', icon: <UnorderedListOutlined />, className: 'tenant-contact-menu-item' },
      { key: 'ventas', label: 'Ventas', icon: <ShoppingCartOutlined /> },
      { key: 'estadisticas', label: 'Estadísticas', icon: <BarChartOutlined /> },
      { key: 'servicios', label: 'Servicios', icon: <ToolOutlined /> },
      ...(!desktop ? [
        { key: 'contacto', label: 'Contactanos y encontranos', icon: <EnvironmentOutlined />, className: 'tenant-contact-menu-item' },
        { key: 'horarios', label: 'Horario de atención', icon: <ClockCircleOutlined /> },
      ] : []),
      { key: 'configuracion', label: 'Configuración', icon: <SettingOutlined />, children: [
        { key: 'password', label: 'Cambiar contraseña', icon: <LockOutlined /> },
      ] },
    ]} />
    <div className="tenant-sidebar-bottom">
      {!desktop && <Menu theme="light" className="tenant-navigation-menu" mode="inline" selectedKeys={view === 'profile' ? ['inicio'] : []} onClick={() => {
        setMobileMenuOpen(false);
        setActiveTab('servicios');
        if (view !== 'profile') navigate(`/${slug}/admin/mi-lubricentro`);
      }} items={[{ key: 'inicio', label: 'Mi lubricentro', icon: <AppstoreOutlined /> }]} />}
      <div className="tenant-sidebar-footer"><strong>{tenant.nombre}</strong><span>Panel administrativo</span></div>
    </div>
  </>;

  return <ConfigProvider theme={{ token: { colorPrimary: '#155fa0' } }}>
    {error && accessAllowed && <Alert type="warning" title={error} showIcon action={<Button onClick={() => window.location.reload()}>Recargar</Button>} />}
    <div className="tenant-shell" hidden={!accessAllowed} inert={!accessAllowed} style={!accessAllowed ? { display: 'none' } : undefined}>
      <aside className="tenant-sidebar tenant-admin-sidebar" aria-label="Menú administrativo">{navigation}</aside>
      <Drawer placement="left" size={270} title="Menú administrativo" open={mobileMenuOpen} onClose={() => setMobileMenuOpen(false)} styles={{ body: { padding: 0, display: 'flex', flexDirection: 'column' } }}>{navigation}</Drawer>
      <TenantPanelContext.Provider value={{ tenant, imageVersion, customersVersion, catalogVersion, activeTab, createProductRequested, onCreateProduct: () => { setCreateProductRequested(true); navigate(`/${slug}/admin/productos`); }, onProductCreationHandled: () => setCreateProductRequested(false), onTabChange: (tab) => {
          if (tab === 'servicios') navigate(`/${slug}/admin/${tab}`);
          else setActiveTab(tab);
        }, onOpenMenu: () => setMobileMenuOpen(true), onLogout: logout, onCatalogSettingsUpdated: setTenant, onImageUpdated: (account) => {
          setTenant(account); setImageVersion((current) => current + 1);
        } }}>
        <div className="tenant-main"><DesktopControls />{children}</div>
      </TenantPanelContext.Provider>
    </div>
    <ChangePassword slug={slug} open={passwordOpen && accessAllowed} onClose={() => setPasswordOpen(false)} />
  </ConfigProvider>;
}
