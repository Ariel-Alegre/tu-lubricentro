'use client';
import { apiFetch as fetch } from '../../lib/static-api';
import { startTransition, useEffect, useRef, useState } from 'react';
import { Alert, Button, Input, Modal, QRCode, Select, Spin } from 'antd';
import { CheckOutlined, CopyOutlined, DownloadOutlined, PrinterOutlined, QrcodeOutlined } from '@ant-design/icons';
import { useRouter } from '../../lib/static-navigation';
import { sharedHistoryPath } from '../../lib/shared-history';
import { useDesktopStatus } from '../../lib/desktop';
import { customerQrPrintStyles, isTicketPaper, ticketPageRule, ticketPapers, type TicketPaper } from '../../lib/ticket-print';
import './customer-history-qr.css';

export default function CustomerHistoryQR({ slug, vehicleId, plate, businessName, open, onClose }: { slug: string; vehicleId: string; plate: string; businessName: string; open: boolean; onClose: () => void }) {
  const router = useRouter();
  const desktopStatus = useDesktopStatus();
  const blocked = typeof window !== 'undefined' && Boolean(window.TU_LUBRICENTRO_DESKTOP) && !desktopStatus?.historyEnabled;
  const [shared, setShared] = useState<{ vehicleId: string; slug: string; plate: string; link: string } | null>(null);
  const link = !blocked && shared?.vehicleId === vehicleId && shared.slug === slug && shared.plate === plate ? shared.link : '';
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const [retry, setRetry] = useState(0);
  const qr = useRef<HTMLDivElement>(null);
  const printSheet = useRef<HTMLElement>(null);
  const [paper, setPaper] = useState<TicketPaper>('58');
  useEffect(() => {
    if (!open) return;
    try {
      const saved = localStorage.getItem('lubricentro:ticket-paper');
      if (isTicketPaper(saved)) startTransition(() => setPaper(saved));
    } catch { /* Se puede imprimir sin almacenamiento del navegador. */ }
  }, [open]);
  function changePaper(value: TicketPaper) {
    setPaper(value);
    try { localStorage.setItem('lubricentro:ticket-paper', value); } catch {}
  }
  useEffect(() => {
    if (!open || blocked) return;
    const controller = new AbortController();
    fetch(`/api/tenant/${slug}/customers/vehicles/${vehicleId}/share`, { method: 'POST', signal: controller.signal, cache: 'no-store' }).then(async (response) => {
      if (response.status === 401 || response.status === 403) { router.replace('/login/admin?reason=revoked'); router.refresh(); }
      const data = await response.json();
      if (!response.ok || typeof data.slug !== 'string' || !/^[A-Z0-9]{5,10}$/.test(data.patente)) throw new Error(data.message || 'No se pudo generar el QR');
      if (!controller.signal.aborted) { setShared({ vehicleId, slug, plate, link: `${window.TU_LUBRICENTRO_DESKTOP ? 'https://www.tulubricentro.com' : window.location.origin}${sharedHistoryPath(data.slug, data.patente)}` }); setError(''); }
    }).catch((cause) => { if (!controller.signal.aborted) setError(cause.message || 'No se pudo generar el QR'); });
    return () => controller.abort();
  }, [slug, vehicleId, plate, open, retry, router, blocked]);
  async function copy() {
    try { await navigator.clipboard.writeText(link); setCopied(true); }
    catch { setError('No se pudo copiar. Podés seleccionar y copiar el enlace que aparece debajo del QR.'); }
  }
  function download() {
    try {
      const source = qr.current?.querySelector('canvas'); if (!source) return;
      const canvas = document.createElement('canvas'); canvas.width = source.width + 48; canvas.height = source.height + 48;
      const context = canvas.getContext('2d'); if (!context) throw new Error();
      context.fillStyle = '#fff'; context.fillRect(0, 0, canvas.width, canvas.height); context.drawImage(source, 24, 24);
      const anchor = document.createElement('a'); anchor.href = canvas.toDataURL('image/png'); anchor.download = `historial-${plate}.png`; anchor.click();
    } catch { setError('No se pudo descargar el QR. Intentá nuevamente.'); }
  }
  function print() {
    if (!link || !printSheet.current?.querySelector('svg')) { setError('Esperá a que termine de generarse el QR e intentá nuevamente.'); return; }
    setError('');
    const frame = document.createElement('iframe');
    frame.title = 'Imprimir QR del historial';
    frame.style.cssText = `position:fixed;left:-10000px;top:0;width:${ticketPapers[paper].width}mm;height:1px;border:0`;
    document.body.append(frame);
    const doc = frame.contentDocument, win = frame.contentWindow;
    if (!doc || !win) { frame.remove(); setError('No se pudo preparar la impresión. Reintentá.'); return; }
    const style = doc.createElement('style'); style.textContent = customerQrPrintStyles(paper);
    doc.head.append(style); doc.title = `Historial ${plate}`; doc.documentElement.lang = 'es-AR';
    doc.body.append(printSheet.current.cloneNode(true));
    win.addEventListener('afterprint', () => frame.remove(), { once: true });
    window.setTimeout(() => {
      try {
        style.textContent += ticketPageRule(paper, doc.querySelector('.customer-qr-print-sheet')?.getBoundingClientRect().height || 0);
        win.focus(); win.print();
      } catch { frame.remove(); setError('El navegador no pudo abrir la impresión. Reintentá.'); }
    }, 100);
    window.setTimeout(() => frame.remove(), 60000);
  }
  return <><Modal className="customer-qr-modal" title={<span><QrcodeOutlined /> QR del historial del cliente</span>} open={open} onCancel={onClose} footer={<Button onClick={onClose}>Volver al historial</Button>} centered width={440}>
    <div className="customer-qr-intro"><strong>{plate}</strong><p>El cliente escanea este código y ve los servicios realizados en tu lubricentro, sin iniciar sesión.</p></div>
    {blocked && <Alert type="warning" showIcon title="Hablá con tu proveedor y actualizá tu plan para habilitar el historial online, QR y WhatsApp." />}
    {error && <Alert type="warning" showIcon title={error} action={!link ? <Button onClick={() => setRetry((value) => value + 1)}>Reintentar</Button> : undefined} />}
    {link ? <><div className="customer-qr-code" ref={qr}><QRCode value={link} size={256} type="canvas" errorLevel="M" /></div><div className="customer-qr-paper"><label htmlFor="customer-qr-paper">Tamaño del papel</label><Select<TicketPaper> id="customer-qr-paper" value={paper} onChange={changePaper} options={Object.entries(ticketPapers).map(([value, config]) => ({ value: value as TicketPaper, label: config.label }))} /><p>Elegí el mismo tamaño en la impresora, con escala 100% y sin encabezados ni pies de página del navegador.</p></div><div className="customer-qr-actions"><Button icon={<DownloadOutlined />} onClick={download}>Descargar QR</Button><Button type="primary" icon={<PrinterOutlined />} onClick={print}>Imprimir QR</Button><Button icon={copied ? <CheckOutlined /> : <CopyOutlined />} onClick={copy}>{copied ? 'Copiado' : 'Copiar enlace'}</Button></div><Input.TextArea aria-label="Enlace del historial del cliente" readOnly autoSize={{ minRows: 2, maxRows: 3 }} value={link} onFocus={(event) => event.target.select()} /><p className="customer-qr-note">Quien tenga este QR puede consultar los servicios de este vehículo. El enlace incluye los próximos servicios; no hace falta generar otro QR.</p></> : !error && !blocked && <div className="customer-qr-loading"><Spin description="Generando QR..." /></div>}
  </Modal>
    {link && open && <div className="customer-qr-print-root" aria-hidden="true"><article ref={printSheet} className="customer-qr-print-sheet"><span className="qr-print-brand">Tu Lubricentro</span><h1>{businessName}</h1><p className="qr-print-heading">Historial de servicios de tu vehículo</p><strong className="qr-print-plate">{plate}</strong><QRCode type="svg" value={link} size={300} errorLevel="M" bordered={false} color="#000000" bgColor="#ffffff" /><h2>Escaneá para ver tu historial</h2><p>Consultá los servicios, productos y kilometraje de las servicios realizados en este lubricentro.</p><span className="qr-print-url">{link}</span><small>Guardá este QR: incluye también tus próximas visitas.</small></article></div>}
  </>;
}
