'use client';
import { apiFetch as fetch } from '../../lib/static-api';
import { ContentSkeleton } from '../../components/loading-view';
import { Alert, Button, Card, Empty, Form, Input, InputNumber, Modal, Select, Table, Tag } from 'antd';
import type { InputRef } from 'antd';
import { BarcodeOutlined, CheckOutlined, DeleteOutlined, EditOutlined, EyeOutlined, HistoryOutlined, LogoutOutlined, MenuOutlined, PlusOutlined, PrinterOutlined, ShoppingCartOutlined, ThunderboltOutlined, ToolOutlined, UndoOutlined, WalletOutlined } from '@ant-design/icons';
import Image from 'next/image';
import Link from '../../components/static-link';
import { startTransition, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from '../../lib/static-navigation';
import { useTenantPanel } from './tenant-panel-context';
import { formatPrice, searchProducts, type Product } from '../../lib/products';
import { amountInCents, paymentLabel, paymentMethods, type PaymentMethod } from '../../lib/customers';
import ProductDetails from '../../components/product-details';
import { saleDate as date, saleItemKey, saleStates, saleStateLabel, type SaleState, type SaleItem as Item, type Sale } from '../../lib/sales';
import SaleTicket from './sale-ticket';
import SaleConfirmation from './sale-confirmation';
import { servicePrice, type PricedService, type VehicleKind } from '../../lib/service-pricing';
import './products.css';
import './sales.css';


export default function SalesPanel() {
  const { tenant, catalogVersion, onOpenMenu, onLogout } = useTenantPanel();
  const router = useRouter();
  const [products, setProducts] = useState<Product[]>([]);
  const [cart, setCart] = useState<Item[]>([]);
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [catalogError, setCatalogError] = useState('');
  const [method, setMethod] = useState<PaymentMethod>('efectivo');
  const [saleState, setSaleState] = useState<SaleState>('pagado');
  const [statusSale, setStatusSale] = useState<Sale | null>(null);
  const [statusTarget, setStatusTarget] = useState<SaleState>('pagado');
  const [statusMethod, setStatusMethod] = useState<PaymentMethod>('efectivo');
  const [statusSaving, setStatusSaving] = useState(false);
  const [statusError, setStatusError] = useState('');
  const statusSubmitting = useRef(false);
  const [sales, setSales] = useState<{ rows: Sale[]; total: number }>({ rows: [], total: 0 });
  const [page, setPage] = useState(1);
  const [reload, setReload] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [saving, setSaving] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [receipt, setReceipt] = useState<Sale | null>(null);
  const [completedSale, setCompletedSale] = useState<Sale | null>(null);
  const [quickOpen, setQuickOpen] = useState(false);
  const [quickForm] = Form.useForm<{ nombre: string; precio: string; cantidad: number; costoUnitario?: string | null }>();
  const quickPrice = Form.useWatch('precio', quickForm) as string | undefined;
  const quickQuantity = Form.useWatch('cantidad', quickForm) as number | undefined;
  const quickTotal = quickPrice != null && /^\d{1,10}(\.\d{1,2})?$/.test(quickPrice) && Number.isInteger(quickQuantity) && quickQuantity! > 0 ? amountInCents(quickPrice) * quickQuantity! : null;
  const [serviceOpen, setServiceOpen] = useState(false);
  const [serviceSource, setServiceSource] = useState<'catalog' | 'manual'>('manual');
  const [services, setServices] = useState<(PricedService & { id: string })[]>([]);
  const [servicesLoading, setServicesLoading] = useState(false);
  const [servicesError, setServicesError] = useState('');
  const [servicesReload, setServicesReload] = useState(0);
  const [serviceForm] = Form.useForm<{ nombre: string; precio: string; tipoVehiculo: VehicleKind; catalogId?: string }>();
  const requestId = useRef('');
  const submitting = useRef(false);
  const scan = useRef<InputRef>(null);
  const base = `/api/tenant/${tenant.slug}`;
  const pendingKey = `pending-sale:${tenant.id}`;
  useEffect(() => {
    if (!serviceOpen || serviceSource !== 'catalog') return;
    const controller = new AbortController();
    fetch(`${base}/services`, { cache: 'no-store', signal: controller.signal }).then(async (response) => {
      if (response.status === 401 || response.status === 403) { router.replace('/login/admin?reason=revoked'); return; }
      const data = await response.json();
      if (!response.ok) throw Error(data.message || 'No se pudieron cargar los servicios');
      if (!controller.signal.aborted) { setServices(data); setServicesError(''); }
    }).catch((cause) => { if (!controller.signal.aborted) setServicesError(cause instanceof Error ? cause.message : 'No se pudieron cargar los servicios'); })
      .finally(() => { if (!controller.signal.aborted) setServicesLoading(false); });
    return () => controller.abort();
  }, [base, catalogVersion, router, serviceOpen, serviceSource, servicesReload]);
  useEffect(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(pendingKey) || 'null');
      if (!saved) return;
      const valid = /^[0-9a-f-]{36}$/i.test(saved.solicitudId) && paymentMethods.some((m) => m.value === saved.metodoPago) && Array.isArray(saved.items) && saved.items.length > 0 && saved.items.length <= 100 && saved.items.every((item: Item) => item && (item.type === 'service' ? typeof item.serviceId === 'string' : item.type === 'manual_product' ? typeof item.manualId === 'string' : typeof item.productId === 'string') && typeof item.nombre === 'string' && typeof item.precio === 'string' && /^\d{1,10}(\.\d{1,2})?$/.test(item.precio) && Number.isInteger(item.cantidad) && item.cantidad > 0 && item.cantidad <= 1000000);
      if (!valid || !['pagado', 'pendiente'].includes(saved.estado ?? 'pagado')) { sessionStorage.removeItem(pendingKey); return; }
      requestId.current = saved.solicitudId;
      startTransition(() => { setCart(saved.items); setMethod(saved.metodoPago); setSaleState(saved.estado ?? 'pagado'); setUncertain(true); });
    } catch { /* El servidor sigue validando cada confirmación aunque el navegador no tenga almacenamiento. */ }
  }, [pendingKey]);
  useEffect(() => {
    const controller = new AbortController();
    fetch(`${base}/products`, { cache: 'no-store', signal: controller.signal }).then(async (response) => {
      if (response.status === 401 || response.status === 403) { router.replace('/login/admin?reason=revoked'); return; }
      const catalog = await response.json();
      if (!response.ok) throw Error(catalog.message || 'No se pudieron cargar los productos');
      if (!controller.signal.aborted) { setProducts(catalog); setCatalogError(''); }
    }).catch((cause) => { if (!controller.signal.aborted) setCatalogError(cause instanceof Error ? cause.message : 'No se pudieron cargar los productos'); })
      .finally(() => { if (!controller.signal.aborted) setCatalogLoading(false); });
    return () => controller.abort();
  }, [base, reload, catalogVersion, router]);
  useEffect(() => {
    const controller = new AbortController();
    fetch(`${base}/sales?page=${page}`, { cache: 'no-store', signal: controller.signal }).then(async (response) => {
      if (response.status === 401 || response.status === 403) { router.replace('/login/admin?reason=revoked'); return; }
      const history = await response.json();
      if (!response.ok) throw Error(history.message || 'No se pudieron cargar las ventas');
      if (!controller.signal.aborted) { setSales(history); setReceipt((current) => current ? history.rows.find((sale: Sale) => sale.id === current.id) || current : null); setLoadError(''); }
    }).catch((cause) => { if (!controller.signal.aborted) setLoadError(cause instanceof Error ? cause.message : 'No se pudieron cargar las ventas'); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [base, page, reload, catalogVersion, router]);

  function editCart(items: Item[]) { requestId.current = ''; setCart(items); setError(''); setSuccess(''); }
  function add(product: Product) {
    if (saving || uncertain) return;
    const existing = cart.find((item) => item.productId === product.id);
    if (!existing && cart.length >= 100) { setError('Podés incluir hasta 100 productos o servicios por venta'); return; }
    if ((existing?.cantidad || 0) >= (product.stock || 0)) { setError(`No hay más unidades disponibles de ${product.nombre}`); return; }
    editCart(existing ? cart.map((item) => item.productId === product.id ? { ...item, cantidad: item.cantidad + 1 } : item) : [...cart, { productId: product.id, nombre: product.nombre, barcode: product.barcode, marca: product.marca, modelo: product.modelo, compatibilidad: product.compatibilidad, precio: product.precio, cantidad: 1 }]);
  }
  function scanCode() {
    if (!search.trim()) return;
    const found = products.find((product) => product.barcode?.toUpperCase() === search.trim().toUpperCase());
    if (!found) { setError(searchProducts(products, search).length ? '' : 'No encontramos productos con esa búsqueda o código'); scan.current?.select(); return; }
    add(found); setSearch(''); scan.current?.focus();
  }
  function addService(values: { nombre: string; precio: string }) {
    if (saving || uncertain) return;
    if (cart.length >= 100) { setError('Podés incluir hasta 100 productos o servicios por venta'); return; }
    editCart([...cart, { type: 'service', serviceId: crypto.randomUUID(), nombre: values.nombre.trim(), precio: values.precio, cantidad: 1 }]);
    setServiceOpen(false); serviceForm.resetFields();
  }
  function openService(source: 'catalog' | 'manual') {
    serviceForm.resetFields(); serviceForm.setFieldsValue({ tipoVehiculo: 'auto' });
    setServiceSource(source); setServicesError(''); setServicesLoading(source === 'catalog'); setServiceOpen(true);
  }
  function selectService(id: string | undefined, kind: VehicleKind = serviceForm.getFieldValue('tipoVehiculo')) {
    const service = services.find((item) => item.id === id);
    serviceForm.setFieldsValue({ nombre: service?.nombre ?? '', precio: servicePrice(service, kind) ?? undefined });
  }
  function addQuickProduct(values: { nombre: string; precio: string; cantidad: number; costoUnitario?: string | null }) {
    if (saving || uncertain) return;
    if (cart.length >= 100) { setError('Podés incluir hasta 100 productos o servicios por venta'); return; }
    editCart([...cart, { type: 'manual_product', manualId: crypto.randomUUID(), nombre: values.nombre.trim(), precio: values.precio, cantidad: values.cantidad, ...(values.costoUnitario != null && values.costoUnitario !== '' ? { costoUnitario: values.costoUnitario } : {}) }]);
    setQuickOpen(false); quickForm.resetFields();
  }
  const total = cart.reduce((sum, item) => sum + amountInCents(item.precio) * item.cantidad, 0);
  const invalidPrice = cart.some((item) => !/^\d{1,10}(\.\d{1,2})?$/.test(item.precio));
  const conflict = cart.some((item) => {
    if (!Number.isInteger(item.cantidad) || item.cantidad < 1 || item.cantidad > 1000000) return true;
    if (item.type === 'service' || item.type === 'manual_product') return false;
    const product = products.find((p) => p.id === item.productId);
    return !product || (product.stock || 0) < item.cantidad || (!item.precioManual && amountInCents(product.precio) !== amountInCents(item.precio));
  });
  async function confirm() {
    if (submitting.current || !cart.length) return;
    submitting.current = true; setSaving(true); setError(''); setSuccess('');
    requestId.current ||= crypto.randomUUID();
    try { sessionStorage.setItem(pendingKey, JSON.stringify({ solicitudId: requestId.current, metodoPago: method, estado: saleState, items: cart })); } catch { /* Reintentar conserva la clave mientras la página siga abierta. */ }
    setUncertain(true);
    try {
      const response = await fetch(`${base}/sales`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ solicitudId: requestId.current, metodoPago: method, estado: saleState, items: cart.map((item) => item.type === 'manual_product' ? { type: 'manual_product', manualId: item.manualId, nombre: item.nombre, cantidad: item.cantidad, precio: item.precio, ...(item.costoUnitario !== undefined ? { costoUnitario: item.costoUnitario } : {}) } : item.type === 'service' ? { type: 'service', serviceId: item.serviceId, nombre: item.nombre, cantidad: item.cantidad, precio: item.precio } : { productId: item.productId, cantidad: item.cantidad, precio: item.precio, ...(item.precioManual ? { precioManual: true } : {}) }) }), signal: AbortSignal.timeout(25000) });
      const data = await response.json();
      if (response.status === 401 || response.status === 403) { router.replace('/login/admin?reason=revoked'); router.refresh(); return; }
      if (!response.ok) { if (response.status < 500) { setUncertain(false); try { sessionStorage.removeItem(pendingKey); } catch {} } if (response.status === 409) setReload((value) => value + 1); throw Error(data.message || 'No se pudo registrar la venta'); }
      try { sessionStorage.removeItem(pendingKey); } catch {}
      setUncertain(false); setCart([]); setSaleState('pagado'); requestId.current = ''; setSuccess(''); setCompletedSale(data.sale); setPage(1); setReload((value) => value + 1);
    } catch (cause) { setError(cause instanceof Error && !['TypeError', 'TimeoutError', 'AbortError'].includes(cause.name) ? cause.message : 'No recibimos la confirmación. Reintentá esta misma venta.'); }
    finally { submitting.current = false; setSaving(false); }
  }
  function openStatus(sale: Sale) {
    setStatusSale(sale); setStatusTarget(sale.estado || 'pagado'); setStatusMethod(sale.metodoPago); setStatusError('');
  }
  async function saveStatus() {
    if (!statusSale || statusSubmitting.current) return;
    statusSubmitting.current = true; setStatusSaving(true); setStatusError('');
    try {
      const response = await fetch(`${base}/sales/${statusSale.id}/estado`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ estado: statusTarget, estadoAnterior: statusSale.estado || 'pagado', ...(statusTarget === 'pagado' ? { metodoPago: statusMethod } : {}) }), signal: AbortSignal.timeout(25000) });
      const data = await response.json();
      if (response.status === 401 || response.status === 403) { router.replace('/login/admin?reason=revoked'); return; }
      if (!response.ok) throw Error(data.message || 'No se pudo actualizar el estado');
      const updated: Sale = data.sale;
      setSales((current) => ({ ...current, rows: current.rows.map((sale) => sale.id === updated.id ? updated : sale) }));
      setReceipt((current) => current?.id === updated.id ? updated : current);
      setStatusSale(null); setSuccess(`Estado de venta actualizado: ${saleStateLabel(updated.estado || 'pagado')}.`); setReload((value) => value + 1);
    } catch (cause) { setStatusError(cause instanceof Error && !['TypeError', 'TimeoutError', 'AbortError'].includes(cause.name) ? cause.message : 'No recibimos la confirmación. Podés reintentar el mismo cambio; no se devolverá stock dos veces.'); setReload((value) => value + 1); }
    finally { statusSubmitting.current = false; setStatusSaving(false); }
  }
  const disabled = saving || uncertain;
  const filteredProducts = useMemo(() => searchProducts(products, deferredSearch), [products, deferredSearch]);
  const productUnits = cart.filter((item) => item.type !== 'service').reduce((sum, item) => sum + item.cantidad, 0);
  const serviceUnits = cart.filter((item) => item.type === 'service').reduce((sum, item) => sum + item.cantidad, 0);
  return <div className="tenant-products-page tenant-sales-page business-page business-page-editor">
    <header className="business-topbar"><div className="business-topbar-inner"><div className="business-platform-brand"><Button className="business-mobile-menu-button" type="text" icon={<MenuOutlined />} aria-label="Abrir menú administrativo" onClick={onOpenMenu} /><Image src="/tu-lubricentro-logo.png" alt="" width={36} height={36} /><strong>Tu Lubricentro</strong></div><div className="business-editor-top-actions"><Link href={`/${tenant.slug}`} target="_blank" className="business-admin-link"><EyeOutlined /><span>Ver perfil público</span></Link><Button icon={<LogoutOutlined />} onClick={onLogout}>Salir</Button></div></div></header>
    <main className="tenant-products-content sales-content">
      <div className="tenant-products-title sales-page-title"><div><span>MOSTRADOR DE {tenant.nombre.toUpperCase()}</span><h1>Ventas</h1><p>Todo listo para una venta simple y ordenada.</p></div><div className="sales-flow" aria-label="Pasos para registrar una venta"><span><b>1</b> Agregá ítems</span><span><b>2</b> Elegí el pago</span><span><b>3</b> Confirmá</span></div></div>
      {(loadError || catalogError) && <Alert type="error" showIcon title={loadError || catalogError} action={<Button onClick={() => setReload((value) => value + 1)}>Reintentar</Button>} />}
      {error && <Alert type="error" showIcon title={error} />}
      {success && <Alert type="success" showIcon title={success} />}
      <div className="sales-grid">
        <Card title={<div className="sales-section-title"><span className="sales-section-icon"><BarcodeOutlined /></span><div><h2>Catálogo de productos</h2><p>Buscá por nombre o escaneá la etiqueta.</p></div></div>} className="sales-catalog">
          <div className="sales-search"><Input.Search ref={scan} value={search} onChange={(event) => setSearch(event.target.value)} onSearch={scanCode} size="large" allowClear placeholder="Nombre, marca, referencia o código" aria-label="Buscar producto para vender" disabled={disabled} /><span><BarcodeOutlined /> Si usás un lector, escaneá y presioná Enter.</span></div>
          <div className="sales-results"><span>{catalogLoading ? 'Catálogo' : `${filteredProducts.length} ${filteredProducts.length === 1 ? 'producto' : 'productos'}`}</span><span>Precios en ARS</span></div>
          {catalogLoading && products.length === 0 ? <ContentSkeleton /> : <Table<Product> rowKey="id" dataSource={filteredProducts} loading={catalogLoading} size="small" pagination={{ pageSize: 8, hideOnSinglePage: true }} locale={{ emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={search ? 'No encontramos productos con esa búsqueda.' : 'Todavía no hay productos en el catálogo.'} /> }} columns={[
            { title: 'Producto', render: (_, product) => <div className="sales-product-info"><strong>{product.nombre}</strong><ProductDetails product={product} showCompatibility={false} /><small className="sales-code">{product.barcode || 'Sin código de etiqueta'}</small><small className="sales-mobile-details">{formatPrice(product.precio)} · {product.stock ? `${product.stock} disponibles` : 'Sin stock'}</small>{cart.some((item) => item.productId === product.id) && <span className="sales-in-cart"><CheckOutlined /> {cart.find((item) => item.productId === product.id)?.cantidad} en la venta</span>}</div> },
            { title: 'Precio', dataIndex: 'precio', responsive: ['md'], align: 'right', render: (value: string) => <strong className="sales-price">{formatPrice(value)}</strong> },
            { title: 'Stock', responsive: ['md'], align: 'center', render: (_, product) => <Tag color={product.stock ? 'blue' : 'default'}>{product.stock || 'Agotado'}</Tag> },
            { title: '', align: 'right', render: (_, product) => <Button className="sales-add-button" icon={<PlusOutlined />} onClick={() => add(product)} disabled={disabled || !product.stock || Boolean(loadError || catalogError) || (cart.find((item) => item.productId === product.id)?.cantidad ?? 0) >= (product.stock ?? 0)} aria-label={`Vender ${product.nombre}`}>Añadir a venta</Button> },
          ]} />}
        </Card>
        <Card title={<div className="sales-section-title"><span className="sales-section-icon"><ShoppingCartOutlined /></span><div><h2>Resumen de venta</h2><p>Revisá los ítems antes de cobrar.</p></div></div>} className="sales-cart" extra={<Tag>{cart.length} ítems</Tag>}>
          <div className="sales-cart-items">{!cart.length ? <div className="sales-empty"><span><ShoppingCartOutlined /></span><h3>Tu venta comienza acá</h3><p>Elegí productos del catálogo, usá Venta rápida o agregá servicios de mano de obra.</p></div> : cart.map((item) => <div className={`sales-item${item.type === 'manual_product' ? ' sales-item-quick' : ''}`} key={saleItemKey(item)}>
            <div className="sales-item-heading"><div><strong>{item.nombre}</strong>{item.type === 'service' ? <span className="sales-item-type"><ToolOutlined /> Mano de obra</span> : item.type === 'manual_product' ? <span className="sales-item-type"><ThunderboltOutlined /> Venta rápida · Fuera del catálogo</span> : <ProductDetails product={item} showCompatibility={false} />}<small>{formatPrice(item.precio)} por unidad</small></div><Button type="text" icon={<DeleteOutlined />} aria-label={`Quitar ${item.nombre}`} disabled={disabled} onClick={() => editCart(cart.filter((row) => saleItemKey(row) !== saleItemKey(item)))} /></div>
            <div className="sales-item-bottom"><div className="sales-item-unit-price"><label htmlFor={`sale-price-${saleItemKey(item)}`}>Precio unitario (ARS)</label><InputNumber<string> id={`sale-price-${saleItemKey(item)}`} aria-label={`Precio de venta de ${item.nombre}`} stringMode min="0" max="9999999999.99" precision={2} prefix="$" value={item.precio} status={item.precio === '' ? 'error' : undefined} disabled={disabled} onChange={(value) => editCart(cart.map((row) => saleItemKey(row) === saleItemKey(item) ? { ...row, precio: value ?? '', ...(row.type !== 'service' && row.type !== 'manual_product' ? { precioManual: true } : {}) } : row))} /></div><div className="sales-item-controls"><label htmlFor={`sale-quantity-${saleItemKey(item)}`}>Cantidad</label><InputNumber id={`sale-quantity-${saleItemKey(item)}`} aria-label={`Cantidad de ${item.nombre}`} min={1} max={1000000} precision={0} value={item.cantidad} disabled={disabled} onChange={(value) => editCart(cart.map((row) => saleItemKey(row) === saleItemKey(item) ? { ...row, cantidad: typeof value === 'number' ? value : 0 } : row))} /></div>{item.type !== 'manual_product' && <div className="sales-item-subtotal"><span>Subtotal</span><strong>{formatPrice((amountInCents(item.precio) * item.cantidad / 100).toFixed(2))}</strong></div>}</div>
            {item.type === 'manual_product' && <div className="sales-quick-item-total" aria-live="polite"><div><span>Subtotal de venta rápida</span><small>{item.cantidad} × {formatPrice(item.precio)}</small></div><strong>{formatPrice((amountInCents(item.precio) * item.cantidad / 100).toFixed(2))}</strong></div>}
            {item.precioManual && item.type !== 'service' && item.type !== 'manual_product' && <div className="sales-custom-price"><span>Precio personalizado</span><Button className="sales-reset-price" type="default" size="small" icon={<UndoOutlined />} disabled={disabled || !products.some((p) => p.id === item.productId)} onClick={() => { const original = products.find((p) => p.id === item.productId); if (original) editCart(cart.map((row) => saleItemKey(row) === saleItemKey(item) ? { ...row, precio: original.precio, precioManual: false } : row)); }}>Restablecer precio</Button></div>}
          </div>)}</div>
          <Button className="sales-service-button sales-catalog-service-button" block icon={<ToolOutlined />} disabled={disabled || cart.length >= 100} onClick={() => openService('catalog')}>Servicios</Button>
          <Button className="sales-service-button" type="dashed" block icon={<PlusOutlined />} disabled={disabled || cart.length >= 100} onClick={() => openService('manual')}>Agregar otro servicio</Button>
          <Button className="sales-service-button sales-quick-button" type="primary" block icon={<ThunderboltOutlined />} disabled={disabled || cart.length >= 100} onClick={() => { quickForm.resetFields(); setQuickOpen(true); }}>Venta rápida</Button>
          {productUnits > 0 && <details className="sales-price-info"><summary>Precios de esta venta</summary><p>Los precios que modifiques acá se aplican solo a esta venta. El catálogo conserva sus precios.</p></details>}
          {invalidPrice && <Alert type="warning" showIcon title="Completá un precio válido para cada ítem antes de cobrar." />}
          {conflict && !uncertain && <Alert type="warning" showIcon title="Revisá el precio o stock de los productos." description="Corregí las cantidades o actualizá los precios para continuar." action={<Button onClick={() => editCart(cart.map((item) => { const p = products.find((product) => product.id === item.productId); return p && !item.precioManual ? { ...item, precio: p.precio } : item; }))}>Actualizar precios</Button>} />}
          <div className="sales-checkout"><div className="sales-payment-fields"><div><label className="sales-payment-label" htmlFor="sale-state">Estado de la venta</label>
          <Select<SaleState> id="sale-state" aria-label="Estado de la nueva venta" value={saleState} options={saleStates.filter((state) => state.value !== 'cancelado')} disabled={disabled} onChange={(value) => { setSaleState(value); requestId.current = ''; }} style={{ width: '100%' }} /></div>
          <div><label className="sales-payment-label" htmlFor="sale-payment"><WalletOutlined /> {saleState === 'pendiente' ? 'Pago previsto' : 'Método de pago'}</label>
          <Select id="sale-payment" aria-label="Método de pago de la venta" options={paymentMethods} value={method} disabled={disabled} onChange={(value) => { setMethod(value); requestId.current = ''; }} style={{ width: '100%' }} /></div></div>
          <div className="sales-total"><div><span>{saleState === 'pendiente' ? 'Total pendiente' : 'Total a cobrar'}</span><small>{productUnits} {productUnits === 1 ? 'producto' : 'productos'} · {serviceUnits} {serviceUnits === 1 ? 'servicio' : 'servicios'}</small></div><strong>{formatPrice((total / 100).toFixed(2))}<small>ARS</small></strong></div>
          {uncertain && !saving && <p className="sales-help">No se recibió la confirmación. Reintentá esta misma venta; el sistema evita cobrarla y descontar stock dos veces.</p>}
          <Button className="sales-confirm-button" type="primary" size="large" block icon={<CheckOutlined />} loading={saving} onClick={confirm} disabled={!cart.length || loading || catalogLoading || Boolean(loadError || catalogError) || (!uncertain && (conflict || invalidPrice || total > 999999999999))}>{uncertain && !saving ? 'Reintentar confirmación' : saleState === 'pendiente' ? 'Registrar venta pendiente' : 'Confirmar venta'}</Button><p className="sales-checkout-note"><PrinterOutlined /> {saleState === 'pendiente' ? 'No suma ingresos hasta que se marque como pagado.' : 'Al confirmar, podés imprimir el ticket.'}</p></div>
        </Card>
      </div>
      <Card title={<div className="sales-section-title"><span className="sales-section-icon"><HistoryOutlined /></span><div><h2>Historial de ventas</h2><p>Consultá tus operaciones e imprimí sus tickets.</p></div></div>} extra={<Tag>{sales.total} {sales.total === 1 ? 'venta' : 'ventas'}</Tag>} className="sales-history">
        <Table<Sale> rowKey="id" dataSource={sales.rows} rowClassName={(sale) => sale.estado === 'cancelado' ? 'sales-history-cancelled' : ''} size="small" scroll={{ x: 780 }} locale={{ emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Todavía no registraste ventas." /> }} pagination={{ current: page, pageSize: 20, total: sales.total, onChange: setPage, showSizeChanger: false }} columns={[
          { title: 'Fecha / operación', render: (_, sale) => <div className="sales-history-date"><strong>{date(sale.fecha)}</strong><small>#{sale.id.slice(0, 8).toUpperCase()}</small></div> },
          { title: 'Ítems', render: (_, sale) => sale.items.reduce((sum, item) => sum + item.cantidad, 0) },
          { title: 'Método de pago', render: (_, sale) => sale.estado === 'cancelado' ? '—' : <div><Tag>{paymentLabel(sale.metodoPago)}</Tag>{sale.estado === 'pendiente' && <small className="sales-method-planned">Previsto</small>}</div> },
          { title: 'Total', dataIndex: 'total', align: 'right', render: (value: string) => <strong className="sales-price">{formatPrice(value)}</strong> },
          { title: 'Acciones', align: 'right', width: 260, render: (_, sale) => { const state = sale.estado || 'pagado'; const badge = <Tag color={state === 'pagado' ? 'green' : state === 'pendiente' ? 'orange' : 'default'}>{saleStateLabel(state)}</Tag>; return <div className="sales-history-actions">{state === 'cancelado' ? badge : <Button type="text" className="sales-state-button" aria-label={`Cambiar estado de venta ${sale.id.slice(0, 8)}`} onClick={() => openStatus(sale)}>{badge}<EditOutlined /></Button>}<Button icon={<PrinterOutlined />} onClick={() => setReceipt(sale)}>Ver ticket</Button></div>; } },
        ]} />
      </Card>
    </main>
    <SaleTicket sale={receipt} business={tenant} onClose={() => setReceipt(null)} />
    <SaleConfirmation sale={completedSale} onClose={() => setCompletedSale(null)} onViewTicket={() => { setReceipt(completedSale); setCompletedSale(null); }} />
    <Modal className="sale-status-modal" title="Cambiar estado de la venta" open={Boolean(statusSale)} onCancel={() => { if (!statusSaving) setStatusSale(null); }} onOk={saveStatus} okText={statusTarget === 'cancelado' ? 'Cancelar venta y devolver stock' : 'Guardar estado'} confirmLoading={statusSaving} cancelText="Volver" cancelButtonProps={{ disabled: statusSaving }} okButtonProps={{ danger: statusTarget === 'cancelado' }}>
      {statusSale && <><p className="sales-help">Venta #{statusSale.id.slice(0, 8).toUpperCase()} · {formatPrice(statusSale.total)}</p>{statusError && <Alert showIcon type="error" title={statusError} />}
      <label className="sales-payment-label" htmlFor="history-sale-state">Estado</label><Select<SaleState> id="history-sale-state" value={statusTarget} options={saleStates} disabled={statusSaving} onChange={setStatusTarget} style={{ width: '100%' }} />
      {statusTarget === 'pagado' && <><label className="sales-payment-label" htmlFor="history-sale-payment">Método de pago</label><Select id="history-sale-payment" value={statusMethod} options={paymentMethods} disabled={statusSaving} onChange={setStatusMethod} style={{ width: '100%' }} /></>}
      <Alert className="sales-state-info" showIcon type={statusTarget === 'cancelado' ? 'warning' : 'info'} title={statusTarget === 'cancelado' ? 'Se devolverá el stock de los productos que sigan en el catálogo. Esta venta dejará de contar en estadísticas y no podrá reactivarse.' : statusTarget === 'pendiente' ? 'El importe quedará pendiente de cobro y no sumará ingresos. El stock se mantiene descontado.' : 'El importe sumará a los ingresos y dejará de figurar como pendiente. El stock no se vuelve a descontar.'} /></>}
    </Modal>
    <Modal className="sale-quick-modal" title={<span><ThunderboltOutlined /> Venta rápida</span>} open={quickOpen} onCancel={() => setQuickOpen(false)} onOk={() => quickForm.submit()} okText="Agregar a la venta" cancelText="Cancelar" okButtonProps={{ disabled }}>
      <p className="sales-help">Cargá el producto y cobralo en esta venta. No se agrega al catálogo ni modifica el stock registrado.</p>
      <Form form={quickForm} layout="vertical" requiredMark={false} onFinish={addQuickProduct} disabled={disabled} initialValues={{ cantidad: 1 }}>
        <Form.Item name="nombre" label="Nombre del producto" rules={[{ required: true, whitespace: true, message: 'Ingresá el nombre del producto' }, { max: 120 }]}><Input maxLength={120} placeholder="Ej. Filtro de aceite" /></Form.Item>
        <Form.Item name="cantidad" label="Cantidad" rules={[{ required: true, type: 'number', min: 1, max: 1000000, message: 'Ingresá una cantidad válida' }]}><InputNumber min={1} max={1000000} precision={0} style={{ width: '100%' }} /></Form.Item>
        <Form.Item name="precio" label="Precio unitario (ARS)" rules={[{ required: true, message: 'Ingresá el precio unitario' }]}><InputNumber<string> stringMode min="0" max="9999999999.99" precision={2} prefix="$" style={{ width: '100%' }} placeholder="0.00" /></Form.Item>
        <Form.Item name="costoUnitario" label="Costo unitario (ARS, opcional)" extra="Cuánto te costó cada unidad. Permite calcular la ganancia en Estadísticas." rules={[{ validator: (_, value) => value == null || value === '' || /^\d{1,10}(\.\d{1,2})?$/.test(value) ? Promise.resolve() : Promise.reject(new Error('Ingresá un costo válido')) }]}><InputNumber<string> stringMode min="0" max="9999999999.99" precision={2} prefix="$" style={{ width: '100%' }} placeholder="Sin costo registrado" /></Form.Item>
        <div className="sales-quick-total" aria-live="polite"><span>Total del producto</span><strong>{quickTotal != null ? formatPrice((quickTotal / 100).toFixed(2)) : 'Ingresá el precio unitario'}</strong>{quickTotal != null && <small>{quickQuantity} × {formatPrice(quickPrice!)}</small>}</div>
      </Form>
    </Modal>
    <Modal className="sale-service-modal" title={serviceSource === 'catalog' ? 'Servicios · Mano de obra' : 'Agregar otro servicio'} open={serviceOpen} onCancel={() => setServiceOpen(false)} onOk={() => serviceForm.submit()} okText="Agregar a la venta" cancelText="Cancelar" okButtonProps={{ disabled: disabled || (serviceSource === 'catalog' && (servicesLoading || Boolean(servicesError))) }}>
      <p className="sales-help">Elegí la mano de obra y revisá el importe. Al confirmar la venta, se registra en estadísticas sin descontar stock de productos.</p>
      {serviceSource === 'catalog' && servicesError && <Alert type="error" showIcon title={servicesError} action={<Button onClick={() => { setServicesLoading(true); setServicesReload((value) => value + 1); }}>Reintentar</Button>} />}
      <Form form={serviceForm} layout="vertical" requiredMark={false} onFinish={addService} disabled={disabled}>
        {serviceSource === 'catalog' && <>
          <Form.Item name="tipoVehiculo" label="Tipo de vehículo" rules={[{ required: true }]}><Select options={[{ value: 'auto', label: 'Auto' }, { value: 'camioneta', label: 'Camioneta' }]} onChange={(kind: VehicleKind) => selectService(serviceForm.getFieldValue('catalogId'), kind)} /></Form.Item>
          <Form.Item name="catalogId" label="Servicio del catálogo" rules={[{ required: true, message: 'Seleccioná el servicio' }]}><Select showSearch optionFilterProp="label" loading={servicesLoading} disabled={disabled || servicesLoading || Boolean(servicesError)} placeholder="Buscá un servicio" options={services.map((service) => ({ value: service.id, label: service.nombre }))} onChange={(id: string) => selectService(id)} notFoundContent={servicesLoading ? 'Cargando servicios…' : 'No hay servicios. Podés cargarlos en Servicios o usar Agregar otro servicio.'} /></Form.Item>
        </>}
        <Form.Item name="nombre" label="Descripción del servicio" rules={[{ required: true, whitespace: true, message: 'Ingresá el servicio realizado' }, { max: 120 }]}><Input maxLength={120} placeholder="Ej. Mano de obra · cambio de filtro" /></Form.Item>
        <Form.Item name="precio" label="Mano de obra (ARS)" extra="Podés cambiar el precio para esta venta sin modificar el servicio guardado." rules={[{ required: true, message: 'Ingresá el importe del servicio' }]}><InputNumber<string> stringMode min="0" max="9999999999.99" precision={2} prefix="$" style={{ width: '100%' }} placeholder="0.00" /></Form.Item>
      </Form>
    </Modal>
  </div>;
}
