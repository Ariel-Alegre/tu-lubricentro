import { Button, Tag } from 'antd';
import { WhatsAppOutlined } from '@ant-design/icons';
import { formatPrice, productTitle, type PublicProduct } from '../lib/products';
import ProductDetails from './product-details';
import ProductPhoto from './product-photo';

export default function PublicProductCard({ product, slug, nombre, whatsappNumber = '', imageVersion = 0, showPrices, showStock, preview = false }: { product: PublicProduct; slug: string; nombre: string; whatsappNumber?: string; imageVersion?: number; showPrices: boolean; showStock: boolean; preview?: boolean }) {
  const contact = `https://wa.me/${whatsappNumber}?text=${encodeURIComponent(`Hola ${nombre}, quisiera consultar por el producto: ${productTitle(product)}.`)}`;
  return <article className="business-service business-product">
    <ProductPhoto slug={slug} product={product} version={imageVersion} className="product-photo-large" />
    <h3>{product.nombre}</h3><ProductDetails product={product} />
    {product.descripcion && <p>{product.descripcion}</p>}
    {showPrices && product.precio != null && <strong className="business-product-price">{formatPrice(product.precio)} <small>ARS</small></strong>}
    {showStock && product.stock != null && <Tag className="business-product-stock" color={product.stock > 0 ? 'blue' : 'red'}>{product.stock > 0 ? `Stock: ${product.stock.toLocaleString('es-AR')} ${product.stock === 1 ? 'unidad' : 'unidades'}` : 'Sin stock'}</Tag>}
    <Button icon={<WhatsAppOutlined />} href={preview ? undefined : contact} target={preview ? undefined : '_blank'} rel={preview ? undefined : 'noreferrer'}>Consultar producto</Button>
  </article>;
}
