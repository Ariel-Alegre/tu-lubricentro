'use client';
import { apiFetch as fetch } from '../../lib/static-api';
import { Alert, Button, Card, DatePicker, Empty, Skeleton, Table, Tag } from 'antd';
import { BarChartOutlined, CalendarOutlined, DollarOutlined, EyeOutlined, LogoutOutlined, MenuOutlined, ShoppingCartOutlined, ShoppingOutlined, ToolOutlined } from '@ant-design/icons';
import dateLocale from 'antd/es/date-picker/locale/es_ES';
import dayjs, { type Dayjs } from 'dayjs';
import 'dayjs/locale/es';
import { startTransition, useEffect, useState } from 'react';
import Image from 'next/image';
import Link from '../../components/static-link';
import { useRouter } from '../../lib/static-navigation';
import { useTenantPanel } from './tenant-panel-context';
import { formatPrice } from '../../lib/products';
import { paymentLabel, type PaymentMethod } from '../../lib/customers';
import { argentinaToday, type Statistics } from '../../lib/statistics';
import './products.css';
import './statistics.css';

dayjs.locale('es');
type Period = { from: string; to: string };
const colors: Record<PaymentMethod, string> = { efectivo: '#155fa0', transferencia: '#0d9488', debito: '#7c3aed', credito: '#d97706', mercado_pago: '#0284c7', otro: '#64748b' };
const compact = (value: number) => new Intl.NumberFormat('es-AR', { notation: 'compact', maximumFractionDigits: 1 }).format(value);
const label = (value: string, grouping: string) => dayjs(value).format(grouping === 'month' ? 'MMM YY' : 'DD/MM');

function IncomeChart({ data }: { data: Statistics }) {
  const max = Math.max(...data.series.map((point) => Number(point.sales) + Number(point.services)), 1);
  const cell = 800 / data.series.length;
  const stride = Math.max(1, Math.ceil(data.series.length / 7));
  return <>
    <div className="stats-chart-legend"><span><i style={{ background: '#155fa0' }} />Ventas</span><span><i style={{ background: '#0d9488' }} />Mano de obra</span></div>
    {Number(data.summary.income) === 0 ? <Empty description="No hay ingresos registrados en este período" image={Empty.PRESENTED_IMAGE_SIMPLE} /> : <svg className="stats-income-chart" viewBox="0 0 900 290" role="img" aria-label={`Ingresos por ${data.grouping === 'day' ? 'día' : 'mes'} en pesos argentinos`}>
      {[0, 1, 2, 3, 4].map((tick) => <g key={tick}><line x1={70} x2={870} y1={230 - tick * 50} y2={230 - tick * 50} stroke="#e5eaf0" /><text x={60} y={235 - tick * 50} textAnchor="end">${compact(max * tick / 4)}</text></g>)}
      {data.series.map((point, index) => {
        const x = 70 + index * cell + cell * .15; const width = Math.max(1, cell * .7);
        const sales = Number(point.sales) / max * 200; const services = Number(point.services) / max * 200;
        const description = `${label(point.date, data.grouping)} · Ventas: ${formatPrice(point.sales)} · Mano de obra: ${formatPrice(point.services)}`;
        return <g key={point.date} tabIndex={0} aria-label={description}><title>{description}</title><rect x={x} y={230 - sales} width={width} height={sales} fill="#155fa0" rx={2} /><rect x={x} y={230 - sales - services} width={width} height={services} fill="#0d9488" rx={2} />{(index % stride === 0 || index === data.series.length - 1) && <text x={x + width / 2} y={255} textAnchor="middle">{label(point.date, data.grouping)}</text>}</g>;
      })}
    </svg>}
    <details className="stats-data-details"><summary>Ver datos del gráfico</summary><Table rowKey="date" size="small" pagination={{ pageSize: 10, hideOnSinglePage: true }} dataSource={data.series} scroll={{ x: 500 }} columns={[
      { title: data.grouping === 'day' ? 'Día' : 'Mes', dataIndex: 'date', render: (value: string) => label(value, data.grouping) },
      { title: 'Ventas', dataIndex: 'sales', render: (value: string) => formatPrice(value) },
      { title: 'Mano de obra', dataIndex: 'services', render: (value: string) => formatPrice(value) },
    ]} /></details>
  </>;
}

