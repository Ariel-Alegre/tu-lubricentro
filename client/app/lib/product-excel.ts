import type { CellValue } from 'exceljs';
import type { Product, ProductDetails } from './products';

export const maxProductExcelBytes = 100 * 1024 * 1024;

// Leer solo los datos necesarios: ExcelJS también cargaría imágenes y todas las hojas.
// El límite se aplica durante la descompresión, antes de crear el modelo del libro.
async function prepareProductWorkbook(buffer: ArrayBuffer) {
  if (buffer.byteLength > maxProductExcelBytes) throw new Error('Elegí un archivo Excel .xlsx de hasta 100 MB');
  const [{ default: JSZip }, { SaxesParser }] = await Promise.all([import('jszip'), import('saxes')]);
  let zip: Awaited<ReturnType<typeof JSZip.loadAsync>>;
  try { zip = await JSZip.loadAsync(buffer); }
  catch { throw new Error('El archivo no es un Excel .xlsx válido. Volvé a guardarlo como .xlsx.'); }
  async function xml(name: string, maxBytes: number) {
    const file = zip.file(name);
    if (!file) return '';
    return new Promise<string>((resolve, reject) => {
      let length = 0;
      const chunks: Uint8Array[] = [];
      // JSZip 3 expone este flujo en ZipObject, aunque falta en sus tipos de archivo.
      const stream = (file as typeof file & { internalStream(type: 'uint8array'): import('jszip').JSZipStreamHelper<Uint8Array> }).internalStream('uint8array');
      stream.on('data', (chunk: Uint8Array) => {
        length += chunk.length;
        if (length > maxBytes) {
          stream.pause();
          reject(new Error('La hoja contiene demasiados datos o formatos. Copiá solo la tabla de productos a un Excel nuevo e intentá otra vez.'));
        } else chunks.push(chunk);
      }).on('error', reject).on('end', () => {
        const bytes = new Uint8Array(length); let offset = 0;
        for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
        resolve(new TextDecoder().decode(bytes));
      }).resume();
    });
  }
  const workbook = await xml('xl/workbook.xml', 512 * 1024);
  if (!workbook) throw new Error('El archivo no contiene un libro Excel válido');
  const relationships = await xml('xl/_rels/workbook.xml.rels', 512 * 1024);
  const sheets: { name: string; id: string; relationship: string }[] = [];
  const targets = new Map<string, string>();
  const metadata = new SaxesParser({ xmlns: true });
  metadata.on('doctype', () => { throw new Error('El archivo contiene XML no permitido'); });
  metadata.on('opentag', (tag) => {
    const attribute = (name: string) => Object.values(tag.attributes).find((attr) => attr.local === name)?.value || '';
    if (tag.local === 'sheet') sheets.push({ name: attribute('name'), id: attribute('sheetId'), relationship: attribute('id') });
  });
  metadata.write(workbook).close();
  if (relationships) {
    const parser = new SaxesParser({ xmlns: true });
    parser.on('doctype', () => { throw new Error('El archivo contiene XML no permitido'); });
    parser.on('opentag', (tag) => {
      if (tag.local !== 'Relationship') return;
      const attribute = (name: string) => Object.values(tag.attributes).find((attr) => attr.local === name)?.value || '';
      if (attribute('Type').endsWith('/worksheet') && attribute('TargetMode') !== 'External') targets.set(attribute('Id'), attribute('Target'));
    });
    parser.write(relationships).close();
  }
  const sheet = sheets.find((entry) => entry.name === 'Productos') ?? sheets.find((entry) => !relationships || targets.has(entry.relationship));
  if (!sheet) throw new Error('La planilla no tiene hojas de productos');
  const target = targets.get(sheet.relationship) || `worksheets/sheet${sheet.id}.xml`;
  const parts: string[] = [];
  for (const part of (target.startsWith('/') ? target.slice(1) : `xl/${target}`).split('/')) {
    if (part === '..') parts.pop(); else if (part && part !== '.') parts.push(part);
  }
  const sheetPath = parts.join('/');
  if (!/^xl\/worksheets\/[^/]+\.xml$/.test(sheetPath)) throw new Error('La hoja de productos no tiene un formato compatible');
  const sheetXml = await xml(sheetPath, 12 * 1024 * 1024);
  if (!sheetXml) throw new Error('No se encontró la hoja de productos');
  const parser = new SaxesParser({ xmlns: true });
  parser.on('doctype', () => { throw new Error('El archivo contiene XML no permitido'); });
  parser.on('opentag', (tag) => {
    const reference = Object.values(tag.attributes).find((attr) => attr.local === 'r')?.value;
    // Solo se valida el formato de las referencias, sin un tope de productos.
    if (tag.local === 'row' && reference && (!/^[1-9]\d{0,6}$/.test(reference) || Number(reference) > 1048576)) throw new Error('La hoja contiene referencias de filas inválidas');
    if (tag.local === 'c' && reference) {
      const match = /^([A-Z]{1,3})([1-9]\d{0,6})$/i.exec(reference);
      const column = match?.[1].toUpperCase().split('').reduce((number, letter) => number * 26 + letter.charCodeAt(0) - 64, 0);
      if (!match || !column || column > 16384 || Number(match[2]) > 1048576) throw new Error('La hoja contiene referencias de celdas inválidas');
    }
  });
  parser.write(sheetXml).close();
  const compact = new JSZip();
  compact.file('xl/workbook.xml', workbook);
  if (relationships) compact.file('xl/_rels/workbook.xml.rels', relationships);
  compact.file(sheetPath, sheetXml);
  const relPath = sheetPath.replace(/\/([^/]+)$/, '/_rels/$1.rels');
  for (const [name, limit] of [['[Content_Types].xml', 512 * 1024], ['_rels/.rels', 512 * 1024], ['xl/styles.xml', 2 * 1024 * 1024], ['xl/sharedStrings.xml', 8 * 1024 * 1024], [relPath, 1024 * 1024]] as const) {
    const value = await xml(name, limit);
    if (value) compact.file(name, value);
  }
  return compact.generateAsync({ type: 'arraybuffer', compression: 'DEFLATE', compressionOptions: { level: 1 } });
}

