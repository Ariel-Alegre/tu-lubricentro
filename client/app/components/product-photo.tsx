'use client';
import Image from 'next/image';
import { apiUrl } from '../lib/static-api';
import { ShoppingOutlined } from '@ant-design/icons';
import { useState } from 'react';
import type { Product } from '../lib/products';
import './product-photo.css';

export default function ProductPhoto({ slug, product, version = 0, className = '', fit = 'contain' }: { slug: string; product: Pick<Product, 'id' | 'nombre' | 'hasImage'>; version?: number; className?: string; fit?: 'contain' | 'cover' }) {
  const [failedVersion, setFailedVersion] = useState(-1);
  return <div className={`product-photo ${fit === 'cover' ? 'product-photo-cover' : ''} ${className}`}>
    {product.hasImage && failedVersion !== version ? <Image src={apiUrl(`/api/public/lubricentros/${slug}/products/${product.id}/image?v=${version}`)} alt={product.nombre} fill unoptimized onError={() => setFailedVersion(version)} style={{ objectFit: fit }} sizes="(max-width: 760px) 100vw, 300px" /> : <ShoppingOutlined aria-label="Producto sin foto" />}
  </div>;
}
