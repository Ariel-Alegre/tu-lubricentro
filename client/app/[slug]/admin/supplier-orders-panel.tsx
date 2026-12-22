'use client';

import { Alert, Button, Card, Empty, Input, InputNumber, Modal, Popconfirm, Switch, Table, Tag } from 'antd';
import { DeleteOutlined, DownloadOutlined, EyeOutlined, LogoutOutlined, MenuOutlined, PlusOutlined, SearchOutlined, UnorderedListOutlined, WhatsAppOutlined } from '@ant-design/icons';
import Image from 'next/image';
import { startTransition, useEffect, useMemo, useRef, useState, type Key } from 'react';
import Link from '../../components/static-link';
import { ContentSkeleton } from '../../components/loading-view';
import ProductDetails from '../../components/product-details';
import { apiFetch as fetch } from '../../lib/static-api';
import { useRouter } from '../../lib/static-navigation';
import { searchProducts, type Product } from '../../lib/products';
import { argentinaToday } from '../../lib/statistics';
import { normalizeCustomerPhone } from '../../lib/customers';
import { emptySupplierDraft, orderQuantityValid, restoreSupplierDraft, supplierOrderMessage, supplierOrderWorkbook, type SupplierDraft, type OrderItem } from '../../lib/supplier-orders';
import { useTenantPanel } from './tenant-panel-context';
import './products.css';
import './supplier-orders.css';

const excelMime = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const itemFromProduct = (product: Product, cantidad = 1): OrderItem => ({ id: product.id, nombre: product.nombre, marca: product.marca, modelo: product.modelo, barcode: product.barcode, cantidad });

async function orderFile(business: string, slug: string, draft: SupplierDraft) {
  const day = argentinaToday();
  const buffer = await supplierOrderWorkbook(business, draft, day);
  return new File([new Uint8Array(buffer)], `${slug}-pedido-proveedor-${day}.xlsx`, { type: excelMime });
}

