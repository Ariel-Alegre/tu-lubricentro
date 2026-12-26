import { Button, Dropdown, Tag, message } from 'antd';
import { BellOutlined, DownOutlined, HistoryOutlined, SmileOutlined, WhatsAppOutlined } from '@ant-design/icons';
import { useState } from 'react';
import type { Vehicle } from '../../lib/customers';
import { visitDate } from '../../lib/customers';
import { customerHistoryWhatsAppLink, customerThankYouWhatsAppLink, customerWhatsAppLink, lastOilChangeDate, serviceStatus } from '../../lib/service-reminders';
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
  const includeHistory = !desktop || Boolean(desktopStatus?.historyEnabled);
  const thanksHref = customerThankYouWhatsAppLink(vehicle, businessName, slug, includeHistory);
  async function shareHistory(thankYou = false) {
    if (sharing || !href) return;
    setSharing(true);
    try {
      const response = await apiFetch(`/api/tenant/${encodeURIComponent(slug)}/customers/vehicles/${encodeURIComponent(vehicle.id)}/share`, { method: 'POST', cache: 'no-store' });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'No se pudo actualizar el historial online');
      if (typeof data.slug !== 'string' || !/^[A-Z0-9]{5,10}$/.test(data.patente)) throw new Error('No se pudo preparar el enlace del historial');
      const currentVehicle = { ...vehicle, patente: data.patente };
      const link = thankYou ? customerThankYouWhatsAppLink(currentVehicle, businessName, data.slug) : customerHistoryWhatsAppLink(currentVehicle, businessName, data.slug);
      if (!link) throw new Error('Revisá el teléfono del cliente');
      await window.TU_LUBRICENTRO_DESKTOP!.openWhatsApp(link);
    } catch (cause) {
      message.warning(cause instanceof Error ? cause.message : 'No se pudo compartir el historial. Revisá tu conexión e intentá de nuevo.');
    } finally { refreshDesktopStatus(); setSharing(false); }
  }
  return <span className="customer-whatsapp-action" title={href ? 'Elegí el mensaje que querés enviar al cliente' : 'Agregá un teléfono válido desde Editar cliente, incluyendo el código de área o país.'} onClick={(event) => event.stopPropagation()}><Dropdown trigger={['click']} disabled={!href || sharing} menu={{ onClick: ({ domEvent }) => domEvent.stopPropagation(), items: [
    { key: 'thanks', icon: <SmileOutlined />, label: desktop && includeHistory ? 'Agradecer la visita' : <a href={thanksHref || undefined} target="_blank" rel="noopener noreferrer">Agradecer la visita</a>, onClick: desktop && includeHistory ? () => { void shareHistory(true); } : undefined },
    ...(desktop ? [{ key: 'history', icon: <HistoryOutlined />, label: 'Enviar historial de servicios', disabled: !desktopStatus?.historyEnabled, title: !desktopStatus?.historyEnabled ? 'El administrador debe habilitar el historial online y QR' : undefined, onClick: () => { void shareHistory(); } }] : []),
    { key: 'reminder', icon: <BellOutlined />, label: <a href={href || undefined} target="_blank" rel="noopener noreferrer">Recordar próximo servicio</a> },
  ] }}><Button className="customer-whatsapp-button" icon={<WhatsAppOutlined />} loading={sharing} disabled={!href || sharing} aria-label={`Enviar WhatsApp al cliente de patente ${vehicle.patente}`}>WhatsApp <DownOutlined /></Button></Dropdown></span>;
}
