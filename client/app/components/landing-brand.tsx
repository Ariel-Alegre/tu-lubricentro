import Link from 'next/link';

export default function Brand({ light = false }: { light?: boolean }) {
  return <Link href="/" className={`landing-brand${light ? ' landing-brand-light' : ''}`} aria-label="Tu Lubricentro, inicio"><span className="landing-brand-symbol"><svg viewBox="0 0 32 36" fill="none" aria-hidden="true"><path d="M16 2C13 8 4 16 4 23a12 12 0 0 0 24 0C28 16 19 8 16 2Z" fill="currentColor" /><path d="m10 21 5 5 8-10" stroke="white" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /></svg></span><span>Tu Lubricentro<span className="landing-brand-caption">Tu negocio, en marcha.</span></span></Link>;
}
