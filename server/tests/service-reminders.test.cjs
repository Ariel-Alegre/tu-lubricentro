const test = require('node:test');
const assert = require('node:assert/strict');

test('compartir historial: enlace público por comercio y patente, sin importes ni codificación doble', async () => {
  const { customerHistoryWhatsAppLink, customerThankYouWhatsAppLink } = await import('../../client/app/lib/service-reminders.ts');
  const vehicle = { nombre: 'Iván Pérez', telefono: '1161234567', patente: 'AB123CD', marca: 'Ford', modelo: 'Fiesta', ultimaVisita: '2026-12-26', monto: '90000' };
  const url = new URL(customerHistoryWhatsAppLink(vehicle, 'Lubricentro de prueba', 'local-prueba'));
  assert.equal(url.origin, 'https://api.whatsapp.com');
  assert.equal(url.searchParams.get('phone'), '5491161234567');
  const text = url.searchParams.get('text');
  for (const value of ['Iván Pérez', 'Ford Fiesta', 'AB123CD', 'https://www.tulubricentro.com/local-prueba/AB123CD', '👋', '📋']) assert.ok(text.includes(value));
  for (const value of ['90000', 'localhost', '\uFFFD']) assert.equal(text.includes(value), false);
  assert.equal(url.href.includes('%25F0'), false);
  assert.equal(customerHistoryWhatsAppLink({ ...vehicle, telefono: '' }, 'Prueba', 'local-prueba'), null);
  const thanksWithoutHistory = new URL(customerThankYouWhatsAppLink(vehicle, 'Prueba', 'local-prueba', false)).searchParams.get('text');
  assert.equal(thanksWithoutHistory.includes('https://www.tulubricentro.com'), false);
});

test('recordatorios: seis meses calendario, fin de mes y fecha límite inclusiva', async () => {
  const { serviceStatus, lastServiceDate } = await import('../../client/app/lib/service-reminders.ts');
  for (const [last, today, state, dueDate] of [
    ['2026-06-04', '2026-12-04', 'normal', '2026-12-04'],
    ['2026-06-04', '2026-12-05', 'vencido', '2026-12-04'],
    ['2025-08-31', '2026-03-01', 'vencido', '2026-02-28'],
    ['2023-08-31', '2024-02-29', 'normal', '2024-02-29'],
    ['2026-03-31', '2026-10-01', 'vencido', '2026-09-30'],
    ['2026-12-31', '2027-06-30', 'normal', '2027-06-30'],
    ['2027-01-01', '2026-12-04', 'normal', '2027-07-01'],
  ]) assert.deepEqual(serviceStatus(last, today), { state, dueDate });
  for (const last of [null, '', '2026-02-30']) assert.deepEqual(serviceStatus(last, '2026-12-04'), { state: 'sin_servicios', dueDate: null });
  assert.equal(lastServiceDate({ ultimaVisita: '2026-11-04' }), '2026-11-04');
  assert.equal(lastServiceDate({ visitas: [{ fecha: '2026-11-04' }] }), '2026-11-04');
  assert.equal(serviceStatus('2026-06-04', '2026-12-05').state, 'vencido');
  assert.equal(serviceStatus('2026-12-05', '2026-12-05').state, 'normal', 'un nuevo servicio reinicia el plazo');
});

test('cambio de aceite: solo considera registros marcados y conserva la última visita general', async () => {
  const { lastOilChangeDate, lastServiceDate, serviceStatus } = await import('../../client/app/lib/service-reminders.ts');
  const vehicle = { ultimaVisita: '2026-12-07', visitas: [{ fecha: '2026-12-07', cambioAceite: false }, { fecha: '2026-01-07', cambioAceite: true }] };
  assert.equal(lastServiceDate(vehicle), '2026-12-07');
  assert.equal(lastOilChangeDate(vehicle), '2026-01-07');
  assert.equal(serviceStatus(lastOilChangeDate(vehicle), '2026-12-07').state, 'vencido');
  assert.equal(lastOilChangeDate({ ultimoCambioAceite: null, ...vehicle }), null);
  assert.equal(lastOilChangeDate({ ultimoCambioAceite: '2026-02-07', ...vehicle }), '2026-02-07');
  assert.equal(lastOilChangeDate({ visitas: [{ fecha: '2026-12-07' }] }), null);
  assert.equal(lastOilChangeDate({ visitas: [...vehicle.visitas, { fecha: '2026-11-07', cambioAceite: true }] }), '2026-11-07');
});

