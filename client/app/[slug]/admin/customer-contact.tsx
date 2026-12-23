import { Button, Dropdown, Tag } from 'antd';
import { BellOutlined, DownOutlined, SmileOutlined, WhatsAppOutlined } from '@ant-design/icons';
import type { Vehicle } from '../../lib/customers';
import { visitDate } from '../../lib/customers';
import { customerThankYouWhatsAppLink, customerWhatsAppLink, lastOilChangeDate, serviceStatus } from '../../lib/service-reminders';
import { useDesktopStatus } from '../../lib/desktop';

type ServiceVehicle = Vehicle & { visitas?: { fecha: string; cambioAceite?: boolean }[] };
export function CustomerServiceStatus({ vehicle, referenceDay }: { vehicle: ServiceVehicle; referenceDay: string }) {
  if (!referenceDay) return <span>—</span>;
  const { state, dueDate } = serviceStatus(lastOilChangeDate(vehicle), referenceDay);
  return <div className="customer-service-status" title="Estado del cambio de aceite"><Tag color={state === 'normal' ? 'green' : state === 'vencido' ? 'red' : 'default'}>{state === 'normal' ? 'Normal' : state === 'vencido' ? 'Vencido' : 'Sin registro'}</Tag>{dueDate && <small>{state === 'vencido' ? 'Venció el' : 'Vence el'} {visitDate(dueDate)}</small>}</div>;
}

export function CustomerWhatsAppButton({ vehicle, businessName, slug }: { vehicle: ServiceVehicle; businessName: string; slug: string }) {
  const desktopStatus = useDesktopStatus();
  const href = customerWhatsAppLink(vehicle, businessName);
  const includeHistory = typeof window === 'undefined' || !window.TU_LUBRICENTRO_DESKTOP || Boolean(desktopStatus?.historyEnabled && desktopStatus.online && !desktopStatus.pending);
  const thanksHref = customerThankYouWhatsAppLink(vehicle, businessName, slug, includeHistory);
  return <span className="customer-whatsapp-action" title={href ? 'Elegí el mensaje que querés enviar al cliente' : 'Agregá un teléfono válido desde Editar cliente, incluyendo el código de área o país.'} onClick={(event) => event.stopPropagation()}><Dropdown trigger={['click']} disabled={!href} menu={{ onClick: ({ domEvent }) => domEvent.stopPropagation(), items: [
    { key: 'thanks', icon: <SmileOutlined />, label: <a href={thanksHref || undefined} target="_blank" rel="noopener noreferrer">Agradecer la visita</a> },
    { key: 'reminder', icon: <BellOutlined />, label: <a href={href || undefined} target="_blank" rel="noopener noreferrer">Recordar próximo servicio</a> },
  ] }}><Button className="customer-whatsapp-button" icon={<WhatsAppOutlined />} disabled={!href} aria-label={`Enviar WhatsApp al cliente de patente ${vehicle.patente}`}>WhatsApp <DownOutlined /></Button></Dropdown></span>;
}
