export const ticketPapers = {
  '58': { label: 'Térmica pequeña · 58 mm', width: 58, margin: 2, font: 11, heading: 15, total: 15 },
  '80': { label: 'Térmica · 80 mm', width: 80, margin: 3, font: 12, heading: 18, total: 18 },
  a4: { label: 'Hoja A4', width: 210, margin: 10, font: 13, heading: 22, total: 22 },
} as const;
export type TicketPaper = keyof typeof ticketPapers;
export const isTicketPaper = (value: unknown): value is TicketPaper => typeof value === 'string' && value in ticketPapers && Object.hasOwn(ticketPapers, value);

export function ticketStyles(paper: TicketPaper) {
  const config = ticketPapers[paper];
  return `.sale-ticket{width:${config.width - 2 * config.margin}mm;max-width:100%;margin:0 auto;padding:0;box-sizing:border-box;overflow-wrap:anywhere;color:#000;background:#fff;font:${config.font}px Arial,sans-serif;line-height:1.4}
  .sale-ticket h2{text-align:center;margin:0 0 8px;font-size:${config.heading}px;line-height:1.25}
  .sale-ticket p{margin:5px 0}.sale-ticket-header,.sale-ticket-footer{text-align:center}
  .sale-ticket-meta{border-top:1px dashed #777;border-bottom:1px dashed #777;padding:8px 0;margin:10px 0}
  .sale-ticket-row{padding:8px 0;border-bottom:1px dashed #aaa;break-inside:avoid}
  .sale-ticket-row strong,.sale-ticket-row small{display:block;margin-bottom:5px}
  .sale-ticket-line,.sale-ticket-total{display:flex;flex-wrap:wrap;justify-content:space-between;gap:4px 8px}
  .sale-ticket-line>*,.sale-ticket-total>*{min-width:0;max-width:100%;overflow-wrap:anywhere}
  .sale-ticket-total{padding:0;margin:14px 0;font-size:${config.total}px;font-weight:bold;break-inside:avoid}
  .sale-ticket-footer{border-top:1px dashed #777;padding-top:10px;font-size:${config.font - 1}px;break-inside:avoid}`;
}

export function ticketPageRule(paper: TicketPaper, heightPixels: number) {
  const config = ticketPapers[paper];
  // Thermal rolls use the rendered content height, avoiding an A4-sized blank tail.
  const height = Math.max(40, Math.ceil(heightPixels * 25.4 / 96 + config.margin * 2 + 2));
  return `@page{size:${paper === 'a4' ? 'A4' : `${config.width}mm ${height}mm`};margin:${config.margin}mm}`;
}
