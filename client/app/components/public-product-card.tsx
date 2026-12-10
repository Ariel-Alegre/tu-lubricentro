import { Button, Tag } from 'antd';
import { WhatsAppOutlined } from '@ant-design/icons';
import { formatPrice, productTitle, type PublicProduct } from '../lib/products';
import ProductDetails from './product-details';
import ProductPhoto from './product-photo';
import './public-product-card.css';

export default function PublicProductCard({ product, slug, nombre, whatsappNumber = '', imageVersion = 0, showPrices, showStock, preview = false }: { product: PublicProduct; slug: string; nombre: string; whatsappNumber?: string; imageVersion?: number; showPrices: boolean; showStock: boolean; preview?: boolean }) {
  const contact = `https://wa.me/${whatsappNumber}?text=${encodeURIComponent(`Hola ${nombre}, quisiera consultar por el producto: ${productTitle(product)}.`)}`;
  const visibleStock = showStock && product.stock != null;
  return <article className="business-service business-product public-product-card">
    <div className="public-product-image">
      <ProductPhoto slug={slug} product={product} version={imageVersion} className="product-photo-large" fit="contain" />
    </div>
    <div className="public-product-content">
    <h3>{product.nombre}</h3><ProductDetails product={product} />
    {product.descripcion && <p>{product.descripcion}</p>}
    {showPrices && product.precio != null && <strong className="business-product-price">{formatPrice(product.precio)} <small>ARS</small></strong>}
    {visibleStock && <Tag className="business-product-stock" color="blue">Stock: {product.stock!.toLocaleString('es-AR')} {product.stock === 1 ? 'unidad' : 'unidades'}</Tag>}
    <Button icon={<WhatsAppOutlined />} href={preview ? undefined : contact} target={preview ? undefined : '_blank'} rel={preview ? undefined : 'noreferrer'}>Consultar producto</Button>
    </div>
  </article>;
}
