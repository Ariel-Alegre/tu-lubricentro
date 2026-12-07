'use client';
import { Alert, Switch } from 'antd';
import { useState } from 'react';
import { apiFetch } from '../../lib/static-api';
import { useRouter } from '../../lib/static-navigation';
import type { Tenant } from '../../lib/tenant-session';
import { useTenantPanel } from './tenant-panel-context';

type Setting = 'showProductPrices' | 'showProductStock';
export default function ProductVisibility() {
  const { tenant, onCatalogSettingsUpdated } = useTenantPanel();
  const router = useRouter();
  const [saving, setSaving] = useState<Setting | null>(null);
  const [error, setError] = useState('');
  async function change(setting: Setting, checked: boolean) {
    setSaving(setting); setError('');
    try {
      const response = await apiFetch(`/api/tenant/${tenant.slug}/product-visibility`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ [setting]: checked }) });
      if (response.status === 401 || response.status === 403) { router.replace('/login/admin?reason=revoked'); return; }
      const data = await response.json();
      if (!response.ok) throw Error(data.message || 'No se pudo guardar la configuración');
      onCatalogSettingsUpdated(data as Tenant);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'No se pudo guardar la configuración'); }
    finally { setSaving(null); }
  }
  return <section className="product-visibility" aria-label="Visibilidad de productos en el perfil público">
    <div className="product-visibility-heading"><h2>Perfil público</h2><p>Elegí qué información de tus productos ven los visitantes. Los cambios se guardan automáticamente.</p></div>
    <div className="product-visibility-switches">
      <label htmlFor="show-product-prices"><span><strong>Mostrar precios</strong><small>Publicar el precio de venta.</small></span><Switch id="show-product-prices" checked={tenant.showProductPrices !== false} loading={saving === 'showProductPrices'} disabled={saving !== null} onChange={(checked) => void change('showProductPrices', checked)} /></label>
      <label htmlFor="show-product-stock"><span><strong>Mostrar stock</strong><small>Publicar las unidades disponibles.</small></span><Switch id="show-product-stock" checked={tenant.showProductStock === true} loading={saving === 'showProductStock'} disabled={saving !== null} onChange={(checked) => void change('showProductStock', checked)} /></label>
    </div>
    {error && <Alert type="error" showIcon title={error} />}
  </section>;
}