function PaymentChart({ data }: { data: Statistics }) {
  const total = data.payments.reduce((sum, payment) => sum + Number(payment.amount), 0); let cursor = 0;
  const segments = data.payments.map((payment) => { const start = cursor; cursor += total ? Number(payment.amount) / total * 100 : 0; return `${colors[payment.method]} ${start}% ${cursor}%`; });
  return <div className="stats-payments"><div className="stats-donut" role="img" aria-label="Distribución de ingresos por método de pago" style={{ background: total ? `conic-gradient(${segments.join(',')})` : '#e5eaf0' }}><div><strong>{data.payments.reduce((sum, payment) => sum + payment.operations, 0)}</strong><span>cobros</span></div></div>
    {data.payments.length ? <ul>{data.payments.map((payment) => <li key={payment.method}><i style={{ background: colors[payment.method] }} /><span>{paymentLabel(payment.method)}<small>{payment.operations} operaciones</small></span><strong>{formatPrice(payment.amount)}</strong></li>)}</ul> : <Empty description="Sin cobros registrados" image={Empty.PRESENTED_IMAGE_SIMPLE} />}
  </div>;
}

function ProfitabilitySummary({ data }: { data: Statistics }) {
  const profit = data.profitability;
  const partial = Boolean(profit && profit.missingCostUnits > 0);
  const metrics = [
    { key: 'costed-sales', label: 'Ventas con costo registrado', value: profit ? formatPrice(profit.costedRevenue) : 'No disponible', note: profit ? `${profit.costedUnits.toLocaleString('es-AR')} unidades con costo registrado` : 'Pendiente de actualización' },
    { key: 'merchandise-cost', label: 'Costo de mercadería vendida', value: !profit ? 'No disponible' : profit.merchandiseCost === null ? 'Costo no registrado' : formatPrice(profit.merchandiseCost), note: 'Costo unitario guardado × unidades vendidas' },
    { key: 'gross-profit', label: 'Ganancia bruta de productos', value: !profit ? 'No disponible' : profit.grossProfit === null ? 'Costo no registrado' : formatPrice(profit.grossProfit), note: 'Ventas con costo registrado menos su costo', negative: profit?.grossProfit != null && Number(profit.grossProfit) < 0 },
    { key: 'gross-margin', label: 'Margen bruto', value: !profit ? 'No disponible' : profit.grossMargin === null ? '—' : `${Number(profit.grossMargin).toLocaleString('es-AR', { maximumFractionDigits: 2 })}%`, note: 'Ganancia bruta sobre las ventas con costo registrado' },
  ];
  return <section className="stats-profitability" aria-labelledby="profitability-title">
    <div className="stats-profitability-heading"><div><h2 id="profitability-title">Rentabilidad de productos</h2><p>Resultados de las ventas pagadas dentro del período seleccionado.</p></div>{partial && <Tag color="orange">Cálculo parcial</Tag>}</div>
    {!profit && <Alert type="info" showIcon title="Actualización de rentabilidad pendiente" description="Para consultar costos, ganancias y márgenes, tu proveedor debe completar la actualización del sistema. No necesitás registrar otra venta: los importes se mostrarán cuando esté disponible el detalle de costos." />}
    {profit && partial && <Alert type="warning" showIcon title="Hay productos vendidos con costo no registrado" description={`${profit.missingCostUnits.toLocaleString('es-AR')} unidades vendidas por ${formatPrice(profit.missingCostRevenue)} no tienen costo guardado. No se incluyen en la ganancia ni en el margen. Las ventas anteriores sin este dato no se recalculan con el costo actual del catálogo.`} />}
    <div className="stats-kpis stats-profit-kpis">{metrics.map((metric) => <Card key={metric.key} className={`stats-kpi${metric.negative ? ' stats-kpi-loss' : ''}`}><div className="stats-kpi-label"><span>{metric.label}</span></div><strong data-stat={metric.key}>{metric.value}</strong><p>{metric.note}{partial ? ' · Cálculo parcial' : ''}</p></Card>)}</div>
    <p className="stats-note">La mano de obra se muestra por separado en los ingresos. La ganancia bruta no descuenta alquiler, sueldos, impuestos ni otros gastos del negocio; no es la ganancia neta.</p>
  </section>;
}

