import LoadingView from '../../components/loading-view';
import { Suspense } from 'react';
import TenantLogin from './tenant-login';
import LandingWhatsApp from '../../components/landing-whatsapp';

export const metadata = { title: 'Acceso de lubricentros | Tu Lubricentro' };

export default function GeneralLogin() {
  return <><Suspense fallback={<LoadingView variant="login" />}><TenantLogin /></Suspense><LandingWhatsApp /></>;
}
