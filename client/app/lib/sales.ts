import type { ProductDetails } from './products';
import type { PaymentMethod } from './customers';

export type SaleItem = ProductDetails & { type?: 'product' | 'service'; productId?: string; serviceId?: string; nombre: string; barcode?: string; precio: string; precioManual?: boolean; precioCatalogo?: string; cantidad: number; subtotal?: string };
export type Sale = { id: string; fecha: string; total: string; metodoPago: PaymentMethod; items: SaleItem[] };
export const saleItemKey = (item: SaleItem) => item.type === 'service' ? `service:${item.serviceId}` : item.productId!;
export const saleDate = (value: string) => new Intl.DateTimeFormat('es-AR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Argentina/Buenos_Aires' }).format(new Date(value));
