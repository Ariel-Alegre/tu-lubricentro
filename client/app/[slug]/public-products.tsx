'use client';

import { useState } from 'react';
import { Button, Empty, Input, Select } from 'antd';
import { SearchOutlined, ShoppingOutlined, WhatsAppOutlined } from '@ant-design/icons';
import { formatPrice, productTitle, searchProducts, type Product } from '../lib/products';
import ProductDetails from '../components/product-details';
import ProductPhoto from '../components/product-photo';
import './public-products.css';

export default function PublicProducts({ products, slug, nombre, whatsappNumber, imageVersion }: { products: Product[]; slug: string; nombre: string; whatsappNumber: string; imageVersion: number }) {
  const [search, setSearch] = useState('');
  const [brand, setBrand] = useState<string>();
  const [order, setOrder] = useState('nombre');
  const brands = [...new Set(products.map((product) => product.marca?.trim()).filter((value): value is string => Boolean(value)))].sort((a, b) => a.localeCompare(b, 'es'));
  const filtered = searchProducts(products, search).filter((product) => !brand || product.marca?.trim() === brand).sort((a, b) => {
    const price = Number(a.precio) - Number(b.precio);
    return (order === 'precio-asc' ? price : order === 'precio-desc' ? -price : 0) || productTitle(a).localeCompare(productTitle(b), 'es');
  });
  const reset = () => { setSearch(''); setBrand(undefined); setOrder('nombre'); };
  const contact = (text: string) => `https://wa.me/${whatsappNumber}?text=${encodeURIComponent(text)}`;

  return <section className="business-card public-products">
    <h2>Productos de {nombre}</h2>
    {products.length ? <>
      <div className="public-products-controls">
        <label className="public-products-search"><span>Buscar producto</span><Input prefix={<SearchOutlined />} allowClear value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Nombre, marca, referencia o vehículo" aria-label="Buscar en los productos del comercio" /></label>
        <label><span>Marca</span><Select value={brand} onChange={setBrand} allowClear placeholder="Todas las marcas" aria-label="Filtrar productos por marca" options={brands.map((value) => ({ value, label: value }))} /></label>
        <label><span>Ordenar por</span><Select value={order} onChange={setOrder} aria-label="Ordenar productos" options={[{ value: 'nombre', label: 'Nombre: A a Z' }, { value: 'precio-asc', label: 'Menor precio' }, { value: 'precio-desc', label: 'Mayor precio' }]} /></label>
      </div>
      <div className="public-products-results"><p role="status">{filtered.length} de {products.length} {products.length === 1 ? 'producto' : 'productos'}</p>{(search || brand || order !== 'nombre') && <Button type="link" onClick={reset}>Limpiar filtros</Button>}</div>
      {filtered.length ? <div className="business-services-grid">{filtered.map((product) => <article className="business-service business-product" key={product.id}>
        <ProductPhoto slug={slug} product={product} version={imageVersion} className="product-photo-large" /><h3>{product.nombre}</h3><ProductDetails product={product} />{product.descripcion && <p>{product.descripcion}</p>}<strong className="business-product-price">{formatPrice(product.precio)} <small>ARS</small></strong><Button icon={<WhatsAppOutlined />} href={contact(`Hola ${nombre}, quisiera consultar por el producto: ${productTitle(product)}.`)} target="_blank" rel="noreferrer">Consultar producto</Button>
      </article>)}</div> : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="No encontramos productos con esa búsqueda y marca."><Button onClick={reset}>Ver todos los productos</Button></Empty>}
    </> : <div className="business-section-empty"><Empty image={<ShoppingOutlined />} description={<p>Todavía no hay productos publicados. Podés consultar disponibilidad y precios directamente con el lubricentro.</p>}><Button type="primary" icon={<WhatsAppOutlined />} href={contact(`Hola ${nombre}, quisiera consultar los productos disponibles y sus precios.`)} target="_blank" rel="noreferrer">Consultar productos</Button></Empty></div>}
  </section>;
}
