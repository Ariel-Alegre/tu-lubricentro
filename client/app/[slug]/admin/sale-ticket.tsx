'use client';
import { Alert, Button, Modal } from 'antd';
import { PrinterOutlined } from '@ant-design/icons';
import { useRef, useState } from 'react';
import { formatPrice, productTitle } from '../../lib/products';
import { paymentLabel } from '../../lib/customers';
import { saleDate, saleItemKey, type Sale } from '../../lib/sales';

type Business = { nombre: string; telefono?: string; direccion?: string; ciudad?: string };

export default function SaleTicket({ sale, business, onClose }: { sale: Sale | null; business: Business; onClose: () => void }) {
  const ticket = useRef<HTMLDivElement>(null);
  const [error, setError] = useState('');
  function print() {
    if (!ticket.current) return;
    setError('');
    const frame = document.createElement('iframe');
    frame.title = 'Imprimir ticket de venta'; frame.style.cssText = 'position:fixed;width:0;height:0;border:0';
    document.body.append(frame);
    const doc = frame.contentDocument, win = frame.contentWindow;
    if (!doc || !win) { frame.remove(); setError('No se pudo preparar la impresión. Reintentá.'); return; }
    const style = doc.createElement('style');
    style.textContent = '@page{margin:4mm}body{margin:0;background:#fff;color:#000;font:12px Arial,sans-serif}.sale-ticket{width:72mm;max-width:100%;box-sizing:border-box;overflow-wrap:anywhere}.sale-ticket h2{text-align:center;margin:0 0 8px;font-size:18px}.sale-ticket p{margin:5px 0}.sale-ticket-header,.sale-ticket-footer{text-align:center}.sale-ticket-meta{border-top:1px dashed #777;border-bottom:1px dashed #777;padding:10px 0;margin:12px 0}.sale-ticket-row{padding:10px 0;border-bottom:1px dashed #aaa;break-inside:avoid}.sale-ticket-row strong,.sale-ticket-row small{display:block;margin-bottom:5px}.sale-ticket-line,.sale-ticket-total{display:flex;justify-content:space-between;gap:8px}.sale-ticket-total{margin:18px 0;font-size:18px;font-weight:bold}.sale-ticket-footer{border-top:1px dashed #777;padding-top:12px;font-size:11px}';
    doc.head.append(style); doc.title = `Ticket ${sale?.id.slice(0, 8).toUpperCase()}`;
    doc.documentElement.lang = 'es-AR'; doc.body.append(ticket.current.cloneNode(true));
    win.addEventListener('afterprint', () => frame.remove(), { once: true });
    window.setTimeout(() => { try { win.focus(); win.print(); } catch { frame.remove(); setError('El navegador no pudo abrir la impresión. Reintentá.'); } }, 100);
    window.setTimeout(() => frame.remove(), 60000);
  }
  return <Modal title="Ticket de venta" open={Boolean(sale)} onCancel={onClose} footer={<><Button onClick={onClose}>Cerrar</Button><Button type="primary" icon={<PrinterOutlined />} disabled={!sale} onClick={print}>Imprimir ticket</Button></>} width={460}>
    {error && <Alert type="error" showIcon title={error} />}
    {sale && <div className="sale-ticket-preview"><div className="sale-ticket" ref={ticket}>
      <header className="sale-ticket-header"><h2>{business.nombre}</h2>{business.direccion && <p>{business.direccion}{business.ciudad ? ` · ${business.ciudad}` : ''}</p>}{business.telefono && <p>Tel. {business.telefono}</p>}<p>Ticket de venta</p></header>
      <div className="sale-ticket-meta"><p>Operación: {sale.id.slice(0, 8).toUpperCase()}</p><p>{saleDate(sale.fecha)}</p><p>Pago: {paymentLabel(sale.metodoPago)}</p></div>
      {sale.items.map((item) => <div className="sale-ticket-row" key={saleItemKey(item)}><strong>{productTitle(item)}</strong>{item.type === 'service' && <small>Servicio</small>}<div className="sale-ticket-line"><span>{item.cantidad} × {formatPrice(item.precio)}</span><b>{formatPrice(item.subtotal || (Number(item.precio) * item.cantidad).toFixed(2))}</b></div></div>)}
      <div className="sale-ticket-total"><span>TOTAL</span><span>{formatPrice(sale.total)}</span></div><footer className="sale-ticket-footer"><p>¡Gracias por tu visita!</p><p>Comprobante no fiscal · Importes en ARS</p></footer>
    </div></div>}
  </Modal>;
}
