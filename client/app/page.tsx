import type { Metadata } from 'next';
import Link from 'next/link';
import { BarChartOutlined, CarOutlined, CheckOutlined, ClockCircleOutlined, EnvironmentOutlined, MobileOutlined, QrcodeOutlined, SafetyCertificateOutlined, ShopOutlined, ShoppingCartOutlined, TagsOutlined, TeamOutlined, ToolOutlined } from './components/landing-icons';
import Brand from './components/landing-brand';
import './landing.css';

export const metadata: Metadata = {
  title: 'Tu Lubricentro | Más simple, más organizado',
  description: 'Organizá clientes, servicios, productos y ventas en un solo lugar. Compartí el historial de cada vehículo por QR y dale a tu lubricentro su propio perfil público.',
};


const features = [
  { icon: <TeamOutlined />, label: 'CLIENTES Y VEHÍCULOS', title: 'Una patente. Toda su historia.', text: 'Registrá al cliente una vez. Después, encontrá su vehículo por patente y agregá cada servicio, los productos utilizados y el cobro.' },
  { icon: <ShoppingCartOutlined />, label: 'VENTAS Y STOCK', title: 'Del mostrador al sistema.', text: 'Buscá o escaneá tus productos, registrá la venta y mantené el stock actualizado. También podés importar y exportar tu catálogo en Excel.' },
  { icon: <BarChartOutlined />, label: 'ESTADÍSTICAS', title: 'Conocé cómo va tu negocio.', text: 'Consultá ventas, ingresos y medios de pago. Elegí un período y mirá los números que te ayudan a organizar tu día a día.' },
];

function PanelPreview() {
  return <div className="landing-preview" aria-label="Vista ilustrativa del panel con datos de ejemplo">
    <div className="landing-preview-top"><span className="landing-preview-dots"><i /><i /><i /></span><span><SafetyCertificateOutlined /> Tu espacio de trabajo</span><span className="landing-preview-demo">DEMO</span></div>
    <div className="landing-preview-body">
      <aside className="landing-preview-sidebar" aria-hidden="true"><span className="landing-preview-avatar"><ShopOutlined /></span><span className="selected"><TeamOutlined /></span><span><TagsOutlined /></span><span><ShoppingCartOutlined /></span><span><BarChartOutlined /></span><span className="landing-preview-bottom"><ToolOutlined /></span></aside>
      <div className="landing-preview-content">
        <div className="landing-preview-heading"><div><span>ASÍ SE VE TU PANEL</span><h3>Todo listo para un buen día.</h3></div><span className="landing-preview-avatar-small">TL</span></div>
        <div className="landing-preview-stats"><div><span>Ventas del día</span><strong>$ 185.000</strong><small>Ejemplo de ingresos</small></div><div><span>Vehículos atendidos</span><strong>12 <CarOutlined /></strong><small>Cada visita registrada</small></div></div>
        <div className="landing-preview-table"><div className="landing-preview-table-title"><strong>Últimas atenciones</strong><span>Ver historial</span></div><div className="landing-preview-table-labels"><span>Vehículo</span><span>Servicio</span><span>Estado</span></div>{[
          ['AB 123 CD', 'Ford Fiesta', 'Aceite y filtro'], ['AC 456 EF', 'Chevrolet Onix', 'Cambio de filtros'], ['AD 789 GH', 'Volkswagen Gol', 'Aceite y filtro'],
        ].map(([plate, car, service]) => <div className="landing-preview-row" key={plate}><div><strong>{plate}</strong><span>{car}</span></div><span>{service}</span><span className="landing-preview-done"><CheckOutlined /> Listo</span></div>)}</div>
        <div className="landing-preview-chart"><div><strong>Una mirada a tus ingresos</strong><span>Datos de ejemplo</span></div><div className="landing-preview-bars" aria-hidden="true">{[35, 55, 43, 72, 58, 88, 100].map((height, index) => <span key={index} style={{ height: `${height}%` }} />)}</div></div>
      </div>
    </div>
    <div className="landing-preview-note">Vista ilustrativa · datos de ejemplo</div>
  </div>;
}

