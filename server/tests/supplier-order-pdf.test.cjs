const test = require('node:test');
const assert = require('node:assert/strict');
const { inflateSync } = require('node:zlib');

test('pedido PDF: todas las páginas, cantidades y referencias; sin datos internos ni cambios al pedido', async () => {
  const { supplierOrderPdf } = await import('../../client/app/lib/supplier-orders.ts');
  const draft = { proveedor: 'Proveedor privado', notas: 'Nota interna privada', items: Array.from({ length: 90 }, (_, index) => ({
    id: `producto-${index}`, nombre: `Filtro Ñandú ${index}`, marca: 'MANN', modelo: `W712/95-${index}`, cantidad: index + 1,
    barcode: 'CODIGO-PRIVADO', precio: '987654.32', costo: '876543.21', stock: 76543,
  })) };
  const before = JSON.stringify(draft);
  const blob = await supplierOrderPdf(draft);
  assert.equal(blob.type, 'application/pdf');
  const pdf = Buffer.from(await blob.arrayBuffer()).toString('latin1');
  assert.ok(pdf.startsWith('%PDF-'));
  assert.ok(pdf.trimEnd().endsWith('%%EOF'));
  const pages = (pdf.match(/\/Type \/Page\b/g) || []).length;
  assert.ok(pages > 1);
  let text = '';
  for (const match of pdf.matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)) text += inflateSync(Buffer.from(match[1], 'latin1')).toString('latin1');
  for (const item of draft.items) {
    assert.ok(text.includes(`(${item.nombre})`), item.nombre);
    assert.ok(text.includes(`(${item.modelo})`), item.modelo);
    assert.ok(text.includes(`(${item.cantidad})`), String(item.cantidad));
  }
  assert.equal((text.match(/\(Producto\)/g) || []).length, pages, 'cada página repite los encabezados');
  for (const hidden of [draft.proveedor, draft.notas, 'CODIGO-PRIVADO', '987654.32', '876543.21', '76543']) assert.equal(text.includes(hidden), false, hidden);
  assert.equal(JSON.stringify(draft), before);
  await assert.rejects(supplierOrderPdf({ ...draft, items: [] }));
  for (const cantidad of [0, -1, 1.5, NaN]) await assert.rejects(supplierOrderPdf({ ...draft, items: [{ ...draft.items[0], cantidad }] }));
});

test('pedido PDF: un texto muy extenso continúa hasta el final sin recortarse', async () => {
  const { supplierOrderPdf } = await import('../../client/app/lib/supplier-orders.ts');
  const blob = await supplierOrderPdf({ proveedor: '', notas: '', items: [{ id: 'long', nombre: 'Referencia extensa '.repeat(500) + 'FIN-DEL-PRODUCTO', cantidad: 1000000 }] });
  const pdf = Buffer.from(await blob.arrayBuffer()).toString('latin1');
  let text = '';
  for (const match of pdf.matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)) text += inflateSync(Buffer.from(match[1], 'latin1')).toString('latin1');
  assert.ok(text.includes('FIN-DEL-PRODUCTO'));
  assert.ok(text.includes('(1000000)'));
  assert.ok((pdf.match(/\/Type \/Page\b/g) || []).length > 1);
});
