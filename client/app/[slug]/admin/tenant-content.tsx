'use client';
import BusinessProfile from '../business-profile';
import ProductsPanel from './products-panel';
import CustomersPanel from './customers-panel';
import ServicesPanel from './services-panel';
import ContactPanel from './contact-panel';
import HoursPanel from './hours-panel';
import SalesPanel from './sales-panel';
import StatisticsPanel from './statistics-panel';
import SupplierOrdersPanel from './supplier-orders-panel';
import { useTenantPanel } from './tenant-panel-context';
import { usePathname } from '../../lib/static-navigation';
import { desktopTenantView, tenantView, type TenantView } from '../../lib/tenant-navigation';
import { useEffect } from 'react';

const titles: Record<TenantView, string> = { profile: 'Mi lubricentro', products: 'Productos', orders: 'Pedidos a proveedores', customers: 'Clientes e historial', services: 'Servicios', contact: 'Contactanos y encontranos', hours: 'Horario de atención', sales: 'Ventas', statistics: 'Estadísticas' };

export default function TenantContent({ view: initialView }: { view: TenantView }) {
  const panel = useTenantPanel();
  const { tenant, onOpenMenu, onLogout } = panel;
  const pathname = usePathname();
  const desktop = typeof window !== 'undefined' && Boolean(window.TU_LUBRICENTRO_DESKTOP);
  const view = desktop ? desktopTenantView(pathname, tenant.slug) ?? 'customers' : tenantView(pathname, tenant.slug) ?? initialView;
  const stockOnly = pathname.replace(/\/$/, '').endsWith('/productos/sin-stock');
  useEffect(() => { document.title = `${stockOnly ? 'Productos sin stock' : titles[view]} | Tu Lubricentro`; }, [view, stockOnly]);
  if (view === 'contact') return <ContactPanel />;
  if (view === 'hours') return <HoursPanel />;
  if (view === 'sales') return <SalesPanel />;
  if (view === 'statistics') return <StatisticsPanel />;
  if (view === 'orders') return <SupplierOrdersPanel />;
  if (view === 'services') return <ServicesPanel slug={tenant.slug} nombre={tenant.nombre} version={panel.catalogVersion} onOpenMenu={onOpenMenu} onLogout={onLogout} />;
  if (view === 'products') return <ProductsPanel slug={tenant.slug} nombre={tenant.nombre} version={panel.catalogVersion} onOpenMenu={onOpenMenu} onLogout={onLogout} stockOnly={stockOnly} createRequested={panel.createProductRequested} onCreationHandled={panel.onProductCreationHandled} />;
  if (view === 'customers') return <CustomersPanel slug={tenant.slug} nombre={tenant.nombre} version={panel.customersVersion} catalogVersion={panel.catalogVersion} onOpenMenu={onOpenMenu} onLogout={onLogout} />;
  return <BusinessProfile comercio={tenant} editor={panel} />;
}
