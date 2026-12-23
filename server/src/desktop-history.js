// Contrato público de sincronización: jamás aceptar clientes, importes, ventas o stock.
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function invalid() { const error = new Error('El historial enviado no es válido'); error.status = 400; throw error; }
function text(value, max, optional = false) {
  if (optional && value == null) return '';
  if (typeof value !== 'string' || value.length > max) invalid();
  return value;
}
function publicSnapshot(input) {
  if (!input || !uuid.test(input.vehicleId) || !/^[a-f0-9]{64}$/.test(input.token || '') || !/^[A-Z0-9]{5,10}$/.test(input.patente || '') || !Array.isArray(input.visitas) || input.visitas.length > 2000) invalid();
  return {
    vehicleId: input.vehicleId, token: input.token, patente: input.patente,
    marca: text(input.marca, 120, true), modelo: text(input.modelo, 120, true),
    visitas: input.visitas.map((visit) => {
      if (!visit || !uuid.test(visit.id) || !/^\d{4}-\d{2}-\d{2}$/.test(visit.fecha || '') || !Array.isArray(visit.productos) || visit.productos.length > 200 || (visit.kilometraje != null && (!Number.isInteger(visit.kilometraje) || visit.kilometraje < 0)) || (visit.garantiaDias != null && (!Number.isInteger(visit.garantiaDias) || visit.garantiaDias < 0 || visit.garantiaDias > 3650))) invalid();
      return {
        id: visit.id, fecha: visit.fecha, servicio: text(visit.servicio, 4000),
        productos: visit.productos.map((product) => text(product, 320)),
        kilometraje: visit.kilometraje ?? null, observaciones: text(visit.observaciones, 1000, true), garantiaDias: visit.garantiaDias ?? null,
      };
    }),
  };
}
async function sharedDesktopVehicle(db, selector, value, plate) {
  const where = selector === 'token' ? 'h.history_token=$1' : 'l.slug=$1 AND h.patente=$2';
  return (await db.query(`SELECT h.vehicle_id AS "vehicleId", h.lubricentro_id AS "ownerId", l.nombre AS lubricentro, l.slug, h.payload AS "desktopPayload"
    FROM desktop_histories h JOIN panel_lubricentros l ON l.id=h.lubricentro_id
    WHERE ${where} AND l.estado='Activo' AND l.desktop_enabled AND l.desktop_history_enabled`, plate === undefined ? [value] : [value, plate])).rows[0];
}
module.exports = { uuid, publicSnapshot, sharedDesktopVehicle };
