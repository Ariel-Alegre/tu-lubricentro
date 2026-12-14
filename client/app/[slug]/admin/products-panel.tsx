'use client';
import { apiFetch as fetch } from '../../lib/static-api';
import { ContentSkeleton } from '../../components/loading-view';
import { Alert, Button, Card, Empty, Form, Input, InputNumber, Modal, Pagination, Popconfirm, Table, Tag, Upload } from 'antd';
import type { InputRef, TableProps } from 'antd';
import { CameraOutlined, DeleteOutlined, EditOutlined, EyeOutlined, InboxOutlined, LogoutOutlined, MenuOutlined, PlusOutlined, SearchOutlined } from '@ant-design/icons';
import Image from 'next/image';
import Link from '../../components/static-link';
import { startTransition, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from '../../lib/static-navigation';
import { calculateMarkup, calculateSalePrice, formatPrice, searchProducts, type Product } from '../../lib/products';
import './products.css';
import ProductPhoto from '../../components/product-photo';
import ProductExcel from './product-excel';
import ProductDetails from '../../components/product-details';
import ProductLabel from './product-label';
import { useProductLayout } from '../../lib/use-product-layout';

type Values = { nombre: string; descripcion: string; precio: string; costo?: string | null; porcentaje?: string | null; stock: number; barcode?: string; marca?: string; modelo?: string; compatibilidad?: string };

export default function ProductsPanel({ slug, nombre, version = 0, onOpenMenu, onLogout, createRequested = false, onCreationHandled, stockOnly = false }: { slug: string; nombre: string; version?: number; onOpenMenu: () => void; onLogout: () => void; createRequested?: boolean; onCreationHandled?: () => void; stockOnly?: boolean }) {
  const router = useRouter();
  const [form] = Form.useForm<Values>();
  const cost = Form.useWatch('costo', form);
  const percentage = Form.useWatch('porcentaje', form);
  const salePrice = Form.useWatch('precio', form);
  const [pricingMode, setPricingMode] = useState<'sale' | 'markup'>('markup');
  const calculatedPrice = pricingMode === 'sale' ? salePrice : calculateSalePrice(cost, percentage);
  const hasPricing = cost != null || percentage != null;
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [formError, setFormError] = useState('');
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const compact = useProductLayout();
  const [page, setPage] = useState(1);
  const [reload, setReload] = useState(0);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [photo, setPhoto] = useState<File | null>(null);
  const [preview, setPreview] = useState('');
  const [imageVersion, setImageVersion] = useState(0);
  const selectedPhoto = useRef<File | null>(null);
  const searchInput = useRef<InputRef>(null);
  const [labelProduct, setLabelProduct] = useState<Product | null>(null);
  const base = `/api/tenant/${slug}/products`;

  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/tenant/${slug}/products`, { cache: 'no-store', signal: controller.signal })
      .then(async (response) => {
        const data = await response.json();
        if (response.status === 401 || response.status === 403) { router.replace('/login/admin?reason=revoked'); router.refresh(); }
        if (!response.ok) throw new Error(data.message || 'No se pudieron cargar los productos');
        if (!controller.signal.aborted) { setProducts(data); setError(''); }
      })
      .catch((cause) => { if (!controller.signal.aborted) setError(cause.message); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [slug, router, reload, version]);

  const edit = useCallback((product: Product | null) => {
    selectedPhoto.current = null; setPhoto(null); setPreview('');
    setEditing(product); setFormError(''); form.resetFields();
    setPricingMode(product ? 'sale' : 'markup');
    if (product) form.setFieldsValue({ nombre: product.nombre, descripcion: product.descripcion, precio: String(product.precio), costo: product.costo ?? null, porcentaje: product.porcentaje ?? null, stock: product.stock ?? 0, barcode: product.barcode || '', marca: product.marca || '', modelo: product.modelo || '', compatibilidad: product.compatibilidad || '' });
    setOpen(true);
  }, [form]);
  useEffect(() => {
    if (!createRequested) return;
    startTransition(() => { edit(null); onCreationHandled?.(); });
  }, [createRequested, edit, onCreationHandled]);
  function choosePhoto(file: File) {
    if (file.size > 5 * 1024 * 1024 || (file.type && !['image/jpeg', 'image/png', 'image/webp'].includes(file.type))) {
      setFormError('Usá una foto JPG, PNG o WebP de hasta 5 MB'); return Upload.LIST_IGNORE;
    }
    setFormError(''); selectedPhoto.current = file; setPhoto(file);
    const reader = new FileReader();
    reader.onload = () => { if (selectedPhoto.current === file) setPreview(String(reader.result)); };
    reader.readAsDataURL(file);
    return Upload.LIST_IGNORE;
  }
  async function save(values: Values) {
    const usingPricing = values.costo != null || values.porcentaje != null;
    const salePrice = usingPricing && pricingMode === 'markup' ? calculateSalePrice(values.costo, values.porcentaje) : values.precio;
    if (salePrice == null) { setFormError('Completá el costo y el porcentaje. El precio de venta no puede superar $9.999.999.999,99.'); return; }
    if (usingPricing && pricingMode === 'sale' && Number(values.costo) > 0 && calculateMarkup(values.costo, salePrice) === null) { setFormError('El porcentaje calculado supera el máximo de 9999,99%. Revisá el costo y el precio de venta.'); return; }
    setSaving(true); setFormError('');
    try {
      const response = await fetch(editing ? `${base}/${editing.id}` : base, { method: editing ? 'PUT' : 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...values, pricingMode, precio: salePrice, costo: values.costo ?? null, porcentaje: values.porcentaje ?? null }) });
      let data = await response.json();
      if (response.status === 401 || response.status === 403) { router.replace('/login/admin?reason=revoked'); router.refresh(); }
      if (!response.ok) throw new Error(data.message || 'No se pudo guardar el producto');
      const savedProduct: Product = data;
      setProducts((items) => items.some((item) => item.id === savedProduct.id) ? items.map((item) => item.id === savedProduct.id ? savedProduct : item) : [savedProduct, ...items]);
      // Si falla la foto, el siguiente intento edita el mismo producto en vez de duplicarlo.
      setEditing(savedProduct);
      setPricingMode('sale');
      form.setFieldsValue({ precio: savedProduct.precio, costo: savedProduct.costo ?? null, porcentaje: savedProduct.porcentaje ?? null });
      if (photo) {
        try {
          const body = new FormData(); body.append('image', photo);
          const imageResponse = await fetch(`${base}/${savedProduct.id}/image`, { method: 'POST', body });
          data = await imageResponse.json();
          if (imageResponse.status === 401 || imageResponse.status === 403) { router.replace('/login/admin?reason=revoked'); router.refresh(); }
          if (!imageResponse.ok) throw new Error(data.message || 'No se pudo subir la foto');
          const updated: Product = data;
          setProducts((items) => items.map((item) => item.id === updated.id ? updated : item));
          setImageVersion((value) => value + 1);
        } catch (cause) {
          throw new Error(`El producto se guardó, pero la foto no se pudo subir. ${cause instanceof Error ? cause.message : ''} Podés reintentar o guardar sin la nueva foto.`);
        }
      }
      setOpen(false); form.resetFields(); router.refresh();
    } catch (cause) { setFormError(cause instanceof Error ? cause.message : 'No se pudo guardar'); }
    finally { setSaving(false); }
  }
  async function remove(product: Product) {
    setDeleting(product.id); setError('');
    try {
      const response = await fetch(`${base}/${product.id}`, { method: 'DELETE' });
      const data = await response.json();
      if (response.status === 401 || response.status === 403) { router.replace('/login/admin?reason=revoked'); router.refresh(); }
      if (!response.ok) throw new Error(data.message || 'No se pudo eliminar el producto');
      setProducts((items) => items.filter((item) => item.id !== product.id)); router.refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'No se pudo eliminar'); }
    finally { setDeleting(null); }
  }
  function actions(product: Product) {
    return <div className="tenant-product-actions"><Button onClick={() => setLabelProduct(product)} disabled={!product.barcode} aria-label={`Etiqueta de ${product.nombre}`}>Etiqueta</Button><Button icon={<EditOutlined />} onClick={() => edit(product)} disabled={deleting !== null} aria-label={`Editar ${product.nombre}`}>Editar</Button><Popconfirm title="¿Eliminar este producto?" description="Dejará de mostrarse en el catálogo público." onConfirm={() => remove(product)} okText="Eliminar" cancelText="Cancelar"><Button danger icon={<DeleteOutlined />} loading={deleting === product.id} disabled={deleting !== null} aria-label={`Eliminar ${product.nombre}`}>Eliminar</Button></Popconfirm></div>;
  }
  useEffect(() => { startTransition(() => { setSearch(''); setPage(1); }); }, [stockOnly]);
  const stockProducts = useMemo(() => stockOnly ? products.filter((product) => (product.stock ?? 0) === 0) : products, [products, stockOnly]);
  const filtered = useMemo(() => searchProducts(stockProducts, deferredSearch), [stockProducts, deferredSearch]);
  const currentPage = Math.min(page, Math.max(1, Math.ceil(filtered.length / 10)));
  const visibleProducts = filtered.slice((currentPage - 1) * 10, currentPage * 10);
  function stockLabel(product: Product) {
    const units = product.stock ?? 0;
    return <Tag color={units === 0 ? 'red' : 'blue'}>{units === 0 ? 'Sin stock · 0 unidades' : `${units.toLocaleString('es-AR')} ${units === 1 ? 'unidad' : 'unidades'}`}</Tag>;
  }
  const columns: TableProps<Product>['columns'] = [
    { title: 'Producto', key: 'nombre', render: (_, product) => <div className="tenant-product-cell"><ProductPhoto slug={slug} product={product} version={imageVersion + version} /><div className="tenant-product-name"><strong>{product.nombre}</strong><ProductDetails product={product} /><span>{product.descripcion}</span></div></div> },
    { title: 'Precio (ARS)', dataIndex: 'precio', key: 'precio', render: (value: string) => formatPrice(value), width: 160 },
    { title: 'Stock', key: 'stock', render: (_, product) => stockLabel(product), width: 180, sorter: (a, b) => (a.stock ?? 0) - (b.stock ?? 0) },
    { title: 'Código', dataIndex: 'barcode', render: (value: string) => value || 'Sin etiqueta' },
    { title: 'Acciones', key: 'acciones', render: (_, product) => actions(product), width: 340 },
  ];
  const empty = <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={search ? 'No encontramos productos con esa búsqueda.' : stockOnly ? 'No hay productos sin stock. Todos tienen unidades disponibles.' : 'Todavía no agregaste productos.'} />;

  return <div className="tenant-products-page business-page business-page-editor">
    <header className="business-topbar"><div className="business-topbar-inner"><div className="business-platform-brand"><Button className="business-mobile-menu-button" type="text" icon={<MenuOutlined />} aria-label="Abrir menú administrativo" onClick={onOpenMenu} /><Image src="/tu-lubricentro-logo.png" alt="" width={36} height={36} /><strong>Tu Lubricentro</strong></div><div className="business-editor-top-actions"><Link href={`/${slug}`} target="_blank" className="business-admin-link"><EyeOutlined /><span>Ver perfil público</span></Link><Button icon={<LogoutOutlined />} onClick={onLogout}>Salir</Button></div></div></header>
    <main className="tenant-products-content">
      <div className="tenant-products-title"><div><span>CATÁLOGO DE {nombre.toUpperCase()}</span><h1>{stockOnly ? 'Productos sin stock' : 'Productos'}</h1><p>{stockOnly ? 'Revisá los productos agotados y actualizá sus unidades al reponerlos.' : 'Administrá los productos, precios y stock de tu lubricentro.'}</p></div><div className="tenant-products-title-actions"><Button className="products-stock-filter-button" icon={<InboxOutlined />} href={`/${slug}/admin/productos${stockOnly ? '' : '/sin-stock'}`}>{stockOnly ? 'Ver todos los productos' : 'Ver productos sin stock'}</Button><Button type="primary" icon={<PlusOutlined />} onClick={() => edit(null)} disabled={loading || Boolean(error)}>Agregar producto</Button></div></div>
      {error && <Alert type="error" showIcon title={error} action={<Button onClick={() => { setLoading(true); setReload((value) => value + 1); }}>Reintentar</Button>} style={{ marginBottom: 24 }} />}
      <ProductExcel slug={slug} products={stockProducts} disabled={loading || Boolean(error)} onImported={() => setReload((value) => value + 1)} />
      <Card className="tenant-products-list" styles={{ body: { padding: 0 } }}>
        <div className="tenant-products-toolbar"><div><h2>{stockOnly ? 'Productos agotados' : 'Todos los productos'}</h2><p>{loading ? 'Catálogo de productos' : `${stockProducts.length} ${stockProducts.length === 1 ? 'producto registrado' : 'productos registrados'}`}</p><Button onClick={() => searchInput.current?.focus({ cursor: 'all' })}>Escanear etiqueta</Button><p>Usá un lector USB o Bluetooth que escriba el código como teclado.</p></div><Input ref={searchInput} allowClear prefix={<SearchOutlined />} aria-label="Buscar productos" placeholder="Nombre, marca, referencia, vehículo o código" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} onPressEnter={() => searchInput.current?.select()} /></div>
        {!error && <>{!compact ? <div className="tenant-products-table">{loading && products.length === 0 ? <ContentSkeleton /> : <Table<Product> rowKey="id" columns={columns} dataSource={filtered} loading={loading} pagination={{ current: currentPage, onChange: setPage, pageSize: 10, showSizeChanger: false, hideOnSinglePage: true }} locale={{ emptyText: empty }} />}</div> : <div className="tenant-products-mobile">{loading ? <ContentSkeleton variant="cards" /> : filtered.length ? visibleProducts.map((product) => <article className="tenant-product-card" key={product.id}><ProductPhoto slug={slug} product={product} version={imageVersion + version} className="product-photo-large" /><div className="tenant-product-name"><strong>{product.nombre}</strong><ProductDetails product={product} /><p>{product.descripcion}</p></div><span className="tenant-product-price">{formatPrice(product.precio)} <small>ARS</small></span><div className="tenant-product-stock">Stock: {stockLabel(product)}</div>{actions(product)}</article>) : empty}{filtered.length > 10 && <Pagination current={currentPage} pageSize={10} total={filtered.length} onChange={setPage} showSizeChanger={false} simple />}</div>}</>}
      </Card>
    </main>
    <Modal className="tenant-product-modal" title={editing ? 'Editar producto' : 'Agregar producto'} open={open} onCancel={() => { if (!saving) setOpen(false); }} onOk={() => form.submit()} okText={editing ? 'Guardar cambios' : 'Agregar producto'} cancelText="Cancelar" confirmLoading={saving} cancelButtonProps={{ disabled: saving }}>
      {formError && <Alert type="error" showIcon title={formError} style={{ marginBottom: 20 }} />}
      <Form form={form} layout="vertical" onFinish={save} requiredMark={false} initialValues={{ stock: 0 }} disabled={saving} onValuesChange={(changed, values) => {
        if ('precio' in changed) {
          setPricingMode('sale');
          form.setFieldValue('porcentaje', calculateMarkup(values.costo, values.precio));
        } else if ('porcentaje' in changed || ('costo' in changed && pricingMode === 'markup')) {
          setPricingMode('markup');
          const price = calculateSalePrice(values.costo, values.porcentaje);
          if (price !== null) form.setFieldValue('precio', price);
        } else if ('costo' in changed) {
          form.setFieldValue('porcentaje', calculateMarkup(values.costo, values.precio));
        }
      }}>
        <Form.Item label="Foto del producto (opcional)">
          <div className="tenant-product-photo-editor">{preview ? <div className="product-photo product-photo-form"><Image src={preview} alt="Vista previa de la foto seleccionada" fill unoptimized style={{ objectFit: 'contain' }} /></div> : editing ? <ProductPhoto slug={slug} product={editing} version={imageVersion + version} className="product-photo-form" /> : null}
            <Upload accept="image/jpeg,image/png,image/webp" beforeUpload={choosePhoto} showUploadList={false} disabled={saving}><Button icon={<CameraOutlined />} disabled={saving}>{photo || editing?.hasImage ? 'Cambiar foto' : 'Seleccionar foto'}</Button></Upload>
            {photo && <Button type="text" disabled={saving} onClick={() => { selectedPhoto.current = null; setPhoto(null); setPreview(''); }}>Descartar nueva foto</Button>}
            <p>JPG, PNG o WebP · Hasta 5 MB. La foto se sube al guardar el producto.</p>
          </div>
        </Form.Item>
        <Form.Item label="Nombre del producto" name="nombre" rules={[{ required: true, whitespace: true, message: 'Ingresá el nombre del producto' }, { max: 120 }]}><Input placeholder="Ej. Aceite de motor 10W-40" maxLength={120} /></Form.Item>
        <div className="product-details-fields">
          <Form.Item label="Marca del producto (opcional)" name="marca" rules={[{ max: 80, message: 'Usá hasta 80 caracteres' }]}><Input placeholder="Ej. MANN, FRAM, Bosch" maxLength={80} /></Form.Item>
          <Form.Item label="Modelo o referencia (opcional)" name="modelo" rules={[{ max: 120, message: 'Usá hasta 120 caracteres' }]}><Input placeholder="Ej. W 712/95" maxLength={120} /></Form.Item>
        </div>
        <Form.Item label="Compatibilidad del vehículo (opcional)" name="compatibilidad" extra="Indicá marca, modelo y motorización. Podés escribir un vehículo por línea." rules={[{ max: 1000, message: 'Usá hasta 1000 caracteres' }]}><Input.TextArea rows={3} maxLength={1000} showCount placeholder={'Ford · Fiesta · 1.6\nFord · Ka · 1.0'} /></Form.Item>
        <Form.Item label="Código de etiqueta / barras (opcional)" name="barcode" normalize={(value: string) => value.trim().toUpperCase()} extra="Escaneá el código del envase o generá uno propio. Debe ser único dentro de tu lubricentro." rules={[{ pattern: /^(?!.*[<>])[\p{L}\p{M}\p{N}\p{P}\p{S}]{0,64}$/u, message: 'Usá hasta 64 caracteres imprimibles; se aceptan letras como Ñ y signos' }]}><Input maxLength={64} placeholder="Ej. 7791234567890" onPressEnter={(event) => event.preventDefault()} /></Form.Item>
        <Button style={{ marginBottom: 20 }} onClick={() => form.setFieldValue('barcode', `TL-${crypto.randomUUID().replaceAll('-', '').slice(0, 12).toUpperCase()}`)}>Generar código de etiqueta</Button>
        <Form.Item label="Descripción (opcional)" name="descripcion" rules={[{ max: 1000 }]}><Input.TextArea rows={3} maxLength={1000} showCount placeholder="Presentación, marca o características" /></Form.Item>
        <div className="product-pricing-box">
          <h3>Calculá tu precio de venta</h3>
          <p>Con el costo cargado, cambiá el porcentaje para calcular la venta o el precio de venta para calcular el porcentaje.</p>
          <div className="product-details-fields">
            <Form.Item label="Precio de costo (ARS)" name="costo" dependencies={['porcentaje']} rules={[({ getFieldValue }) => ({ validator(_, value) { return getFieldValue('porcentaje') != null && value == null ? Promise.reject(new Error('Ingresá el precio de costo')) : Promise.resolve(); } })]}><InputNumber<string> stringMode min="0" max="9999999999.99" precision={2} prefix="$" placeholder="Ej. 1000" style={{ width: '100%' }} /></Form.Item>
            <Form.Item label="Ganancia sobre el costo" name="porcentaje" dependencies={['costo']} rules={[({ getFieldValue }) => ({ validator(_, value) { return pricingMode === 'markup' && getFieldValue('costo') != null && value == null ? Promise.reject(new Error('Ingresá el porcentaje o el precio de venta')) : Promise.resolve(); } })]}><InputNumber<string> stringMode min="-100" max="9999.99" precision={2} suffix="%" placeholder="Ej. 50" style={{ width: '100%' }} /></Form.Item>
          </div>
          <div className="product-pricing-result" role="status" aria-live="polite"><span>Precio de venta</span><strong>{calculatedPrice != null ? formatPrice(calculatedPrice) : '—'}</strong><small>{cost != null && percentage != null ? `Costo ${formatPrice(String(cost))} · ${percentage}% sobre el costo` : 'Ingresá el costo y el porcentaje o el precio de venta.'}</small></div>
          {hasPricing && pricingMode === 'markup' && calculatedPrice === null && cost != null && percentage != null && <Alert type="warning" showIcon title="Revisá los importes: el precio calculado supera el máximo permitido." />}
          {cost != null && Number(cost) === 0 && pricingMode === 'sale' && <Alert type="info" showIcon title="Con costo cero se guarda el precio de venta, pero no se puede calcular un porcentaje." />}
          {cost != null && salePrice != null && Number(salePrice) < Number(cost) && <Alert type="warning" showIcon title="El precio de venta está por debajo del costo." />}
          {hasPricing && <Button type="link" onClick={() => form.setFieldsValue({ costo: null, porcentaje: null })}>Quitar costo y porcentaje</Button>}
        </div>
        <Form.Item label="Precio de venta (ARS)" name="precio" extra="Podés modificarlo: si cargaste un costo, el porcentaje se actualiza automáticamente." rules={[{ required: true, message: 'Ingresá el precio de venta' }]}><InputNumber<string> stringMode min="0" max="9999999999.99" precision={2} prefix="$" placeholder="0.00" style={{ width: '100%' }} /></Form.Item>
        <Form.Item label="Stock disponible (unidades)" name="stock" rules={[{ required: true, message: 'Ingresá las unidades disponibles' }, { type: 'integer', min: 0, max: 2147483647, message: 'Ingresá una cantidad entera mayor o igual a 0' }]}><InputNumber min={0} max={2147483647} precision={0} placeholder="0" style={{ width: '100%' }} /></Form.Item>
      </Form>
    </Modal>
    <ProductLabel product={labelProduct} onClose={() => setLabelProduct(null)} />
  </div>;
}
