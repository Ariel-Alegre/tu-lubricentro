export type TenantView = 'profile' | 'products' | 'orders' | 'customers' | 'services' | 'contact' | 'hours' | 'sales' | 'statistics';

export function tenantView(pathname: string, slug: string): TenantView | undefined {
  const base = `/${slug}/admin`;
  const routes: Record<string, TenantView> = {
    [base]: 'customers',
    [`${base}/clientes`]: 'customers',
    [`${base}/productos`]: 'products',
    [`${base}/productos/sin-stock`]: 'products',
    [`${base}/pedidos-proveedores`]: 'orders',
    [`${base}/ventas`]: 'sales',
    [`${base}/estadisticas`]: 'statistics',
    [`${base}/servicios`]: 'services',
    [`${base}/contacto`]: 'contact',
    [`${base}/horarios`]: 'hours',
    [`${base}/mi-lubricentro`]: 'profile',
  };
  return routes[pathname.replace(/\/$/, '')];
}

export function desktopTenantView(pathname: string, slug: string): TenantView | undefined {
  const view = tenantView(pathname, slug);
  return view && !['profile', 'contact', 'hours'].includes(view) ? view : undefined;
}