function downloadFile(file: File) {
  const url = URL.createObjectURL(file);
  const link = document.createElement('a'); link.href = url; link.download = file.name; link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function SupplierOrdersPanel() {
  const { tenant, catalogVersion, onOpenMenu, onLogout } = useTenantPanel();
  const router = useRouter();
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [catalogError, setCatalogError] = useState('');
  const [reload, setReload] = useState(0);
  const [search, setSearch] = useState('');
  const [stockOnly, setStockOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [draft, setDraft] = useState<SupplierDraft>(emptySupplierDraft);
  const [loadedKey, setLoadedKey] = useState('');
  const [storageNotice, setStorageNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [shareOpen, setShareOpen] = useState(false);
  const [prepared, setPrepared] = useState<{ draft: SupplierDraft; file: File; native: boolean } | null>(null);
  const [fileError, setFileError] = useState('');
  const [preparationRetry, setPreparationRetry] = useState(0);
  const [sharing, setSharing] = useState(false);
  const sharePending = useRef(false);
  const storageKey = `tulubricentro:supplier-order:${tenant.id}`;

  useEffect(() => {
    let restored = emptySupplierDraft(), notice = '';
    try { restored = restoreSupplierDraft(JSON.parse(localStorage.getItem(storageKey) || 'null')); }
    catch { notice = 'El navegador no pudo recuperar el borrador. Podés preparar y descargar un pedido nuevo.'; }
    startTransition(() => { setDraft(restored); setLoadedKey(storageKey); setStorageNotice(notice); });
  }, [storageKey]);

  useEffect(() => {
    if (loadedKey !== storageKey) return;
    try { localStorage.setItem(storageKey, JSON.stringify(draft)); }
    catch { startTransition(() => setStorageNotice('No se pudo guardar el borrador en este navegador. Descargá el Excel antes de salir.')); }
  }, [draft, storageKey, loadedKey]);

  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/tenant/${tenant.slug}/products`, { cache: 'no-store', signal: controller.signal }).then(async (response) => {
      if (response.status === 401 || response.status === 403) { router.replace('/login/admin?reason=revoked'); return; }
      const data = await response.json();
      if (!response.ok) throw Error(data.message || 'No se pudieron cargar los productos');
      if (!controller.signal.aborted) { setProducts(data); setCatalogError(''); }
    }).catch((cause) => { if (!controller.signal.aborted) setCatalogError(cause instanceof Error ? cause.message : 'No se pudieron cargar los productos'); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [tenant.slug, catalogVersion, reload, router]);

  const selectedIds = draft.items.map((item) => item.id);
  const currentDraft = useMemo(() => {
    const catalog = new Map(products.map((product) => [product.id, product]));
    return { proveedor: draft.proveedor, notas: draft.notas, telefono: '', items: draft.items.map((item) => { const product = catalog.get(item.id); return product ? itemFromProduct(product, item.cantidad) : item; }) };
  }, [draft.items, draft.proveedor, draft.notas, products]);
  const filtered = useMemo(() => searchProducts(stockOnly ? products.filter((product) => (product.stock ?? 0) === 0) : products, search), [products, search, stockOnly]);
  const units = draft.items.reduce((sum, item) => sum + (orderQuantityValid(item.cantidad) ? item.cantidad : 0), 0);
  const valid = currentDraft.items.length > 0 && currentDraft.items.every((item) => orderQuantityValid(item.cantidad));
  const ready = loadedKey === storageKey;
  const file = prepared?.draft === currentDraft ? prepared.file : null;
  const nativeShare = Boolean(file && prepared?.native);
  const phone = draft.telefono.replace(/\D/g, '');
  const validPhone = !draft.telefono.trim() || (phone.length >= 8 && phone.length <= 15);
  const message = supplierOrderMessage(tenant.nombre, currentDraft);
  const whatsapp = `https://api.whatsapp.com/send?${new URLSearchParams({ ...(phone ? { phone } : {}), text: message })}`;

  useEffect(() => {
    if (!shareOpen || !valid) return;
    let cancelled = false;
    orderFile(tenant.nombre, tenant.slug, currentDraft).then((file) => {
      let native = false;
      try { native = typeof navigator.share === 'function' && Boolean(navigator.canShare?.({ files: [file] })); } catch {}
      if (!cancelled) { setPrepared({ draft: currentDraft, file, native }); setFileError(''); }
    }).catch(() => { if (!cancelled) setFileError('No se pudo preparar el Excel. Reintentá.'); });
    return () => { cancelled = true; };
  }, [currentDraft, shareOpen, valid, tenant.nombre, tenant.slug, preparationRetry]);

  function selectProducts(keys: Key[]) {
    const selected = new Set(keys.map(String));
    const existing = draft.items.filter((item) => selected.has(item.id));
    const ids = new Set(existing.map((item) => item.id));
    setDraft({ ...draft, items: [...existing, ...products.filter((product) => selected.has(product.id) && !ids.has(product.id)).map((product) => itemFromProduct(product))] });
    setError('');
  }

  async function download() {
    setBusy(true); setError('');
    try { downloadFile(await orderFile(tenant.nombre, tenant.slug, currentDraft)); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'No se pudo generar el Excel'); }
    finally { setBusy(false); }
  }

  async function share() {
    if (!file || sharePending.current || !nativeShare) return;
    sharePending.current = true; setSharing(true); setFileError('');
    try { await navigator.share({ files: [file], title: `Pedido de ${tenant.nombre}`, text: message }); }
    catch (cause) { if (!(cause instanceof Error && cause.name === 'AbortError')) setFileError('No se pudo compartir. Descargá el Excel y adjuntalo en WhatsApp.'); }
    finally { sharePending.current = false; setSharing(false); }
  }

  return <div className="tenant-products-page business-page business-page-editor supplier-orders-page">
    <header className="business-topbar"><div className="business-topbar-inner"><div className="business-platform-brand"><Button className="business-mobile-menu-button" type="text" icon={<MenuOutlined />} aria-label="Abrir menú administrativo" onClick={onOpenMenu} /><Image src="/tu-lubricentro-logo.png" alt="" width={36} height={36} /><strong>Tu Lubricentro</strong></div><div className="business-editor-top-actions"><Link href={`/${tenant.slug}`} target="_blank" className="business-admin-link"><EyeOutlined /><span>Ver perfil público</span></Link><Button icon={<LogoutOutlined />} onClick={onLogout}>Salir</Button></div></div></header>
    <main className="tenant-products-content supplier-orders-content">
      <div className="tenant-products-title"><div><span>COMPRAS DE {tenant.nombre.toUpperCase()}</span><h1>Pedidos a proveedores</h1><p>Elegí los productos, indicá cuánto necesitás y compartí tu pedido.</p></div><Tag color="blue">El pedido no modifica el stock</Tag></div>
      {storageNotice && <Alert showIcon type="warning" title={storageNotice} />}
      {error && <Alert showIcon type="error" title={error} />}
      <div className="supplier-order-grid">
        <Card className="supplier-order-catalog" title={<span><PlusOutlined /> Elegí los productos</span>}>
          {catalogError && <Alert showIcon type="error" title={catalogError} action={<Button onClick={() => setReload((value) => value + 1)}>Reintentar</Button>} />}
          <Input prefix={<SearchOutlined />} allowClear aria-label="Buscar productos para el pedido" placeholder="Nombre, marca, referencia o código" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} />
          <div className="supplier-order-catalog-tools"><span>{filtered.length} productos</span><label><Switch size="small" checked={stockOnly} onChange={(value) => { setStockOnly(value); setPage(1); }} /> Solo sin stock</label></div>
          {loading && !products.length ? <ContentSkeleton /> : <Table<Product> rowKey="id" size="small" dataSource={filtered} rowSelection={{ selectedRowKeys: selectedIds, preserveSelectedRowKeys: true, onChange: selectProducts, getCheckboxProps: () => ({ disabled: !ready || busy }) }} pagination={{ current: Math.min(page, Math.max(1, Math.ceil(filtered.length / 10))), pageSize: 10, onChange: setPage, showSizeChanger: false, hideOnSinglePage: true }} locale={{ emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={stockOnly ? 'No hay productos sin stock con este filtro.' : 'No encontramos productos.'} /> }} columns={[
            { title: 'Producto', render: (_, product) => <div className="supplier-order-product"><strong>{product.nombre}</strong><ProductDetails product={product} showCompatibility={false} /><small>{product.barcode || 'Sin código'}</small></div> },
            { title: 'Stock actual', width: 100, align: 'center', render: (_, product) => <Tag color={product.stock ? 'blue' : 'orange'}>{product.stock ?? 0}</Tag> },
          ]} />}
        </Card>
        <Card className="supplier-order-draft" title={<span><UnorderedListOutlined /> Tu pedido</span>} extra={<Tag color="blue">{draft.items.length} {draft.items.length === 1 ? 'producto' : 'productos'} · {units} {units === 1 ? 'unidad' : 'unidades'}</Tag>}>
          <div className="supplier-order-fields"><label htmlFor="order-supplier">Proveedor (opcional)</label><Input id="order-supplier" value={draft.proveedor} maxLength={120} disabled={!ready || busy} placeholder="Nombre del proveedor" onChange={(event) => setDraft({ ...draft, proveedor: event.target.value })} /></div>
          {currentDraft.items.length ? <Table<OrderItem> rowKey="id" size="small" className="supplier-order-items" dataSource={currentDraft.items} pagination={false} scroll={{ y: 340 }} columns={[
            { title: 'Producto a pedir', render: (_, item) => <div className="supplier-order-product"><strong>{item.nombre}</strong><ProductDetails product={item} showCompatibility={false} /><small>{item.barcode || 'Sin código'}</small></div> },
            { title: 'Cantidad', width: 100, render: (_, item) => <InputNumber aria-label={`Cantidad a pedir de ${item.nombre}`} min={1} max={1000000} precision={0} value={item.cantidad || null} status={!orderQuantityValid(item.cantidad) ? 'error' : undefined} disabled={busy} onChange={(value) => setDraft({ ...draft, items: draft.items.map((row) => row.id === item.id ? { ...row, cantidad: value ?? 0 } : row) })} /> },
            { title: '', width: 38, render: (_, item) => <Button type="text" icon={<DeleteOutlined />} aria-label={`Quitar ${item.nombre} del pedido`} disabled={busy} onClick={() => setDraft({ ...draft, items: draft.items.filter((row) => row.id !== item.id) })} /> },
          ]} /> : <Empty className="supplier-order-empty" image={Empty.PRESENTED_IMAGE_SIMPLE} description="Seleccioná productos del catálogo para armar el pedido." />}
          <div className="supplier-order-fields"><label htmlFor="order-notes">Observaciones (opcional)</label><Input.TextArea id="order-notes" rows={2} maxLength={1000} value={draft.notas} disabled={!ready || busy} placeholder="Ej. Consultar disponibilidad y fecha de entrega" onChange={(event) => setDraft({ ...draft, notas: event.target.value })} /></div>
          {!!draft.items.length && !valid && <Alert type="warning" showIcon title="Completá una cantidad válida para cada producto." />}
          <div className="supplier-order-actions"><Button icon={<DownloadOutlined />} loading={busy} disabled={!valid || !ready} onClick={download}>Exportar Excel</Button><Button type="primary" icon={<WhatsAppOutlined />} disabled={!valid || !ready || busy} onClick={() => { setFileError(''); setShareOpen(true); }}>WhatsApp</Button></div>
          <div className="supplier-order-footer"><span>Borrador guardado en este navegador.</span><Popconfirm title="¿Vaciar el pedido?" description="Se quitarán los productos y los datos del proveedor." onConfirm={() => setDraft(emptySupplierDraft())} okText="Vaciar" cancelText="Conservar"><Button type="link" size="small" disabled={!ready || busy || (!draft.items.length && !draft.proveedor && !draft.notas && !draft.telefono)}>Vaciar pedido</Button></Popconfirm></div>
        </Card>
      </div>
    </main>
    <Modal className="supplier-order-share" title={<span><WhatsAppOutlined /> Compartir pedido por WhatsApp</span>} open={shareOpen} onCancel={() => { if (!sharing) setShareOpen(false); }} footer={<Button disabled={sharing} onClick={() => setShareOpen(false)}>Cerrar</Button>} width={540}>
      {fileError && <Alert showIcon type="error" title={fileError} action={<Button onClick={() => { setFileError(''); setPreparationRetry((value) => value + 1); }}>Reintentar</Button>} />}
      <p>El pedido incluye los productos y las cantidades, sin precios de venta ni costos internos.</p>
      <pre className="supplier-order-message">{message}</pre>
      {!file && !fileError && <p role="status">Preparando archivo Excel…</p>}
      {nativeShare && file && <><p>Elegí WhatsApp y el contacto del proveedor en el menú de compartir.</p><div className="supplier-order-actions"><Button icon={<DownloadOutlined />} disabled={sharing} onClick={() => downloadFile(file)}>Descargar Excel</Button><Button type="primary" icon={<WhatsAppOutlined />} loading={sharing} onClick={share}>Compartir Excel</Button></div></>}
      {!nativeShare && file && <><Alert type="info" showIcon title="Descargá el Excel y adjuntalo al chat" description="WhatsApp web no permite adjuntar el archivo automáticamente desde esta página." /><div className="supplier-order-fields"><label htmlFor="order-supplier-phone">WhatsApp del proveedor (opcional)</label><Input id="order-supplier-phone" type="tel" inputMode="tel" value={draft.telefono} maxLength={40} status={validPhone ? undefined : 'error'} placeholder="Código de país y número, ej. +54 9 11 1234-5678" onChange={(event) => setDraft({ ...draft, telefono: normalizeCustomerPhone(event.target.value) })} /><small>{validPhone ? 'Si lo dejás vacío, elegís el contacto en WhatsApp.' : 'Ingresá entre 8 y 15 dígitos, incluyendo el código de país.'}</small></div><div className="supplier-order-actions"><Button icon={<DownloadOutlined />} onClick={() => downloadFile(file)}>1. Descargar Excel</Button><Button type="primary" icon={<WhatsAppOutlined />} href={whatsapp} target="_blank" rel="noopener noreferrer" disabled={!validPhone}>2. Abrir WhatsApp</Button></div><p>Adjuntá el Excel descargado antes de enviar el mensaje.</p></>}
    </Modal>
  </div>;
}
