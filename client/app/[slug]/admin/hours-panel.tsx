'use client';

import { Button } from 'antd';
import { EyeOutlined, LogoutOutlined, MenuOutlined } from '@ant-design/icons';
import Image from 'next/image';
import Link from '../../components/static-link';
import HoursSettings from './hours-settings';
import { useTenantPanel } from './tenant-panel-context';
import './products.css';

export default function HoursPanel() {
  const { tenant, onOpenMenu, onLogout, onImageUpdated } = useTenantPanel();
  return <div className="tenant-products-page business-page business-page-editor">
    <header className="business-topbar"><div className="business-topbar-inner">
      <div className="business-platform-brand"><Button className="business-mobile-menu-button" type="text" icon={<MenuOutlined />} aria-label="Abrir menú administrativo" onClick={onOpenMenu} /><Image src="/tu-lubricentro-logo.png" alt="" width={36} height={36} /><strong>Tu Lubricentro</strong></div>
      <div className="business-editor-top-actions"><Link href={`/${tenant.slug}`} target="_blank" className="business-admin-link"><EyeOutlined /><span>Ver perfil público</span></Link><Button icon={<LogoutOutlined />} onClick={onLogout}>Salir</Button></div>
    </div></header>
    <main className="tenant-products-content">
      <div className="tenant-products-title"><div><span>HORARIOS DE {tenant.nombre.toUpperCase()}</span><h1>Horario de atención</h1><p>Configurá los días, las horas de apertura y cierre y los cierres excepcionales.</p></div></div>
      <section className="business-card"><HoursSettings tenant={tenant} onUpdate={onImageUpdated} /></section>
    </main>
  </div>;
}
