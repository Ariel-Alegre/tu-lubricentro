'use client';
import { Alert, Button, Modal, Select } from 'antd';
import { PrinterOutlined } from '@ant-design/icons';
import { startTransition, useEffect, useRef, useState } from 'react';
import { formatPrice, productTitle } from '../../lib/products';
import { paymentLabel } from '../../lib/customers';
import { saleDate, saleItemKey, saleStateLabel, type Sale } from '../../lib/sales';
import { isTicketPaper, ticketPageRule, ticketPapers, ticketStyles, type TicketPaper } from '../../lib/ticket-print';

type Business = { nombre: string; telefono?: string; direccion?: string; ciudad?: string };

export default function SaleTicket({ sale, business, onClose }: { sale: Sale | null; business: Business; onClose: () => void }) {
  const ticket = useRef<HTMLDivElement>(null);
  const [error, setError] = useState('');
  const [paper, setPaper] = useState<TicketPaper>('58');
  useEffect(() => {
    try {
      const saved = localStorage.getItem('lubricentro:ticket-paper');
      if (isTicketPaper(saved)) startTransition(() => setPaper(saved));
    } catch { /* La impresión también funciona sin almacenamiento del navegador. */ }
  }, []);
  function changePaper(value: TicketPaper) {
    setPaper(value); setError('');
    try { localStorage.setItem('lubricentro:ticket-paper', value); } catch {}
  }
  function print() {
    if (!ticket.current) return;
    setError('');
    const frame = document.createElement('iframe');
    frame.title = 'Imprimir ticket de venta'; frame.style.cssText = `position:fixed;left:-10000px;top:0;width:${ticketPapers[paper].width}mm;height:1px;border:0`;
    document.body.append(frame);
    const doc = frame.contentDocument, win = frame.contentWindow;
    if (!doc || !win) { frame.remove(); setError('No se pudo preparar la impresión. Reintentá.'); return; }
    const style = doc.createElement('style');
    style.textContent = `html,body{margin:0;padding:0;background:#fff;color:#000} ${ticketStyles(paper)}`;
    doc.head.append(style); doc.title = `Ticket ${sale?.id.slice(0, 8).toUpperCase()}`;
    doc.documentElement.lang = 'es-AR'; doc.body.append(ticket.current.cloneNode(true));
    win.addEventListener('afterprint', () => frame.remove(), { once: true });
    window.setTimeout(() => {
      try {
        const content = doc.querySelector('.sale-ticket');
        style.textContent += ticketPageRule(paper, content?.getBoundingClientRect().height || 0);
        win.focus(); win.print();
      } catch { frame.remove(); setError('El navegador no pudo abrir la impresión. Reintentá.'); }
    }, 100);
    window.setTimeout(() => frame.remove(), 60000);
  }
  return <Modal className="sale-ticket-modal" title="Ticket de venta" open={Boolean(sale)} onCancel={onClose} footer={<><Button onClick={onClose}>Cerrar</Button><Button type="primary" icon={<PrinterOutlined />} disabled={!sale} onClick={print}>Imprimir ticket</Button></>} width={460}>
    {error && <Alert type="error" showIcon title={error} />}
    <div className="sale-ticket-paper"><label htmlFor="ticket-paper">Tamaño del papel</label><Select<TicketPaper> id="ticket-paper" value={paper} onChange={changePaper} options={Object.entries(ticketPapers).map(([value, config]) => ({ value: value as TicketPaper, label: config.label }))} /><p>Elegí el mismo tamaño en la impresora. Usá escala 100% y desactivá los encabezados y pies de página del navegador.</p></div>
    <style>{ticketStyles(paper)}</style>
    {sale && <div className="sale-ticket-preview"><div className="sale-ticket" ref={ticket}>
      <header className="sale-ticket-header"><h2>{business.nombre}</h2>{business.direccion && <p>{business.direccion}{business.ciudad ? ` · ${business.ciudad}` : ''}</p>}{business.telefono && <p>Tel. {business.telefono}</p>}<p>Ticket de venta</p></header>
      <div className="sale-ticket-meta"><p>Operación: {sale.id.slice(0, 8).toUpperCase()}</p><p>{saleDate(sale.fecha)}</p><p><b>Estado: {saleStateLabel(sale.estado || 'pagado')}</b></p>{sale.estado !== 'cancelado' && <p>{sale.estado === 'pendiente' ? 'Método previsto' : 'Pago'}: {paymentLabel(sale.metodoPago)}</p>}</div>
      {sale.items.map((item) => <div className="sale-ticket-row" key={saleItemKey(item)}><strong>{productTitle(item)}</strong>{item.type === 'service' && <small>Servicio</small>}<div className="sale-ticket-line"><span>{item.cantidad} × {formatPrice(item.precio)}</span><b>{formatPrice(item.subtotal || (Number(item.precio) * item.cantidad).toFixed(2))}</b></div></div>)}
      <div className="sale-ticket-total"><span>{sale.estado === 'cancelado' ? 'ANULADO' : sale.estado === 'pendiente' ? 'A PAGAR' : 'TOTAL'}</span><span>{formatPrice(sale.total)}</span></div><footer className="sale-ticket-footer"><p>{sale.estado === 'cancelado' ? 'Venta cancelada · Sin valor de cobro' : '¡Gracias por tu visita!'}</p><p>Comprobante no fiscal · Importes en ARS</p></footer>
    </div></div>}
  </Modal>;
}
