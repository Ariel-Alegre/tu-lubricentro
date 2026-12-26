import type { Vehicle } from './customers';
const formatDay = (value: string) => value.split('-').reverse().join('/');
const historyLink = (slug: string, plate: string) => `https://www.tulubricentro.com/${encodeURIComponent(slug)}/${encodeURIComponent(plate)}`;

export type ServiceState = 'normal' | 'vencido' | 'sin_servicios';
function parseDay(value?: string | null) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) return null;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value ? date : null;
}
export function serviceStatus(lastService?: string | null, referenceDay?: string) : { state: ServiceState; dueDate: string | null } {
  const last = parseDay(lastService), current = parseDay(referenceDay);
  if (!last || !current) return { state: 'sin_servicios', dueDate: null };
  const due = new Date(last.getTime());
  due.setUTCDate(1); due.setUTCMonth(due.getUTCMonth() + 6);
  const end = new Date(due.getTime()); end.setUTCMonth(end.getUTCMonth() + 1, 0);
  due.setUTCDate(Math.min(last.getUTCDate(), end.getUTCDate()));
  const dueDate = `${String(due.getUTCFullYear()).padStart(4, '0')}-${String(due.getUTCMonth() + 1).padStart(2, '0')}-${String(due.getUTCDate()).padStart(2, '0')}`;
  return { state: current.getTime() > due.getTime() ? 'vencido' : 'normal', dueDate };
}
export const lastServiceDate = (vehicle: Vehicle & { visitas?: { fecha: string }[] }) => vehicle.ultimaVisita ?? vehicle.visitas?.[0]?.fecha ?? null;

export function lastOilChangeDate(vehicle: Vehicle & { visitas?: { fecha: string; cambioAceite?: boolean }[] }) {
  if (vehicle.ultimoCambioAceite !== undefined) return vehicle.ultimoCambioAceite;
  return (vehicle.visitas ?? []).reduce<string | null>((last, visit) => visit.cambioAceite && parseDay(visit.fecha) && (!last || visit.fecha > last) ? visit.fecha : last, null);
}

export function customerWhatsAppNumber(phone: string): string | null {
  if (!phone || !/^[+\d\s().-]+$/.test(phone.trim())) return null;
  let digits = phone.replace(/\D/g, '');
  const international = phone.trim().startsWith('+') || digits.startsWith('00');
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.startsWith('54')) {
    let national = digits.slice(2);
    if (national.startsWith('9') && national.length === 11) return `54${national}`;
    national = national.replace(/^0/, '');
    if (national.length === 12) national = national.replace(/^(\d{2,4})15(\d{6,8})$/, '$1$2');
    return national.length === 10 ? `549${national}` : null;
  }
  if (!international) {
    digits = digits.replace(/^0/, '');
    if (digits.length === 12) digits = digits.replace(/^(\d{2,4})15(\d{6,8})$/, '$1$2');
    if (digits.length === 10) return `549${digits}`;
  }
  return /^[1-9]\d{9,14}$/.test(digits) ? digits : null;
}

export function customerWhatsAppLink(vehicle: Vehicle & { visitas?: { fecha: string }[] }, businessName: string): string | null {
  const phone = customerWhatsAppNumber(vehicle.telefono);
  if (!phone) return null;
  const last = lastServiceDate(vehicle);
  const greeting = `Hola${vehicle.nombre.trim() ? `, ${vehicle.nombre.trim()}` : ''} 👋 Te escribimos de *${businessName}*.`;
  const car = [vehicle.marca, vehicle.modelo].filter(Boolean).join(' ') || 'Sin marca o modelo registrado';
  const details = [`🚗 *Tu vehículo:* ${car}`, `🪪 *Patente:* ${vehicle.patente}`, ...(parseDay(last) ? [`🔧 *Último servicio:* ${formatDay(last!)}`] : [])].join('\n');
  const message = `${greeting}\n\n${details}\n\nEstamos a disposición para cualquier consulta o para coordinar tu próximo servicio. 📅\n\n¡Gracias por confiar en nosotros! 🤝`;
  // Abrir directamente el destino evita que el acortador reprocese el texto Unicode.
  return `https://api.whatsapp.com/send?phone=${phone}&text=${encodeURIComponent(message)}`;
}

export function customerThankYouWhatsAppLink(vehicle: Vehicle & { visitas?: { fecha: string }[] }, businessName: string, slug: string, includeHistory = true): string | null {
  const phone = customerWhatsAppNumber(vehicle.telefono);
  if (!phone) return null;
  const last = lastServiceDate(vehicle);
  const greeting = `Hola${vehicle.nombre.trim() ? `, ${vehicle.nombre.trim()}` : ''} 👋`;
  const car = [vehicle.marca, vehicle.modelo].filter(Boolean).join(' ') || 'Sin marca o modelo registrado';
  const historyUrl = historyLink(slug, vehicle.patente);
  const message = [
    greeting, '',
    `¡Gracias por elegir *${businessName}* para realizar el servicio de tu vehículo! 🔧`, '',
    `🚗 *Tu vehículo:* ${car}`,
    `🪪 *Patente:* ${vehicle.patente}`,
    ...(parseDay(last) ? [`📅 *Fecha del último servicio:* ${formatDay(last!)}`] : []), '',
    ...(includeHistory ? ['📋 *Consultá tu historial de servicios:*', historyUrl, '', 'En este enlace podés ver los trabajos realizados y consultar los próximos servicios que registremos para tu vehículo.', ''] : []),
    'Fue un gusto atenderte. ¡Gracias por confiar en nosotros! 🤝',
  ].join('\n');
  return `https://api.whatsapp.com/send?phone=${phone}&text=${encodeURIComponent(message)}`;
}

export function customerHistoryWhatsAppLink(vehicle: Vehicle & { visitas?: { fecha: string }[] }, businessName: string, slug: string): string | null {
  const phone = customerWhatsAppNumber(vehicle.telefono);
  if (!phone) return null;
  const car = [vehicle.marca, vehicle.modelo].filter(Boolean).join(' ');
  const message = [
    `Hola${vehicle.nombre.trim() ? `, ${vehicle.nombre.trim()}` : ''} 👋`, '',
    `Te compartimos el historial de servicios de tu vehículo en *${businessName}*. 🔧`, '',
    ...(car ? [`🚗 *Tu vehículo:* ${car}`] : []),
    `🪪 *Patente:* ${vehicle.patente}`, '',
    '📋 *Consultá tu historial:*', historyLink(slug, vehicle.patente), '',
    'En este enlace podés consultar los servicios realizados, los productos utilizados y las próximas visitas que registremos.', '',
    '¡Gracias por confiar en nosotros! 🤝',
  ].join('\n');
  return `https://api.whatsapp.com/send?phone=${phone}&text=${encodeURIComponent(message)}`;
}
