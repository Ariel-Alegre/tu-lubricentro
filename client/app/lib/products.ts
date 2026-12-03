export type Product = { id: string; nombre: string; descripcion: string; precio: string; stock?: number; barcode?: string; hasImage?: boolean };
export const formatPrice = (value: string) => new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS' }).format(Number(value));
export function searchProducts(products: Product[], query: string) {
  const text = query.trim().toUpperCase();
  const exact = text ? products.filter((product) => product.barcode?.toUpperCase() === text) : [];
  return exact.length ? exact : products.filter((product) => `${product.nombre} ${product.descripcion} ${product.barcode || ''}`.toUpperCase().includes(text));
}
