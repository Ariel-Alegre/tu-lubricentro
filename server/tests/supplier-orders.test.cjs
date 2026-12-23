const test = require('node:test');
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const path = require('node:path');
const load = () => import(pathToFileURL(path.resolve(__dirname, '../../client/app/lib/supplier-orders.ts')));

test('supplier order Excel contains only product, brand, reference and requested quantity', async () => {
  const { supplierOrderWorkbook } = await load();
  const ExcelJS = require('../../client/node_modules/exceljs');
  const draft = { proveedor: 'Distribuidora', telefono: '+54 9 11 1234-5678', notas: 'Confirmar disponibilidad\nEntrega por la mañana', items: [
    { id: 'one', nombre: 'Filtro de aceite', marca: 'MANN', modelo: 'W 712/95', barcode: '00001234567890123456789', cantidad: 5, precio: '12345', costo: '999', stock: 0 },
    { id: 'two', nombre: '=Producto con código especial', marca: '', modelo: '', barcode: 'Ñ-123', cantidad: 2 },
  ] };
  const before = JSON.stringify(draft);
  const buffer = await supplierOrderWorkbook(draft);
  const book = new ExcelJS.Workbook(); await book.xlsx.load(buffer);
  const sheet = book.getWorksheet('Pedido a proveedor');
  assert.deepEqual(sheet.getRow(1).values.slice(1), ['Producto', 'Marca', 'Modelo / referencia', 'Cantidad a pedir']);
  assert.equal(sheet.getCell('A2').value, 'Filtro de aceite');
  assert.equal(sheet.getCell('B2').value, 'MANN');
  assert.equal(sheet.getCell('C2').value, 'W 712/95');
  assert.equal(sheet.getCell('D2').value, 5);
  assert.equal(sheet.getCell('D3').value, 2);
  assert.equal(sheet.getCell('A3').value, '=Producto con código especial', 'untrusted text is written as text, never a formula');
  assert.equal(sheet.columnCount, 4);
  assert.equal(sheet.rowCount, 3);
  const content = JSON.stringify(sheet.getSheetValues());
  for (const excluded of ['El Cano', draft.proveedor, draft.notas, draft.items[0].barcode, 'Ñ-123', 'Código']) assert.equal(content.includes(excluded), false);
  assert.equal(JSON.stringify(draft), before, 'creating a purchase order never modifies source data');
  await assert.rejects(supplierOrderWorkbook({ ...draft, items: [] }));
  await assert.rejects(supplierOrderWorkbook({ ...draft, items: [{ ...draft.items[0], cantidad: 0 }] }));
});

test('supplier draft restoration keeps quantities, ignores duplicates and rejects invalid saved data', async () => {
  const { restoreSupplierDraft } = await load();
  const item = { id: 'one', nombre: 'Filtro', marca: 'MANN', barcode: '00123', cantidad: 3 };
  const draft = restoreSupplierDraft({ proveedor: 'Proveedor', telefono: '+54abc123', notas: 'Cotizar', items: [item, item, { ...item, id: 'bad', cantidad: -1 }, { ...item, id: 'nan', cantidad: '3' }, { ...item, id: 'decimal', cantidad: 1.5 }, null] });
  assert.equal(draft.items.length, 1);
  assert.equal(draft.items[0].cantidad, 3);
  assert.equal(draft.notas, 'Cotizar');
  assert.equal('telefono' in draft, false);
  assert.deepEqual(restoreSupplierDraft(null).items, []);
  const { tenantView } = await import(pathToFileURL(path.resolve(__dirname, '../../client/app/lib/tenant-navigation.ts')));
  assert.equal(tenantView('/el-cano/admin/pedidos-proveedores/', 'el-cano'), 'orders');
  assert.equal(tenantView('/lorenzo/admin/pedidos-proveedores', 'el-cano'), undefined);
});
