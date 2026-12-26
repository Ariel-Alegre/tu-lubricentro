"use client";
import { apiFetch as fetch } from './lib/static-api';
import { ContentSkeleton } from './components/loading-view';

import {
  AppstoreOutlined,
  BankOutlined,
  BellOutlined,
  CheckCircleFilled,
  DesktopOutlined,
  EditOutlined,
  LogoutOutlined,
  MenuOutlined,
  GlobalOutlined,
  PlusOutlined,
  SearchOutlined,
  SettingOutlined,
  ShopOutlined,
  TeamOutlined,
} from "@ant-design/icons";


import {
  Avatar,
  Alert,
  Button,
  Card,
  Col,
  ConfigProvider,
  Drawer,
  Empty,
  Form,
  Input,
  Layout,
  Menu,
  message,
  Row,
  Space,
  Statistic,
  Switch,
  Table,
  Tabs,
  theme,
} from "antd";
import type { TableProps } from "antd";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "./lib/static-navigation";
import Link from './components/static-link';
import Image from 'next/image';
import { useRootRealtime } from './lib/use-root-realtime';
import "./dashboard.css";

const styles = {
  adminAvatar: "adminAvatar",
  adminInfo: "adminInfo",
  brand: "brand",
  brandCaption: "brandCaption",
  brandMark: "brandMark",
  brandName: "brandName",
  content: "dashboardContent",
  createButton: "createButton",
  desktopTable: "desktopTable",
  drawerFooter: "drawerFooter",
  drawerIcon: "drawerIcon",
  drawerTitle: "drawerTitle",
  eyebrow: "eyebrow",
  formSection: "formSection",
  header: "dashboardHeader",
  headerIconButton: "headerIconButton",
  headerTitle: "headerTitle",
  listCard: "listCard",
  listHeader: "listHeader",
  logoutButton: "logoutButton",
  mainLayout: "mainLayout",
  menu: "dashboardMenu",
  menuLabel: "menuLabel",
  mobileCard: "mobileCard",
  mobileCardHeader: "mobileCardHeader",
  mobileDetails: "mobileDetails",
  mobileList: "mobileList",
  mobileMenuButton: "mobileMenuButton",
  mobileNavigation: "mobileNavigation",
  search: "dashboardSearch",
  shell: "dashboard-shell",
  sidebarFooter: "sidebarFooter",
  sider: "dashboardSider",
  statCard: "statCard",
  statIconBlue: "statIconBlue",
  statIconGreen: "statIconGreen",
  statIconOrange: "statIconOrange",
  stats: "dashboardStats",
  tableAvatar: "tableAvatar",
  tableMeta: "tableMeta",
  tableTitle: "tableTitle",
  tableWrap: "tableWrap",
  titleRow: "titleRow",
} as const;

const { Header, Content, Sider } = Layout;

type LubricentroForm = {
  nombre: string;
  slug: string;
  email: string;
  telefono: string;
  responsable: string;
  password: string;
  confirmPassword: string;
};

type Lubricentro = Omit<LubricentroForm, 'password' | 'confirmPassword'> & {
  ciudad: string;
  mapsUrl?: string;
  id: string;
  estado: "Activo" | "Inactivo";
  fechaAlta: string;
  desktopEnabled?: boolean;
  desktopHistoryEnabled?: boolean;
};

const menuItems = [
  { key: "resumen", icon: <AppstoreOutlined />, label: "Resumen" },
  { key: "lubricentros", icon: <ShopOutlined />, label: "Lubricentros" },
  { key: "usuarios", icon: <TeamOutlined />, label: "Usuarios" },
  { key: "configuracion", icon: <SettingOutlined />, label: "Configuración" },
];

