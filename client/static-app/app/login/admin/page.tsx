import StaticApp from '../../../../app/static-client/static-app';
import '../../../../app/login/admin/tenant-login.css';
import { pageMetadata } from '../../../../app/lib/seo';
export const metadata = pageMetadata('/login/admin');
export default function Page() { return <StaticApp initialPath="/login/admin" />; }
