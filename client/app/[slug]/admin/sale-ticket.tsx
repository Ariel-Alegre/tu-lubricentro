'use client';
import { Alert, Button, InputNumber, Modal, Select } from 'antd';
import { DownloadOutlined, PrinterOutlined, WhatsAppOutlined } from '@ant-design/icons';
import { startTransition, useEffect, useRef, useState } from 'react';
import { formatPrice, productTitle } from '../../lib/products';
import { paymentLabel } from '../../lib/customers';
import { saleDate, saleItemKey, saleStateLabel, type Sale } from '../../lib/sales';
import { isTicketPaper, salePrinterStyles, ticketPapers, ticketPrintableWidth, ticketStyles, type TicketPaper } from '../../lib/ticket-print';

type Business = { nombre: string; telefono?: string; direccion?: string; ciudad?: string };

export default function SaleTicket({ sale, business, onClose }: { sale: Sale | null; business: Business; onClose: () => void }) {
  const ticket = useRef<HTMLDivElement>(null);
  const [error, setError] = useState('');
  const [paper, setPaper] = useState<TicketPaper>('58');
  const [widths, setWidths] = useState<Partial<Record<TicketPaper, number>>>({});
  const printableWidth = ticketPrintableWidth(paper, widths[paper]);
  const [pdf, setPdf] = useState<{ sale: Sale; business: Business; file: File } | null>(null);
  const [pdfError, setPdfError] = useState('');
  const [sharing, setSharing] = useState(false);
  const [shareNotice, setShareNotice] = useState('');
  const sharePending = useRef(false);
  // Prepare the file before the click so sharing keeps the browser's user activation.
  useEffect(() => {
    if (!sale) return;
    let cancelled = false;
    import('../../lib/ticket-pdf').then(({ createTicketPdf, ticketPdfFilename }) => {
      const operation = sale.id.slice(0, 8).toUpperCase();
      const blob = createTicketPdf({
        operation, business: business.nombre,
        address: business.direccion ? [business.direccion, business.ciudad].filter(Boolean).join(' · ') : undefined,
        phone: business.telefono, date: saleDate(sale.fecha), state: saleStateLabel(sale.estado || 'pagado'),
        payment: sale.estado === 'cancelado' ? undefined : `${sale.estado === 'pendiente' ? 'Método previsto' : 'Pago'}: ${paymentLabel(sale.metodoPago)}`,
        totalLabel: sale.estado === 'cancelado' ? 'ANULADO' : sale.estado === 'pendiente' ? 'A PAGAR' : 'TOTAL',
        total: formatPrice(sale.total), footer: sale.estado === 'cancelado' ? 'Venta cancelada · Sin valor de cobro' : '¡Gracias por tu visita!',
        items: sale.items.map((item) => ({ name: productTitle(item), service: item.type === 'service', quantityPrice: `${item.cantidad} × ${formatPrice(item.precio)}`, subtotal: formatPrice(item.subtotal || (Number(item.precio) * item.cantidad).toFixed(2)) })),
      });
      if (!cancelled) { setPdf({ sale, business, file: new File([blob], ticketPdfFilename(sale.id), { type: 'application/pdf' }) }); setPdfError(''); }
    }).catch(() => { if (!cancelled) setPdfError('No se pudo generar el PDF. Cerrá el ticket y volvé a abrirlo para reintentar.'); });
    return () => { cancelled = true; };
  }, [sale, business]);
  const file = pdf?.sale === sale && pdf?.business === business ? pdf.file : null;
  function downloadPdf() {
    if (!file) return;
    const url = URL.createObjectURL(file), link = document.createElement('a');
    link.href = url; link.download = file.name; document.body.append(link); link.click(); link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
  async function sharePdf() {
    if (!file || sharePending.current) return;
    setShareNotice('');
    if (!navigator.share || !navigator.canShare?.({ files: [file] })) {
      downloadPdf();
      setShareNotice('Descargamos el PDF. Abrí el chat del cliente en WhatsApp y adjuntalo como documento.');
      return;
    }
    sharePending.current = true; setSharing(true);
    try {
      await navigator.share({ files: [file], title: `Ticket de ${business.nombre}` });
    } catch (cause) {
      if (!(cause instanceof Error && cause.name === 'AbortError')) setShareNotice('No se pudo compartir el archivo. Podés descargar el PDF y adjuntarlo en WhatsApp.');
    } finally { sharePending.current = false; setSharing(false); }
  }
  useEffect(() => {
    try {
      const saved = localStorage.getItem('lubricentro:ticket-paper');
      if (isTicketPaper(saved)) startTransition(() => setPaper(saved));
      const savedWidths: Partial<Record<TicketPaper, number>> = {};
      for (const format of ['58', '80'] as const) {
        const width = Number(localStorage.getItem(`lubricentro:ticket-width:${format}`));
        if (ticketPrintableWidth(format, width) === width) savedWidths[format] = width;
      }
      startTransition(() => setWidths(savedWidths));
    } catch { /* La impresión también funciona sin almacenamiento del navegador. */ }
  }, []);
  function changePaper(value: TicketPaper) {
    setPaper(value); setError('');
    try { localStorage.setItem('lubricentro:ticket-paper', value); } catch {}
  }
  function changeWidth(value: number | null) {
    const width = value ?? ticketPapers[paper].width;
    setWidths((current) => ({ ...current, [paper]: width })); setError('');
    if (ticketPrintableWidth(paper, width) === width) {
      try { localStorage.setItem(`lubricentro:ticket-width:${paper}`, String(width)); } catch {}
    }
  }
  function print() {
    if (!ticket.current) return;
    setError('');
    const frame = document.createElement('iframe');
    frame.title = 'Imprimir ticket de venta'; frame.style.cssText = `position:fixed;left:-10000px;top:0;width:${printableWidth}mm;height:1px;border:0`;
    document.body.append(frame);
    const doc = frame.contentDocument, win = frame.contentWindow;
    if (!doc || !win) { frame.remove(); setError('No se pudo preparar la impresión. Reintentá.'); return; }
    const style = doc.createElement('style');
    style.textContent = salePrinterStyles(paper, printableWidth);
    doc.head.append(style); doc.title = `Ticket ${sale?.id.slice(0, 8).toUpperCase()}`;
    doc.documentElement.lang = 'es-AR'; doc.body.append(ticket.current.cloneNode(true));
    win.addEventListener('afterprint', () => frame.remove(), { once: true });
    window.setTimeout(() => {
      try {
        win.focus(); win.print();
      } catch { frame.remove(); setError('El navegador no pudo abrir la impresión. Reintentá.'); }
    }, 100);
    window.setTimeout(() => frame.remove(), 60000);
  }
  return <Modal className="sale-ticket-modal" title="Ticket de venta" open={Boolean(sale)} onCancel={onClose} footer={<div className="sale-ticket-actions"><Button onClick={onClose}>Cerrar</Button><Button icon={<DownloadOutlined />} disabled={!file || sharing} onClick={downloadPdf}>Descargar PDF</Button><Button icon={<PrinterOutlined />} disabled={!sale || (widths[paper] != null && printableWidth !== widths[paper])} onClick={print}>Imprimir ticket</Button><Button type="primary" icon={<WhatsAppOutlined />} disabled={!file} loading={sharing} onClick={sharePdf}>Compartir PDF</Button></div>} width={460}>
    {error && <Alert type="error" showIcon title={error} />}
    {pdfError && <Alert type="error" showIcon title={pdfError} />}
    {shareNotice && <Alert type="info" showIcon title={shareNotice} />}
    <p className="sale-ticket-share-help">Compartí el PDF y elegí WhatsApp. Si tu navegador no permite compartir archivos, se descargará para que lo adjuntes al chat.</p>
    <div className="sale-ticket-paper"><label htmlFor="ticket-paper">Tamaño del papel</label><Select<TicketPaper> id="ticket-paper" value={paper} onChange={changePaper} options={Object.entries(ticketPapers).map(([value, config]) => ({ value: value as TicketPaper, label: config.label }))} /><p>{paper === 'a4' ? 'Seleccioná tu impresora y papel A4.' : `En Destino, elegí tu impresora térmica y papel de ${paper} mm. Si imprime papel en blanco al final, revisá el largo del papel o la opción de ahorro de papel en las preferencias de la impresora.`} Usá escala 100%, márgenes Ninguno y desactivá encabezados y pies de página. Para guardar un archivo, usá Descargar PDF.</p></div>
    {paper !== 'a4' && <details className="sale-ticket-width-settings"><summary>Ajustar a mi impresora</summary><label htmlFor="ticket-printable-width">Ancho disponible de impresión</label><InputNumber id="ticket-printable-width" value={widths[paper] ?? ticketPapers[paper].width} min={44} max={ticketPapers[paper].width} precision={0} suffix="mm" onChange={changeWidth} /><p>Usá el ancho que indica tu controlador. Por ejemplo, si muestra 58(48), ingresá 48 mm. Se guarda solo en este navegador, por tamaño de papel.</p><Button size="small" onClick={() => changeWidth(ticketPapers[paper].width)}>Restablecer ancho estándar</Button></details>}
    <style>{ticketStyles(paper, printableWidth)}</style>
    {sale && <div className="sale-ticket-preview"><div className="sale-ticket" ref={ticket}>
      <header className="sale-ticket-header"><h2>{business.nombre}</h2>{business.direccion && <p>{business.direccion}{business.ciudad ? ` · ${business.ciudad}` : ''}</p>}{business.telefono && <p>Tel. {business.telefono}</p>}<p>Ticket de venta</p></header>
      <div className="sale-ticket-meta"><p>Operación: {sale.id.slice(0, 8).toUpperCase()}</p><p>{saleDate(sale.fecha)}</p><p><b>Estado: {saleStateLabel(sale.estado || 'pagado')}</b></p>{sale.estado !== 'cancelado' && <p>{sale.estado === 'pendiente' ? 'Método previsto' : 'Pago'}: {paymentLabel(sale.metodoPago)}</p>}</div>
      {sale.items.map((item) => <div className="sale-ticket-row" key={saleItemKey(item)}><strong>{productTitle(item)}</strong>{item.type === 'service' && <small>Servicio</small>}<div className="sale-ticket-line"><span>{item.cantidad} × {formatPrice(item.precio)}</span><b>{formatPrice(item.subtotal || (Number(item.precio) * item.cantidad).toFixed(2))}</b></div></div>)}
      <div className="sale-ticket-total"><span>{sale.estado === 'cancelado' ? 'ANULADO' : sale.estado === 'pendiente' ? 'A PAGAR' : 'TOTAL'}</span><span>{formatPrice(sale.total)}</span></div><footer className="sale-ticket-footer"><p>{sale.estado === 'cancelado' ? 'Venta cancelada · Sin valor de cobro' : '¡Gracias por tu visita!'}</p><p>Comprobante no fiscal · Importes en ARS</p></footer>
    </div></div>}
  </Modal>;
}
