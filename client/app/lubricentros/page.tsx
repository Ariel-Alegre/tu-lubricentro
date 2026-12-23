import { pageMetadata } from '../lib/seo';
import Link from '../components/static-link';
import Brand from '../components/landing-brand';
import BusinessDirectory from '../components/business-directory';
import LandingWhatsApp from '../components/landing-whatsapp';
import '../landing.css';

export const metadata = pageMetadata('/lubricentros');

export default function LubricentrosPage() {
  return <main className="landing directory-page">
    <a href="#lubricentros" className="landing-skip">Saltar al listado</a>
    <header className="landing-header"><div className="landing-container landing-nav"><Brand /><nav aria-label="Navegación principal"><Link href="/">Inicio</Link><Link href="/#como-funciona">Cómo funciona</Link><Link href="/#clientes">Para clientes</Link><Link href="/#planes">Planes</Link><Link href="/#sobre-nosotros">Sobre nosotros</Link><Link href="/#contactanos">Contactanos</Link></nav><div className="landing-nav-actions"><Link href="/lubricentros" className="landing-button landing-button-small landing-button-secondary">Lubricentros</Link><Link href="/login/admin" className="landing-button landing-button-small">Ingresar <span className="landing-login-desktop">a mi panel</span></Link><Link href="/prueba-gratis" className="landing-button landing-button-small landing-nav-trial">Probalo gratis</Link></div></div></header>
    <BusinessDirectory />
    <LandingWhatsApp />
    <footer className="landing-footer"><div className="landing-container"><Brand light /><p>La gestión de tu lubricentro, más simple.</p><div><Link href="/">Volver al inicio</Link><Link href="/#planes">Planes</Link><Link href="/login/admin">Acceso a comercios</Link></div></div></footer>
  </main>;
}
