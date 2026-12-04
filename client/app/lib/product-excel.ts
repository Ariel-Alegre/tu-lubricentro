import type { CellValue } from 'exceljs';
import type { Product, ProductDetails } from './products';

export type ImportProduct = ProductDetails & { id: string; nombre: string; descripcion: string; precio: string; stock: number; barcode?: string; costo?: string };
const headers = ['ID', 'Nombre', 'Descripción', 'Precio', 'Stock', 'Código', 'Marca', 'Modelo / referencia', 'Compatibilidad', 'Precio de Costo'];

export async function productWorkbook(products: Product[]) {
  const { default: ExcelJS } = await import('exceljs');
  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet('Productos');
  sheet.addRow(headers);
  sheet.columns = [{ width: 40 }, { width: 35 }, { width: 60 }, { width: 20 }, { width: 16 }, { width: 30 }, { width: 22 }, { width: 28 }, { width: 60 }];
  sheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
  sheet.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF155FA0' } };
  sheet.views = [{ state: 'frozen', ySplit: 1 }];
  products.forEach((p) => sheet.addRow([p.id, p.nombre, p.descripcion, Number(p.precio), p.stock ?? 0, p.barcode || '', p.marca || '', p.modelo || '', p.compatibilidad || '', p.costo == null ? '' : Number(p.costo)]));
  sheet.getColumn(6).numFmt = '@';
  sheet.getColumn(8).numFmt = '@';
  sheet.getColumn(9).alignment = { wrapText: true, vertical: 'top' };
  sheet.getColumn(4).numFmt = '0.00';
  sheet.getColumn(10).numFmt = '0.00';
  sheet.getColumn(10).width = 20;
  sheet.autoFilter = 'A1:J1';
  return book.xlsx.writeBuffer();
}

function scalar(value: CellValue): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string' || typeof value === 'number') return String(value).trim();
  throw new Error('Usá texto o números; no se admiten fórmulas, fechas ni enlaces en las celdas');
}

export async function readProductWorkbook(buffer: ArrayBuffer): Promise<{ products: ImportProduct[]; errors: string[]; warnings: string[] }> {
  const { default: ExcelJS } = await import('exceljs');
  let book = new ExcelJS.Workbook();
  try { await book.xlsx.load(buffer); }
  catch {
    const rows = await readPosWorkbook(buffer);
    book = new ExcelJS.Workbook();
    book.addWorksheet('Productos').addRows(rows);
  }
  const sheet = book.getWorksheet('Productos') ?? book.worksheets[0];
  if (!sheet) throw new Error('La planilla no tiene hojas');
  const normalize = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const columns: Record<string, number> = {};
  sheet.getRow(1).eachCell((cell, column) => { const key = normalize(scalar(cell.value)).trim(); if (columns[key]) throw new Error(`Columna repetida: ${cell.text}`); columns[key] = column; });
  const external = !columns.precio && Boolean(columns['precio de venta']);
  if (external) columns.precio = columns['precio de venta'];
  for (const name of ['Nombre', 'Precio', 'Stock']) if (!columns[normalize(name)]) throw new Error(`Falta la columna ${name}. Descargá la plantilla para ver el formato.`);
  if (sheet.rowCount > 2001) throw new Error('Importá hasta 2000 filas por archivo');
  const products: ImportProduct[] = []; const errors: string[] = []; const warnings: string[] = []; const ids = new Set<string>();
  for (let i = 2; i <= sheet.rowCount; i++) {
    const row = sheet.getRow(i);
    try {
      const get = (key: string) => columns[key] ? scalar(row.getCell(columns[key]).value) : '';
      const id = get('id').toLowerCase(), nombre = get('nombre'), descripcion = get('descripcion'), precio = get('precio').replace(',', '.'), stockText = get('stock');
      let barcode = get('codigo').toUpperCase();
      const originalCode = barcode;
      const cost = get('precio de costo').replace(',', '.');
      let importedStock = stockText;
      if (external && normalize(stockText) === 'no aplica') {
        importedStock = '0'; warnings.push(`Fila ${i}: el stock decía “No aplica”; se importará con 0 unidades.`);
      }
      if (external && barcode && !/^[A-Za-z0-9._/-]{1,64}$/.test(barcode)) {
        barcode = `TL-${globalThis.crypto.randomUUID()}`.toUpperCase();
        warnings.push(`Fila ${i}: el código “${originalCode}” no es compatible con las etiquetas del sistema. Se generó un código nuevo y se conservó el original en la descripción.`);
      }
      if (cost && !/^\d{1,10}(\.\d{1,2})?$/.test(cost)) throw new Error('precio de costo inválido');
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
      if (!/^\d+$/.test(importedStock) || Number(importedStock) > 2147483647) throw new Error('el stock debe ser un número entero desde 0');
      if (id) ids.add(id);
      products.push({ id, nombre, descripcion: originalCode !== barcode ? `${descripcion}${descripcion ? '\n' : ''}Código original: ${originalCode}` : descripcion, precio, stock: Number(importedStock), ...(cost ? { costo: cost } : {}), ...(columns.codigo ? { barcode } : {}), ...details });
    } catch (error) { errors.push(`Fila ${i}: ${error instanceof Error ? error.message : 'datos inválidos'}`); }
  }
  if (!products.length && !errors.length) throw new Error('La planilla no contiene productos');
  return { products, errors, warnings };
}

