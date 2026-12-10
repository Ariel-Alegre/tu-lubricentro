const test = require('node:test');
const assert = require('node:assert/strict');

test('tickets: ancho estándar restaurado y ajuste opcional por impresora para cada formato', async () => {
  const { ticketStyles, salePrinterStyles, ticketPrintableWidth } = await import('../../client/app/lib/ticket-print.ts');
  for (const [paper, available, content] of [['58', undefined, 54], ['58', 48, 44], ['58', 52, 48], ['80', undefined, 74], ['80', 72, 66], ['a4', undefined, 190]]) {
    assert.ok(ticketStyles(paper, available).includes(`width:${content}mm;`));
    assert.ok(salePrinterStyles(paper, available).includes(`width:${content}mm;`));
  }
  for (const invalid of [null, '48', NaN, Infinity, -1, 0, 40, 48.5, 59, '<script>']) assert.equal(ticketPrintableWidth('58', invalid), 58);
  assert.equal(ticketPrintableWidth('80', 72), 72);
  assert.ok(salePrinterStyles('a4').includes('size:A4'));
  assert.ok(salePrinterStyles('58').includes('size:auto'));
});
