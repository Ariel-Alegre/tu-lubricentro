const test = require('node:test');
const assert = require('node:assert/strict');
const { inflateSync } = require('node:zlib');

test('PDF de venta: archivo real, importes, estado y paginación sin cortar productos', async () => {
  const { createTicketPdf, ticketPdfFilename } = await import('../../client/app/lib/ticket-pdf.ts');
  const data = {
    operation: 'ABC12345', business: 'Lubricentro Ñandú', address: 'Dirección 123', phone: '1161361408',
    date: '8/12/26, 10:30', state: 'Pendiente', payment: 'Método previsto: Efectivo',
    totalLabel: 'A PAGAR', total: '$ 12.345,67', footer: '¡Gracias por tu visita!',
    items: Array.from({ length: 100 }, (_, index) => ({ name: `Filtro ${index} · MANN · W712/95 ` + 'Referencia larga '.repeat(8), service: index === 99, quantityPrice: '2 × $ 100,00', subtotal: '$ 200,00' })),
  };
  const blob = createTicketPdf(data);
  assert.equal(blob.type, 'application/pdf');
  const bytes = Buffer.from(await blob.arrayBuffer());
  const pdf = bytes.toString('latin1');
  assert.ok(pdf.startsWith('%PDF-'));
  assert.ok(pdf.trimEnd().endsWith('%%EOF'));
  assert.ok((pdf.match(/\/Type \/Page\b/g) || []).length > 1);
  let content = '';
  for (const match of pdf.matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)) {
    try { content += inflateSync(Buffer.from(match[1], 'latin1')).toString('latin1'); } catch {}
  }
  for (const value of ['Lubricentro Ñandú', 'Dirección 123', 'ABC12345', 'Pendiente', 'Filtro 0', 'Filtro 99', 'Servicio', 'A PAGAR: $ 12.345,67', 'Comprobante no fiscal']) assert.ok(content.includes(value), value);
  assert.equal(ticketPdfFilename('../ABC/123'), 'ticket-ABC123.pdf');
  assert.equal(ticketPdfFilename(''), 'ticket-venta.pdf');
});
