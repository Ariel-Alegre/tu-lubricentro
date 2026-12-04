'use client';
import { apiFetch as fetch } from '../../lib/static-api';
import { ContentSkeleton } from '../../components/loading-view';
import { Alert, Button, Card, Empty, Form, Input, InputNumber, Modal, Select, Table, Tag } from 'antd';
import type { InputRef } from 'antd';
import { DeleteOutlined, EyeOutlined, LogoutOutlined, MenuOutlined, PlusOutlined, ShoppingCartOutlined } from '@ant-design/icons';
import Image from 'next/image';
import Link from '../../components/static-link';
import { startTransition, useEffect, useRef, useState } from 'react';
import { useRouter } from '../../lib/static-navigation';
import { useTenantPanel } from './tenant-panel-context';
import { formatPrice, searchProducts, type Product } from '../../lib/products';
import { amountInCents, paymentLabel, paymentMethods, type PaymentMethod } from '../../lib/customers';
import ProductDetails from '../../components/product-details';
import { saleDate as date, saleItemKey, type SaleItem as Item, type Sale } from '../../lib/sales';
import SaleTicket from './sale-ticket';
import './products.css';
import './sales.css';


export default function SalesPanel() {
  const { tenant, catalogVersion, onOpenMenu, onLogout } = useTenantPanel();
  const router = useRouter();
  const [products, setProducts] = useState<Product[]>([]);
  const [cart, setCart] = useState<Item[]>([]);
  const [search, setSearch] = useState('');
  const [method, setMethod] = useState<PaymentMethod>('efectivo');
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
  const [serviceOpen, setServiceOpen] = useState(false);
  const [serviceForm] = Form.useForm<{ nombre: string; precio: string }>();
  const requestId = useRef('');
  const submitting = useRef(false);
  const scan = useRef<InputRef>(null);
  const base = `/api/tenant/${tenant.slug}`;
  const pendingKey = `pending-sale:${tenant.id}`;
  useEffect(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(pendingKey) || 'null');
      if (!saved) return;
      const valid = /^[0-9a-f-]{36}$/i.test(saved.solicitudId) && paymentMethods.some((m) => m.value === saved.metodoPago) && Array.isArray(saved.items) && saved.items.length > 0 && saved.items.length <= 100 && saved.items.every((item: Item) => item && (item.type === 'service' ? typeof item.serviceId === 'string' : typeof item.productId === 'string') && typeof item.nombre === 'string' && typeof item.precio === 'string' && /^\d{1,10}(\.\d{1,2})?$/.test(item.precio) && Number.isInteger(item.cantidad) && item.cantidad > 0 && item.cantidad <= 1000000);
      if (!valid) { sessionStorage.removeItem(pendingKey); return; }
      requestId.current = saved.solicitudId;
      startTransition(() => { setCart(saved.items); setMethod(saved.metodoPago); setUncertain(true); });
    } catch { /* El servidor sigue validando cada confirmación aunque el navegador no tenga almacenamiento. */ }
  }, [pendingKey]);
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const responses = await Promise.all([fetch(`${base}/products`, { cache: 'no-store', signal: controller.signal }), fetch(`${base}/sales?page=${page}`, { cache: 'no-store', signal: controller.signal })]);
        if (responses.some((response) => response.status === 401 || response.status === 403)) { router.replace('/login/admin?reason=revoked'); router.refresh(); return; }
        const [catalog, history] = await Promise.all(responses.map((response) => response.json()));
        if (!responses[0].ok || !responses[1].ok) throw Error(catalog.message || history.message || 'No se pudieron cargar las ventas');
        if (!controller.signal.aborted) { setProducts(catalog); setSales(history); setLoadError(''); }
      } catch (cause) { if (!controller.signal.aborted) setLoadError(cause instanceof Error ? cause.message : 'No se pudieron cargar las ventas'); }
      finally { if (!controller.signal.aborted) setLoading(false); }
    }
    void load(); return () => controller.abort();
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
  const total = cart.reduce((sum, item) => sum + amountInCents(item.precio) * item.cantidad, 0);
  const conflict = cart.some((item) => {
    if (!Number.isInteger(item.cantidad) || item.cantidad < 1 || item.cantidad > 1000000) return true;
    if (item.type === 'service') return false;
    const product = products.find((p) => p.id === item.productId);
    return !product || (product.stock || 0) < item.cantidad || amountInCents(product.precio) !== amountInCents(item.precio);
  });
  async function confirm() {
    if (submitting.current || !cart.length) return;
    submitting.current = true; setSaving(true); setError(''); setSuccess('');
    requestId.current ||= crypto.randomUUID();
    try { sessionStorage.setItem(pendingKey, JSON.stringify({ solicitudId: requestId.current, metodoPago: method, items: cart })); } catch { /* Reintentar conserva la clave mientras la página siga abierta. */ }
    setUncertain(true);
    try {
      const response = await fetch(`${base}/sales`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ solicitudId: requestId.current, metodoPago: method, items: cart.map((item) => item.type === 'service' ? { type: 'service', serviceId: item.serviceId, nombre: item.nombre, cantidad: item.cantidad, precio: item.precio } : { productId: item.productId, cantidad: item.cantidad, precio: item.precio }) }), signal: AbortSignal.timeout(25000) });
      const data = await response.json();
      if (response.status === 401 || response.status === 403) { router.replace('/login/admin?reason=revoked'); router.refresh(); return; }
      if (!response.ok) { if (response.status < 500) { setUncertain(false); try { sessionStorage.removeItem(pendingKey); } catch {} } if (response.status === 409) setReload((value) => value + 1); throw Error(data.message || 'No se pudo registrar la venta'); }
      try { sessionStorage.removeItem(pendingKey); } catch {}
      setUncertain(false); setCart([]); requestId.current = ''; setSuccess(`Venta registrada. Total: ${formatPrice(data.sale.total)}`); setReceipt(data.sale); setPage(1); setReload((value) => value + 1);
    } catch (cause) { setError(cause instanceof Error && !['TypeError', 'TimeoutError', 'AbortError'].includes(cause.name) ? cause.message : 'No recibimos la confirmación. Reintentá esta misma venta.'); }
    finally { submitting.current = false; setSaving(false); }
  }
  const disabled = saving || uncertain;
  return <div className="tenant-products-page business-page business-page-editor">
    <header className="business-topbar"><div className="business-topbar-inner"><div className="business-platform-brand"><Button className="business-mobile-menu-button" type="text" icon={<MenuOutlined />} aria-label="Abrir menú administrativo" onClick={onOpenMenu} /><Image src="/tu-lubricentro-logo.png" alt="" width={36} height={36} /><strong>Tu Lubricentro</strong></div><div className="business-editor-top-actions"><Link href={`/${tenant.slug}`} target="_blank" className="business-admin-link"><EyeOutlined /><span>Ver perfil público</span></Link><Button icon={<LogoutOutlined />} onClick={onLogout}>Salir</Button></div></div></header>
    <main className="tenant-products-content">
      <div className="tenant-products-title"><div><span>MOSTRADOR DE {tenant.nombre.toUpperCase()}</span><h1>Ventas</h1><p>Vendé productos y servicios, registrá el cobro e imprimí el ticket.</p></div></div>
      {loadError && <Alert type="error" showIcon title={loadError} action={<Button onClick={() => setReload((value) => value + 1)}>Reintentar</Button>} />}
      {error && <Alert type="error" showIcon title={error} />}
      {success && <Alert type="success" showIcon title={success} />}
      <div className="sales-grid">
        <Card title="Elegí los productos" className="sales-catalog">
          <Input.Search ref={scan} value={search} onChange={(event) => setSearch(event.target.value)} onSearch={scanCode} allowClear placeholder="Nombre, marca, referencia o escanear etiqueta" aria-label="Buscar producto para vender" disabled={disabled} />
          <p className="sales-help">Buscá y agregá un producto, o escaneá su etiqueta con tu lector y presioná Enter.</p>
          {loading && products.length === 0 ? <ContentSkeleton /> : <Table<Product> rowKey="id" dataSource={searchProducts(products, search)} loading={loading} size="small" pagination={{ pageSize: 8, hideOnSinglePage: true }} columns={[
            { title: 'Producto', render: (_, product) => <div><strong>{product.nombre}</strong><ProductDetails product={product} /><small className="sales-code">{product.barcode}</small><small className="sales-mobile-details">{formatPrice(product.precio)} · Stock: {product.stock || 0}</small></div> },
            { title: 'Precio', dataIndex: 'precio', responsive: ['md'], render: (value: string) => formatPrice(value) },
            { title: 'Stock', responsive: ['md'], render: (_, product) => <Tag color={product.stock ? 'blue' : 'red'}>{product.stock || 0}</Tag> },
            { title: '', render: (_, product) => <Button className="sales-add-button" icon={<PlusOutlined />} onClick={() => add(product)} disabled={disabled || !product.stock || Boolean(loadError)} aria-label={`Vender ${product.nombre}`}>Añadir a la venta</Button> },
          ]} />}
        </Card>
        <Card title={<><ShoppingCartOutlined /> Nueva venta</>} className="sales-cart" extra={<Button icon={<PlusOutlined />} disabled={disabled || cart.length >= 100} onClick={() => { serviceForm.resetFields(); setServiceOpen(true); }}>Otro servicio</Button>}>
          {!cart.length ? <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Agregá productos o un servicio para comenzar." /> : cart.map((item) => <div className="sales-item" key={saleItemKey(item)}>
            <div><strong>{item.nombre}</strong>{item.type === 'service' ? <Tag color="blue">Servicio manual</Tag> : <ProductDetails product={item} showCompatibility={false} />}<small>{formatPrice(item.precio)} por unidad</small></div>
            <div className="sales-item-controls"><InputNumber aria-label={`Cantidad de ${item.nombre}`} min={1} max={1000000} precision={0} value={item.cantidad} disabled={disabled} onChange={(value) => editCart(cart.map((row) => saleItemKey(row) === saleItemKey(item) ? { ...row, cantidad: typeof value === 'number' ? value : 0 } : row))} /><Button icon={<DeleteOutlined />} aria-label={`Quitar ${item.nombre}`} disabled={disabled} onClick={() => editCart(cart.filter((row) => saleItemKey(row) !== saleItemKey(item)))} /></div>
            <strong>{formatPrice((amountInCents(item.precio) * item.cantidad / 100).toFixed(2))}</strong>
          </div>)}
          {conflict && !uncertain && <Alert type="warning" title="Cambió el precio o el stock. Revisá las cantidades y actualizá los precios." action={<Button onClick={() => editCart(cart.map((item) => { const p = products.find((product) => product.id === item.productId); return p ? { ...item, precio: p.precio } : item; }))}>Actualizar precios</Button>} />}
          <label className="sales-payment-label" htmlFor="sale-payment">Método de pago</label>
          <Select id="sale-payment" aria-label="Método de pago de la venta" options={paymentMethods} value={method} disabled={disabled} onChange={(value) => { setMethod(value); requestId.current = ''; }} style={{ width: '100%' }} />
          <div className="sales-total"><span>Total a cobrar</span><strong>{formatPrice((total / 100).toFixed(2))}</strong></div>
          {uncertain && !saving && <p className="sales-help">No se recibió la confirmación. Reintentá esta misma venta; el sistema evita cobrarla y descontar stock dos veces.</p>}
          <Button type="primary" size="large" block loading={saving} onClick={confirm} disabled={!cart.length || loading || Boolean(loadError) || (!uncertain && (conflict || total > 999999999999))}>{uncertain && !saving ? 'Reintentar confirmación' : 'Confirmar venta'}</Button>
        </Card>
      </div>
      <Card title="Historial de ventas" className="sales-history">
        <Table<Sale> rowKey="id" dataSource={sales.rows} size="small" scroll={{ x: 620 }} pagination={{ current: page, pageSize: 20, total: sales.total, onChange: setPage, showSizeChanger: false }} columns={[
          { title: 'Fecha', dataIndex: 'fecha', render: (value: string) => date(value) },
          { title: 'Ítems', render: (_, sale) => sale.items.reduce((sum, item) => sum + item.cantidad, 0) },
          { title: 'Pago', dataIndex: 'metodoPago', render: (value: PaymentMethod) => paymentLabel(value) },
          { title: 'Total', dataIndex: 'total', render: (value: string) => formatPrice(value) },
          { title: '', render: (_, sale) => <Button onClick={() => setReceipt(sale)}>Ver ticket</Button> },
        ]} />
      </Card>
    </main>
    <SaleTicket sale={receipt} business={tenant} onClose={() => setReceipt(null)} />
    <Modal title="Agregar otro servicio" open={serviceOpen} onCancel={() => setServiceOpen(false)} onOk={() => serviceForm.submit()} okText="Agregar a la venta" cancelText="Cancelar">
      <p className="sales-help">Cargá el trabajo realizado y su importe. Se agrega únicamente a esta venta.</p>
      <Form form={serviceForm} layout="vertical" requiredMark={false} onFinish={addService} disabled={disabled}>
        <Form.Item name="nombre" label="Descripción del servicio" rules={[{ required: true, whitespace: true, message: 'Ingresá el servicio realizado' }, { max: 120 }]}><Input maxLength={120} placeholder="Ej. Mano de obra · cambio de filtro" /></Form.Item>
        <Form.Item name="precio" label="Importe (ARS)" rules={[{ required: true, message: 'Ingresá el importe del servicio' }]}><InputNumber<string> stringMode min="0" max="9999999999.99" precision={2} prefix="$" style={{ width: '100%' }} placeholder="0.00" /></Form.Item>
      </Form>
    </Modal>
  </div>;
}
