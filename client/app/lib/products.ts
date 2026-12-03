export type ProductDetails = { marca?: string; modelo?: string; compatibilidad?: string };
export type Product = ProductDetails & { id: string; nombre: string; descripcion: string; precio: string; stock?: number; barcode?: string; hasImage?: boolean };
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
