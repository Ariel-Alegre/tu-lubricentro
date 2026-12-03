export type ProductDetails = { marca?: string; modelo?: string; compatibilidad?: string };
export type Product = ProductDetails & { id: string; nombre: string; descripcion: string; precio: string; costo?: string | null; porcentaje?: string | null; stock?: number; barcode?: string; hasImage?: boolean };
export function calculateSalePrice(cost?: string | null, percentage?: string | null): string | null {
  if (cost == null || percentage == null || !/^\d{1,10}(\.\d{1,2})?$/.test(cost) || !/^\d{1,4}(\.\d{1,2})?$/.test(percentage)) return null;
  const scaled = (value: string) => { const [whole, fraction = ''] = value.split('.'); return BigInt(whole) * BigInt(100) + BigInt(fraction.padEnd(2, '0')); };
  const cents = (scaled(cost) * (BigInt(10000) + scaled(percentage)) + BigInt(5000)) / BigInt(10000);
  if (cents > BigInt(999999999999)) return null;
  return `${cents / BigInt(100)}.${String(cents % BigInt(100)).padStart(2, '0')}`;
}
export const productTitle = (product: ProductDetails & { nombre: string }) => [product.nombre, product.marca, product.modelo].filter(Boolean).join(' · ');
export const formatPrice = (value: string) => new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS' }).format(Number(value));
export function searchProducts(products: Product[], query: string) {
  const normalize = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
  const text = normalize(query.trim());
  const exact = text ? products.filter((product) => product.barcode?.toUpperCase() === query.trim().toUpperCase()) : [];
  const terms = text.split(/\s+/).filter(Boolean);
  return exact.length ? exact : products.filter((product) => {
    const haystack = normalize([product.nombre, product.descripcion, product.barcode, product.marca, product.modelo, product.compatibilidad].filter(Boolean).join(' '));
    const compact = haystack.replace(/[^A-Z0-9]/g, '');
    return terms.every((term) => haystack.includes(term) || (term.replace(/[^A-Z0-9]/g, '').length > 0 && compact.includes(term.replace(/[^A-Z0-9]/g, ''))));
  });
}