export default function Home() {
  return <main className="landing">
    <a href="#contenido" className="landing-skip">Saltar al contenido</a>
    <header className="landing-header"><div className="landing-container landing-nav"><Brand /><nav aria-label="Navegación principal"><Link href="/lubricentros">Lubricentros</Link><a href="#como-funciona">Cómo funciona</a><a href="#clientes">Para clientes</a></nav><Link href="/login/admin" className="landing-button landing-button-small">Ingresar <span className="landing-login-desktop">a mi panel</span></Link></div></header>
    <section className="landing-hero" id="contenido"><div className="landing-container landing-hero-grid">
      <div className="landing-hero-copy"><span className="landing-eyebrow"><span /> HECHO PARA LUBRICENTROS</span><h1>Menos papeles.<br />Más <span>control.</span></h1><p>Tu negocio tiene mucho en marcha. Organizá clientes, servicios y ventas en un solo lugar, y dedicá más tiempo a lo que mejor hacés.</p><div className="landing-hero-actions"><Link href="/login/admin" className="landing-button">Ingresar a mi lubricentro</Link><a href="#como-funciona" className="landing-button landing-button-secondary">Conocer el sistema</a></div><div className="landing-hero-checks"><span><CheckOutlined /> Todo conectado</span><span><CheckOutlined /> Desde tu celular o PC</span></div></div>
      <div className="landing-hero-visual"><div className="landing-visual-orbit" aria-hidden="true" /><PanelPreview /><div className="landing-qr-chip"><span><QrcodeOutlined /></span><div><strong>El historial, siempre a mano.</strong><small>Un QR para cada vehículo</small></div><span className="landing-chip-check"><CheckOutlined /></span></div></div>
    </div><div className="landing-container landing-capabilities"><span>Pensado para tu día a día</span><div><CarOutlined /> Clientes</div><div><ToolOutlined /> Servicios</div><div><TagsOutlined /> Productos</div><div><ShoppingCartOutlined /> Ventas</div><div><BarChartOutlined /> Estadísticas</div></div></section>
    <section className="landing-section" id="funciones"><div className="landing-container"><div className="landing-section-heading"><span className="landing-eyebrow">MÁS ORDEN. MENOS VUELTAS.</span><h2>Todo tu lubricentro.<br />Un solo lugar.</h2><p>Desde la primera visita de un cliente hasta el cierre de una venta. Cada cosa donde tiene que estar.</p></div><div className="landing-features">{features.map((feature) => <article key={feature.label}><span className="landing-feature-icon">{feature.icon}</span><span className="landing-feature-label">{feature.label}</span><h3>{feature.title}</h3><p>{feature.text}</p></article>)}</div></div></section>
    <section className="landing-workflow-section" id="como-funciona"><div className="landing-container landing-workflow"><div className="landing-workflow-intro"><span className="landing-eyebrow">SIMPLE DESDE EL PRINCIPIO</span><h2>Del primer servicio<br />a la próxima visita.</h2><p>Una forma más cómoda de trabajar para vos. Una experiencia más clara para tus clientes.</p><Link href="/login/admin" className="landing-text-link">Acceder al panel de mi comercio</Link></div><div className="landing-steps">{[
      { icon: <CarOutlined />, title: 'Registrá el vehículo una sola vez', text: 'Cargá la patente y los datos del cliente. En las próximas visitas, lo encontrás sin volver a empezar.' },
      { icon: <ToolOutlined />, title: 'Anotá el trabajo y registrá el cobro', text: 'Guardá los servicios realizados, los productos utilizados, el importe y el medio de pago.' },
      { icon: <QrcodeOutlined />, title: 'Compartí su historial con un QR', text: 'Imprimilo o compartí el enlace. Tu cliente puede consultar las atenciones de su vehículo cuando lo necesite.' },
    ].map((step) => <article key={step.title}><span>{step.icon}</span><div><h3>{step.title}</h3><p>{step.text}</p></div></article>)}</div></div></section>
    <section className="landing-section" id="clientes"><div className="landing-container landing-client-section"><div className="landing-client-visual"><div className="landing-phone"><div className="landing-phone-speaker" /><div className="landing-phone-header"><ShopOutlined /><span>Mi lubricentro<small>Historial del vehículo</small></span></div><div className="landing-phone-plate"><CarOutlined /><strong>AB 123 CD</strong><span>Ford Fiesta · Ejemplo</span></div><div className="landing-phone-service"><span><CheckOutlined /> Atención registrada</span><h4>Cambio de aceite y filtro</h4><p>Aceite 10W-40<br />Filtro de aceite</p><small>80.000 km · Servicio de ejemplo</small></div><div className="landing-phone-qr"><QrcodeOutlined /><span>Tu historial.<br /><strong>Siempre con vos.</strong></span></div></div><div className="landing-client-caption"><SafetyCertificateOutlined /><span>Tu vehículo, con historia.</span></div></div><div className="landing-client-copy"><span className="landing-eyebrow">TAMBIÉN PENSADO PARA EL CLIENTE</span><h2>Cuidar el auto<br />también es tener<br /><span>su historia a mano.</span></h2><p>Sin descargar una aplicación. Escaneá el QR que te entrega tu lubricentro o entrá a su perfil y elegí <strong>“Consultar mi historial”</strong>. Con tu patente, encontrás los servicios registrados en ese comercio.</p><ul><li><CheckOutlined /> Consultá los trabajos y productos utilizados.</li><li><CheckOutlined /> Volvé a ver los kilómetros de cada atención.</li><li><CheckOutlined /> Accedé desde el navegador de tu celular.</li></ul><p className="landing-client-hint"><QrcodeOutlined /> Pedile el QR a tu lubricentro en tu próxima visita.</p></div></div></section>
    <section className="landing-container landing-presence"><div><span className="landing-eyebrow">TU NEGOCIO, TAMBIÉN ONLINE</span><h2>Un perfil propio.<br />Más cerca de tus clientes.</h2><p>Mostrá tus servicios y productos, agregá tus horarios y compartí cómo llegar. Todo en una página con la identidad de tu lubricentro.</p><div className="landing-presence-tags"><span><EnvironmentOutlined /> Ubicación</span><span><ClockCircleOutlined /> Horarios</span><span><MobileOutlined /> Contacto</span></div></div><div className="landing-presence-preview"><div className="landing-presence-cover"><ToolOutlined /><span>TU LUBRICENTRO</span></div><div className="landing-presence-info"><span className="landing-presence-avatar"><ShopOutlined /></span><strong>El nombre de tu comercio</strong><span>Tu foto, tus servicios, tu identidad.</span><div><span>Servicios</span><span>Productos</span><span>Información</span></div><p><ToolOutlined /> Cambio de aceite y filtros</p><p><EnvironmentOutlined /> Encontranos en Google Maps</p></div><small>Ejemplo de perfil público</small></div></section>
    <section className="landing-section landing-final"><div className="landing-container"><span className="landing-eyebrow">TU PRÓXIMO PASO</span><h2>Tu negocio en orden.<br />Vos, con más tranquilidad.</h2><p>¿Ya tenés tu lubricentro registrado? Ingresá y seguí trabajando.</p><Link href="/login/admin" className="landing-button">Entrar a mi panel</Link></div></section>
    <footer className="landing-footer"><div className="landing-container"><Brand light /><p>La gestión de tu lubricentro, más simple.</p><div><Link href="/login/admin">Acceso a comercios</Link><Link href="/login">Administración</Link></div></div></footer>
  </main>;
}
