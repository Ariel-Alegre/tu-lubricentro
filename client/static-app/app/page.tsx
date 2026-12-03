import StaticApp from '../../app/static-client/static-app';
import StructuredData from '../../app/components/structured-data';
import { pageMetadata, softwareData } from '../../app/lib/seo';
export const metadata = pageMetadata('/');
export default function Page() { return <><StructuredData data={softwareData} /><StaticApp initialPath="/" /></>; }
