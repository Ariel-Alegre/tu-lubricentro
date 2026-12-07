'use client';
import { apiFetch as fetch } from '../../lib/static-api';
import { ContentSkeleton } from '../../components/loading-view';

import { Alert, Button } from 'antd';
import { PlusOutlined, ShoppingOutlined } from '@ant-design/icons';
import { useEffect, useState } from 'react';
import { useRouter } from '../../lib/static-navigation';
import ProductVisibility from './product-visibility';
import type { Product } from '../../lib/products';

export default function ProfileProducts({ slug, nombre, version, imageVersion, onCreateProduct }: { slug: string; nombre: string; version: number; imageVersion: number; onCreateProduct: () => void }) {
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const router = useRouter();
  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/tenant/${slug}/products`, { cache: 'no-store', signal: controller.signal }).then(async (response) => {
      const data = await response.json();
      if (response.status === 401 || response.status === 403) { router.replace('/login/admin?reason=revoked'); router.refresh(); return; }
      if (!response.ok) throw new Error(data.message || 'No se pudieron cargar los productos');
      if (!controller.signal.aborted) { setProducts(data); setError(''); }
    }).catch((cause) => { if (!controller.signal.aborted) setError(cause.message); }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [slug, version, retry, router]);

  return <section className="business-card profile-products">
    <div className="profile-products-heading"><h2>Productos del perfil público</h2><div className="profile-products-actions"><Button icon={<ShoppingOutlined />} href={`/${slug}/admin/productos`}>Administrar productos</Button><Button type="primary" icon={<PlusOutlined />} onClick={onCreateProduct}>Nuevo producto</Button></div></div>
    <p className="business-intro">Configurá cómo se muestran los productos de {nombre} a tus clientes.</p>
    {error ? <Alert type="error" showIcon title={error} action={<Button onClick={() => { setLoading(true); setRetry((value) => value + 1); }}>Reintentar</Button>} /> : loading ? <ContentSkeleton variant="cards" /> : <ProductVisibility products={products} imageVersion={imageVersion + version} />}
  </section>;
}
