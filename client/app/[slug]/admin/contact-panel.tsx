'use client';

import { Button } from 'antd';
import { EyeOutlined, LogoutOutlined, MenuOutlined } from '@ant-design/icons';
import Image from 'next/image';
import Link from '../../components/static-link';
import ContactSettings from './contact-settings';
import LocationSettings from './location-settings';
import { useTenantPanel } from './tenant-panel-context';
import './products.css';

export default function ContactPanel() {
  const { tenant, onOpenMenu, onLogout, onImageUpdated } = useTenantPanel();
  return <div className="tenant-products-page business-page business-page-editor">
    <header className="business-topbar"><div className="business-topbar-inner">
      <div className="business-platform-brand"><Button className="business-mobile-menu-button" type="text" icon={<MenuOutlined />} aria-label="Abrir menú administrativo" onClick={onOpenMenu} /><Image src="/tu-lubricentro-logo.png" alt="" width={36} height={36} /><strong>Tu Lubricentro</strong></div>
      <div className="business-editor-top-actions"><Link href={`/${tenant.slug}`} target="_blank" className="business-admin-link"><EyeOutlined /><span>Ver perfil público</span></Link><Button icon={<LogoutOutlined />} onClick={onLogout}>Salir</Button></div>
    </div></header>
    <main className="tenant-products-content">
      <div className="tenant-products-title"><div><span>INFORMACIÓN DE {tenant.nombre.toUpperCase()}</span><h1>Contactanos y encontranos</h1><p>Configurá tu teléfono de contacto y la ubicación del comercio en Google Maps.</p></div></div>
      <div className="tenant-contact-grid">
        <ContactSettings slug={tenant.slug} telefono={tenant.telefono} onUpdate={onImageUpdated} />
        <LocationSettings slug={tenant.slug} mapsUrl={tenant.mapsUrl} onUpdate={onImageUpdated} />
      </div>
    </main>
  </div>;
}
