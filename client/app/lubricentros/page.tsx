import type { Metadata } from 'next';
import Link from 'next/link';
import Brand from '../components/landing-brand';
import BusinessDirectory from '../components/business-directory';
import '../landing.css';

export const metadata: Metadata = {
  title: 'Encontrá tu lubricentro | Tu Lubricentro',
  description: 'Buscá lubricentros por nombre, ciudad o provincia. Conocé sus servicios, productos, horarios y ubicación.',
};

export default function LubricentrosPage() {
  return <main className="landing directory-page">
    <a href="#lubricentros" className="landing-skip">Saltar al listado</a>
    <header className="landing-header"><div className="landing-container landing-nav"><Brand /><nav aria-label="Navegación principal"><Link href="/">Inicio</Link><Link href="/lubricentros" aria-current="page">Lubricentros</Link></nav><Link href="/login/admin" className="landing-button landing-button-small">Ingresar <span className="landing-login-desktop">a mi panel</span></Link></div></header>
    <BusinessDirectory />
    <footer className="landing-footer"><div className="landing-container"><Brand light /><p>La gestión de tu lubricentro, más simple.</p><div><Link href="/">Volver al inicio</Link><Link href="/login/admin">Acceso a comercios</Link></div></div></footer>
  </main>;
}
