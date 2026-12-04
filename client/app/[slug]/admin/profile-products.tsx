'use client';
import { apiFetch as fetch } from '../../lib/static-api';
import { ContentSkeleton } from '../../components/loading-view';

import { Alert, Button, Empty, Pagination, Tag } from 'antd';
import { PlusOutlined } from '@ant-design/icons';
import { useEffect, useState } from 'react';
import { useRouter } from '../../lib/static-navigation';
import ProductDetails from '../../components/product-details';
import ProductPhoto from '../../components/product-photo';
import { formatPrice, type Product } from '../../lib/products';

export default function ProfileProducts({ slug, nombre, version, imageVersion, onCreateProduct }: { slug: string; nombre: string; version: number; imageVersion: number; onCreateProduct: () => void }) {
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [page, setPage] = useState(1);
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

  const currentPage = Math.min(page, Math.max(1, Math.ceil(products.length / 12)));
  const visibleProducts = products.slice((currentPage - 1) * 12, currentPage * 12);
  return <section className="business-card profile-products">
    <div className="profile-products-heading"><h2>Productos de {nombre}</h2><Button type="primary" icon={<PlusOutlined />} onClick={onCreateProduct}>Nuevo producto</Button></div>
    {error ? <Alert type="error" showIcon title={error} action={<Button onClick={() => { setLoading(true); setRetry((value) => value + 1); }}>Reintentar</Button>} /> : loading ? <ContentSkeleton variant="cards" /> : products.length ? <div className="business-services-grid">{visibleProducts.map((product) => <article className="business-service business-product" key={product.id}>
      <ProductPhoto slug={slug} product={product} version={imageVersion + version} className="product-photo-large" />
      <h3>{product.nombre}</h3><ProductDetails product={product} />{product.descripcion && <p>{product.descripcion}</p>}
      <strong className="business-product-price">{formatPrice(product.precio)} <small>ARS</small></strong>
      <Tag color={product.stock ? 'blue' : 'red'}>{product.stock ? `${product.stock.toLocaleString('es-AR')} ${product.stock === 1 ? 'unidad' : 'unidades'}` : 'Sin stock'}</Tag>
    </article>)}</div> : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Todavía no agregaste productos." />}
    <Pagination current={currentPage} pageSize={12} total={products.length} onChange={setPage} showSizeChanger={false} hideOnSinglePage style={{ marginTop: 24 }} />
  </section>;
}
