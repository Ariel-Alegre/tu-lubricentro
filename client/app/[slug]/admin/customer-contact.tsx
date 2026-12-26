import { Button, Dropdown, Tag, message } from 'antd';
import { BellOutlined, DownOutlined, SmileOutlined, WhatsAppOutlined } from '@ant-design/icons';
import { useState } from 'react';
import type { Vehicle } from '../../lib/customers';
import { visitDate } from '../../lib/customers';
import { customerThankYouWhatsAppLink, customerWhatsAppLink, lastOilChangeDate, serviceStatus } from '../../lib/service-reminders';
import { refreshDesktopStatus, useDesktopStatus } from '../../lib/desktop';
import { apiFetch } from '../../lib/static-api';

type ServiceVehicle = Vehicle & { visitas?: { fecha: string; cambioAceite?: boolean }[] };
export function CustomerServiceStatus({ vehicle, referenceDay }: { vehicle: ServiceVehicle; referenceDay: string }) {
  if (!referenceDay) return <span>—</span>;
  const { state, dueDate } = serviceStatus(lastOilChangeDate(vehicle), referenceDay);
  return <div className="customer-service-status" title="Estado del cambio de aceite"><Tag color={state === 'normal' ? 'green' : state === 'vencido' ? 'red' : 'default'}>{state === 'normal' ? 'Normal' : state === 'vencido' ? 'Vencido' : 'Sin registro'}</Tag>{dueDate && <small>{state === 'vencido' ? 'Venció el' : 'Vence el'} {visitDate(dueDate)}</small>}</div>;
}

export function CustomerWhatsAppButton({ vehicle, businessName, slug }: { vehicle: ServiceVehicle; businessName: string; slug: string }) {
  const desktopStatus = useDesktopStatus();
  const [sharing, setSharing] = useState(false);
  const desktop = typeof window !== 'undefined' && Boolean(window.TU_LUBRICENTRO_DESKTOP);
  const href = customerWhatsAppLink(vehicle, businessName);
  const thanksHref = customerThankYouWhatsAppLink(vehicle, businessName, slug);
  const blocked = desktop && !desktopStatus?.historyEnabled;
  const disabled = !href || sharing || blocked;
  async function sendMessage(kind: 'thanks' | 'reminder') {
    if (sharing || !href) return;
    setSharing(true);
    try {
      const bridge = window.TU_LUBRICENTRO_DESKTOP!;
      // Revalidar ambos mensajes aunque el menú se haya abierto antes de una desactivación.
      const state = await bridge.sync();
      if (!state.online) throw new Error(state.message || 'No se pudo comprobar el acceso al historial online');
      if (!state.historyEnabled) throw new Error('Hablá con tu proveedor y actualizá tu plan para habilitar el historial online, QR y WhatsApp.');
      if (kind === 'reminder') {
        await bridge.openWhatsApp(href);
        return;
      }
      const response = await apiFetch(`/api/tenant/${encodeURIComponent(slug)}/customers/vehicles/${encodeURIComponent(vehicle.id)}/share`, { method: 'POST', cache: 'no-store' });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'No se pudo actualizar el historial online');
      if (typeof data.slug !== 'string' || !/^[A-Z0-9]{5,10}$/.test(data.patente)) throw new Error('No se pudo preparar el enlace del historial');
      const currentVehicle = { ...vehicle, patente: data.patente };
      const link = customerThankYouWhatsAppLink(currentVehicle, businessName, data.slug);
      if (!link) throw new Error('Revisá el teléfono del cliente');
      await window.TU_LUBRICENTRO_DESKTOP!.openWhatsApp(link);
    } catch (cause) {
      message.warning(cause instanceof Error ? cause.message : 'No se pudo compartir el historial. Revisá tu conexión e intentá de nuevo.');
    } finally { refreshDesktopStatus(); setSharing(false); }
  }
  return <span className="customer-whatsapp-action" title={blocked ? 'Hablá con tu proveedor y actualizá tu plan para habilitar WhatsApp.' : href ? 'Elegí el mensaje que querés enviar al cliente' : 'Agregá un teléfono válido desde Editar cliente, incluyendo el código de área o país.'} onClick={(event) => event.stopPropagation()}><Dropdown trigger={['click']} disabled={disabled} menu={{ onClick: ({ domEvent }) => domEvent.stopPropagation(), items: [
    { key: 'thanks', icon: <SmileOutlined />, label: desktop ? 'Agradecer la visita' : <a href={thanksHref || undefined} target="_blank" rel="noopener noreferrer">Agradecer la visita</a>, onClick: desktop ? () => { void sendMessage('thanks'); } : undefined },
    { key: 'reminder', icon: <BellOutlined />, label: desktop ? 'Recordar próximo servicio' : <a href={href || undefined} target="_blank" rel="noopener noreferrer">Recordar próximo servicio</a>, onClick: desktop ? () => { void sendMessage('reminder'); } : undefined },
  ] }}><Button className="customer-whatsapp-button" icon={<WhatsAppOutlined />} loading={sharing} disabled={disabled} aria-label={`Enviar WhatsApp al cliente de patente ${vehicle.patente}`}>WhatsApp <DownOutlined /></Button></Dropdown></span>;
}
