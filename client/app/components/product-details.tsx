import type { ProductDetails as Details } from '../lib/products';
import './product-details.css';

export default function ProductDetails({ product, showCompatibility = true }: { product: Details; showCompatibility?: boolean }) {
  const identity = [product.marca, product.modelo].filter(Boolean).join(' · ');
  return <>{identity && <span className="product-metadata">{identity}</span>}{showCompatibility && product.compatibilidad && <span className="product-compatibility"><strong>Compatible con:</strong> {product.compatibilidad}</span>}</>;
}