export type ImportProduct = ProductDetails & { id: string; nombre: string; descripcion: string; precio: string; stock: number; barcode?: string; costo?: string };

export function productImportPayload(products: ImportProduct[]): Blob {
  const encoder = new TextEncoder(); let bytes = 0;
  const lines = products.map((product) => {
    const line = JSON.stringify(product);
    bytes += encoder.encode(line).byteLength + 1;
    if (bytes > maxProductExcelBytes) throw new Error('Los datos de los productos superan los 100 MB permitidos por envío.');
    return line;
  });
  // Los archivos grandes viajan por filas para no cargar todo el JSON en Railway.
  if (bytes + 16 > 8 * 1024 * 1024) {
    const parts: BlobPart[] = [];
    for (const line of lines) parts.push(line, '\n');
    return new Blob(parts, { type: 'application/x-ndjson' });
  }
  const parts: BlobPart[] = ['{"products":['];
  lines.forEach((line, index) => { if (index) parts.push(','); parts.push(line); });
  parts.push(']}');
  return new Blob(parts, { type: 'application/json' });
}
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
  const prepared = await prepareProductWorkbook(buffer);
  const { default: ExcelJS } = await import('exceljs');
  let book = new ExcelJS.Workbook();
  try { await book.xlsx.load(prepared, { ignoreNodes: ['drawing', 'picture', 'legacyDrawing', 'tableParts', 'conditionalFormatting', 'dataValidations', 'extLst'] }); }
  catch {
    const rows = await readPosWorkbook(prepared);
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
  const products: ImportProduct[] = []; const errors: string[] = []; const warnings: string[] = []; const ids = new Set<string>();
  sheet.eachRow((row, i) => {
    if (i === 1) return;
    try {
      const get = (key: string) => columns[key] ? scalar(row.getCell(columns[key]).value) : '';
      const id = get('id').toLowerCase(), nombre = get('nombre'), descripcion = get('descripcion'), precio = get('precio').replace(',', '.'), stockText = get('stock');
      const barcode = get('codigo').toUpperCase();
      const cost = get('precio de costo').replace(',', '.');
      let importedStock = stockText;
      if (external && normalize(stockText) === 'no aplica') {
        importedStock = '0'; warnings.push(`Fila ${i}: el stock decía “No aplica”; se importará con 0 unidades.`);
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
      if (barcode && !/^(?!.*[<>])[\p{L}\p{M}\p{N}\p{P}\p{S}]{1,64}$/u.test(barcode)) throw new Error('código de etiqueta inválido');
      if (![id, nombre, descripcion, precio, stockText, barcode, ...Object.values(details)].some(Boolean)) return;
      if (id && (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id) || ids.has(id))) throw new Error('ID inválido o repetido');
      if (!nombre || nombre.length > 120) throw new Error('el nombre es obligatorio y admite hasta 120 caracteres');
      if (descripcion.length > 1000) throw new Error('la descripción admite hasta 1000 caracteres');
      if (!/^\d{1,10}(\.\d{1,2})?$/.test(precio)) throw new Error('el precio debe ser positivo o cero, sin separador de miles y con hasta dos decimales');
      if (!/^\d+$/.test(importedStock) || Number(importedStock) > 2147483647) throw new Error('el stock debe ser un número entero desde 0');
      if (id) ids.add(id);
      products.push({ id, nombre, descripcion, precio, stock: Number(importedStock), ...(cost ? { costo: cost } : {}), ...(columns.codigo ? { barcode } : {}), ...details });
    } catch (error) { errors.push(`Fila ${i}: ${error instanceof Error ? error.message : 'datos inválidos'}`); }
  });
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
    if (tag.local === 'row') rows.push(row);
  });
  parser.write(source).close();
  return rows;
}