export default function StatisticsPanel() {
  const { tenant, catalogVersion, onOpenMenu, onLogout } = useTenantPanel();
  const router = useRouter();
  const [range, setRange] = useState<[Dayjs, Dayjs] | null>(null);
  const [period, setPeriod] = useState<Period | null>(null);
  const [result, setResult] = useState<{ key: string; data: Statistics } | null>(null);
  const [failure, setFailure] = useState<{ key: string; message: string } | null>(null);
  const [reload, setReload] = useState(0);
  const key = period ? `${period.from}/${period.to}` : '';
  useEffect(() => {
    const today = dayjs(argentinaToday());
    startTransition(() => { setRange([today.startOf('month'), today]); setPeriod({ from: today.startOf('month').format('YYYY-MM-DD'), to: today.format('YYYY-MM-DD') }); });
  }, []);
  useEffect(() => {
    if (!period) return;
    const controller = new AbortController();
    const params = new URLSearchParams(period);
    fetch(`/api/tenant/${tenant.slug}/statistics?${params}`, { cache: 'no-store', signal: controller.signal })
      .then(async (response) => {
        const data = await response.json();
        if (response.status === 401 || response.status === 403) { router.replace('/login/admin?reason=revoked'); router.refresh(); return; }
        if (!response.ok) throw Error(data.message || 'No se pudieron consultar las estadísticas');
        if (!controller.signal.aborted) { setResult({ key, data }); setFailure(null); }
      }).catch((error) => { if (!controller.signal.aborted) setFailure({ key, message: error.message || 'No se pudieron consultar las estadísticas' }); });
    return () => controller.abort();
  }, [period, key, tenant.slug, catalogVersion, reload, router]);
  const data = result?.key === key ? result.data : null;
  const error = failure?.key === key ? failure.message : '';
  const loading = !data && !error;
  function preset(mode: 'today' | 'week' | 'month') {
    const end = dayjs(argentinaToday()); const start = mode === 'month' ? end.startOf('month') : mode === 'week' ? end.subtract(6, 'day') : end;
    setRange([start, end]); setPeriod({ from: start.format('YYYY-MM-DD'), to: end.format('YYYY-MM-DD') });
  }
  const summary = data?.summary;
  const cards = summary ? [
    { key: 'income', label: 'Ingresos registrados', value: formatPrice(summary.income), note: 'Ventas de productos + mano de obra cobrada', icon: <DollarOutlined />, featured: true },
    { key: 'sales', label: 'Ventas', value: formatPrice(summary.sales), note: `${summary.salesCount} ventas pagadas`, icon: <ShoppingCartOutlined /> },
    { key: 'labor', label: 'Mano de obra', value: formatPrice(summary.laborIncome), note: 'Mano de obra', icon: <ToolOutlined /> },
    { key: 'units', label: 'Productos vendidos', value: summary.units.toLocaleString('es-AR'), note: 'Unidades de ventas pagadas dentro del período elegido', icon: <ShoppingOutlined /> },
    { key: 'average', label: 'Promedio por venta', value: formatPrice(summary.averageSale), note: 'Solo ventas de productos en mostrador', icon: <BarChartOutlined /> },
    { key: 'pending', label: 'Pendiente de cobro', value: formatPrice(summary.pending), note: `${summary.pendingCount} operaciones pendientes${summary.unpricedCount ? ` · ${summary.unpricedCount} sin mano de obra definida` : ''} · Mano de obra: ${formatPrice(summary.pendingLabor)} · Productos: ${formatPrice(summary.pendingProducts)}`, icon: <CalendarOutlined /> },
  ] : [];
  return <div className="tenant-products-page business-page business-page-editor">
    <header className="business-topbar"><div className="business-topbar-inner"><div className="business-platform-brand"><Button className="business-mobile-menu-button" type="text" icon={<MenuOutlined />} aria-label="Abrir menú administrativo" onClick={onOpenMenu} /><Image src="/tu-lubricentro-logo.png" alt="" width={36} height={36} /><strong>Tu Lubricentro</strong></div><div className="business-editor-top-actions"><Link href={`/${tenant.slug}`} target="_blank" className="business-admin-link"><EyeOutlined /><span>Ver perfil público</span></Link><Button icon={<LogoutOutlined />} onClick={onLogout}>Salir</Button></div></div></header>
    <main className="tenant-products-content stats-content">
      <div className="tenant-products-title"><div><span>RESULTADOS DE {tenant.nombre.toUpperCase()}</span><h1>Estadísticas</h1><p>Consultá cuánto ingresó y cómo se mueve tu lubricentro.</p></div><Tag color="blue">Pesos argentinos · ARS</Tag></div>
      <Card className="stats-filter"><div><strong><CalendarOutlined /> Período a consultar</strong><p>Seleccioná las fechas Desde y Hasta, inclusive.</p></div><div className="stats-filter-controls"><DatePicker.RangePicker value={range} onChange={(dates) => { if (dates?.[0] && dates[1]) setRange([dates[0], dates[1]]); }} format="DD/MM/YYYY" locale={dateLocale} classNames={{ popup: { root: 'stats-date-dropdown' } }} allowClear={false} placeholder={['Desde', 'Hasta']} /><Button type="primary" loading={loading && Boolean(period)} disabled={!range} onClick={() => { if (range) setPeriod({ from: range[0].format('YYYY-MM-DD'), to: range[1].format('YYYY-MM-DD') }); }}>Aplicar filtro</Button></div><div className="stats-presets"><Button size="small" onClick={() => preset('today')}>Hoy</Button><Button size="small" onClick={() => preset('week')}>Últimos 7 días</Button><Button size="small" onClick={() => preset('month')}>Este mes</Button></div></Card>
      {error && <Alert showIcon type="error" title={error} action={<Button onClick={() => setReload((value) => value + 1)}>Reintentar</Button>} />}
      <p className="stats-period-label">{period ? `Resultados del ${dayjs(period.from).format('DD/MM/YYYY')} al ${dayjs(period.to).format('DD/MM/YYYY')}` : 'Preparando el período…'} · Fechas según horario de Argentina.</p>
      {loading ? <div className="stats-kpis">{[1, 2, 3, 4, 5, 6].map((i) => <Card key={i}><Skeleton active paragraph={{ rows: 2 }} /></Card>)}</div> : data && <>
        <div className="stats-kpis">{cards.map((card) => <Card key={card.key} className={card.featured ? 'stats-kpi stats-kpi-main' : 'stats-kpi'}><div className="stats-kpi-label">{card.icon}<span>{card.label}</span></div><strong data-stat={card.key}>{card.value}</strong><p>{card.note}</p></Card>)}</div>
        <ProfitabilitySummary data={data} />
        <div className="stats-charts"><Card title="Evolución de ingresos" extra={<Tag>{data.grouping === 'day' ? 'Por día' : 'Por mes'}</Tag>}><IncomeChart data={data} /></Card><Card title="Medios de pago"><PaymentChart data={data} /></Card></div>
        <Card className="stats-products" title="Productos más vendidos" extra={<Tag>Top 10</Tag>}><Table rowKey="id" size="small" dataSource={data.topProducts} pagination={false} scroll={{ x: 500 }} locale={{ emptyText: 'No hay ventas de productos en este período' }} columns={[
          { title: 'Producto', dataIndex: 'nombre' }, { title: 'Unidades', dataIndex: 'units', render: (value: number) => value.toLocaleString('es-AR') }, { title: 'Importe vendido', dataIndex: 'amount', render: (value: string) => formatPrice(value) },
        ]} /></Card>
        <p className="stats-note">Los cobros nuevos se calculan desde Ventas, separando productos y mano de obra. También se conserva la mano de obra de los servicios históricos de Clientes anteriores al cambio de modalidad; su monto total y los productos informativos no se suman. Los nuevos registros de Clientes no generan ingresos ni pendientes ni descuentan stock. Los ingresos incluyen solo cobros pagados, sin descontar costos. Los pendientes se muestran aparte y las ventas canceladas no se suman.</p>
      </>}
    </main>
  </div>;
}
