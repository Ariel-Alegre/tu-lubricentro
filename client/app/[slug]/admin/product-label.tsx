'use client';
import { Alert, Button, Modal } from 'antd';
import { PrinterOutlined } from '@ant-design/icons';
import { useEffect, useRef, useState } from 'react';
import { formatPrice, type Product } from '../../lib/products';

export default function ProductLabel({ product, onClose }: { product: Product | null; onClose: () => void }) {
  const label = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const [ready, setReady] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    if (!product?.barcode) return;
    let cancelled = false;
    import('jsbarcode').then(({ default: barcode }) => {
      if (!cancelled && svg.current) {
        barcode(svg.current, product.barcode!, { format: 'CODE128', width: 2, height: 65, margin: 16, fontSize: 16, background: '#ffffff', lineColor: '#000000' });
        setReady(product.barcode!);
      }
    }).catch(() => { if (!cancelled) setError('No se pudo generar la etiqueta'); });
    return () => { cancelled = true; };
  }, [product]);

  function print() {
    if (!label.current) return;
    const frame = document.createElement('iframe'); frame.title = 'Imprimir etiqueta'; frame.style.cssText = 'position:fixed;width:0;height:0;border:0'; document.body.append(frame);
    const doc = frame.contentDocument; const win = frame.contentWindow;
    if (!doc || !win) { frame.remove(); return; }
    const style = doc.createElement('style'); style.textContent = '@page{margin:10mm}body{margin:0;font-family:Arial,sans-serif;color:#000;background:#fff}.product-label-preview{text-align:center;display:inline-block;max-width:100%;border:1px dashed #aaa;padding:12px;box-sizing:border-box}.product-label-preview strong{display:block;font-size:16px}.product-label-preview p{margin:8px 0}svg{display:block;max-width:100%;height:auto}';
    doc.head.append(style); doc.title = 'Etiqueta de producto'; doc.body.append(label.current.cloneNode(true));
    win.addEventListener('afterprint', () => frame.remove(), { once: true });
    window.setTimeout(() => { win.focus(); win.print(); }, 100);
    window.setTimeout(() => frame.remove(), 60000);
  }
  return <Modal title="Etiqueta del producto" open={Boolean(product)} onCancel={onClose} footer={<><Button onClick={onClose}>Cerrar</Button><Button type="primary" icon={<PrinterOutlined />} disabled={!product?.barcode || ready !== product.barcode} onClick={print}>Imprimir etiqueta</Button></>} width={620}>
    {error && <Alert type="error" title={error} showIcon />}
    {product && <><p>Imprimí y pegá esta etiqueta. En Productos, seleccioná “Escanear etiqueta” y usá tu lector de código de barras.</p><div className="product-label-scroll"><div className="product-label-preview" ref={label}><strong>{product.nombre}</strong><p>{formatPrice(product.precio)}</p><svg ref={svg} role="img" aria-label={`Código ${product.barcode}`} /></div></div></>}
  </Modal>;
}