// Some point-of-sale exports omit row/cell references and prefix every XML tag.
// Read those worksheets without relying on ExcelJS's stricter OOXML parser.
async function readPosWorkbook(buffer: ArrayBuffer) {
  const [{ default: JSZip }, { SaxesParser }] = await Promise.all([import('jszip'), import('saxes')]);
  const zip = await JSZip.loadAsync(buffer);
  const workbook = zip.file('xl/workbook.xml');
  if (!workbook) throw new Error('El archivo no contiene un libro Excel válido');
  const xml = await workbook.async('string');
  if (!/<(?:\w+:)?sheet\b[^>]*name="Productos"/.test(xml) || [...xml.matchAll(/<(?:\w+:)?sheet\b/g)].length !== 1 || zip.file('xl/styles.xml')) throw new Error('No se pudo leer este formato de Excel. Volvé a guardarlo como .xlsx o usá la plantilla.');
  const file = zip.file('xl/worksheets/sheet1.xml');
  if (!file) throw new Error('No se encontró la hoja de productos');
  const source = await file.async('string');
  if (source.length > 12 * 1024 * 1024) throw new Error('La hoja de productos es demasiado grande');
  const rows: (string | number | { formula: string })[][] = [];
  let row: (string | number | { formula: string })[] = [], value = '', type = '', insideValue = false, formula = false;
  const parser = new SaxesParser({ xmlns: true });
  parser.on('doctype', () => { throw new Error('El archivo contiene XML no permitido'); });
  parser.on('opentag', (tag) => {
    if (['row', 'c'].includes(tag.local) && Object.values(tag.attributes).some((a) => a.local === 'r')) throw new Error('No se pudo leer este formato de Excel. Volvé a guardarlo como .xlsx o usá la plantilla.');
    if (tag.local === 'row') row = [];
    if (tag.local === 'c') { value = ''; formula = false; type = Object.values(tag.attributes).find((a) => a.local === 't')?.value ?? ''; }
    if (tag.local === 'v' || tag.local === 't') insideValue = true;
    if (tag.local === 'f') formula = true;
  });
  parser.on('text', (text) => { if (insideValue) value += text; });
  parser.on('closetag', (tag) => {
    if (tag.local === 'v' || tag.local === 't') insideValue = false;
    if (tag.local === 'c') {
      if (!['', 'n', 'str', 'inlineStr'].includes(type)) throw new Error('La planilla contiene un tipo de celda no compatible');
      row.push(formula ? { formula: 'unsupported' } : (type === 'n' || type === '') && value !== '' ? Number(value) : value);
    }
    if (tag.local === 'row') { rows.push(row); if (rows.length > 2001) throw new Error('Importá hasta 2000 productos por archivo'); }
  });
  parser.write(source).close();
  return rows;
}
