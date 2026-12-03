import Link from './static-link';
import Image from 'next/image';

export default function Brand({ light = false }: { light?: boolean }) {
  return <Link href="/" className={`landing-brand${light ? ' landing-brand-light' : ''}`} aria-label="Tu Lubricentro, inicio"><span className="landing-brand-symbol"><Image src="/tu-lubricentro-logo.png" alt="Logo de Tu Lubricentro" width={44} height={48} priority /></span><span>Tu Lubricentro<span className="landing-brand-caption">Tu negocio, en marcha.</span></span></Link>;
}
