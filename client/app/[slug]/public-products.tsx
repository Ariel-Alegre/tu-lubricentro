'use client';

import { useDeferredValue, useMemo, useState } from 'react';
import { Button, Empty, Input, Pagination, Select, Tag } from 'antd';
import { SearchOutlined, ShoppingOutlined, WhatsAppOutlined } from '@ant-design/icons';
import { formatPrice, productTitle, searchProducts, type PublicProduct } from '../lib/products';
import ProductDetails from '../components/product-details';
import ProductPhoto from '../components/product-photo';
import './public-products.css';

export default function PublicProducts({ products, slug, nombre, whatsappNumber, imageVersion, showPrices = true, showStock = false }: { products: PublicProduct[]; slug: string; nombre: string; whatsappNumber: string; imageVersion: number; showPrices?: boolean; showStock?: boolean }) {
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const [page, setPage] = useState(1);
  const [brand, setBrand] = useState<string>();
  const [order, setOrder] = useState('nombre');
  const effectiveOrder = showPrices ? order : 'nombre';
  const brands = useMemo(() => [...new Set(products.map((product) => product.marca?.trim()).filter((value): value is string => Boolean(value)))].sort((a, b) => a.localeCompare(b, 'es')), [products]);
  const filtered = useMemo(() => searchProducts(products, deferredSearch).filter((product) => !brand || product.marca?.trim() === brand).sort((a, b) => {
    const price = Number(a.precio) - Number(b.precio);
    return (effectiveOrder === 'precio-asc' ? price : effectiveOrder === 'precio-desc' ? -price : 0) || productTitle(a).localeCompare(productTitle(b), 'es');
  }), [products, deferredSearch, brand, effectiveOrder]);
  const currentPage = Math.min(page, Math.max(1, Math.ceil(filtered.length / 12)));
  const visibleProducts = filtered.slice((currentPage - 1) * 12, currentPage * 12);
  const reset = () => { setSearch(''); setBrand(undefined); setOrder('nombre'); setPage(1); };
  const contact = (text: string) => `https://wa.me/${whatsappNumber}?text=${encodeURIComponent(text)}`;

  return <section className="business-card public-products">
    <h2>Productos de {nombre}</h2>
    {products.length ? <>
      <div className="public-products-controls">
        <label className="public-products-search"><span>Buscar producto</span><Input prefix={<SearchOutlined />} allowClear value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} placeholder="Nombre, marca, referencia o vehículo" aria-label="Buscar en los productos del comercio" /></label>
        <label><span>Marca</span><Select value={brand} onChange={(value) => { setBrand(value); setPage(1); }} allowClear placeholder="Todas las marcas" aria-label="Filtrar productos por marca" options={brands.map((value) => ({ value, label: value }))} /></label>
        <label><span>Ordenar por</span><Select value={effectiveOrder} onChange={(value) => { setOrder(value); setPage(1); }} aria-label="Ordenar productos" options={[{ value: 'nombre', label: 'Nombre: A a Z' }, ...(showPrices ? [{ value: 'precio-asc', label: 'Menor precio' }, { value: 'precio-desc', label: 'Mayor precio' }] : [])]} /></label>
      </div>
      <div className="public-products-results"><p role="status">{filtered.length} de {products.length} {products.length === 1 ? 'producto' : 'productos'}</p>{(search || brand || effectiveOrder !== 'nombre') && <Button type="link" onClick={reset}>Limpiar filtros</Button>}</div>
      {filtered.length ? <div className="business-services-grid">{visibleProducts.map((product) => <article className="business-service business-product" key={product.id}>
        <ProductPhoto slug={slug} product={product} version={imageVersion} className="product-photo-large" /><h3>{product.nombre}</h3><ProductDetails product={product} />{product.descripcion && <p>{product.descripcion}</p>}{showPrices && product.precio != null && <strong className="business-product-price">{formatPrice(product.precio)} <small>ARS</small></strong>}{showStock && product.stock != null && <Tag className="business-product-stock" color={product.stock > 0 ? 'blue' : 'red'}>{product.stock > 0 ? `Stock: ${product.stock.toLocaleString('es-AR')} ${product.stock === 1 ? 'unidad' : 'unidades'}` : 'Sin stock'}</Tag>}<Button icon={<WhatsAppOutlined />} href={contact(`Hola ${nombre}, quisiera consultar por el producto: ${productTitle(product)}.`)} target="_blank" rel="noreferrer">Consultar producto</Button>
      </article>)}</div> : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="No encontramos productos con esa búsqueda y marca."><Button onClick={reset}>Ver todos los productos</Button></Empty>}
      <Pagination current={currentPage} pageSize={12} total={filtered.length} onChange={setPage} showSizeChanger={false} hideOnSinglePage style={{ marginTop: 24 }} />
    </> : <div className="business-section-empty"><Empty image={<ShoppingOutlined />} description={<p>Todavía no hay productos publicados. Podés consultar disponibilidad y precios directamente con el lubricentro.</p>}><Button type="primary" icon={<WhatsAppOutlined />} href={contact(`Hola ${nombre}, quisiera consultar los productos disponibles y sus precios.`)} target="_blank" rel="noreferrer">Consultar productos</Button></Empty></div>}
  </section>;
}
