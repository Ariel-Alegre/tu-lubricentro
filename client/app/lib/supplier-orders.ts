import type { Product } from './products';

export type OrderItem = Pick<Product, 'id' | 'nombre' | 'marca' | 'modelo' | 'barcode'> & { cantidad: number };
export type SupplierDraft = { proveedor: string; telefono: string; notas: string; items: OrderItem[] };
export const emptySupplierDraft = (): SupplierDraft => ({ proveedor: '', telefono: '', notas: '', items: [] });
export const orderQuantityValid = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 1000000;

export function restoreSupplierDraft(value: unknown): SupplierDraft {
  if (!value || typeof value !== 'object') return emptySupplierDraft();
  const data = value as Partial<SupplierDraft>;
  const ids = new Set<string>();
  const items = Array.isArray(data.items) ? data.items.filter((item): item is OrderItem => {
    if (!item || typeof item.id !== 'string' || !item.id || ids.has(item.id) || typeof item.nombre !== 'string' || !item.nombre.trim() || !orderQuantityValid(item.cantidad)) return false;
    if (['marca', 'modelo', 'barcode'].some((key) => item[key as keyof OrderItem] != null && typeof item[key as keyof OrderItem] !== 'string')) return false;
    ids.add(item.id); return true;
  }).map(({ id, nombre, marca, modelo, barcode, cantidad }) => ({ id, nombre, marca, modelo, barcode, cantidad })) : [];
  return { proveedor: typeof data.proveedor === 'string' ? data.proveedor.slice(0, 120) : '', telefono: typeof data.telefono === 'string' ? data.telefono.replace(/[^0-9+() -]/g, '').slice(0, 40) : '', notas: typeof data.notas === 'string' ? data.notas.slice(0, 1000) : '', items };
}

export function supplierOrderMessage(business: string, draft: SupplierDraft) {
  const units = draft.items.reduce((sum, item) => sum + item.cantidad, 0);
  return [`Hola${draft.proveedor.trim() ? `, ${draft.proveedor.trim()}` : ''}. Te enviamos el pedido de ${business}.`, `${draft.items.length} ${draft.items.length === 1 ? 'producto' : 'productos'} · ${units} ${units === 1 ? 'unidad' : 'unidades'}.`, draft.notas.trim(), 'El detalle y las cantidades están en el archivo Excel adjunto. Por favor, confirmá disponibilidad y cotización. ¡Gracias!'].filter(Boolean).join('\n\n');
}

export async function supplierOrderWorkbook(business: string, draft: SupplierDraft, date: string) {
  if (!draft.items.length || draft.items.some((item) => !orderQuantityValid(item.cantidad))) throw new Error('Agregá productos y completá las cantidades del pedido');
  const { default: ExcelJS } = await import('exceljs');
  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet('Pedido a proveedor');
  sheet.addRow(['Pedido de productos', business]);
  sheet.addRow(['Proveedor', draft.proveedor.trim()]);
  sheet.addRow(['Fecha', date]);
  sheet.addRow(['Observaciones', draft.notas.trim()]);
  sheet.addRow([]);
  sheet.addRow(['Producto', 'Marca', 'Modelo / referencia', 'Código', 'Cantidad a pedir']);
  sheet.columns = [{ width: 40 }, { width: 24 }, { width: 30 }, { width: 32 }, { width: 20 }];
  sheet.getRow(1).font = { bold: true, size: 14, color: { argb: 'FF155FA0' } };
  sheet.getRow(6).font = { bold: true, color: { argb: 'FFFFFFFF' } };
  sheet.getRow(6).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF155FA0' } };
  for (const item of draft.items) sheet.addRow([item.nombre, item.marca || '', item.modelo || '', item.barcode || '', item.cantidad]);
  for (const column of [1, 2, 3, 4]) sheet.getColumn(column).numFmt = '@';
  sheet.getColumn(5).numFmt = '0';
  sheet.getColumn(1).alignment = { vertical: 'top', wrapText: true };
  sheet.getRow(4).alignment = { vertical: 'top', wrapText: true };
  sheet.autoFilter = 'A6:E6';
  sheet.views = [{ state: 'frozen', ySplit: 6 }];
  return book.xlsx.writeBuffer();
}
