import { SafetyCertificateOutlined } from '@ant-design/icons';
import { serviceWarranty } from '../lib/service-warranty';
import { visitDate } from '../lib/customers';
import './service-warranty.css';

export default function ServiceWarranty({ fecha, days, referenceDay }: { fecha: string; days?: number | null; referenceDay: string }) {
  const warranty = serviceWarranty(fecha, days, referenceDay);
  if (!warranty) return null;
  return <div className={`service-warranty ${warranty.state || ''}`}>
    <SafetyCertificateOutlined />
    <div><strong>{warranty.state === 'vencida' ? 'Garantía vencida' : `Garantía: ${warranty.days} ${warranty.days === 1 ? 'día' : 'días'}`}</strong>
      <span>{warranty.state === 'vencida' ? `${warranty.days} días de garantía · Venció el ${visitDate(warranty.expiresOn)}` : warranty.state === 'pendiente' ? `Comienza el ${visitDate(fecha)}` : `${warranty.state === 'vigente' ? warranty.remainingDays === 0 ? 'Vence hoy · ' : `${warranty.remainingDays} ${warranty.remainingDays === 1 ? 'día restante' : 'días restantes'} · ` : ''}Vigente hasta el ${visitDate(warranty.expiresOn)}`}</span>
    </div>
  </div>;
}
