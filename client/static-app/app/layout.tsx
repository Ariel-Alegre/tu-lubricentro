import { AntdRegistry } from '@ant-design/nextjs-registry';
import type { Metadata } from 'next';
import { Geist } from 'next/font/google';
import StructuredData from '../../app/components/structured-data';
import { organizationData, SITE_URL } from '../../app/lib/seo';
import '../../app/globals.css';
import '../../app/components/loading-view.css';
// Public pages are server-rendered. Their styles must be in the initial head,
// rather than arriving with a lazy client route after its HTML is visible.
import '../../app/landing.css';
import '../../app/components/landing-contact.css';
import '../../app/components/whatsapp-demo.css';
import '../../app/components/business-directory.css';
import '../../app/prueba-gratis/trial.css';
import { staticBootStyles } from '../../app/lib/static-boot';

const geist = Geist({ variable: '--font-geist-sans', subsets: ['latin'] });
export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: 'Software para lubricentros | Tu Lubricentro', description: 'Sistema de gestión para lubricentros: clientes, vehículos, servicios, stock, ventas e historial por QR.',
  applicationName: 'Tu Lubricentro', category: 'Software de gestión para lubricentros',
  icons: { icon: '/tu-lubricentro-logo.png?v=1', shortcut: '/tu-lubricentro-logo.png?v=1', apple: '/tu-lubricentro-logo.png?v=1' },
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="es-AR" className={geist.variable}><head><style dangerouslySetInnerHTML={{ __html: staticBootStyles }} /></head><body><StructuredData data={organizationData} /><AntdRegistry>{children}</AntdRegistry></body></html>;
}
