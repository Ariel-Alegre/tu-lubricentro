import type { Metadata } from 'next';

export const SITE_URL = 'https://tulubricentro.com';
export const SITE_NAME = 'Tu Lubricentro';
export const historySeo = {
  title: 'Historial de servicios | Tu Lubricentro',
  description: 'Consultá los servicios realizados en tu vehículo, las fechas, los kilómetros y los productos utilizados, todo en un mismo lugar.',
};
export const historyMetadata: Metadata = {
  ...historySeo,
  robots: { index: false, follow: false }, referrer: 'no-referrer',
  openGraph: { ...historySeo, type: 'website', locale: 'es_AR', siteName: SITE_NAME },
  twitter: { ...historySeo, card: 'summary' },
};
export const publicSeo: Record<string, { title: string; description: string }> = {
  '/': { title: 'Software para lubricentros | Tu Lubricentro', description: 'Gestioná clientes, vehículos, servicios, stock y ventas de tu lubricentro. Compartí historiales por QR y probá Tu Lubricentro gratis.' },
  '/lubricentros': { title: 'Encontrá lubricentros y sus servicios | Tu Lubricentro', description: 'Buscá lubricentros por nombre, ciudad o provincia. Consultá sus servicios, productos, horarios y ubicación, y contactalos por WhatsApp.' },
  '/prueba-gratis': { title: 'Sistema para lubricentros: prueba gratis', description: 'Conocé el sistema de gestión Tu Lubricentro: clientes, historial por patente, stock, ventas y estadísticas. Solicitá tu prueba gratis.' },
  '/planes': { title: 'Planes y precios | Tu Lubricentro', description: 'Compará los planes de Tu Lubricentro: escritorio desde $100.000 de pago único, historial online por $8.000 al mes y sistema web completo por $20.000 mensuales. Precios en pesos argentinos.' },
};
export function canonicalUrl(path: string) {
  const normalized = path.split(/[?#]/)[0].replace(/\/+$/, '') || '/';
  return SITE_URL + (normalized === '/' ? '/' : `${normalized}/`);
}
export function pageMetadata(path: string): Metadata {
  const page = publicSeo[path];
  if (!page) return { title: 'Acceso | Tu Lubricentro', robots: { index: false, follow: false }, referrer: 'no-referrer' };
  const url = canonicalUrl(path);
  return {
    title: page.title, description: page.description,
    alternates: { canonical: url },
    robots: { index: true, follow: true, googleBot: { index: true, follow: true, 'max-image-preview': 'large', 'max-snippet': -1, 'max-video-preview': -1 } },
    openGraph: { type: 'website', locale: 'es_AR', siteName: SITE_NAME, title: page.title, description: page.description, url, images: [{ url: `${SITE_URL}/tu-lubricentro-logo.png`, alt: 'Logo de Tu Lubricentro', width: 1280, height: 1280 }] },
    twitter: { card: 'summary', title: page.title, description: page.description, images: [`${SITE_URL}/tu-lubricentro-logo.png`] },
  };
}

export const organizationData = {
  '@context': 'https://schema.org', '@graph': [
    { '@type': 'Organization', '@id': `${SITE_URL}/#organization`, name: SITE_NAME, url: SITE_URL, logo: `${SITE_URL}/tu-lubricentro-logo.png`, contactPoint: { '@type': 'ContactPoint', telephone: '+54-9-11-6136-1408', contactType: 'customer support', availableLanguage: 'es' } },
    { '@type': 'WebSite', '@id': `${SITE_URL}/#website`, url: SITE_URL, name: SITE_NAME, inLanguage: 'es-AR', publisher: { '@id': `${SITE_URL}/#organization` } },
  ],
};
export const softwareData = {
  '@context': 'https://schema.org', '@type': 'SoftwareApplication', name: SITE_NAME, url: SITE_URL,
  applicationCategory: 'BusinessApplication', operatingSystem: 'Web', inLanguage: 'es-AR',
  description: publicSeo['/'].description, provider: { '@id': `${SITE_URL}/#organization` },
  featureList: ['Gestión de clientes y vehículos por patente', 'Historial de servicios y productos utilizados', 'Control de stock y ventas', 'Estadísticas de ingresos por período', 'Perfil público del lubricentro', 'Historial del vehículo mediante QR'],
};

function meta(attribute: 'name' | 'property', key: string, value: string) {
  let element = document.head.querySelector<HTMLMetaElement>(`meta[${attribute}="${key}"]`);
  if (!element) { element = document.createElement('meta'); element.setAttribute(attribute, key); document.head.append(element); }
  element.content = value;
}
export function updateClientSeo(path: string, business?: { nombre: string; slug: string; ciudad?: string; hasProfile?: boolean }) {
  const known = publicSeo[path];
  const possibleBusiness = /^\/[a-z0-9]+(?:-[a-z0-9]+)*$/.test(path) && !['/login', '/admin', '/root', '/historial', '/api'].includes(path);
  const history = /^\/historial(?:\/|$)/.test(path) || /^\/[a-z0-9]+(?:-[a-z0-9]+)*\/(?!admin$|login$)[a-z0-9]{5,10}$/i.test(path);
  const page = business ? { title: `${business.nombre}${business.ciudad ? ` en ${business.ciudad}` : ''} | Tu Lubricentro`, description: `${business.nombre}: conocé sus servicios, productos y horarios de atención. Encontrá su ubicación y contactalo por WhatsApp.` } : history ? historySeo : known;
  document.title = page?.title || 'Tu Lubricentro';
  meta('name', 'description', page?.description || 'Tu Lubricentro: gestión de clientes, servicios, productos y ventas.');
  meta('name', 'robots', known || business || possibleBusiness ? 'index, follow' : 'noindex, nofollow, nosnippet');
  meta('property', 'og:title', page?.title || SITE_NAME);
  meta('property', 'og:description', page?.description || '');
  meta('property', 'og:url', canonicalUrl(path));
  meta('name', 'twitter:title', page?.title || SITE_NAME);
  meta('name', 'twitter:description', page?.description || '');
  let canonical = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!canonical) { canonical = document.createElement('link'); canonical.rel = 'canonical'; document.head.append(canonical); }
  canonical.href = canonicalUrl(path);
}
