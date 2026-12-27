'use client';

import { Alert, Button, Card, Empty, Input, InputNumber, Popconfirm, Switch, Table, Tabs, Tag } from 'antd';
import { DeleteOutlined, DownloadOutlined, EyeOutlined, FilePdfOutlined, LogoutOutlined, MenuOutlined, PlusOutlined, SearchOutlined, UnorderedListOutlined } from '@ant-design/icons';
import Image from 'next/image';
import { startTransition, useEffect, useMemo, useState, type Key } from 'react';
import Link from '../../components/static-link';
import { ContentSkeleton } from '../../components/loading-view';
import ProductDetails from '../../components/product-details';
import { apiFetch as fetch } from '../../lib/static-api';
import { useRouter } from '../../lib/static-navigation';
import { searchProducts, type Product } from '../../lib/products';
import { argentinaToday } from '../../lib/statistics';
import { emptySupplierDraft, orderQuantityValid, restoreSupplierDraft, supplierOrderPdf, supplierOrderWorkbook, type SupplierDraft, type OrderItem } from '../../lib/supplier-orders';
import { useTenantPanel } from './tenant-panel-context';
import './products.css';
import './supplier-orders.css';

const excelMime = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const itemFromProduct = (product: Product, cantidad = 1): OrderItem => ({ id: product.id, nombre: product.nombre, marca: product.marca, modelo: product.modelo, barcode: product.barcode, cantidad });

