'use client';
import Image from 'next/image';
import { apiUrl } from '../lib/static-api';
import Link from '../components/static-link';
import { useState } from 'react';
import { Button, ConfigProvider, Empty, Tabs } from 'antd';
import { ClockCircleOutlined, EnvironmentOutlined, InfoCircleOutlined, HistoryOutlined, LogoutOutlined, EyeOutlined, MenuOutlined, PhoneOutlined, ShopOutlined, WhatsAppOutlined, ToolOutlined, ShareAltOutlined, CheckOutlined } from '@ant-design/icons';
import ImageUpload from './admin/image-upload';
import ServiceSettings from './admin/service-settings';
import type { Tenant } from '../lib/tenant-session';
import type { PublicProduct } from '../lib/products';
import PublicProducts from './public-products';
import OpeningHours from '../components/opening-hours';
import type { BusinessHours } from '../lib/opening-hours';
import BusinessStatus from '../components/business-status';
import ProfileProducts from './admin/profile-products';
import StructuredData from '../components/structured-data';
import { canonicalUrl } from '../lib/seo';

export type Comercio = BusinessHours & { nombre: string; slug: string; telefono: string; direccion: string; ciudad: string; provincia: string; mapsUrl?: string; reviewsUrl?: string; showProductPrices?: boolean; showProductStock?: boolean; hasCover?: boolean; hasProfile?: boolean; services?: { id: string; nombre: string; descripcion: string; emoji?: string }[]; products?: PublicProduct[] };

type Editor = { imageVersion: number; catalogVersion: number; activeTab: string; onTabChange: (tab: string) => void; onOpenMenu: () => void; onImageUpdated: (tenant: Tenant) => void; onLogout: () => void; onCreateProduct: () => void };

