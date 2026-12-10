import StaticApp from '../../../app/static-client/static-app';
import { historyMetadata } from '../../../app/lib/seo';

// This exported HTML also serves arbitrary vehicle-history URLs on static hosts.
// Social crawlers receive history metadata before client JavaScript runs.
export const metadata = historyMetadata;
export default function Page() { return <StaticApp />; }
