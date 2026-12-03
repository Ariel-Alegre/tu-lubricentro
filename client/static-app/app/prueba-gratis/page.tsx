import StaticApp from '../../../app/static-client/static-app';
import { pageMetadata } from '../../../app/lib/seo';
export const metadata = pageMetadata('/prueba-gratis');
export default function Page() { return <StaticApp initialPath="/prueba-gratis" />; }
