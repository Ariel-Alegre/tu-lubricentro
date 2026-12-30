'use client';
import { apiFetch as fetch } from '../../lib/static-api';
import { ContentSkeleton } from '../../components/loading-view';
import { Alert, Button, Card, Checkbox, Empty, Form, Input, InputNumber, Modal, Select, Table, Tag } from 'antd';
import type { TableProps } from 'antd';
import { CarOutlined, EditOutlined, HistoryOutlined, LogoutOutlined, MenuOutlined, PlusOutlined, SearchOutlined, ToolOutlined, UserOutlined, WalletOutlined } from '@ant-design/icons';
import Image from 'next/image';
import { startTransition, useEffect, useRef, useState } from 'react';
import { useRouter } from '../../lib/static-navigation';
import { amountInCents, customerNamePattern, customerPhonePattern, normalizeCustomerName, normalizeCustomerPhone, normalizePlate, today, visitDate, paymentMethods, type PaymentMethod, type Visit, type CustomerList, type Vehicle, type VehicleHistory } from '../../lib/customers';
import { formatPrice } from '../../lib/products';
import './products.css';
import './customers.css';
import CustomerHistory from './customer-history';
import CustomerHistoryQR from './customer-history-qr';
import { CustomerServiceStatus, CustomerWhatsAppButton } from './customer-contact';
import { lastOilChangeDate, serviceStatus, type ServiceState } from '../../lib/service-reminders';
import { argentinaToday } from '../../lib/statistics';
import { serviceLaborTotal, servicePrice, type VehicleKind, type PricedService } from '../../lib/service-pricing';

