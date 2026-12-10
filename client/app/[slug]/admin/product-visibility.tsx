'use client';
import { Alert, Switch } from 'antd';
import { useState } from 'react';
import { apiFetch } from '../../lib/static-api';
import { useRouter } from '../../lib/static-navigation';
import type { Tenant } from '../../lib/tenant-session';
import { useTenantPanel } from './tenant-panel-context';
import type { Product } from '../../lib/products';
import PublicProductCard from '../../components/public-product-card';
import './product-visibility.css';

type Setting = 'showProductPrices' | 'showProductStock';
export default function ProductVisibility({ products, imageVersion }: { products: Product[]; imageVersion: number }) {
  const { tenant, onCatalogSettingsUpdated } = useTenantPanel();
  const router = useRouter();
  const [pending, setPending] = useState<{ setting: Setting; checked: boolean } | null>(null);
  const saving = pending?.setting ?? null;
  const showPrices = pending?.setting === 'showProductPrices' ? pending.checked : tenant.showProductPrices !== false;
  const showStock = pending?.setting === 'showProductStock' ? pending.checked : tenant.showProductStock === true;
  const previewProducts: Product[] = products.length ? products.filter((product) => (product.stock ?? 0) > 0).slice(0, 2) : [{ id: 'example', nombre: 'Producto de ejemplo', descripcion: 'Así se verá un producto de tu catálogo.', precio: '15000', stock: 10 }];
  const [error, setError] = useState('');
  async function change(setting: Setting, checked: boolean) {
    setPending({ setting, checked }); setError('');
    try {
      const response = await apiFetch(`/api/tenant/${tenant.slug}/product-visibility`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ [setting]: checked }) });
      if (response.status === 401 || response.status === 403) { router.replace('/login/admin?reason=revoked'); return; }
      const data = await response.json();
      if (!response.ok) throw Error(data.message || 'No se pudo guardar la configuración');
      onCatalogSettingsUpdated(data as Tenant);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'No se pudo guardar la configuración'); }
    finally { setPending(null); }
  }
  return <section className="product-visibility" aria-label="Visibilidad de productos en el perfil público">
    <div className="product-visibility-heading"><h2>Perfil público</h2><p>Elegí qué información de tus productos ven los visitantes. Los cambios se guardan automáticamente.</p></div>
    <div className="product-visibility-switches">
      <label htmlFor="show-product-prices"><span><strong>Mostrar precios</strong><small>Publicar el precio de venta.</small></span><Switch id="show-product-prices" checked={showPrices} loading={saving === 'showProductPrices'} disabled={saving !== null} onChange={(checked) => void change('showProductPrices', checked)} /></label>
      <label htmlFor="show-product-stock"><span><strong>Mostrar stock</strong><small>Publicar las unidades disponibles.</small></span><Switch id="show-product-stock" checked={showStock} loading={saving === 'showProductStock'} disabled={saving !== null} onChange={(checked) => void change('showProductStock', checked)} /></label>
    </div>
    <div className="product-visibility-preview" aria-label="Vista previa del catálogo público">
      <div className="product-visibility-preview-heading"><h3>Vista previa</h3><span>{products.length ? 'Así lo ven tus clientes' : 'Ejemplo ilustrativo'}</span></div>
      {products.length > 0 && previewProducts.length === 0 && <p>Los productos sin stock no aparecen en el perfil público.</p>}
      <div className="product-visibility-preview-grid">{previewProducts.map((product) => <PublicProductCard key={product.id} product={product} slug={tenant.slug} nombre={tenant.nombre} imageVersion={imageVersion} showPrices={showPrices} showStock={showStock} preview />)}</div>
    </div>
    {error && <Alert type="error" showIcon title={error} />}
  </section>;
}
