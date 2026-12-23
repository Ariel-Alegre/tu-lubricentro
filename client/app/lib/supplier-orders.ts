import type { Product } from './products';

export type OrderItem = Pick<Product, 'id' | 'nombre' | 'marca' | 'modelo' | 'barcode'> & { cantidad: number };
export type SupplierDraft = { proveedor: string; notas: string; items: OrderItem[] };
export const emptySupplierDraft = (): SupplierDraft => ({ proveedor: '', notas: '', items: [] });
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
  return { proveedor: typeof data.proveedor === 'string' ? data.proveedor.slice(0, 120) : '', notas: typeof data.notas === 'string' ? data.notas.slice(0, 1000) : '', items };
}

export async function supplierOrderWorkbook(draft: SupplierDraft) {
  if (!draft.items.length || draft.items.some((item) => !orderQuantityValid(item.cantidad))) throw new Error('Agregá productos y completá las cantidades del pedido');
  const { default: ExcelJS } = await import('exceljs');
  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet('Pedido a proveedor');
  sheet.addRow(['Producto', 'Marca', 'Modelo / referencia', 'Cantidad a pedir']);
  sheet.columns = [{ width: 40 }, { width: 24 }, { width: 30 }, { width: 20 }];
  sheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
  sheet.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF155FA0' } };
  for (const item of draft.items) sheet.addRow([item.nombre, item.marca || '', item.modelo || '', item.cantidad]);
  for (const column of [1, 2, 3]) sheet.getColumn(column).numFmt = '@';
  sheet.getColumn(4).numFmt = '0';
  sheet.getColumn(1).alignment = { vertical: 'top', wrapText: true };
  sheet.autoFilter = 'A1:D1';
  sheet.views = [{ state: 'frozen', ySplit: 1 }];
  return book.xlsx.writeBuffer();
}