test('WhatsApp: teléfonos, mensaje personalizado y enlace sin envío automático', async () => {
  const { customerWhatsAppNumber, customerWhatsAppLink } = await import('../../client/app/lib/service-reminders.ts');
  for (const [phone, expected] of [['11 6136-1408', '5491161361408'], ['+54 9 11 6136-1408', '5491161361408'], ['+54 11 6136-1408', '5491161361408'], ['011 15 6136-1408', '5491161361408'], ['0054 9 11 6136-1408', '5491161361408'], ['+1 415 555 2671', '14155552671']]) assert.equal(customerWhatsAppNumber(phone), expected);
  for (const phone of ['', '123', 'teléfono inválido', '+12345678901234567890']) assert.equal(customerWhatsAppNumber(phone), null);
  const vehicle = { nombre: 'Juan Pérez', telefono: '1161361408', patente: 'AB123CD', marca: 'Ford', modelo: 'Fiesta', ultimaVisita: '2026-01-31' };
  const link = new URL(customerWhatsAppLink(vehicle, 'El Cano'));
  assert.equal(link.hostname, 'api.whatsapp.com'); assert.equal(link.pathname, '/send'); assert.equal(link.searchParams.get('phone'), '5491161361408');
  const message = link.searchParams.get('text');
  for (const text of ['Juan Pérez', 'El Cano', 'AB123CD', 'Ford Fiesta', '31/01/2026']) assert.ok(message.includes(text));
  assert.ok(message.startsWith('Hola, Juan Pérez 👋'));
  assert.ok(message.includes('🚗 *Tu vehículo:* Ford Fiesta\n🪪 *Patente:* AB123CD\n🔧 *Último servicio:* 31/01/2026'));
  assert.ok(message.endsWith('¡Gracias por confiar en nosotros! 🤝'));
  assert.equal(message.includes('\uFFFD'), false, 'no genera caracteres de reemplazo');
  for (const emoji of ['\u{1F44B}', '\u{1F697}', '\u{1FAAA}', '\u{1F527}', '\u{1F4C5}', '\u{1F91D}']) {
    assert.ok(link.href.includes(encodeURIComponent(emoji)), 'conserva el emoji en UTF-8 dentro del enlace');
    assert.ok(message.includes(emoji), 'recupera el emoji original al decodificar una sola vez');
  }
  assert.equal(link.href.includes('%EF%BF%BD'), false);
  assert.equal(link.href.includes('%25F0'), false, 'no codifica dos veces los emojis');
  assert.equal(message.includes('6 meses'), false, 'el contacto es independiente del vencimiento');
  const normal = new URL(customerWhatsAppLink({ ...vehicle, nombre: '', ultimaVisita: '2026-11-30' }, 'El Cano')).searchParams.get('text');
  assert.ok(normal.startsWith('Hola 👋 Te escribimos')); assert.ok(normal.includes('30/11/2026')); assert.equal(normal.includes('6 meses'), false);
  assert.ok(customerWhatsAppLink({ ...vehicle, ultimaVisita: null }, 'El Cano'), 'permite contactar incluso sin servicios previos');
  assert.equal(customerWhatsAppLink({ ...vehicle, telefono: '' }, 'El Cano'), null);
});

test('agradecimiento: mensaje profesional e historial del vehículo en su lubricentro', async () => {
  const { customerThankYouWhatsAppLink } = await import('../../client/app/lib/service-reminders.ts');
  const vehicle = { nombre: 'Iván Pérez', telefono: '1161361408', patente: 'HBW787', marca: 'VOLKSWAGEN', modelo: 'FOX', ultimaVisita: '2026-12-03' };
  const url = new URL(customerThankYouWhatsAppLink(vehicle, 'Lubricentro Elcano', 'lubricentro-elcano'));
  assert.equal(url.hostname, 'api.whatsapp.com'); assert.equal(url.searchParams.get('phone'), '5491161361408');
  const message = url.searchParams.get('text');
  for (const text of ['Hola, Iván Pérez 👋', '¡Gracias por elegir *Lubricentro Elcano*', 'VOLKSWAGEN FOX', 'HBW787', '03/12/2026', 'https://www.tulubricentro.com/lubricentro-elcano/HBW787']) assert.ok(message.includes(text), text);
  assert.equal(message.includes('\uFFFD'), false); assert.equal(url.href.includes('%25F0'), false);
  const secondShop = new URL(customerThankYouWhatsAppLink({ ...vehicle, nombre: '', ultimaVisita: null }, 'Lorenzo', 'lorenzo')).searchParams.get('text');
  assert.ok(secondShop.startsWith('Hola 👋')); assert.ok(secondShop.includes('/lorenzo/HBW787')); assert.equal(secondShop.includes('Fecha del último servicio'), false);
  assert.equal(customerThankYouWhatsAppLink({ ...vehicle, telefono: '' }, 'Elcano', 'lubricentro-elcano'), null);
  const detail = { ...vehicle, ultimaVisita: null, visitas: [{ fecha: '2026-12-04' }] };
  assert.ok(new URL(customerThankYouWhatsAppLink(detail, 'Elcano', 'lubricentro-elcano')).searchParams.get('text').includes('04/12/2026'));
});
