import { jsPDF } from 'jspdf';

export type TicketPdfData = {
  operation: string; business: string; address?: string; phone?: string; date: string;
  state: string; payment?: string; totalLabel: string; total: string; footer: string;
  items: { name: string; service: boolean; quantityPrice: string; subtotal: string }[];
};

// A digital receipt uses paginated A4 pages, independently of the printer setting.
export function createTicketPdf(data: TicketPdfData): Blob {
  const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
  const margin = 18, width = 174, bottom = 275;
  let y = 22;
  const clean = (value: string) => value.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\u00a0|\u202f/g, ' ');
  function line(value: string, bold = false, size = 11) {
    doc.setFont('helvetica', bold ? 'bold' : 'normal'); doc.setFontSize(size);
    const lines: string[] = doc.splitTextToSize(clean(value), width);
    for (const text of lines) {
      if (y + 6 > bottom) { doc.addPage(); y = 22; }
      doc.text(text, margin, y); y += size * 0.3528 * 1.4;
    }
  }
  function divider() {
    if (y + 6 > bottom) { doc.addPage(); y = 22; }
    y += 2; doc.setDrawColor(205); doc.line(margin, y, margin + width, y); y += 7;
  }
  doc.setProperties({ title: `Ticket ${data.operation}`, subject: 'Comprobante de venta no fiscal', author: data.business });
  line(data.business, true, 19);
  if (data.address) line(data.address);
  if (data.phone) line(`Tel. ${data.phone}`);
  divider();
  line('Ticket de venta', true, 14);
  line(`Operación: ${data.operation}`);
  line(data.date);
  line(`Estado: ${data.state}`, true);
  if (data.payment) line(data.payment);
  divider();
  for (const item of data.items) {
    line(item.name, true);
    if (item.service) line('Servicio', false, 9);
    line(`${item.quantityPrice}   |   ${item.subtotal}`);
    divider();
  }
  line(`${data.totalLabel}: ${data.total}`, true, 16);
  divider();
  line(data.footer);
  line('Comprobante no fiscal · Importes en ARS', false, 9);
  return doc.output('blob');
}

export function ticketPdfFilename(operation: string) {
  return `ticket-${operation.replace(/[^a-zA-Z0-9-]/g, '').slice(0, 64) || 'venta'}.pdf`;
}