export default function BusinessProfile({ comercio, editor, publicImageVersion = 0 }: { comercio: Comercio; editor?: Editor; publicImageVersion?: number }) {
  const [publicTab, setPublicTab] = useState('servicios');
  const activeTab = editor?.activeTab ?? publicTab;
  const tab = activeTab === 'productos' || activeTab === 'informacion' ? activeTab : 'servicios';
  const setTab = editor?.onTabChange ?? setPublicTab;
  const [copied, setCopied] = useState(false);
  const [shareError, setShareError] = useState('');
  const imageVersion = editor?.imageVersion ?? publicImageVersion;
  const [coverFailedVersion, setCoverFailedVersion] = useState(-1);
  const [profileFailedVersion, setProfileFailedVersion] = useState(-1);
  const customCover = comercio.hasCover && coverFailedVersion !== imageVersion;
  const customProfile = comercio.hasProfile && profileFailedVersion !== imageVersion;
  const media = (kind: string) => apiUrl(`/api/public/lubricentros/${comercio.slug}/images/${kind}?v=${imageVersion}`);
  const coverSrc = customCover ? media('cover') : '/lubricentro-cover.png';
  const profileSrc = customProfile ? media('profile') : '/tu-lubricentro-logo.png';
  const digits = comercio.telefono.replace(/\D/g, '');
  // Los números locales argentinos de diez dígitos usan el prefijo móvil +54 9.
  const whatsappNumber = !comercio.telefono.trim().startsWith('+') && digits.length === 10 ? `549${digits}` : digits;
  const contact = `https://wa.me/${whatsappNumber}?text=${encodeURIComponent(`Hola ${comercio.nombre}, quisiera hacer una consulta.`)}`;
  const maps = comercio.mapsUrl || '';

  async function share() {
    setShareError('');
    const data = { title: comercio.nombre, text: `Conocé ${comercio.nombre}`, url: window.TU_LUBRICENTRO_DESKTOP ? `https://www.tulubricentro.com/${encodeURIComponent(comercio.slug)}` : window.location.href };
    try {
      if (navigator.share) await navigator.share(data);
      else { await navigator.clipboard.writeText(data.url); setCopied(true); window.setTimeout(() => setCopied(false), 2500); }
    } catch (error) { if (!(error instanceof Error && error.name === 'AbortError')) setShareError('No se pudo compartir. Podés copiar la dirección desde tu navegador.'); }
  }

  const information = <>
    {maps && <div className="business-detail"><EnvironmentOutlined /><div><strong>Ubicación del lubricentro</strong><a href={maps} target="_blank" rel="noopener noreferrer">Ver cómo llegar</a></div></div>}
    <div className="business-detail"><PhoneOutlined /><div><a href={`tel:${comercio.telefono.replace(/[^\d+]/g, '')}`}>{comercio.telefono}</a><span>Comunicate con el comercio</span></div></div>
    {tab !== 'informacion' && <div className="business-detail"><ClockCircleOutlined /><div><strong>Horarios de atención</strong>{comercio.openingHours?.length || editor ? <Button type="link" size="small" style={{ padding: 0 }} onClick={() => setTab('informacion')}>Ver días y horarios</Button> : <span>Consultá los horarios directamente con el lubricentro.</span>}</div></div>}
  </>;

  return <ConfigProvider theme={{ token: { colorPrimary: '#155fa0', borderRadius: 10, fontSize: 16, fontFamily: 'var(--font-geist-sans), Arial, sans-serif' } }}>
    <main className={`business-page${editor ? ' business-page-editor' : ''}`}>
      {!editor && <StructuredData data={{ '@context': 'https://schema.org', '@type': 'AutoRepair', name: comercio.nombre, url: canonicalUrl(`/${comercio.slug}`), telephone: comercio.telefono, ...(comercio.hasProfile ? { image: media('profile') } : {}), ...(maps ? { hasMap: maps } : {}), ...([comercio.direccion, comercio.ciudad, comercio.provincia].some(Boolean) ? { address: { '@type': 'PostalAddress', ...(comercio.direccion ? { streetAddress: comercio.direccion } : {}), ...(comercio.ciudad ? { addressLocality: comercio.ciudad } : {}), ...(comercio.provincia ? { addressRegion: comercio.provincia } : {}) } } : {}) }} />}
      <header className={`business-topbar${editor ? '' : ' business-topbar-public'}`}><div className="business-topbar-inner">
        {editor ? <div className="business-platform-brand"><Button className="business-mobile-menu-button" type="text" icon={<MenuOutlined />} aria-label="Abrir menú administrativo" onClick={editor.onOpenMenu} /><Image src="/tu-lubricentro-logo.png" alt="" width={36} height={36} /><strong>Tu Lubricentro</strong></div> : <Link href="/" className="business-platform-brand" aria-label="Tu Lubricentro, ir al inicio"><Image src="/tu-lubricentro-logo.png" alt="" width={36} height={36} /><strong>Tu Lubricentro</strong></Link>}
        {editor ? <div className="business-editor-top-actions"><Link href={`/${comercio.slug}`} target="_blank" className="business-admin-link"><EyeOutlined /><span>Ver perfil público</span></Link><Button icon={<LogoutOutlined />} onClick={editor.onLogout}>Salir</Button></div> : <div className="business-public-top-actions"><Link href="/lubricentros" className="business-back-link" aria-label="Volver al listado de lubricentros">Volver</Link><Link href={`/${comercio.slug}/login`} className="business-client-history-link"><HistoryOutlined /><span>Mi historial</span></Link></div>}
      </div></header>

      <div className="business-profile-head">
        {editor && <div className="business-editor-notice"><span><ToolOutlined /> Estás administrando tu perfil</span><p>Usá los botones + para cambiar la portada y la foto de perfil. Editá los demás datos desde las secciones del menú.</p></div>}
        <div className="business-cover">
          <Image src={coverSrc} alt={customCover ? `Portada de ${comercio.nombre}` : 'Ilustración de aceite y piezas de motor'} fill priority unoptimized={Boolean(customCover)} onError={() => setCoverFailedVersion(imageVersion)} sizes="(max-width: 1200px) 100vw, 1200px" />
          {!customCover && <><div className="business-cover-copy"><span>EL CUIDADO DE TU VEHÍCULO</span><strong>En buenas manos.</strong><p>Conectá con tu lubricentro de confianza.</p></div><span className="business-cover-caption">Imagen ilustrativa</span></>}
          {editor && <ImageUpload slug={comercio.slug} kind="cover" onUpdate={editor.onImageUpdated} />}
        </div>
        <div className="business-identity">
          <div className="business-avatar-wrap"><div className="business-avatar"><Image src={profileSrc} alt={`Perfil de ${comercio.nombre}`} width={140} height={140} className={customProfile ? '' : 'business-default-avatar'} unoptimized={Boolean(customProfile)} onError={() => setProfileFailedVersion(imageVersion)} /></div>{editor && <ImageUpload slug={comercio.slug} kind="profile" onUpdate={editor.onImageUpdated} />}</div>
          <div className="business-name"><span className="business-category"><ShopOutlined /> Lubricentro</span><div className="business-name-heading"><h1>{comercio.nombre}</h1><BusinessStatus openingHours={comercio.openingHours} temporarilyClosed={comercio.temporarilyClosed} /></div>{maps && <p><EnvironmentOutlined /> <a className="business-maps-link" href={maps} target="_blank" rel="noopener noreferrer">Ver ubicación en Google Maps</a></p>}</div>
          <div className="business-main-actions"><Button type="primary" icon={<WhatsAppOutlined />} href={contact} target="_blank" rel="noreferrer">Enviar mensaje</Button><Button icon={copied ? <CheckOutlined /> : <ShareAltOutlined />} onClick={share} aria-label="Compartir lubricentro">{copied ? 'Copiado' : 'Compartir'}</Button></div>
        </div>
        {shareError && <p className="business-share-error" role="alert">{shareError}</p>}
        <nav className="business-tabs" aria-label="Secciones del lubricentro"><Tabs activeKey={tab} onChange={editor ? undefined : setTab} onTabClick={editor ? editor.onTabChange : undefined} items={[
          { key: 'servicios', label: 'Servicios' }, { key: 'productos', label: 'Productos' }, { key: 'informacion', label: 'Información' },
        ]} /></nav>
      </div>

      <div className="business-body">
        <aside className="business-sidebar">
          <section className="business-card"><h2>Presentación</h2><p className="business-intro">Conocé {comercio.nombre} y encontrá toda la información para tu próxima visita.</p><div className="business-detail"><ShopOutlined /><div><strong>Servicio automotor</strong><span>Servicios para tu vehículo</span></div></div>{information}</section>
          {maps && <section className="business-card business-visit"><span className="business-card-icon"><EnvironmentOutlined /></span><h2>Vení a conocernos</h2><p>Encontrá nuestro lubricentro en Google Maps y elegí la mejor ruta para visitarnos.</p><Button block icon={<EnvironmentOutlined />} href={maps} target="_blank" rel="noopener noreferrer">Cómo llegar</Button></section>}
          <p className="business-powered">Un comercio en <strong>Tu Lubricentro</strong></p>
        </aside>

        <div className="business-feed">
          {tab === 'informacion' && <section className="business-card"><h2><InfoCircleOutlined /> Información de {comercio.nombre}</h2><p className="business-intro">Todo lo que necesitás para comunicarte y encontrarnos.</p>{information}<OpeningHours hours={comercio.openingHours} /></section>}
          {tab === 'productos' && (editor ? <ProfileProducts slug={comercio.slug} nombre={comercio.nombre} version={editor.catalogVersion} imageVersion={imageVersion} /> : <PublicProducts showPrices={comercio.showProductPrices !== false} showStock={comercio.showProductStock === true} products={comercio.products ?? []} slug={comercio.slug} nombre={comercio.nombre} whatsappNumber={whatsappNumber} imageVersion={imageVersion} />)}
          {tab === 'servicios' && (editor ? <ServiceSettings slug={comercio.slug} version={editor.catalogVersion} onAdd={() => editor.onTabChange('servicios')} showActions={false} /> : <section className="business-card"><h2>Servicios de {comercio.nombre}</h2>
            {comercio.services?.length ? <div className="business-services-grid">{comercio.services.map((service) => <article className="business-service" key={service.id}><span className="business-card-icon" aria-hidden="true">{service.emoji || '🔧'}</span><h3>{service.nombre}</h3>{service.descripcion && <p>{service.descripcion}</p>}<Button icon={<WhatsAppOutlined />} href={`https://wa.me/${whatsappNumber}?text=${encodeURIComponent(`Hola ${comercio.nombre}, quisiera consultar por el servicio: ${service.nombre}.`)}`} target="_blank" rel="noreferrer">Consultar</Button></article>)}</div> : <div className="business-section-empty"><Empty image={<ToolOutlined />} description={<p>El comercio todavía no publicó sus servicios. Escribinos para conocer las opciones disponibles para tu vehículo.</p>}><Button type="primary" icon={<WhatsAppOutlined />} href={contact} target="_blank" rel="noreferrer">Consultar servicios</Button></Empty></div>}
          </section>)}
        </div>
      </div>
      <a className="business-floating-contact" href={contact} target="_blank" rel="noreferrer" aria-label="Contactar por WhatsApp"><WhatsAppOutlined /></a>
    </main>
  </ConfigProvider>;
}
