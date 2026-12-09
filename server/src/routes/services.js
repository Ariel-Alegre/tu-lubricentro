const { Router } = require('express');
const { requireTenant } = require('../tenant-auth');
const store = require('../lubricentros-store');
const { publishProfileChange } = require('../realtime');
const router = Router({ mergeParams: true });
const serviceEmojis = new Set(['🔧', '🛢️', '🚗', '🔋', '⚙️', '🛞', '🧰', '💧', '❄️', '🧽']);
router.use(requireTenant);

router.get('/', async (req, res) => {
  try { res.set('Cache-Control', 'no-store').json(await store.listServices(req.tenant.id)); }
  catch { res.status(503).json({ message: 'No se pudieron cargar los servicios' }); }
});

async function save(req, res) {
  const { nombre, descripcion = '', emoji, precio, precioCamioneta } = req.body || {};
  for (const value of [precio, precioCamioneta]) if (value !== undefined && value !== null && !((typeof value === 'string' || typeof value === 'number') && /^\d{1,10}(\.\d{1,2})?$/.test(String(value)))) return res.status(400).json({ message: 'Ingresá precios de mano de obra entre 0 y 9999999999.99, con hasta dos decimales, o dejalos vacíos' });
  if (typeof nombre !== 'string' || !nombre.trim() || nombre.length > 120 || typeof descripcion !== 'string' || descripcion.length > 1000) {
    return res.status(400).json({ message: 'Ingresá un nombre de hasta 120 caracteres y una descripción de hasta 1000' });
  }
  if (req.params.id && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(req.params.id)) return res.status(400).json({ message: 'Identificador inválido' });
  if (emoji !== undefined && !serviceEmojis.has(emoji)) return res.status(400).json({ message: 'Elegí uno de los emojis disponibles para el servicio' });
  try {
    const data = { nombre: nombre.trim(), descripcion: descripcion.trim() };
    if (precio !== undefined) data.precio = precio === null ? null : String(precio);
    if (precioCamioneta !== undefined) data.precioCamioneta = precioCamioneta === null ? null : String(precioCamioneta);
    if (emoji !== undefined) data.emoji = emoji;
    else if (!req.params.id) data.emoji = '🔧';
    const record = req.params.id ? await store.updateService(req.tenant, req.params.id, data) : await store.createService(req.tenant, data);
    if (!record) return res.status(404).json({ message: 'No se encontró el servicio o tu acceso cambió' });
    publishProfileChange(req.tenant.id, req.tenant.slug, true, 'services');
    res.status(req.params.id ? 200 : 201).json(record);
  } catch { res.status(503).json({ message: 'No se pudo guardar el servicio' }); }
}
router.post('/', save);
router.put('/:id', save);
router.delete('/:id', async (req, res) => {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(req.params.id)) return res.status(400).json({ message: 'Identificador inválido' });
  try {
    const record = await store.deleteService(req.tenant, req.params.id);
    if (!record) return res.status(404).json({ message: 'Servicio no encontrado' });
    publishProfileChange(req.tenant.id, req.tenant.slug, true, 'services');
    res.json({ ok: true });
  } catch { res.status(503).json({ message: 'No se pudo eliminar el servicio' }); }
});
module.exports = router;
