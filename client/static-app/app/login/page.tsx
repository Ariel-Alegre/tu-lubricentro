import StaticApp from '../../../app/static-client/static-app';
import { pageMetadata } from '../../../app/lib/seo';
export const metadata = pageMetadata('/login');
export default function Page() { return <StaticApp initialPath="/login" />; }
