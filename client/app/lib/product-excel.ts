import type { CellValue } from 'exceljs';
import type { Product, ProductDetails } from './products';

export type ImportProduct = ProductDetails & { id: string; nombre: string; descripcion: string; precio: string; stock: number; barcode?: string };
const headers = ['ID', 'Nombre', 'Descripción', 'Precio', 'Stock', 'Código', 'Marca', 'Modelo / referencia', 'Compatibilidad'];

export async function productWorkbook(products: Product[]) {
  const { default: ExcelJS } = await import('exceljs');
  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet('Productos');
  sheet.addRow(headers);
  sheet.columns = [{ width: 40 }, { width: 35 }, { width: 60 }, { width: 20 }, { width: 16 }, { width: 30 }, { width: 22 }, { width: 28 }, { width: 60 }];
  sheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
  sheet.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF155FA0' } };
  sheet.views = [{ state: 'frozen', ySplit: 1 }];
  products.forEach((p) => sheet.addRow([p.id, p.nombre, p.descripcion, Number(p.precio), p.stock ?? 0, p.barcode || '', p.marca || '', p.modelo || '', p.compatibilidad || '']));
  sheet.getColumn(6).numFmt = '@';
  sheet.getColumn(8).numFmt = '@';
  sheet.getColumn(9).alignment = { wrapText: true, vertical: 'top' };
  sheet.getColumn(4).numFmt = '0.00';
  sheet.autoFilter = 'A1:I1';
  return book.xlsx.writeBuffer();
}

function scalar(value: CellValue): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string' || typeof value === 'number') return String(value).trim();
  throw new Error('Usá texto o números; no se admiten fórmulas, fechas ni enlaces en las celdas');
}

export async function readProductWorkbook(buffer: ArrayBuffer): Promise<{ products: ImportProduct[]; errors: string[] }> {
  const { default: ExcelJS } = await import('exceljs');
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(buffer);
  const sheet = book.getWorksheet('Productos') ?? book.worksheets[0];
  if (!sheet) throw new Error('La planilla no tiene hojas');
  const normalize = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const columns: Record<string, number> = {};
  sheet.getRow(1).eachCell((cell, column) => { const key = normalize(scalar(cell.value)); if (columns[key]) throw new Error(`Columna repetida: ${cell.text}`); columns[key] = column; });
  for (const name of ['Nombre', 'Precio', 'Stock']) if (!columns[normalize(name)]) throw new Error(`Falta la columna ${name}. Descargá la plantilla para ver el formato.`);
  if (sheet.rowCount > 1001) throw new Error('Importá hasta 1000 filas por archivo');
  const products: ImportProduct[] = []; const errors: string[] = []; const ids = new Set<string>();
  for (let i = 2; i <= sheet.rowCount; i++) {
    const row = sheet.getRow(i);
    try {
      const get = (key: string) => columns[key] ? scalar(row.getCell(columns[key]).value) : '';
      const id = get('id').toLowerCase(), nombre = get('nombre'), descripcion = get('descripcion'), precio = get('precio').replace(',', '.'), stockText = get('stock');
      const barcode = get('codigo').toUpperCase();
      const details: ProductDetails = {};
      const metadataColumns = { marca: columns.marca, modelo: columns['modelo / referencia'] || columns['modelo o referencia'] || columns.modelo || columns.referencia, compatibilidad: columns.compatibilidad };
      for (const field of ['marca', 'modelo', 'compatibilidad'] as const) {
        const column = metadataColumns[field];
        if (column) {
          const value = scalar(row.getCell(column).value); const max = field === 'marca' ? 80 : field === 'modelo' ? 120 : 1000;
          if (value.length > max) throw new Error(`${field} admite hasta ${max} caracteres`);
          details[field] = value;
        }
      }
      if (barcode && !/^[A-Za-z0-9._/-]{1,64}$/.test(barcode)) throw new Error('código de etiqueta inválido');
      if (![id, nombre, descripcion, precio, stockText, barcode, ...Object.values(details)].some(Boolean)) continue;
      if (id && (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id) || ids.has(id))) throw new Error('ID inválido o repetido');
      if (!nombre || nombre.length > 120) throw new Error('el nombre es obligatorio y admite hasta 120 caracteres');
      if (descripcion.length > 1000) throw new Error('la descripción admite hasta 1000 caracteres');
      if (!/^\d{1,10}(\.\d{1,2})?$/.test(precio)) throw new Error('el precio debe ser positivo o cero, sin separador de miles y con hasta dos decimales');
      if (!/^\d+$/.test(stockText) || Number(stockText) > 2147483647) throw new Error('el stock debe ser un número entero desde 0');
      if (id) ids.add(id);
      products.push({ id, nombre, descripcion, precio, stock: Number(stockText), ...(columns.codigo ? { barcode } : {}), ...details });
    } catch (error) { errors.push(`Fila ${i}: ${error instanceof Error ? error.message : 'datos inválidos'}`); }
  }
  if (!products.length && !errors.length) throw new Error('La planilla no contiene productos');
  return { products, errors };
}
