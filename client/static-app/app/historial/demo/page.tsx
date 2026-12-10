import StaticApp from '../../../../app/static-client/static-app';
import '../../../../app/historial/[token]/shared-history.css';
import { historyMetadata } from '../../../../app/lib/seo';

export const metadata = {
  ...historyMetadata,
  title: 'Historial de demostración | Tu Lubricentro',
  description: 'Conocé cómo ven tus clientes el historial de servicios de su vehículo. Demostración con datos ficticios.',
  robots: { index: false, follow: false },
};

export default function Page() { return <StaticApp initialPath="/historial/demo" />; }
