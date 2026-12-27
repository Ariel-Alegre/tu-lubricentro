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

export async function supplierOrderPdf(draft: SupplierDraft): Promise<Blob> {
  if (!draft.items.length || draft.items.some((item) => !orderQuantityValid(item.cantidad))) throw new Error('Agregá productos y completá las cantidades del pedido');
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
  const margin = 14, bottom = 280, padding = 3, lineHeight = 4.8;
  const widths = [80, 36, 43, 23];
  const positions = widths.map((_, index) => margin + widths.slice(0, index).reduce((sum, width) => sum + width, 0));
  const clean = (value: string) => value.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\u00a0|\u202f/g, ' ');
  let y = 0;
  doc.setProperties({ title: 'Pedido a proveedor', subject: 'Productos y cantidades solicitadas' });
  function header() {
    doc.setTextColor(21, 95, 160); doc.setFont('helvetica', 'bold'); doc.setFontSize(16);
    doc.text('Pedido a proveedor', margin, 21);
    doc.setFillColor(21, 95, 160); doc.rect(margin, 28, 182, 10, 'F');
    doc.setTextColor(255); doc.setFontSize(9);
    ['Producto', 'Marca', 'Modelo / referencia', 'Cant. a pedir'].forEach((title, index) => doc.text(title, positions[index] + padding, 34.5));
    y = 38;
  }
  header();
  for (const [index, item] of draft.items.entries()) {
    doc.setFont('helvetica', 'normal'); doc.setFontSize(10);
    const values = [item.nombre, item.marca || '', item.modelo || '', String(item.cantidad)];
    const columns: string[][] = values.map((value, column) => doc.splitTextToSize(clean(value), widths[column] - padding * 2));
    const lines = Math.max(1, ...columns.map((column) => column.length));
    const rowHeight = lines * lineHeight + padding * 2;
    if (y + rowHeight > bottom && y > 38) { doc.addPage(); header(); }
    // Las referencias extensas también pueden continuar en otra página sin recortarse.
    for (let offset = 0; offset < lines;) {
      let available = Math.floor((bottom - y - padding * 2) / lineHeight);
      if (available < 1) { doc.addPage(); header(); available = Math.floor((bottom - y - padding * 2) / lineHeight); }
      const count = Math.min(available, lines - offset), height = count * lineHeight + padding * 2;
      doc.setFillColor(...(index % 2 ? [244, 248, 252] : [255, 255, 255]) as [number, number, number]);
      doc.rect(margin, y, 182, height, 'F');
      doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.setTextColor(36, 59, 83);
      columns.forEach((column, columnIndex) => {
        const text = column.slice(offset, offset + count);
        if (text.length) doc.text(text, positions[columnIndex] + (columnIndex === 3 ? widths[columnIndex] - padding : padding), y + padding + 3.4, { align: columnIndex === 3 ? 'right' : 'left', lineHeightFactor: lineHeight / (10 * 25.4 / 72) });
      });
      y += height; offset += count;
      doc.setDrawColor(222, 231, 240); doc.line(margin, y, 196, y);
    }
  }
  const pages = doc.getNumberOfPages();
  for (let page = 1; page <= pages; page++) {
    doc.setPage(page); doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(113, 128, 150);
    doc.text(`${page} / ${pages}`, 196, 289, { align: 'right' });
  }
  return doc.output('blob');
}
