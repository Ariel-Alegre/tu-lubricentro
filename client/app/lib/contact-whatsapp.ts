export const contactPhone = '5491161361408';
export const contactWhatsApp = `https://wa.me/${contactPhone}`;
export function trialRequestUrl(details: { nombre: string; comercio: string; ciudad: string; email: string; mensaje: string }) {
  const text = ['Hola, quiero probar Tu Lubricentro gratis por 7 días.', '', `Nombre: ${details.nombre.trim()}`, `Lubricentro: ${details.comercio.trim()}`, ...(details.ciudad.trim() ? [`Ciudad: ${details.ciudad.trim()}`] : []), ...(details.email.trim() ? [`Correo: ${details.email.trim()}`] : []), ...(details.mensaje.trim() ? ['', `Consulta: ${details.mensaje.trim()}`] : [])].join('\n');
  return `${contactWhatsApp}?text=${encodeURIComponent(text)}`;
}

export function contactMessageUrl(nombre: string, comercio: string, mensaje: string) {
  const text = ['Hola, quiero consultar sobre Tu Lubricentro.', '', `Nombre: ${nombre.trim()}`, ...(comercio.trim() ? [`Lubricentro: ${comercio.trim()}`] : []), '', mensaje.trim()].join('\n');
  return `${contactWhatsApp}?text=${encodeURIComponent(text)}`;
}
