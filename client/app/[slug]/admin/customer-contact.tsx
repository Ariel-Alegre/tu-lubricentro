import { Button, Tag } from 'antd';
import { WhatsAppOutlined } from '@ant-design/icons';
import type { Vehicle } from '../../lib/customers';
import { visitDate } from '../../lib/customers';
import { customerWhatsAppLink, lastServiceDate, serviceStatus } from '../../lib/service-reminders';

type ServiceVehicle = Vehicle & { visitas?: { fecha: string }[] };
export function CustomerServiceStatus({ vehicle, referenceDay }: { vehicle: ServiceVehicle; referenceDay: string }) {
  if (!referenceDay) return <span>—</span>;
  const { state, dueDate } = serviceStatus(lastServiceDate(vehicle), referenceDay);
  return <div className="customer-service-status"><Tag color={state === 'normal' ? 'green' : state === 'vencido' ? 'red' : 'default'}>{state === 'normal' ? 'Normal' : state === 'vencido' ? 'Vencido' : 'Sin servicios'}</Tag>{dueDate && <small>{state === 'vencido' ? 'Venció el' : 'Vence el'} {visitDate(dueDate)}</small>}</div>;
}

export function CustomerWhatsAppButton({ vehicle, businessName }: { vehicle: ServiceVehicle; businessName: string }) {
  const href = customerWhatsAppLink(vehicle, businessName);
  return <span className="customer-whatsapp-action" title={href ? 'Escribir al cliente por WhatsApp en cualquier momento' : 'Agregá un teléfono válido desde Editar cliente, incluyendo el código de área o país.'} onClick={(event) => event.stopPropagation()}><Button className="customer-whatsapp-button" icon={<WhatsAppOutlined />} href={href || undefined} disabled={!href} target="_blank" rel="noopener noreferrer" aria-label={`Enviar WhatsApp al cliente de patente ${vehicle.patente}`}>WhatsApp</Button></span>;
}
