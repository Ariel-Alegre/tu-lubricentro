export const ticketPapers = {
  '58': { label: 'Térmica pequeña · 58 mm', width: 58, margin: 2, font: 11, heading: 15, total: 15 },
  '80': { label: 'Térmica · 80 mm', width: 80, margin: 3, font: 12, heading: 18, total: 18 },
  a4: { label: 'Hoja A4', width: 210, margin: 10, font: 13, heading: 22, total: 22 },
} as const;
export type TicketPaper = keyof typeof ticketPapers;
export const isTicketPaper = (value: unknown): value is TicketPaper => typeof value === 'string' && value in ticketPapers && Object.hasOwn(ticketPapers, value);

export function ticketPrintableWidth(paper: TicketPaper, value?: unknown): number {
  const max = ticketPapers[paper].width;
  return typeof value === 'number' && Number.isFinite(value) && Number.isInteger(value) && value >= (paper === 'a4' ? 100 : 44) && value <= max ? value : max;
}

export function ticketStyles(paper: TicketPaper, printableWidth?: number) {
  const config = ticketPapers[paper];
  const contentWidth = ticketPrintableWidth(paper, printableWidth) - 2 * config.margin;
  return `.sale-ticket{width:${contentWidth}mm;max-width:100%;margin:0 auto;padding:0;box-sizing:border-box;overflow-wrap:anywhere;color:#000;background:#fff;font:${config.font}px Arial,sans-serif;line-height:1.4}
  .sale-ticket h2{text-align:center;margin:0 0 8px;font-size:${config.heading}px;line-height:1.25}
  .sale-ticket p{margin:5px 0}.sale-ticket-header,.sale-ticket-footer{text-align:center}
  .sale-ticket-meta{border-top:1px dashed #777;border-bottom:1px dashed #777;padding:8px 0;margin:10px 0}
  .sale-ticket-row{padding:8px 0;border-bottom:1px dashed #aaa;break-inside:avoid}
  .sale-ticket-row strong,.sale-ticket-row small{display:block;margin-bottom:5px}
  .sale-ticket-line,.sale-ticket-total{display:flex;flex-wrap:wrap;justify-content:space-between;gap:4px 8px}
  .sale-ticket-line>*,.sale-ticket-total>*{min-width:0;max-width:100%;overflow-wrap:anywhere}
  .sale-ticket-line>b,.sale-ticket-total>span:last-child{flex-shrink:0;white-space:nowrap;margin-inline-start:auto;text-align:right}
  .sale-ticket-total{padding:0;margin:14px 0;font-size:${config.total}px;font-weight:bold;break-inside:avoid}
  .sale-ticket-footer{border-top:1px dashed #777;padding-top:10px;font-size:${config.font - 1}px;break-inside:avoid}`;
}

export function ticketPageRule(paper: TicketPaper, heightPixels: number) {
  const config = ticketPapers[paper];
  // Thermal rolls use the rendered content height, avoiding an A4-sized blank tail.
  const height = Math.max(40, Math.ceil(heightPixels * 25.4 / 96 + config.margin * 2 + 2));
  return `@page{size:${paper === 'a4' ? 'A4' : `${config.width}mm ${height}mm`};margin:${config.margin}mm}`;
}

export function salePrinterStyles(paper: TicketPaper, printableWidth?: number) {
  const config = ticketPapers[paper];
  // Let the driver choose its actual sheet/roll. A custom short CSS page can
  // otherwise be centered on a fixed Letter/roll sheet by Chromium.
  return `${ticketStyles(paper, printableWidth)}
    @page{size:${paper === 'a4' ? 'A4' : 'auto'};margin:0}
    html,body{margin:0!important;min-height:0!important;height:auto!important;overflow:hidden;background:#fff;color:#000}
    body{display:block!important;padding:${config.margin}mm!important;box-sizing:border-box}
    .sale-ticket{margin:0!important;max-width:100%;box-shadow:none;border-radius:0}
    @media print{html,body{overflow:visible!important}.sale-ticket{print-color-adjust:exact;-webkit-print-color-adjust:exact}}`;
}

export function customerQrPrintStyles(paper: TicketPaper) {
  const config = ticketPapers[paper];
  const width = paper === 'a4' ? 100 : config.width - config.margin * 2;
  const qrSize = paper === '58' ? 48 : paper === '80' ? 64 : 78;
  return `html,body{margin:0;padding:0;background:#fff;color:#000}
  .customer-qr-print-sheet{box-sizing:border-box;width:${width}mm;max-width:100%;margin:0 auto;text-align:center;overflow-wrap:anywhere;font:${config.font}px Arial,sans-serif;line-height:1.5}
  .qr-print-brand{display:block;font-size:${config.font - 1}px}
  .customer-qr-print-sheet h1{margin:3mm 0;font-size:${config.heading}px;line-height:1.3}
  .customer-qr-print-sheet h2{font-size:${config.font + 1}px;margin:3mm 0}
  .customer-qr-print-sheet p{margin:2mm 0}
  .qr-print-plate{box-sizing:border-box;display:inline-block;max-width:100%;font-size:${config.heading + 3}px;letter-spacing:.5mm;padding:1mm 2mm;border:1px solid #000}
  .customer-qr-print-sheet .ant-qrcode{box-sizing:border-box;display:block;width:${qrSize}mm!important;height:${qrSize}mm!important;max-width:100%;padding:4mm!important;margin:2mm auto;background:#fff!important;border:0!important;border-radius:0!important;break-inside:avoid}
  .customer-qr-print-sheet svg{display:block;width:100%;height:100%}
  .qr-print-url{display:block;margin:3mm 0;font-size:${config.font - 1}px;overflow-wrap:anywhere}
  .customer-qr-print-sheet small{display:block;font-size:${config.font - 1}px}`;
}

export function productLabelPrintStyles(paper: TicketPaper) {
  const config = ticketPapers[paper];
  return `.product-label-preview{box-sizing:border-box;display:block;width:${config.width - config.margin * 2}mm;max-width:100%;margin:0 auto;padding:0;border:0;background:#fff;color:#000;break-inside:avoid}
  .product-label-preview svg{display:block;width:100%;max-width:100%;height:auto}
  .product-label-qr{box-sizing:border-box;width:48mm;max-width:100%;margin:0 auto;padding:4mm;background:#fff;text-align:center}
  .product-label-qr>div{width:100%!important;height:auto!important;padding:0!important}
  .product-label-qr p{margin:2mm 0 0;font:11px monospace;overflow-wrap:anywhere}`;
}
