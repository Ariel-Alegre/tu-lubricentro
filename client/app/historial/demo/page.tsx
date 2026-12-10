import SharedHistoryView from '../[token]/shared-history';
import type { SharedHistory } from '../../lib/shared-history';

const history: SharedHistory = {
  lubricentro: 'Lubricentro de ejemplo', slug: 'demo',
  patente: 'AB123CD', marca: 'Ford', modelo: 'Fiesta 1.6',
  visitas: [
    { id: 'demo-3', fecha: '2026-11-20', servicio: 'Cambio de aceite y filtro', kilometraje: 80000, productos: ['Aceite 10W-40 · 4 litros', 'Filtro de aceite'] },
    { id: 'demo-2', fecha: '2026-08-15', servicio: 'Cambio de filtro de aire y filtro de habitáculo', kilometraje: 75500, productos: ['Filtro de aire', 'Filtro de habitáculo'] },
    { id: 'demo-1', fecha: '2026-05-18', servicio: 'Cambio de aceite y revisión de niveles', kilometraje: 70000, productos: ['Aceite 10W-40 · 4 litros', 'Filtro de aceite', 'Líquido refrigerante'] },
  ],
};

export default function DemoHistoryPage() {
  return <SharedHistoryView initial={history} initialError="" socketUrl="" demo />;
}
