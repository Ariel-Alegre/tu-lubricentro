import type { ProductDetails } from './products';
import type { PaymentMethod } from './customers';

export type SaleItem = ProductDetails & { type?: 'product' | 'service' | 'manual_product'; productId?: string; serviceId?: string; manualId?: string; nombre: string; barcode?: string; precio: string; costoUnitario?: string; precioManual?: boolean; precioCatalogo?: string; cantidad: number; subtotal?: string };
export type SaleState = 'pagado' | 'pendiente' | 'cancelado';
export const saleStates: { value: SaleState; label: string }[] = [{ value: 'pagado', label: 'Pagado' }, { value: 'pendiente', label: 'Pendiente' }, { value: 'cancelado', label: 'Cancelado' }];
export const saleStateLabel = (state: SaleState) => saleStates.find((item) => item.value === state)?.label || state;
export type Sale = { id: string; fecha: string; total: string; metodoPago: PaymentMethod; estado?: SaleState; items: SaleItem[] };
export const saleItemKey = (item: SaleItem) => item.type === 'service' ? `service:${item.serviceId}` : item.type === 'manual_product' ? `manual:${item.manualId}` : item.productId!;
export const saleDate = (value: string) => new Intl.DateTimeFormat('es-AR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Argentina/Buenos_Aires' }).format(new Date(value));
