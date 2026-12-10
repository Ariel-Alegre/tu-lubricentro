import StaticApp from '../../../../app/static-client/static-app';
import '../../../../app/root/login/login.css';
import { pageMetadata } from '../../../../app/lib/seo';
export const metadata = pageMetadata('/root/login');
export default function Page() { return <StaticApp initialPath="/root/login" />; }