async function orderFile(slug: string, draft: SupplierDraft) {
  const day = argentinaToday();
  const buffer = await supplierOrderWorkbook(draft);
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
  const [exporting, setExporting] = useState<'excel' | 'pdf' | null>(null);
  const busy = exporting !== null;
  const [error, setError] = useState('');
  const [tab, setTab] = useState('catalog');
  const [orderPage, setOrderPage] = useState(1);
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
    catch { startTransition(() => setStorageNotice('No se pudo guardar el borrador en este navegador. Descargá el pedido antes de salir.')); }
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
    return { proveedor: draft.proveedor, notas: draft.notas, items: draft.items.map((item) => { const product = catalog.get(item.id); return product ? itemFromProduct(product, item.cantidad) : item; }) };
  }, [draft.items, draft.proveedor, draft.notas, products]);
  const filtered = useMemo(() => searchProducts(stockOnly ? products.filter((product) => (product.stock ?? 0) === 0) : products, search), [products, search, stockOnly]);
  const units = draft.items.reduce((sum, item) => sum + (orderQuantityValid(item.cantidad) ? item.cantidad : 0), 0);
  const valid = currentDraft.items.length > 0 && currentDraft.items.every((item) => orderQuantityValid(item.cantidad));
  const ready = loadedKey === storageKey;
  function selectProducts(keys: Key[]) {
    const selected = new Set(keys.map(String));
    const existing = draft.items.filter((item) => selected.has(item.id));
    const ids = new Set(existing.map((item) => item.id));
    setDraft({ ...draft, items: [...existing, ...products.filter((product) => selected.has(product.id) && !ids.has(product.id)).map((product) => itemFromProduct(product))] });
    setError('');
  }

  async function download(format: 'excel' | 'pdf') {
    if (busy) return;
    setExporting(format); setError('');
    try {
      if (format === 'excel') downloadFile(await orderFile(tenant.slug, currentDraft));
      else {
        downloadFile(new File([await supplierOrderPdf(currentDraft)], `${tenant.slug}-pedido-proveedor-${argentinaToday()}.pdf`, { type: 'application/pdf' }));
      }
    }
    catch (cause) { setError(cause instanceof Error ? cause.message : `No se pudo generar el ${format === 'pdf' ? 'PDF' : 'Excel'}`); }
    finally { setExporting(null); }
  }

  return <div className="tenant-products-page business-page business-page-editor supplier-orders-page">
    <header className="business-topbar"><div className="business-topbar-inner"><div className="business-platform-brand"><Button className="business-mobile-menu-button" type="text" icon={<MenuOutlined />} aria-label="Abrir menú administrativo" onClick={onOpenMenu} /><Image src="/tu-lubricentro-logo.png" alt="" width={36} height={36} /><strong>Tu Lubricentro</strong></div><div className="business-editor-top-actions"><Link href={`/${tenant.slug}`} target="_blank" className="business-admin-link"><EyeOutlined /><span>Ver perfil público</span></Link><Button icon={<LogoutOutlined />} onClick={onLogout}>Salir</Button></div></div></header>
    <main className="tenant-products-content supplier-orders-content">
      <div className="tenant-products-title"><div><span>COMPRAS DE {tenant.nombre.toUpperCase()}</span><h1>Pedidos a proveedores</h1><p>Seleccioná productos y descargá el pedido en Excel o PDF.</p></div><Tag color="blue">El pedido no modifica el stock</Tag></div>
      {storageNotice && <Alert showIcon type="warning" title={storageNotice} />}
      {error && <Alert showIcon type="error" title={error} />}
      <Card className="supplier-order-workspace">
        <div className="supplier-order-toolbar">
          <div><strong><UnorderedListOutlined /> {draft.items.length} {draft.items.length === 1 ? 'producto seleccionado' : 'productos seleccionados'}</strong><span>{units} {units === 1 ? 'unidad a pedir' : 'unidades a pedir'}</span></div>
          <div className="supplier-order-toolbar-actions">
            {tab === 'catalog' ? <Button className="supplier-order-review-button" disabled={!draft.items.length} onClick={() => { setTab('order'); setOrderPage(1); }}>Ver pedido ({draft.items.length})</Button> : <Button icon={<PlusOutlined />} onClick={() => setTab('catalog')}>Agregar más productos</Button>}
            <Button className="supplier-order-review-button" icon={<FilePdfOutlined />} loading={exporting === 'pdf'} disabled={!valid || !ready || busy} onClick={() => download('pdf')}>Descargar PDF</Button>
            <Button type="primary" icon={<DownloadOutlined />} loading={exporting === 'excel'} disabled={!valid || !ready || busy} onClick={() => download('excel')}>Descargar Excel</Button>
          </div>
        </div>
        <Tabs className="supplier-order-tabs" activeKey={tab} onChange={setTab} destroyOnHidden items={[
          { key: 'catalog', label: <span><PlusOutlined /> Seleccionar productos</span>, children: <section className="supplier-order-catalog">
            {catalogError && <Alert showIcon type="error" title={catalogError} action={<Button onClick={() => setReload((value) => value + 1)}>Reintentar</Button>} />}
            <div className="supplier-order-search"><Input prefix={<SearchOutlined />} allowClear aria-label="Buscar productos para el pedido" placeholder="Nombre, marca, referencia o código" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} /><label><Switch size="small" checked={stockOnly} onChange={(value) => { setStockOnly(value); setPage(1); }} /> Solo sin stock</label></div>
            {loading && !products.length ? <ContentSkeleton /> : <Table<Product> rowKey="id" size="small" dataSource={filtered} rowSelection={{ selectedRowKeys: selectedIds, preserveSelectedRowKeys: true, onChange: selectProducts, getCheckboxProps: () => ({ disabled: !ready || busy }) }} pagination={{ current: Math.min(page, Math.max(1, Math.ceil(filtered.length / 8))), pageSize: 8, onChange: setPage, showSizeChanger: false, hideOnSinglePage: true, size: 'small', showTotal: (total) => `${total} productos` }} locale={{ emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={stockOnly ? 'No hay productos sin stock con este filtro.' : 'No encontramos productos.'} /> }} columns={[
              { title: 'Producto', render: (_, product) => <div className="supplier-order-product"><strong>{product.nombre}</strong><ProductDetails product={product} showCompatibility={false} /><small>{product.barcode || 'Sin código'}</small></div> },
              { title: 'Stock actual', width: 100, align: 'center', render: (_, product) => <Tag color={product.stock ? 'blue' : 'orange'}>{product.stock ?? 0}</Tag> },
            ]} />}
          </section> },
          { key: 'order', label: <span><UnorderedListOutlined /> Mi pedido ({draft.items.length})</span>, children: <section className="supplier-order-draft">
            {currentDraft.items.length ? <Table<OrderItem> rowKey="id" size="small" className="supplier-order-items" dataSource={currentDraft.items} pagination={{ current: Math.min(orderPage, Math.max(1, Math.ceil(currentDraft.items.length / 6))), pageSize: 6, onChange: setOrderPage, showSizeChanger: false, hideOnSinglePage: true, size: 'small' }} columns={[
              { title: 'Producto a pedir', render: (_, item) => <div className="supplier-order-product"><strong>{item.nombre}</strong><ProductDetails product={item} showCompatibility={false} /><small>{item.barcode || 'Sin código'}</small></div> },
              { title: 'Cantidad a pedir', width: 110, render: (_, item) => <InputNumber aria-label={`Cantidad a pedir de ${item.nombre}`} min={1} max={1000000} precision={0} value={item.cantidad || null} status={!orderQuantityValid(item.cantidad) ? 'error' : undefined} disabled={busy} onChange={(value) => setDraft({ ...draft, items: draft.items.map((row) => row.id === item.id ? { ...row, cantidad: value ?? 0 } : row) })} /> },
              { title: '', width: 42, render: (_, item) => <Button type="text" icon={<DeleteOutlined />} aria-label={`Quitar ${item.nombre} del pedido`} disabled={busy} onClick={() => setDraft({ ...draft, items: draft.items.filter((row) => row.id !== item.id) })} /> },
            ]} /> : <Empty className="supplier-order-empty" image={Empty.PRESENTED_IMAGE_SIMPLE} description="Tu pedido está vacío. Agregá productos desde Seleccionar productos." />}
            {!!draft.items.length && !valid && <Alert type="warning" showIcon title="Completá una cantidad válida para cada producto." />}
            <div className="supplier-order-footer"><span>{storageNotice ? 'Descargá el pedido para conservarlo.' : 'Borrador guardado en este navegador.'}</span><Popconfirm title="¿Vaciar el pedido?" description="Se quitarán todos los productos del pedido." onConfirm={() => setDraft(emptySupplierDraft())} okText="Vaciar" cancelText="Conservar"><Button type="link" size="small" disabled={!ready || busy || !draft.items.length}>Vaciar pedido</Button></Popconfirm></div>
          </section> },
        ]} />
      </Card>
    </main>
  </div>;
}