export default function Dashboard() {
  const router = useRouter();
  const { version, error: connectionError } = useRootRealtime();
  const [form] = Form.useForm<LubricentroForm>();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editing, setEditing] = useState<Lubricentro | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState("");
  const [edition, setEdition] = useState<'web' | 'desktop'>('web');
  const [lubricentros, setLubricentros] = useState<Lubricentro[]>([]);
  const [loadError, setLoadError] = useState('');
  const [loading, setLoading] = useState(true);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/admin/lubricentros', { cache: 'no-store', signal: controller.signal })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.message || 'No se pudo cargar el listado');
        if (!controller.signal.aborted) { setLubricentros(data); setLoadError(''); }
      })
      .catch((error: Error) => { if (!controller.signal.aborted) setLoadError(error.message); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [version]);

  const desktopCount = lubricentros.filter((item) => item.desktopEnabled).length;
  const webCount = lubricentros.length - desktopCount;
  const editionCount = edition === 'desktop' ? desktopCount : webCount;
  const filteredLubricentros = useMemo(() => {
    const term = search.trim().toLocaleLowerCase("es");
    return lubricentros.filter((item) =>
      Boolean(item.desktopEnabled) === (edition === 'desktop') &&
      [item.nombre, item.ciudad, item.slug]
        .join(" ")
        .toLocaleLowerCase("es")
        .includes(term),
    );
  }, [lubricentros, search, edition]);

  async function changeStatus(id: string, active: boolean) {
    const estado: Lubricentro['estado'] = active ? 'Activo' : 'Inactivo';
    try {
      setUpdatingId(id);
      const response = await fetch(`/api/admin/lubricentros/${id}/estado`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ estado }),
      });
      const updated: Lubricentro & { message?: string } = await response.json();
      if (!response.ok) throw new Error(updated.message || 'No se pudo guardar el estado');
      setLubricentros((items) => items.map((item) => item.id === id ? updated : item));
      message.success(`Estado actualizado: ${estado.toLowerCase()}`);
    } catch (error) {
      message.error(error instanceof Error ? error.message : 'No se pudo guardar el cambio de estado');
    } finally { setUpdatingId(null); }
  }

  async function changeDesktop(record: Lubricentro, enabled: boolean, history: boolean) {
    setUpdatingId(record.id);
    try {
      const response = await fetch(`/api/admin/lubricentros/${record.id}/desktop`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ desktopEnabled: enabled, desktopHistoryEnabled: enabled && history }),
      });
      const updated = await response.json();
      if (!response.ok) throw new Error(updated.message || 'No se pudo actualizar el acceso de escritorio');
      setLubricentros((items) => items.map((item) => item.id === record.id ? updated : item));
      message.success(enabled !== Boolean(record.desktopEnabled)
        ? `Lubricentro movido a Sistema ${enabled ? 'de escritorio' : 'web'}`
        : 'Historial online y QR actualizado');
    } catch (cause) { message.error(cause instanceof Error ? cause.message : 'No se pudo guardar'); }
    finally { setUpdatingId(null); }
  }
  function desktopControls(record: Lubricentro) {
    return <Space orientation="vertical" size={8}>
      <Space><Switch size="small" checked={Boolean(record.desktopEnabled)} disabled={updatingId !== null} onChange={(enabled) => changeDesktop(record, enabled, false)} aria-label={`Escritorio de ${record.nombre}`} /><span>App de escritorio</span></Space>
      {record.desktopEnabled && <Space><Switch size="small" checked={Boolean(record.desktopHistoryEnabled)} disabled={updatingId !== null} onChange={(enabled) => changeDesktop(record, true, enabled)} aria-label={`Historial online y QR de ${record.nombre}`} /><span>Historial online y QR</span></Space>}
    </Space>;
  }

  function openCreate() {
    setEdition('web');
    setEditing(null);
    form.resetFields();
    setDrawerOpen(true);
  }

  function openEdit(record: Lubricentro) {
    setEditing(record);
    form.resetFields();
    form.setFieldsValue({ ...record, password: '', confirmPassword: '' });
    setDrawerOpen(true);
  }

  const columns: TableProps<Lubricentro>["columns"] = [
    {
      title: "Lubricentro",
      dataIndex: "nombre",
      key: "nombre",
      render: (nombre: string, record) => (
        <Space size={12}>
          <Avatar className={styles.tableAvatar} icon={<ShopOutlined />} />
          <div>
            <strong className={styles.tableTitle}>{nombre}</strong>
            {record.desktopEnabled ? <span className={styles.tableMeta}>{record.email}</span> : <Link href={`/${record.slug}`}>/{record.slug}</Link>}
          </div>
        </Space>
      ),
    },
    {
      title: "Ubicación",
      key: "ubicacion",
      responsive: ["lg"],
      render: (_, record) => record.mapsUrl ? <a href={record.mapsUrl} target="_blank" rel="noopener noreferrer">Ver en Google Maps</a> : 'Pendiente de configurar',
    },
    {
      title: "Estado",
      dataIndex: "estado",
      key: "estado",
      render: (_, record) => (
        <Switch
          checked={record.estado === 'Activo'}
          loading={updatingId === record.id}
          disabled={updatingId !== null}
          checkedChildren="Activo"
          unCheckedChildren="Inactivo"
          aria-label={`Estado de ${record.nombre}`}
          onChange={(active) => changeStatus(record.id, active)}
        />
      ),
    },
    {
      title: 'Acceso al sistema', key: 'desktop', width: 220,
      render: (_, record) => desktopControls(record),
    },
    {
      title: 'Acciones', key: 'acciones', width: 110,
      render: (_, record) => <Button icon={<EditOutlined />} onClick={() => openEdit(record)} aria-label={`Editar ${record.nombre}`}>Editar</Button>,
    },
  ];

  const saveLubricentro = async (values: LubricentroForm) => {
    setSaving(true);
    try {
      const response = await fetch(editing ? `/api/admin/lubricentros/${editing.id}` : '/api/admin/lubricentros', {
        method: editing ? 'PUT' : 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(values),
      });
      const created = await response.json();
      if (!response.ok) throw new Error(created.message || 'No se pudo guardar el lubricentro');
      setLubricentros((items) => items.some((item) => item.id === created.id) ? items.map((item) => item.id === created.id ? created : item) : [created, ...items]);
      setDrawerOpen(false);
      form.resetFields();
      setEditing(null);
      message.success(editing ? 'Lubricentro actualizado' : 'Lubricentro registrado con su contraseña');
    } catch (error) {
      message.error(error instanceof Error ? error.message : 'No se pudo registrar el lubricentro');
    } finally { setSaving(false); }
  };

  const closeDrawer = () => {
    if (saving) return;
    setDrawerOpen(false);
    setEditing(null);
    form.resetFields();
  };

  const navigation = (
    <>
      <div className={styles.brand}>
        <div className={styles.brandMark}>
          <Image src="/tu-lubricentro-logo.png" alt="Tu Lubricentro" width={38} height={38} />
        </div>
        <div>
          <span className={styles.brandName}>Tu Lubricentro</span>
          <span className={styles.brandCaption}>Panel raíz</span>
        </div>
      </div>
      <span className={styles.menuLabel}>GESTIÓN</span>
      <Menu
        className={styles.menu}
        theme="light"
        mode="inline"
        selectedKeys={["lubricentros"]}
        items={menuItems}
        onClick={() => setMobileMenuOpen(false)}
      />
      <div className={styles.sidebarFooter}>
        <Avatar size={38} className={styles.adminAvatar}>RA</Avatar>
        <div className={styles.adminInfo}>
          <strong>Administrador</strong>
          <span>Cuenta raíz</span>
        </div>
        <Button className={styles.logoutButton} type="text" aria-label="Cerrar sesión" icon={<LogoutOutlined />} onClick={async () => {
          const response = await fetch('/api/admin/logout', { method: 'POST' });
          if (response.ok) { router.replace('/'); router.refresh(); }
          else message.error('No se pudo cerrar sesión');
        }} />
      </div>
    </>
  );

  const emptyList = <Empty
    image={Empty.PRESENTED_IMAGE_SIMPLE}
    description={loadError ? 'Listado no disponible' : search ? 'No encontramos resultados para tu búsqueda.' : `Todavía no hay lubricentros con acceso al sistema ${edition === 'desktop' ? 'de escritorio' : 'web'}.`}
  >
    {!search && !loadError && (edition === 'desktop'
      ? <Button onClick={() => setEdition('web')}>Ver lubricentros del sistema web</Button>
      : <Button type="primary" onClick={openCreate}>Registrar lubricentro</Button>)}
  </Empty>;

  return (
    <ConfigProvider
      theme={{
        algorithm: theme.defaultAlgorithm,
        token: {
          colorPrimary: "#155fa0",
          colorInfo: "#155fa0",
          colorSuccess: "#2e9b62",
          borderRadius: 10,
          fontSize: 16,
          colorBgLayout: "#f3f6f5",
        },
        components: {
          Button: { controlHeight: 42, fontWeight: 600 },
          Input: { controlHeight: 42 },
          Table: { headerBg: "#f7f9f8", headerColor: "#52605a" },
        },
      }}
    >
      <Layout className={`${styles.shell} dashboard-root`}>
        <Sider width={260} className={styles.sider} theme="light">
          {navigation}
        </Sider>

        <Drawer
          placement="left"
          size={280}
          open={mobileMenuOpen}
          onClose={() => setMobileMenuOpen(false)}
          styles={{ body: { padding: 0 } }}
          className={styles.mobileNavigation}
        >
          {navigation}
        </Drawer>

        <Layout className={styles.mainLayout}>
          <Header className={styles.header}>
            <Button
              className={styles.mobileMenuButton}
              type="text"
              icon={<MenuOutlined />}
              aria-label="Abrir menú"
              onClick={() => setMobileMenuOpen(true)}
            />
            <div className={styles.headerTitle}>
              <strong>Administración general</strong>
              <span>Gestioná todos tus lubricentros desde un solo lugar</span>
            </div>
            <Button className={styles.headerIconButton} type="text" shape="circle" aria-label="Notificaciones" icon={<BellOutlined />} />
          </Header>

          <Content className={styles.content}>
            {loadError && <Alert type="error" showIcon title={loadError} style={{ marginBottom: 20 }} />}
            {connectionError && <Alert type="warning" showIcon title={connectionError} style={{ marginBottom: 20 }} />}
            <section className={styles.titleRow}>
              <div>
                <span className={styles.eyebrow}>ORGANIZACIONES</span>
                <h1>Lubricentros</h1>
                <p>Registrá y administrá los comercios que usan la plataforma.</p>
              </div>
              <Button className={styles.createButton} type="primary" icon={<PlusOutlined />} onClick={openCreate}>
                Nuevo lubricentro
              </Button>
            </section>

            <Row gutter={[16, 16]} className={styles.stats}>
              <Col xs={24} sm={12} xl={6}>
                <Card className={styles.statCard} variant="borderless">
                  <Statistic
                    title="Lubricentros registrados"
                    value={lubricentros.length}
                    prefix={<ShopOutlined className={styles.statIconGreen} />}
                  />
                </Card>
              </Col>
              <Col xs={24} sm={12} xl={6}>
                <Card className={styles.statCard} variant="borderless">
                  <Statistic
                    title="Comercios activos"
                    value={lubricentros.filter((item) => item.estado === 'Activo').length}
                    prefix={<CheckCircleFilled className={styles.statIconBlue} />}
                  />
                </Card>
              </Col>
              <Col xs={24} sm={12} xl={6}>
                <Card className={styles.statCard} variant="borderless">
                  <Statistic
                    title="Sistema web"
                    value={webCount}
                    prefix={<GlobalOutlined className={styles.statIconBlue} />}
                  />
                </Card>
              </Col>
              <Col xs={24} sm={12} xl={6}>
                <Card className={styles.statCard} variant="borderless">
                  <Statistic
                    title="Sistema de escritorio"
                    value={desktopCount}
                    prefix={<DesktopOutlined className={styles.statIconBlue} />}
                  />
                </Card>
              </Col>
            </Row>

            <Card className={styles.listCard} variant="borderless" styles={{ body: { padding: 0 } }}>
              <Tabs
                className="root-edition-tabs"
                activeKey={edition}
                onChange={(key) => setEdition(key === 'desktop' ? 'desktop' : 'web')}
                items={[
                  { key: 'web', icon: <GlobalOutlined />, label: `Sistema web (${webCount})` },
                  { key: 'desktop', icon: <DesktopOutlined />, label: `Sistema de escritorio (${desktopCount})` },
                ]}
              />
              <div className={styles.listHeader}>
                <div>
                  <h2>{edition === 'desktop' ? 'Sistema de escritorio' : 'Sistema web'}</h2>
                  <p>{search ? `${filteredLubricentros.length} de ${editionCount} lubricentros` : `${editionCount} lubricentros registrados`}</p>
                </div>
                <Input
                  allowClear
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  prefix={<SearchOutlined />}
                  placeholder="Buscar lubricentro"
                  className={styles.search}
                />
              </div>
              <div className={`${styles.tableWrap} ${styles.desktopTable}`}>
                {loading && lubricentros.length === 0 ? <ContentSkeleton /> : <Table<Lubricentro>
                  key={edition}
                  loading={loading}
                  rowKey="id"
                  columns={columns}
                  dataSource={filteredLubricentros}
                  pagination={{ pageSize: 6, hideOnSinglePage: true }}
                  locale={{
                    emptyText: emptyList,
                  }}
                />}
              </div>

              <div className={styles.mobileList}>
                {loading && lubricentros.length === 0 ? <ContentSkeleton variant="cards" /> : filteredLubricentros.length ? (
                  filteredLubricentros.map((lubricentro) => (
                    <article className={styles.mobileCard} key={lubricentro.id}>
                      <div className={styles.mobileCardHeader}>
                        <Avatar className={styles.tableAvatar} icon={<ShopOutlined />} />
                        <div>
                          <strong>{lubricentro.nombre}</strong>
                          {lubricentro.desktopEnabled ? <span>{lubricentro.email}</span> : <Link href={`/${lubricentro.slug}`}>/{lubricentro.slug}</Link>}
                        </div>
                        <Switch
                          checked={lubricentro.estado === 'Activo'}
                          loading={updatingId === lubricentro.id}
                          disabled={updatingId !== null}
                          checkedChildren="Activo"
                          unCheckedChildren="Inactivo"
                          aria-label={`Estado de ${lubricentro.nombre}`}
                          onChange={(active) => changeStatus(lubricentro.id, active)}
                        />
                      </div>
                      <dl className={styles.mobileDetails}>
                        <div>
                          <dt>Ubicación</dt>
                          <dd>{lubricentro.mapsUrl ? <a href={lubricentro.mapsUrl} target="_blank" rel="noopener noreferrer">Ver en Google Maps</a> : 'Pendiente de configurar'}</dd>
                        </div>
                      </dl>
                      {desktopControls(lubricentro)}
                      <Button block icon={<EditOutlined />} onClick={() => openEdit(lubricentro)} style={{ marginTop: 16 }}>
                        Editar lubricentro
                      </Button>
                    </article>
                  ))
                ) : (
                  emptyList
                )}
              </div>
            </Card>
          </Content>
        </Layout>
      </Layout>

      <Drawer
        title={
          <div className={styles.drawerTitle}>
            <span className={styles.drawerIcon}><BankOutlined /></span>
            <div>
              <strong>{editing ? 'Editar lubricentro' : 'Registrar lubricentro'}</strong>
              <span>{editing ? 'Actualizá los datos del comercio' : 'Completá los datos del nuevo comercio'}</span>
            </div>
          </div>
        }
        size={560}
        open={drawerOpen}
        onClose={closeDrawer}
        footer={
          <div className={styles.drawerFooter}>
            <Button onClick={closeDrawer}>Cancelar</Button>
            <Button type="primary" loading={saving} onClick={() => form.submit()}>
              {editing ? 'Guardar cambios' : 'Registrar lubricentro'}
            </Button>
          </div>
        }
      >
        <Form<LubricentroForm>
          form={form}
          layout="vertical"
          requiredMark="optional"
          onFinish={saveLubricentro}
          autoComplete="off"
        >
          <div className={styles.formSection}>
            <h3>Información comercial</h3>
            <p>Datos principales con los que se identificará al lubricentro.</p>
          </div>
          <Form.Item
            label="Nombre comercial"
            name="nombre"
            rules={[{ required: true, message: "Ingresá el nombre comercial" }]}
          >
            <Input placeholder="Ej. Lubricentro Central" />
          </Form.Item>
          <Form.Item label="Dirección del lubricentro (slug)" name="slug" extra="Ejemplo: el-cano para acceder desde /el-cano" normalize={(value: string) => value.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, '-')} rules={[
            { required: true, message: 'Ingresá la dirección del lubricentro' },
            { min: 2, max: 63, message: 'Usá entre 2 y 63 caracteres' },
            { pattern: /^[a-z0-9]+(?:-[a-z0-9]+)*$/, message: 'Usá letras minúsculas, números y guiones entre palabras' },
            { validator: (_, value) => ['login', 'api', 'admin', 'panel', 'health', 'logout', 'favicon', 'robots', 'sitemap', 'historial', 'lubricentros', 'root', 'prueba-gratis', 'planes'].includes(value) ? Promise.reject(new Error('Esa dirección está reservada')) : Promise.resolve() },
          ]}>
            <Input addonBefore="/" placeholder="el-cano" maxLength={63} autoComplete="off" />
          </Form.Item>

          <div className={styles.formSection}>
            <h3>Contacto y ubicación</h3>
            <p>Información para comunicarse y localizar el comercio.</p>
          </div>
          <Row gutter={12}>
            <Col xs={24} sm={12}>
              <Form.Item
                label="Correo electrónico"
                name="email"
                rules={[
                  { required: true, message: "Ingresá un correo" },
                  { type: "email", message: "Ingresá un correo válido" },
                ]}
              >
                <Input placeholder="contacto@lubricentro.com" />
              </Form.Item>
            </Col>
            <Col xs={24} sm={12}>
              <Form.Item
                label="Teléfono"
                name="telefono"
                rules={[{ required: true, message: "Ingresá un teléfono" }]}
              >
                <Input placeholder="11 4567-8900" />
              </Form.Item>
            </Col>
          </Row>
          <p style={{ color: '#718096', marginBottom: 24 }}>El lubricentro configura su ubicación desde su panel pegando el enlace de Google Maps.</p>

          <div className={styles.formSection}>
            <h3>Responsable</h3>
            <p>Persona encargada de administrar este comercio.</p>
          </div>
          <Form.Item
            label="Nombre y apellido"
            name="responsable"
            rules={[{ required: true, message: "Ingresá el nombre del responsable" }]}
          >
            <Input placeholder="Nombre del responsable" />
          </Form.Item>
          <div className={styles.formSection}>
            <h3>Acceso del lubricentro</h3>
            <p>{editing ? 'Dejá la contraseña vacía para conservar la actual.' : 'Asigná una contraseña para el correo electrónico registrado.'}</p>
          </div>
          <Form.Item label="Contraseña" name="password" rules={[
            { required: !editing, message: 'Ingresá una contraseña' },
            { min: 6, max: 128, message: 'Usá entre 6 y 128 caracteres' },
          ]}>
            <Input.Password autoComplete="new-password" placeholder="Mínimo 6 caracteres" maxLength={128} />
          </Form.Item>
          <Form.Item label="Confirmar contraseña" name="confirmPassword" dependencies={['password']} rules={[
            ({ getFieldValue }) => ({ required: !editing || Boolean(getFieldValue('password')), message: 'Confirmá la contraseña' }),
            ({ getFieldValue }) => ({ validator(_, value) {
              return !value || value === getFieldValue('password') ? Promise.resolve() : Promise.reject(new Error('Las contraseñas no coinciden'));
            } }),
          ]}>
            <Input.Password autoComplete="new-password" placeholder="Repetí la contraseña" maxLength={128} />
          </Form.Item>
        </Form>
      </Drawer>
    </ConfigProvider>
  );
}
