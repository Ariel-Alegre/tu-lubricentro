const test = require('node:test');
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const path = require('node:path');
const load = () => import(pathToFileURL(path.resolve(__dirname, '../../client/app/lib/supplier-orders.ts')));

test('supplier order Excel preserves codes and requested quantities without exposing prices or internal stock', async () => {
  const { supplierOrderWorkbook } = await load();
  const ExcelJS = require('../../client/node_modules/exceljs');
  const draft = { proveedor: 'Distribuidora', telefono: '+54 9 11 1234-5678', notas: 'Confirmar disponibilidad\nEntrega por la mañana', items: [
    { id: 'one', nombre: 'Filtro de aceite', marca: 'MANN', modelo: 'W 712/95', barcode: '00001234567890123456789', cantidad: 5, precio: '12345', costo: '999', stock: 0 },
    { id: 'two', nombre: '=Producto con código especial', marca: '', modelo: '', barcode: 'Ñ-123', cantidad: 2 },
  ] };
  const before = JSON.stringify(draft);
  const buffer = await supplierOrderWorkbook('El Cano', draft, '2026-12-22');
  const book = new ExcelJS.Workbook(); await book.xlsx.load(buffer);
  const sheet = book.getWorksheet('Pedido a proveedor');
  assert.equal(sheet.getCell('B1').value, 'El Cano');
  assert.equal(sheet.getCell('B2').value, 'Distribuidora');
  assert.equal(sheet.getCell('B4').value, draft.notas);
  assert.deepEqual(sheet.getRow(6).values.slice(1), ['Producto', 'Marca', 'Modelo / referencia', 'Código', 'Cantidad a pedir']);
  assert.equal(sheet.getCell('D7').value, draft.items[0].barcode);
  assert.equal(sheet.getCell('D7').numFmt, '@');
  assert.equal(sheet.getCell('E7').value, 5);
  assert.equal(sheet.getCell('E8').value, 2);
  assert.equal(sheet.getCell('A8').value, '=Producto con código especial', 'untrusted text is written as text, never a formula');
  assert.equal(sheet.getCell('D8').value, 'Ñ-123');
  assert.equal(sheet.columnCount, 5);
  assert.equal(JSON.stringify(draft), before, 'creating a purchase order never modifies source data');
  await assert.rejects(supplierOrderWorkbook('El Cano', { ...draft, items: [] }, '2026-12-22'));
  await assert.rejects(supplierOrderWorkbook('El Cano', { ...draft, items: [{ ...draft.items[0], cantidad: 0 }] }, '2026-12-22'));
});

test('supplier draft restoration keeps quantities, ignores duplicates and rejects invalid saved data', async () => {
  const { restoreSupplierDraft, supplierOrderMessage } = await load();
  const item = { id: 'one', nombre: 'Filtro', marca: 'MANN', barcode: '00123', cantidad: 3 };
  const draft = restoreSupplierDraft({ proveedor: 'Proveedor', telefono: '+54abc123', notas: 'Cotizar', items: [item, item, { ...item, id: 'bad', cantidad: -1 }, { ...item, id: 'nan', cantidad: '3' }, { ...item, id: 'decimal', cantidad: 1.5 }, null] });
  assert.equal(draft.items.length, 1);
  assert.equal(draft.items[0].cantidad, 3);
  assert.equal(draft.telefono, '+54123');
  assert.ok(supplierOrderMessage('El Cano', draft).includes('1 producto · 3 unidades'));
  assert.ok(supplierOrderMessage('El Cano', draft).includes('Cotizar'));
  assert.deepEqual(restoreSupplierDraft(null).items, []);
  const { tenantView } = await import(pathToFileURL(path.resolve(__dirname, '../../client/app/lib/tenant-navigation.ts')));
  assert.equal(tenantView('/el-cano/admin/pedidos-proveedores/', 'el-cano'), 'orders');
  assert.equal(tenantView('/lorenzo/admin/pedidos-proveedores', 'el-cano'), undefined);
});
