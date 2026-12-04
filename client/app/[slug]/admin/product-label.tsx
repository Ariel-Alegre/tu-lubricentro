'use client';
import { Alert, Button, Modal, QRCode, Select } from 'antd';
import { PrinterOutlined } from '@ant-design/icons';
import { startTransition, useEffect, useRef, useState } from 'react';
import type { Product } from '../../lib/products';
import { isTicketPaper, productLabelPrintStyles, ticketPageRule, ticketPapers, type TicketPaper } from '../../lib/ticket-print';

export default function ProductLabel({ product, onClose }: { product: Product | null; onClose: () => void }) {
  const label = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const [ready, setReady] = useState('');
  const [error, setError] = useState('');
  const [paper, setPaper] = useState<TicketPaper>('58');
  // JsBarcode reserves non-ASCII bytes for control codes, so Unicode needs QR.
  const needsQr = Boolean(product?.barcode && !/^[\x20-\x7E]+$/.test(product.barcode));
  useEffect(() => {
    if (!product) return;
    try {
      const saved = localStorage.getItem('lubricentro:ticket-paper');
      if (isTicketPaper(saved)) startTransition(() => setPaper(saved));
    } catch { /* Se puede imprimir sin almacenamiento del navegador. */ }
  }, [product]);
  function changePaper(value: TicketPaper) {
    setPaper(value); setError('');
    try { localStorage.setItem('lubricentro:ticket-paper', value); } catch {}
  }
  useEffect(() => {
    if (!product?.barcode || needsQr) return;
    let cancelled = false;
    import('jsbarcode').then(({ default: barcode }) => {
      if (!cancelled && svg.current) {
        barcode(svg.current, product.barcode!, { format: 'CODE128', width: 2, height: 65, margin: 16, fontSize: 16, background: '#ffffff', lineColor: '#000000' });
        setReady(product.barcode!);
      }
    }).catch(() => { if (!cancelled) setError('No se pudo generar la etiqueta'); });
    return () => { cancelled = true; };
  }, [product, needsQr]);

  function print() {
    if (!label.current || !product?.barcode || (!needsQr && ready !== product.barcode)) return;
    setError('');
    const frame = document.createElement('iframe'); frame.title = 'Imprimir etiqueta'; frame.style.cssText = `position:fixed;left:-10000px;top:0;width:${ticketPapers[paper].width}mm;height:1px;border:0`; document.body.append(frame);
    const doc = frame.contentDocument; const win = frame.contentWindow;
    if (!doc || !win) { frame.remove(); setError('No se pudo preparar la impresión. Reintentá.'); return; }
    const style = doc.createElement('style'); style.textContent = `html,body{margin:0;padding:0;background:#fff;color:#000} ${productLabelPrintStyles(paper)}`;
    doc.head.append(style); doc.title = 'Etiqueta de producto'; doc.documentElement.lang = 'es-AR'; doc.body.append(label.current.cloneNode(true));
    win.addEventListener('afterprint', () => frame.remove(), { once: true });
    window.setTimeout(() => {
      try {
        style.textContent += ticketPageRule(paper, doc.querySelector('.product-label-preview')?.getBoundingClientRect().height || 0);
        win.focus(); win.print();
      } catch { frame.remove(); setError('El navegador no pudo abrir la impresión. Reintentá.'); }
    }, 100);
    window.setTimeout(() => frame.remove(), 60000);
  }
  return <Modal title="Etiqueta del producto" open={Boolean(product)} onCancel={onClose} footer={<><Button onClick={onClose}>Cerrar</Button><Button type="primary" icon={<PrinterOutlined />} disabled={!product?.barcode || (!needsQr && ready !== product.barcode)} onClick={print}>Imprimir etiqueta</Button></>} width={620}>
    {error && <Alert type="error" title={error} showIcon />}
    {product && <><p>Imprimí y pegá esta etiqueta. En Productos, seleccioná “Escanear etiqueta” y usá tu lector de código de barras.</p><div className="product-label-paper"><label htmlFor="product-label-paper">Tamaño del papel</label><Select<TicketPaper> id="product-label-paper" value={paper} onChange={changePaper} options={Object.entries(ticketPapers).map(([value, config]) => ({ value: value as TicketPaper, label: config.label }))} /><p>Elegí el mismo tamaño en la impresora, con escala 100% y sin encabezados ni pies de página del navegador.</p></div><style>{productLabelPrintStyles(paper)}</style>{needsQr && <Alert type="info" showIcon title="Este código incluye caracteres como Ñ: la etiqueta usa QR para conservarlos. Para leerla necesitás un lector 2D compatible con QR, o ingresar el código manualmente." />}<div className="product-label-scroll"><div className="product-label-preview" ref={label}>{needsQr ? <div className="product-label-qr"><QRCode type="svg" value={product.barcode!} size={200} bordered={false} /><p>{product.barcode}</p></div> : <svg ref={svg} role="img" aria-label={`Código ${product.barcode}`} />}</div></div></>}
  </Modal>;
}
