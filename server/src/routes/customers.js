const { Router } = require('express');
const store = require('../lubricentros-store');
const { requireTenant } = require('../tenant-auth');
const { publishCustomersChange } = require('../realtime');
const { payment } = require('../visit-payment');
const router = Router({ mergeParams: true });
router.use(requireTenant);
const validId = (value) => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
function plate(value) {
  if (typeof value !== 'string' || value.length > 20) return null;
  const normalized = value.toUpperCase().replace(/[\s-]/g, '');
  return /^[A-Z0-9]{5,10}$/.test(normalized) ? normalized : null;
}
function error(res, cause) {
  res.status(cause.status || (cause.code === '23505' ? 409 : 503)).json({ message: cause.status ? cause.message : cause.code === '23505' ? 'La patente o el servicio ya están registrados' : 'No se pudieron guardar o consultar los clientes' });
}
function text(value, max, required = false) { return typeof value === 'string' && value.length <= max && (!required || Boolean(value.trim())); }
function contactError(body) {
  if (body.nombre !== undefined && (!text(body.nombre, 120) || !/^[\p{L}\p{M} .’'-]*$/u.test(body.nombre))) return 'El nombre admite letras, espacios, puntos, apóstrofes y guiones, hasta 120 caracteres. No ingreses números.';
  if (body.telefono !== undefined && (!text(body.telefono, 40) || !/^[0-9+() -]*$/.test(body.telefono))) return 'El teléfono admite números, espacios, +, paréntesis y guiones, hasta 40 caracteres. No ingreses letras.';
  return null;
}
function visit(body) {
  if (body.tipoVehiculo !== undefined && !['auto', 'camioneta'].includes(body.tipoVehiculo)) throw Object.assign(new Error('Elegí Auto o Camioneta como tipo de vehículo'), { status: 400 });
  const { fecha, productos = [], kilometraje = null, observaciones = '', solicitudId, garantiaDias = null, cambioAceite = false } = body;
  if (typeof cambioAceite !== 'boolean') throw Object.assign(new Error('Indicá si el servicio incluye cambio de aceite'), { status: 400 });
  if (garantiaDias !== null && (!Number.isInteger(garantiaDias) || garantiaDias < 1 || garantiaDias > 3650)) {
    throw Object.assign(new Error('La garantía es opcional. Ingresá entre 1 y 3650 días enteros o dejala vacía.'), { status: 400 });
  }
  if (body.servicios !== undefined && (!Array.isArray(body.servicios) || !body.servicios.length || body.servicios.length > 12 || body.servicios.some((item) => !text(item, 120, true)))) {
    throw Object.assign(new Error('Elegí o escribí entre 1 y 12 servicios, de hasta 120 caracteres cada uno'), { status: 400 });
  }
  const servicio = body.servicios !== undefined ? [...new Set(body.servicios.map((item) => item.trim()))].join(' · ') : body.servicio;
  if (!validId(solicitudId) || typeof fecha !== 'string' || fecha.startsWith('0000') || !/^\d{4}-\d{2}-\d{2}$/.test(fecha || '') || !Number.isFinite(Date.parse(fecha)) || new Date(fecha).toISOString().slice(0, 10) !== fecha || !text(servicio, body.servicios !== undefined ? 1500 : 120, true) || !Array.isArray(productos) || productos.length > 12 || productos.some((item) => !text(item, 120, true)) || !text(observaciones, 1000) || (kilometraje !== null && (!Number.isInteger(kilometraje) || kilometraje < 0 || kilometraje > 10000000))) {
    throw Object.assign(new Error('Revisá la fecha, el servicio, los productos y el kilometraje'), { status: 400 });
  }
  const charge = payment(body);
  const manoObra = body.manoObra == null ? null : payment({ monto: body.manoObra }).monto;
  if (manoObra !== null && Number(manoObra) > Number(charge.monto)) throw Object.assign(new Error('La mano de obra no puede superar el monto total a cobrar'), { status: 400 });
  return { fecha, servicio: servicio.trim(), productos: [...new Set(productos.map((item) => item.trim()))], kilometraje, observaciones: observaciones.trim(), solicitudId, garantiaDias, cambioAceite, manoObra, tipoVehiculo: body.tipoVehiculo, ...charge };
}
router.get('/', async (req, res) => {
  try { res.set('Cache-Control', 'no-store').json(await store.listCustomers(req.tenant.id)); } catch (cause) { error(res, cause); }
});
router.get('/plate/:plate', async (req, res) => {
  const value = plate(req.params.plate);
  if (!value) return res.status(400).json({ message: 'Ingresá una patente válida, por ejemplo ABC123 o AB123CD' });
  try {
    const record = await store.customerByPlate(req.tenant.id, value);
    if (!record) return res.status(404).json({ message: 'La patente todavía no está registrada en tu lubricentro' });
    res.set('Cache-Control', 'no-store').json(record);
  } catch (cause) { error(res, cause); }
});
router.get('/vehicles/:id', async (req, res) => {
  if (!validId(req.params.id)) return res.status(400).json({ message: 'Vehículo inválido' });
  try {
    const record = await store.customerVehicle(req.tenant.id, req.params.id);
    if (!record) return res.status(404).json({ message: 'Vehículo no encontrado' });
    res.set('Cache-Control', 'no-store').json(record);
  } catch (cause) { error(res, cause); }
});
router.patch('/vehicles/:id', async (req, res) => {
  if (!validId(req.params.id)) return res.status(400).json({ message: 'Vehículo inválido' });
  const body = req.body || {};
  const invalidContact = contactError(body);
  if (invalidContact) return res.status(400).json({ message: invalidContact });
  const patente = body.patente === undefined ? undefined : plate(body.patente);
  if (body.tipoVehiculo !== undefined && !['auto', 'camioneta'].includes(body.tipoVehiculo)) return res.status(400).json({ message: 'Elegí Auto o Camioneta como tipo de vehículo' });
  if (!['nombre', 'telefono', 'patente', 'marca', 'modelo', 'tipoVehiculo'].some((key) => body[key] !== undefined) || patente === null || (body.nombre !== undefined && !text(body.nombre, 120)) || (body.telefono !== undefined && !text(body.telefono, 40)) || (body.marca !== undefined && !text(body.marca, 80)) || (body.modelo !== undefined && !text(body.modelo, 80))) return res.status(400).json({ message: 'Revisá la patente y los datos del cliente y del vehículo' });
  try {
    const record = await store.updateCustomerVehicle(req.tenant, req.params.id, { patente, nombre: body.nombre?.trim(), telefono: body.telefono?.trim(), marca: body.marca?.trim(), modelo: body.modelo?.trim(), tipoVehiculo: body.tipoVehiculo });
    publishCustomersChange(req.tenant.id, record.id);
    res.set('Cache-Control', 'no-store').json(record);
  } catch (cause) {
    if (cause.code === '23505') return res.status(409).json({ message: 'Esta patente ya está registrada en tu lubricentro. Elegí otra patente.' });
    error(res, cause);
  }
});
router.post('/', async (req, res) => {
  try {
    const body = req.body || {}; const patente = plate(body.patente);
    const invalidContact = contactError(body);
    if (invalidContact) return res.status(400).json({ message: invalidContact });
    const registrarServicio = body.registrarServicio === undefined ? true : body.registrarServicio;
    if (typeof registrarServicio !== 'boolean' || !validId(body.solicitudId) || (body.tipoVehiculo !== undefined && !['auto', 'camioneta'].includes(body.tipoVehiculo))) return res.status(400).json({ message: 'Revisá los datos del registro y el tipo de vehículo' });
    const data = registrarServicio ? visit(body) : { solicitudId: body.solicitudId, tipoVehiculo: body.tipoVehiculo, registrarServicio: false };
    const { clienteId, nombre = '', telefono = '', marca = '', modelo = '' } = body;
    if (!patente || !text(nombre, 120) || (clienteId && !validId(clienteId)) || !text(telefono, 40) || !text(marca, 80) || !text(modelo, 80)) return res.status(400).json({ message: 'Completá la patente y el cliente con datos válidos' });
    const record = await store.registerCustomerVehicle(req.tenant, { ...data, patente, clienteId: clienteId || null, nombre: nombre.trim(), telefono: telefono.trim(), marca: marca.trim(), modelo: modelo.trim() });
    publishCustomersChange(req.tenant.id, record.id);
    res.status(201).set('Cache-Control', 'no-store').json(record);
  } catch (cause) { error(res, cause); }
});
router.patch('/:id', async (req, res) => {
  if (!validId(req.params.id)) return res.status(400).json({ message: 'Cliente inválido' });
  const body = req.body || {};
  const invalidContact = contactError(body);
  if (invalidContact) return res.status(400).json({ message: invalidContact });
  if ((body.nombre === undefined && body.telefono === undefined) || (body.nombre !== undefined && !text(body.nombre, 120)) || (body.telefono !== undefined && !text(body.telefono, 40))) return res.status(400).json({ message: 'Ingresá un nombre de hasta 120 caracteres y un teléfono de hasta 40' });
  try {
    const record = await store.updateCustomer(req.tenant, req.params.id, { nombre: body.nombre?.trim(), telefono: body.telefono?.trim() });
    publishCustomersChange(req.tenant.id);
    res.set('Cache-Control', 'no-store').json(record);
  } catch (cause) { error(res, cause); }
});
router.post('/vehicles/:id/visits', async (req, res) => {
  if (!validId(req.params.id)) return res.status(400).json({ message: 'Vehículo inválido' });
  try {
    const record = await store.addCustomerVisit(req.tenant, req.params.id, visit(req.body || {}));
    publishCustomersChange(req.tenant.id, record.id);
    res.status(201).set('Cache-Control', 'no-store').json(record);
  } catch (cause) { error(res, cause); }
});
router.patch('/vehicles/:id/visits/:visitId', async (req, res) => {
  if (!validId(req.params.id) || !validId(req.params.visitId)) return res.status(400).json({ message: 'Servicio inválido' });
  try {
    const body = req.body || {};
    if (body.actualizarImportes !== undefined && typeof body.actualizarImportes !== 'boolean') return res.status(400).json({ message: 'Indicá si querés actualizar los importes del servicio' });
    const financial = body.actualizarImportes === true;
    const data = visit({ ...body, solicitudId: req.params.visitId, ...(financial ? {} : { monto: '0', manoObra: null, metodoPago: null }) });
    if (financial) {
      const previous = body.importesAnteriores;
      if (!previous || !['monto', 'manoObra', 'metodoPago'].every((key) => previous[key] === null || typeof previous[key] === 'string')) return res.status(400).json({ message: 'Actualizá el historial y volvé a abrir el servicio para editar sus importes' });
      data.importesAnteriores = previous;
    }
    if (req.body?.cambioAceite === undefined) delete data.cambioAceite;
    const record = await store.updateCustomerVisit(req.tenant, req.params.id, req.params.visitId, data);
    publishCustomersChange(req.tenant.id, record.id);
    res.set('Cache-Control', 'no-store').json(record);
  } catch (cause) { error(res, cause); }
});
router.post('/vehicles/:id/share', async (req, res) => {
  if (!validId(req.params.id)) return res.status(400).json({ message: 'Vehículo inválido' });
  try {
    const vehicle = await store.customerVehicle(req.tenant.id, req.params.id);
    if (!vehicle) return res.status(404).json({ message: 'Vehículo no encontrado' });
    res.set('Cache-Control', 'no-store').json({ slug: req.tenant.slug, patente: vehicle.patente });
  }
  catch (cause) { error(res, cause); }
});
router.post('/vehicles/:id/visits/:visitId/payment', async (req, res) => {
  if (!validId(req.params.id) || !validId(req.params.visitId)) return res.status(400).json({ message: 'Servicio inválido' });
  try {
    const record = await store.payCustomerVisit(req.tenant, req.params.id, req.params.visitId, payment(req.body || {}, true));
    publishCustomersChange(req.tenant.id, record.id);
    res.set('Cache-Control', 'no-store').json(record);
  } catch (cause) { error(res, cause); }
});
module.exports = router;