type Values = { tipoVehiculo?: VehicleKind; patente?: string; nombre?: string; telefono?: string; marca?: string; modelo?: string; fecha: string; servicios: string[]; cambioAceite?: boolean; garantiaDias?: number | null; productos?: string[]; kilometraje?: number | null; observaciones?: string; monto: string; manoObra?: string | null; metodoPago: PaymentMethod | 'pendiente' };
type CustomerEditValues = { tipoVehiculo?: VehicleKind; nombre: string; telefono: string; patente: string; marca: string; modelo: string };
export default function CustomersPanel({ slug, nombre, version, catalogVersion = 0, onOpenMenu, onLogout }: { slug: string; nombre: string; version: number; catalogVersion?: number; onOpenMenu: () => void; onLogout: () => void }) {
  const router = useRouter();
  const [form] = Form.useForm<Values>();
  const [paymentForm] = Form.useForm<{ monto: string; metodoPago: PaymentMethod }>();
  const [customerForm] = Form.useForm<CustomerEditValues>();
  const [editingCustomer, setEditingCustomer] = useState<Vehicle | null>(null);
  const [customerSaving, setCustomerSaving] = useState(false);
  const [customerError, setCustomerError] = useState('');
  const total = Form.useWatch('monto', form);
  const labor = Form.useWatch('manoObra', form);
  const vehicleKind = Form.useWatch('tipoVehiculo', form);
  const [paymentVisit, setPaymentVisit] = useState<Visit | null>(null);
  const [paymentSaving, setPaymentSaving] = useState(false);
  const [paymentError, setPaymentError] = useState('');
  const [list, setList] = useState<CustomerList>({ clientes: [], vehiculos: [] });
  const [selectedId, setSelectedId] = useState('');
  const [history, setHistory] = useState<VehicleHistory | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [detailError, setDetailError] = useState('');
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [serviceDay, setServiceDay] = useState('');
  const [serviceFilter, setServiceFilter] = useState<ServiceState | 'todos'>('todos');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [formError, setFormError] = useState('');
  const [success, setSuccess] = useState('');
  const [reload, setReload] = useState(0);
  const [page, setPage] = useState(1);
  const [includeService, setIncludeService] = useState(false);
  const [mode, setMode] = useState<'register' | 'visit' | 'edit' | null>(null);
  const [saving, setSaving] = useState(false);
  const [editingVisit, setEditingVisit] = useState<Visit | null>(null);
  const [serviceOptions, setServiceOptions] = useState<{ value: string }[]>([]);
  const [serviceCatalog, setServiceCatalog] = useState<PricedService[]>([]);
  const [productOptions, setProductOptions] = useState<{ value: string }[]>([]);
  const requestId = useRef('');
  const searchGeneration = useRef(0);
  const base = `/api/tenant/${slug}/customers`;

  useEffect(() => {
    const refreshDay = () => startTransition(() => setServiceDay(argentinaToday()));
    refreshDay();
    const timer = window.setInterval(refreshDay, 60000);
    window.addEventListener('focus', refreshDay); document.addEventListener('visibilitychange', refreshDay);
    return () => { window.clearInterval(timer); window.removeEventListener('focus', refreshDay); document.removeEventListener('visibilitychange', refreshDay); };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/tenant/${slug}/customers`, { cache: 'no-store', signal: controller.signal }).then(async (response) => {
      if (response.status === 401 || response.status === 403) { router.replace('/login/admin?reason=revoked'); router.refresh(); }
      const data = await response.json(); if (!response.ok) throw new Error(data.message);
      if (!controller.signal.aborted) { setList(data); setError(''); }
    }).catch((cause) => { if (!controller.signal.aborted) setError(cause.message || 'No se pudieron cargar los clientes'); }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [slug, version, reload, router]);

  useEffect(() => {
    if (!selectedId) return;
    const controller = new AbortController();
    fetch(`/api/tenant/${slug}/customers/vehicles/${selectedId}`, { cache: 'no-store', signal: controller.signal }).then(async (response) => {
      if (response.status === 401 || response.status === 403) { router.replace('/login/admin?reason=revoked'); router.refresh(); }
      const data = await response.json(); if (!response.ok) throw new Error(data.message);
      if (!controller.signal.aborted) { setHistory(data); setDetailError(''); }
    }).catch((cause) => { if (!controller.signal.aborted) setDetailError(cause.message || 'No se pudo cargar el historial'); }).finally(() => { if (!controller.signal.aborted) setDetailLoading(false); });
    return () => controller.abort();
  }, [selectedId, slug, version, reload, router]);

  useEffect(() => {
    const controller = new AbortController();
    async function catalog(kind: 'services' | 'products') {
      try {
        const response = await fetch(`/api/tenant/${slug}/${kind}`, { cache: 'no-store', signal: controller.signal });
        if (!response.ok) return;
        const data: PricedService[] = await response.json();
        const options = [...new Set(data.map((item) => item.nombre))].map((value) => ({ value }));
        if (!controller.signal.aborted) { if (kind === 'services') { setServiceCatalog(data); setServiceOptions(options); } else setProductOptions(options); }
      } catch { /* Se puede escribir el servicio y los productos aunque el catálogo no esté disponible. */ }
    }
    void catalog('services'); void catalog('products');
    return () => controller.abort();
  }, [slug, catalogVersion]);

  function open(mode: 'register' | 'visit', vehicle: Vehicle | null = history, withService = true) {
    setIncludeService(withService);
    form.resetFields(); setEditingVisit(null); setFormError(''); setSuccess(''); requestId.current = crypto.randomUUID();
    form.setFieldsValue({ tipoVehiculo: mode === 'visit' ? vehicle?.tipoVehiculo ?? undefined : undefined, fecha: today(), productos: [], cambioAceite: false, metodoPago: 'pendiente', ...(mode === 'register' && /^[A-Z0-9]{5,10}$/.test(normalizePlate(search)) ? { patente: normalizePlate(search) } : {}) });
    setMode(mode);
  }
  function editVisit(visit: Visit) {
    form.resetFields(); setFormError(''); setSuccess('');
    form.setFieldsValue({ monto: visit.monto ?? undefined, manoObra: visit.manoObra ?? null, metodoPago: visit.metodoPago ?? 'pendiente', tipoVehiculo: history?.tipoVehiculo ?? undefined, fecha: visit.fecha, servicios: visit.servicio.split(' · '), productos: visit.productos, kilometraje: visit.kilometraje, observaciones: visit.observaciones, garantiaDias: visit.garantiaDias ?? null, cambioAceite: visit.cambioAceite === true });
    setEditingVisit(visit); setMode('edit');
  }
  function changeServices(names: string[], kind: VehicleKind | null = form.getFieldValue('tipoVehiculo') ?? null) {
    const value = serviceLaborTotal(names, serviceCatalog, kind) ?? undefined;
    applyLabor(value);
  }
  function applyLabor(value: string | null | undefined) {
    const previous = labor;
    const currentTotal = form.getFieldValue('monto');
    // Preserve the product portion of the informational total when labor changes.
    const remainder = currentTotal == null || currentTotal === '' ? 0 : Math.max(0, amountInCents(currentTotal) - amountInCents(previous ?? '0'));
    form.setFieldsValue({ manoObra: value, monto: value == null ? currentTotal : ((remainder + amountInCents(value)) / 100).toFixed(2) });
  }

  function viewHistory(id: string) {
    searchGeneration.current++; setDetailError(''); setDetailLoading(true);
    setHistory(null); setSelectedId(id); setHistoryOpen(true);
    setReload((value) => value + 1); setNotice('');
  }
  function addService(vehicle: Vehicle) {
    searchGeneration.current++;
    setHistory({ ...vehicle, visitas: [] }); setSelectedId(vehicle.id);
    setHistoryOpen(false); setDetailError(''); setDetailLoading(false); setNotice('');
    open('visit', vehicle);
  }
  function closeHistory() {
    searchGeneration.current++; setHistoryOpen(false); setSelectedId('');
    setHistory(null); setDetailError(''); setDetailLoading(false);
  }
  async function lookup() {
    const plate = normalizePlate(search); const generation = ++searchGeneration.current;
    if (!/^[A-Z0-9]{5,10}$/.test(plate)) { setNotice('Ingresá una patente como ABC123 o AB123CD. También podés buscar por nombre en la lista.'); return; }
    setNotice(''); setError(''); setDetailLoading(true); setSelectedId(''); setHistory(null);
    try {
      const response = await fetch(`${base}/plate/${encodeURIComponent(plate)}`, { cache: 'no-store' });
      if (generation !== searchGeneration.current) return;
      if (response.status === 401 || response.status === 403) { router.replace('/login/admin?reason=revoked'); router.refresh(); return; }
      const data = await response.json();
      if (response.status === 404) { setNotice('Esta patente todavía no está registrada en tu lubricentro. Registrá al cliente y su vehículo. Podés agregar el primer servicio ahora o más adelante.'); return; }
      if (!response.ok) throw new Error(data.message);
      setHistory(data); setSelectedId(data.id); setDetailError(''); setHistoryOpen(true);
    } catch (cause) { if (generation === searchGeneration.current) setError(cause instanceof Error ? cause.message : 'No se pudo buscar'); }
    finally { if (generation === searchGeneration.current) setDetailLoading(false); }
  }
  async function save(values: Values) {
    if (mode !== 'register' && (!selectedId || (mode === 'edit' && !editingVisit))) { setFormError('Seleccioná el vehículo al que querés agregar el servicio.'); return; }
    setSaving(true); setFormError('');
    try {
      const response = await fetch(mode === 'edit' ? `${base}/vehicles/${selectedId}/visits/${editingVisit!.id}` : mode === 'visit' ? `${base}/vehicles/${selectedId}/visits` : base, {
        method: mode === 'edit' ? 'PATCH' : 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...values, ...(mode === 'register' ? { registrarServicio: includeService } : {}), ...(mode === 'edit' ? { actualizarImportes: values.monto != null && values.monto !== '', importesAnteriores: { monto: editingVisit!.monto, manoObra: editingVisit!.manoObra ?? null, metodoPago: editingVisit!.metodoPago } } : {}), manoObra: values.manoObra ?? null, metodoPago: values.metodoPago === 'pendiente' ? null : values.metodoPago, kilometraje: values.kilometraje ?? null, solicitudId: requestId.current }),
      });
      const data = await response.json();
      if (response.status === 401 || response.status === 403) { router.replace('/login/admin?reason=revoked'); router.refresh(); }
      if (!response.ok) throw new Error(data.message || 'No se pudo guardar el servicio');
      setHistory(data); setSelectedId(data.id); setHistoryOpen(true); setDetailError(''); setPage(1); if (mode === 'register') setSearch(''); setNotice(''); setSuccess(mode === 'register' ? includeService ? 'Cliente, vehículo y primer servicio registrados.' : 'Cliente y vehículo registrados sin servicios.' : mode === 'edit' ? 'Servicio actualizado.' : 'Nuevo servicio agregado al historial.'); setMode(null); setReload((value) => value + 1);
    } catch (cause) { setFormError(cause instanceof Error ? cause.message : 'No se pudo guardar'); }
    finally { setSaving(false); }
  }
  const filtered = list.vehiculos.filter((item) => (normalizePlate(item.patente).includes(normalizePlate(search)) || `${item.nombre} ${item.telefono}`.toLocaleLowerCase('es').includes(search.trim().toLocaleLowerCase('es'))) && (serviceFilter === 'todos' || serviceStatus(lastOilChangeDate(item), serviceDay).state === serviceFilter));
  function editCustomer(vehicle: Vehicle) {
    customerForm.resetFields(); customerForm.setFieldsValue({ tipoVehiculo: vehicle.tipoVehiculo ?? undefined, nombre: vehicle.nombre, telefono: vehicle.telefono, patente: vehicle.patente, marca: vehicle.marca, modelo: vehicle.modelo });
    setCustomerError(''); setEditingCustomer(vehicle);
  }
  async function saveCustomer(values: CustomerEditValues) {
    if (!editingCustomer) return;
    setCustomerSaving(true); setCustomerError('');
    try {
      const response = await fetch(`${base}/vehicles/${editingCustomer.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(values) });
      const data = await response.json();
      if (response.status === 401 || response.status === 403) { router.replace('/login/admin?reason=revoked'); return; }
      if (!response.ok) throw Error(data.message || 'No se pudo guardar el cliente');
      const updated: VehicleHistory = data;
      setList((current) => ({ clientes: current.clientes.map((item) => item.id === updated.clienteId ? { ...item, nombre: updated.nombre, telefono: updated.telefono } : item), vehiculos: current.vehiculos.map((item) => item.id === updated.id ? { ...item, nombre: updated.nombre, telefono: updated.telefono, patente: updated.patente, marca: updated.marca, modelo: updated.modelo, tipoVehiculo: updated.tipoVehiculo } : item.clienteId === updated.clienteId ? { ...item, nombre: updated.nombre, telefono: updated.telefono } : item) }));
      setHistory((current) => current?.id === updated.id ? updated : current?.clienteId === updated.clienteId ? { ...current, nombre: updated.nombre, telefono: updated.telefono } : current);
      if (updated.patente !== editingCustomer.patente) { setSearch(''); setPage(1); }
      setEditingCustomer(null); setSuccess('Datos del cliente y vehículo actualizados.'); setReload((value) => value + 1);
    } catch (cause) { setCustomerError(cause instanceof Error ? cause.message : 'No se pudo guardar el cliente'); }
    finally { setCustomerSaving(false); }
  }

  function charge(visit: Visit) {
    paymentForm.resetFields(); paymentForm.setFieldsValue({ monto: visit.monto ?? undefined });
    setPaymentError(''); setPaymentVisit(visit);
  }
  async function registerPayment(values: { monto: string; metodoPago: PaymentMethod }) {
    if (!history || !paymentVisit) return;
    setPaymentSaving(true); setPaymentError('');
    try {
      const response = await fetch(`${base}/vehicles/${history.id}/visits/${paymentVisit.id}/payment`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(values) });
      const data = await response.json();
      if (response.status === 401 || response.status === 403) { router.replace('/login/admin?reason=revoked'); router.refresh(); }
      if (!response.ok) throw new Error(data.message || 'No se pudo registrar el pago');
      setHistory(data); setPaymentVisit(null); setReload((value) => value + 1); setSuccess('Pago registrado correctamente.');
    } catch (cause) { setPaymentError(cause instanceof Error ? cause.message : 'No se pudo registrar el pago'); }
    finally { setPaymentSaving(false); }
  }

  const columns: TableProps<Vehicle>['columns'] = [
    { title: 'Cliente', key: 'cliente', width: 180, render: (_, vehicle) => <div className="customer-table-name"><strong>{vehicle.nombre || 'Sin nombre registrado'}</strong>{vehicle.telefono && <span>{vehicle.telefono}</span>}</div> },
    { title: 'Patente', key: 'patente', width: 104, render: (_, vehicle) => <Tag className="customer-plate">{vehicle.patente}</Tag> },
    { title: 'Vehículo', key: 'vehiculo', width: 160, responsive: ['xl'], render: (_, vehicle) => [vehicle.tipoVehiculo === 'auto' ? 'Auto' : vehicle.tipoVehiculo === 'camioneta' ? 'Camioneta' : 'Tipo sin definir', [vehicle.marca, vehicle.modelo].filter(Boolean).join(' ')].filter(Boolean).join(' · ') },
    { title: 'Servicios', dataIndex: 'totalVisitas', key: 'atenciones', responsive: ['lg'], width: 110, render: (value?: number) => value ?? 0 },
    { title: 'Última visita', dataIndex: 'ultimaVisita', key: 'ultimaVisita', responsive: ['lg'], width: 140, render: (value?: string) => value ? visitDate(value) : '—' },
    { title: 'Estado del cambio de aceite', key: 'estadoServicio', width: 180, render: (_, vehicle) => <CustomerServiceStatus vehicle={vehicle} referenceDay={serviceDay} /> },
    { title: 'Acciones', key: 'acciones', width: 310, render: (_, vehicle) => <div className="customer-table-actions"><Button type="primary" className="customer-add-service-button" icon={<PlusOutlined />} aria-label={`Agregar servicio a patente ${vehicle.patente}`} onClick={(event) => { event.stopPropagation(); addService(vehicle); }}>Agregar servicio</Button><Button className="customer-edit-button" icon={<EditOutlined />} aria-label={`Editar cliente de patente ${vehicle.patente}`} onClick={(event) => { event.stopPropagation(); editCustomer(vehicle); }}>Editar cliente</Button><CustomerWhatsAppButton vehicle={vehicle} businessName={nombre} slug={slug} /><Button className="customer-history-button" icon={<HistoryOutlined />} aria-label={`Ver historial de ${vehicle.nombre || 'cliente sin nombre'}, patente ${vehicle.patente}`} onClick={(event) => { event.stopPropagation(); viewHistory(vehicle.id); }}>Ver historial</Button></div> },
  ];

  return <div className="tenant-customers-page business-page business-page-editor">
    <header className="business-topbar"><div className="business-topbar-inner"><div className="business-platform-brand"><Button className="business-mobile-menu-button" type="text" icon={<MenuOutlined />} aria-label="Abrir menú administrativo" onClick={onOpenMenu} /><Image src="/tu-lubricentro-logo.png" alt="" width={36} height={36} /><strong>Tu Lubricentro</strong></div><Button icon={<LogoutOutlined />} onClick={onLogout}>Salir</Button></div></header>
    <main className="tenant-products-content customers-content">
      <div className="tenant-products-title"><div><span>CLIENTES DE {nombre.toUpperCase()}</span><h1>Clientes e historial</h1><p>Buscá la patente y agregá un servicio a su historial.</p></div><div className="customer-registration-actions"><Button type="primary" icon={<PlusOutlined />} onClick={() => open('register')} disabled={loading}>Registrar cliente / servicio</Button><Button className="customer-register-only-button" icon={<UserOutlined />} onClick={() => open('register', null, false)} disabled={loading}>Registrar cliente</Button></div></div>
      {error && <Alert type="error" showIcon title={error} action={<Button onClick={() => setReload((value) => value + 1)}>Reintentar</Button>} />}
      {success && <Alert type="success" showIcon title={success} closable afterClose={() => setSuccess('')} />}
      <Card className="customers-search"><div className="customers-search-controls"><div className="customers-search-field"><label htmlFor="customer-search">Buscar por patente</label><Input.Search id="customer-search" prefix={<SearchOutlined />} placeholder="Ej. AB123CD o ABC123" allowClear value={search} loading={detailLoading && !historyOpen} onChange={(event) => { searchGeneration.current++; setPage(1); if (!selectedId) setDetailLoading(false); setSearch(event.target.value); setNotice(''); }} onSearch={lookup} enterButton="Buscar" /><p>También podés filtrar la tabla escribiendo el nombre o teléfono del cliente.</p></div><div className="customer-service-filter"><label htmlFor="customer-service-filter">Estado del cambio de aceite</label><Select<ServiceState | 'todos'> id="customer-service-filter" value={serviceFilter} onChange={(value) => { setServiceFilter(value); setPage(1); }} options={[{ value: 'todos', label: 'Todos los estados' }, { value: 'normal', label: 'Normal' }, { value: 'vencido', label: 'Vencido' }, { value: 'sin_servicios', label: 'Sin registro' }]} /><p>Vence a los 6 meses del último cambio de aceite.</p></div></div>{notice && <Alert type="info" showIcon title={notice} action={/^[A-Z0-9]{5,10}$/.test(normalizePlate(search)) ? <Button onClick={() => open('register')}>Registrar patente</Button> : undefined} />}</Card>
      <Card className="customers-list" title={<span><UserOutlined /> Mis clientes</span>} extra={<span>{list.clientes.length} {list.clientes.length === 1 ? 'cliente' : 'clientes'} · {list.vehiculos.length} {list.vehiculos.length === 1 ? 'vehículo' : 'vehículos'}</span>} styles={{ body: { padding: 0 } }}>
        {loading && list.vehiculos.length === 0 ? <ContentSkeleton /> : <Table<Vehicle> rowKey="id" tableLayout="fixed" scroll={{ x: 'max-content' }} columns={columns} dataSource={filtered} loading={loading} pagination={{ current: page, onChange: (value) => setPage(value), pageSize: 10, hideOnSinglePage: true, showSizeChanger: false }} onRow={(vehicle) => ({ onClick: () => viewHistory(vehicle.id) })} locale={{ emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={search || serviceFilter !== 'todos' ? 'No encontramos coincidencias.' : 'Todavía no registraste clientes.'} /> }} />}
      </Card>
    </main>
    <Modal className="customer-history-modal" title={<div className="history-modal-title"><HistoryOutlined /><div><strong>Historial del vehículo</strong><small>Todos los cuidados, en un solo lugar</small></div></div>} open={historyOpen && mode === null && !paymentVisit && !shareOpen && !editingCustomer} onCancel={closeHistory} centered footer={<div className="history-modal-footer"><span>Servicios ordenados del más reciente al más antiguo</span><Button onClick={closeHistory}>Cerrar historial</Button></div>} width={860} styles={{ container: { padding: 0, borderRadius: 16, overflow: 'hidden' }, header: { padding: '20px 24px', marginBottom: 0 }, body: { maxHeight: 'min(68vh, 720px)', overflowY: 'auto', padding: 0 }, footer: { marginTop: 0, padding: '16px 24px', borderTop: '1px solid #e9eef5' } }}>
      {detailError && <Alert type="error" showIcon title={detailError} action={<Button onClick={() => { setDetailLoading(true); setReload((value) => value + 1); }}>Reintentar</Button>} />}
      {detailLoading ? <ContentSkeleton variant="history" /> : history ? <CustomerHistory history={history} businessName={nombre} slug={slug} referenceDay={serviceDay} onAdd={() => open('visit')} onCharge={charge} onShare={() => setShareOpen(true)} onEdit={() => editCustomer(history)} onEditVisit={editVisit} /> : !detailError && <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Este vehículo todavía no tiene servicios registrados." />}
    </Modal>
    <Modal className="customer-modal" title={<div className="customer-form-title"><span>{mode === 'register' ? <CarOutlined /> : <ToolOutlined />}</span><div><strong>{mode === 'register' ? includeService ? 'Registrar vehículo y primer servicio' : 'Registrar cliente y vehículo' : `${mode === 'edit' ? 'Editar servicio' : 'Nuevo servicio'} · ${history?.patente ?? ''}`}</strong><small>{mode === 'register' ? includeService ? 'Cargá los datos una vez y seguí cada visita por patente.' : 'Guardá al cliente y su vehículo sin registrar servicios ni cobros.' : mode === 'edit' ? 'Corregí los datos del servicio registrado.' : 'Agregá un nuevo trabajo al historial del vehículo.'}</small></div></div>} open={mode !== null} centered width={760} onCancel={() => { if (!saving) setMode(null); }} onOk={() => form.submit()} okText={mode === 'register' ? includeService ? 'Registrar primer servicio' : 'Registrar cliente' : mode === 'edit' ? 'Guardar cambios' : 'Guardar servicio'} cancelText="Cancelar" confirmLoading={saving} cancelButtonProps={{ disabled: saving }} footer={(_, { OkBtn, CancelBtn }) => <div className="customer-form-footer"><div><span>{mode === 'register' && !includeService ? 'Historial del vehículo' : 'Monto total del servicio'}</span><strong>{mode === 'register' && !includeService ? 'Sin servicios registrados' : total != null && total !== '' ? formatPrice(String(total)) : 'Ingresá el monto'}</strong></div><div className="customer-form-footer-actions"><CancelBtn /><OkBtn /></div></div>} styles={{ container: { padding: 0, borderRadius: 16, overflow: 'hidden' }, header: { padding: '20px 24px', marginBottom: 0 }, body: { padding: '20px 24px', maxHeight: 'min(65dvh, calc(100dvh - 280px), 680px)', overflowY: 'auto', background: '#f6f8fb' }, footer: { marginTop: 0, padding: '16px 24px', borderTop: '1px solid #e9eef5' } }}>
      {formError && <Alert type="error" showIcon title={formError} />}
      <Form form={form} layout="vertical" onFinish={save} requiredMark={false} disabled={saving} scrollToFirstError={{ focus: true }}>
        {mode === 'register' && <>
          <section className="customer-form-section"><div className="customer-form-section-heading"><UserOutlined /><div><h3>Datos del cliente nuevo</h3><p>El nombre y el teléfono son opcionales. Podés completarlos más adelante desde Editar cliente.</p></div></div>
          <div className="customer-form-grid"><Form.Item name="nombre" label="Nombre y apellido (opcional)" normalize={normalizeCustomerName} rules={[{ max: 120 }, { pattern: customerNamePattern, message: 'El nombre no puede contener números' }]}><Input maxLength={120} autoComplete="name" placeholder="Podés completarlo después" /></Form.Item><Form.Item name="telefono" label="Teléfono (opcional)" normalize={normalizeCustomerPhone} rules={[{ max: 40 }, { pattern: customerPhonePattern, message: 'El teléfono no puede contener letras' }]}><Input maxLength={40} type="tel" inputMode="tel" autoComplete="tel" /></Form.Item></div>
          </section>
          <section className="customer-form-section"><div className="customer-form-section-heading"><CarOutlined /><div><h3>Datos del vehículo</h3><p>La patente te permitirá encontrar sus próximas visitas.</p></div></div>
          <Form.Item name="tipoVehiculo" label="Tipo de vehículo" rules={[{ required: true, message: 'Elegí Auto o Camioneta' }]}><Select placeholder="Elegí Auto o Camioneta" options={[{ value: 'auto', label: 'Auto' }, { value: 'camioneta', label: 'Camioneta' }]} onChange={(kind: VehicleKind) => changeServices(form.getFieldValue('servicios') ?? [], kind)} /></Form.Item>
          <Form.Item name="patente" label="Patente" normalize={normalizePlate} rules={[{ required: true, pattern: /^[A-Z0-9]{5,10}$/, message: 'Ingresá una patente válida: ABC123 o AB123CD' }]}><Input maxLength={10} placeholder="AB123CD" autoCapitalize="characters" /></Form.Item>
          <div className="customer-form-grid"><Form.Item name="marca" label="Marca (opcional)"><Input maxLength={80} placeholder="Ej. Ford" /></Form.Item><Form.Item name="modelo" label="Modelo (opcional)"><Input maxLength={80} placeholder="Ej. Fiesta" /></Form.Item></div>
          </section>
        </>}
        {(mode !== 'register' || includeService) && <>
        <section className="customer-form-section"><div className="customer-form-section-heading"><ToolOutlined /><div><h3>Trabajo realizado</h3><p>Indicá el servicio, los productos y los detalles del servicio.</p></div></div>
        {(mode === 'visit' || mode === 'edit') && <Form.Item name="tipoVehiculo" label="Tipo de vehículo" extra="Se guarda en el vehículo y determina el precio de mano de obra." rules={[{ required: true, message: 'Elegí Auto o Camioneta' }]}><Select placeholder="Elegí Auto o Camioneta" options={[{ value: 'auto', label: 'Auto' }, { value: 'camioneta', label: 'Camioneta' }]} onChange={(kind: VehicleKind) => changeServices(form.getFieldValue('servicios') ?? [], kind)} /></Form.Item>}
        <div className="customer-form-grid"><Form.Item name="fecha" label="Fecha" rules={[{ required: true, message: 'Elegí la fecha' }]}><Input type="date" /></Form.Item><Form.Item name="kilometraje" label="Kilometraje (opcional)"><InputNumber min={0} max={10000000} precision={0} suffix="km" style={{ width: '100%' }} /></Form.Item></div>
        <Form.Item name="servicios" label="Servicios realizados" extra="Seleccioná varios servicios del catálogo o escribí uno y presioná Enter. Podés combinar ambas opciones." rules={[{ required: true, type: 'array', min: 1, max: 12, message: 'Agregá entre 1 y 12 servicios' }, { validator: (_, values: string[] | undefined) => !values || values.every((value) => value.trim().length > 0 && value.length <= 120) ? Promise.resolve() : Promise.reject(new Error('Cada servicio debe tener entre 1 y 120 caracteres')) }]}><Select mode="tags" options={serviceOptions.map((option) => { const price = servicePrice(serviceCatalog.find((service) => service.nombre === option.value), vehicleKind ?? null); return { ...option, label: price != null ? `${option.value} · ${formatPrice(price)}` : option.value }; })} optionLabelProp="value" onChange={(names) => changeServices(names)} maxCount={12} tokenSeparators={[';']} filterOption={(input, option) => String(option?.value).toLocaleLowerCase('es').includes(input.toLocaleLowerCase('es'))} placeholder="Seleccioná o escribí los servicios realizados" /></Form.Item>
        <Form.Item name="cambioAceite" valuePropName="checked" extra="Marcá esta opción para calcular el próximo cambio de aceite a los seis meses de este servicio."><Checkbox>Incluye cambio de aceite</Checkbox></Form.Item>
        <Form.Item name="garantiaDias" label="Garantía (opcional)" extra="Ingresá los días de garantía desde la fecha del servicio. Dejalo vacío si no ofrecés garantía." rules={[{ type: 'integer', min: 1, max: 3650, message: 'Ingresá entre 1 y 3650 días enteros' }]}><InputNumber min={1} max={3650} precision={0} suffix="días" placeholder="Ej. 30" style={{ width: '100%' }} /></Form.Item>
        <Form.Item name="productos" label="Productos utilizados" extra="Solo para el historial del cliente: no suma importes ni descuenta stock. Registrá la venta de estos productos en Ventas." rules={[{ type: 'array', max: 12, message: 'Podés agregar hasta 12 productos' }]}><Select mode="tags" options={productOptions} tokenSeparators={[';']} placeholder="Ej. Aceite 10W-40, filtro de aceite" /></Form.Item>
        <Form.Item name="observaciones" label="Observaciones (opcional)" extra="El cliente podrá ver estas observaciones en su historial."><Input.TextArea rows={3} maxLength={1000} showCount /></Form.Item>
        </section>
        <section className="customer-form-section customer-form-billing"><div className="customer-form-section-heading"><WalletOutlined /><div><h3>Importes del historial</h3><p>Anotá el total del trabajo y la mano de obra como referencia. Registrá el cobro de productos y servicios en Ventas.</p></div></div>
        <div className="customer-form-grid">
          <Form.Item name="manoObra" label="Mano de obra (ARS)" extra="Se calcula al seleccionar servicios y podés modificarla. Este importe es informativo." rules={[{ required: mode !== 'edit', message: 'Ingresá la mano de obra o 0 si no corresponde' }]}><InputNumber<string> stringMode prefix="$" min="0" max="9999999999.99" precision={2} onChange={applyLabor} style={{ width: '100%' }} /></Form.Item>
          <Form.Item name="monto" label="Monto total (ARS)" extra="Total de productos y mano de obra que cobraste al cliente. No se suma a las estadísticas." rules={[{ required: true, message: 'Ingresá el monto total' }, { validator: (_, value) => value == null || amountInCents(value) >= amountInCents(form.getFieldValue('manoObra') ?? '0') ? Promise.resolve() : Promise.reject(new Error('El total no puede ser menor que la mano de obra')) }]} dependencies={['manoObra']}><InputNumber<string> stringMode prefix="$" min="0" max="9999999999.99" precision={2} style={{ width: '100%' }} /></Form.Item>
          <Form.Item name="metodoPago" label="Estado y método de pago" rules={[{ required: true, message: 'Elegí cómo se paga' }]}><Select disabled={saving || total == null || total === ''} options={[{ value: 'pendiente', label: 'Pendiente de pago' }, ...paymentMethods]} /></Form.Item>
        </div>
        <div className="customer-charge-preview"><small>Este registro es solo para el historial: no genera una venta ni descuenta stock. Las estadísticas y los pendientes de cobro se calculan únicamente con lo que registres en Ventas.</small></div>
        </section>
        </>}
      </Form>
    </Modal>
    <Modal className="customer-edit-modal" title={<span><EditOutlined /> Editar cliente y vehículo</span>} open={Boolean(editingCustomer)} onCancel={() => { if (!customerSaving) setEditingCustomer(null); }} onOk={() => customerForm.submit()} okText="Guardar cambios" cancelText="Cancelar" confirmLoading={customerSaving} cancelButtonProps={{ disabled: customerSaving }} width={560}>
      <p className="customer-form-hint">Corregí los datos del cliente y de este vehículo. Todos sus servicios conservarán el mismo historial.</p>
      {customerError && <Alert type="error" showIcon title={customerError} />}
      <Form name="customer-edit" form={customerForm} layout="vertical" requiredMark={false} disabled={customerSaving} onFinish={saveCustomer}>
        <Form.Item name="nombre" label="Nombre y apellido (opcional)" normalize={normalizeCustomerName} rules={[{ max: 120, message: 'Usá hasta 120 caracteres' }, { pattern: customerNamePattern, message: 'El nombre no puede contener números' }]}><Input maxLength={120} autoComplete="name" placeholder="Ej. Juan Pérez" /></Form.Item>
        <Form.Item name="telefono" label="Teléfono (opcional)" normalize={normalizeCustomerPhone} rules={[{ max: 40, message: 'Usá hasta 40 caracteres' }, { pattern: customerPhonePattern, message: 'El teléfono no puede contener letras' }]}><Input maxLength={40} type="tel" inputMode="tel" autoComplete="tel" /></Form.Item>
        <Form.Item name="tipoVehiculo" label="Tipo de vehículo" rules={[{ required: true, message: 'Elegí Auto o Camioneta' }]}><Select placeholder="Elegí Auto o Camioneta" options={[{ value: 'auto', label: 'Auto' }, { value: 'camioneta', label: 'Camioneta' }]} /></Form.Item>
        <Form.Item name="patente" label="Patente" normalize={normalizePlate} rules={[{ required: true, pattern: /^[A-Z0-9]{5,10}$/, message: 'Ingresá una patente válida: ABC123 o AB123CD' }]}><Input maxLength={10} autoCapitalize="characters" /></Form.Item>
        <div className="customer-form-grid"><Form.Item name="marca" label="Marca del vehículo (opcional)" rules={[{ max: 80 }]}><Input maxLength={80} placeholder="Ej. Ford" /></Form.Item><Form.Item name="modelo" label="Modelo del vehículo (opcional)" rules={[{ max: 80 }]}><Input maxLength={80} placeholder="Ej. Fiesta" /></Form.Item></div>
        <p className="customer-form-hint">Si cambiás la patente, volvé a imprimir el QR: el enlace anterior con la patente vieja dejará de funcionar.</p>
      </Form>
    </Modal>
    <Modal className="customer-payment-modal" title="Cobrar servicio" open={paymentVisit !== null} onCancel={() => { if (!paymentSaving) setPaymentVisit(null); }} onOk={() => paymentForm.submit()} okText="Registrar pago" cancelText="Volver al historial" confirmLoading={paymentSaving} cancelButtonProps={{ disabled: paymentSaving }} width={480}>
      {paymentVisit && <div className="payment-attention"><strong>{paymentVisit.servicio}</strong><span>{history?.patente} · {visitDate(paymentVisit.fecha)}</span><p>{paymentVisit.monto !== null ? formatPrice(paymentVisit.monto) : 'Este servicio todavía no tiene un monto registrado.'}</p></div>}
      {paymentError && <Alert type="error" showIcon title={paymentError} style={{ marginBottom: 16 }} />}
      <Form name="visit-payment" form={paymentForm} layout="vertical" requiredMark={false} onFinish={registerPayment} disabled={paymentSaving}>
        <Form.Item name="monto" label="Monto a cobrar (ARS)" rules={[{ required: true, message: 'Ingresá el monto a cobrar' }]}><InputNumber<string> disabled={paymentSaving || paymentVisit?.monto != null} stringMode prefix="$" min="0" max="9999999999.99" precision={2} style={{ width: '100%' }} /></Form.Item>
        <Form.Item name="metodoPago" label="¿Con qué método paga?" rules={[{ required: true, message: 'Seleccioná el método de pago' }]}><Select placeholder="Seleccioná un método" options={paymentMethods} /></Form.Item>
      </Form>
    </Modal>
    {history && <CustomerHistoryQR key={history.id} slug={slug} vehicleId={history.id} plate={history.patente} businessName={nombre} open={shareOpen} onClose={() => setShareOpen(false)} />}
  </div>;
}
