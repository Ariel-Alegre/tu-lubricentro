import { pageMetadata } from '../lib/seo';
import Link from '../components/static-link';
import Brand from '../components/landing-brand';
import WhatsAppDemo from '../components/whatsapp-demo';
import LandingWhatsApp from '../components/landing-whatsapp';
import { BarChartOutlined, CarOutlined, QrcodeOutlined, ShopOutlined, ShoppingCartOutlined, TagsOutlined, WhatsAppOutlined } from '../components/landing-icons';
import TrialForm from './trial-form';
import '../landing.css';
import './trial.css';

export const metadata = pageMetadata('/prueba-gratis');

const features = [
  { icon: <CarOutlined />, title: 'Clientes y servicios', text: 'Registrá cada vehículo una vez y encontralo por patente. Guardá sus servicios, kilometraje y productos utilizados.' },
  { icon: <TagsOutlined />, title: 'Productos y stock', text: 'Organizá tu catálogo con marca, referencia y compatibilidad. Buscá por código de barras e importá o exportá en Excel.' },
  { icon: <ShoppingCartOutlined />, title: 'Ventas y cobros', text: 'Armá ventas, registrá el importe y el medio de pago, y actualizá el stock al vender.' },
  { icon: <BarChartOutlined />, title: 'Estadísticas del negocio', text: 'Revisá ventas e ingresos y filtrá por fechas para conocer cómo va tu lubricentro.' },
  { icon: <ShopOutlined />, title: 'Tu propio perfil público', text: 'Mostrá servicios y productos con tu portada y logo. Compartí horarios, ubicación y contacto por WhatsApp.' },
  { icon: <QrcodeOutlined />, title: 'Historial para tus clientes', text: 'Compartí o imprimí un QR para que cada cliente consulte los servicios de su vehículo desde el celular.' },
  { icon: <WhatsAppOutlined />, title: 'Agradecimientos por WhatsApp', text: 'Abrí un mensaje para agradecer a tus clientes por elegirte, con el enlace a su historial de servicios. Revisalo y envialo desde tu WhatsApp.' },
];

export default function FreeTrialPage() {
  return <main className="landing trial-page">
    <a href="#solicitar-prueba" className="landing-skip">Saltar al formulario</a>
    <header className="landing-header"><div className="landing-container landing-nav"><Brand /><nav aria-label="Navegación principal"><Link href="/">Inicio</Link><Link href="/#como-funciona">Cómo funciona</Link><Link href="/#clientes">Para clientes</Link><Link href="/#planes">Planes</Link><Link href="/#sobre-nosotros">Sobre nosotros</Link><Link href="/#contactanos">Contactanos</Link></nav><div className="landing-nav-actions"><Link href="/lubricentros" className="landing-button landing-button-small landing-button-secondary">Lubricentros</Link><Link href="/login/admin" className="landing-button landing-button-small">Ingresar <span className="landing-login-desktop">a mi panel</span></Link><Link href="#solicitar-prueba" className="landing-button landing-button-small landing-nav-trial">Probalo gratis</Link></div></div></header>
    <div className="landing-container trial-request-layout"><section className="trial-request-intro" aria-labelledby="trial-page-title"><span className="landing-eyebrow">CONOCÉ TODO LO QUE PODÉS HACER</span><h1 id="trial-page-title">Tu lubricentro,<br />más organizado.<br /><span>Probalo gratis.</span></h1><p>Una herramienta para el día a día de tu comercio. Conocé sus funciones y solicitá tu prueba: coordinamos el acceso por WhatsApp.</p><div className="trial-feature-list">{features.map((feature) => <article key={feature.title}><span>{feature.icon}</span><div><h2>{feature.title}</h2><p>{feature.text}</p></div></article>)}</div></section><div id="solicitar-prueba"><TrialForm /></div></div>
    <WhatsAppDemo />
    <LandingWhatsApp />
    <footer className="landing-footer"><div className="landing-container"><Brand light /><p>La gestión de tu lubricentro, más simple.</p><div><Link href="/">Volver al inicio</Link><Link href="/#planes">Planes</Link><Link href="/login/admin">Acceso a comercios</Link></div></div></footer>
  </main>;
}
