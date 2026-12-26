const { Router } = require('express');
const { randomBytes, scrypt } = require('crypto');
const { promisify } = require('util');
const { requireAdmin } = require('./admin');
const store = require('../lubricentros-store');
const { validSlug } = require('../slug');
const { revokeTenant, publishProfileChange, publishRootChange, publishDesktopAccess } = require('../realtime');
const deriveKey = promisify(scrypt);
const router = Router();
router.use(requireAdmin);

function fail(res, error) {
  if (error.code === '23505') return res.status(409).json({ message: error.constraint && error.constraint.includes('slug') ? 'Esa dirección ya pertenece a otro lubricentro' : 'Ya existe un lubricentro con ese correo' });
  if (error.status === 503) return res.status(503).json({ message: error.message });
  console.error('Error de almacenamiento de lubricentros:', error.code || error.name);
  return res.status(503).json({ message: 'No se pudo guardar o consultar el lubricentro. Revisá la conexión a PostgreSQL.' });
}

router.get('/', async (req, res) => {
  try { res.json(await store.list()); } catch (error) { fail(res, error); }
});

async function save(req, res) {
  const editing = Boolean(req.params.id);
  if (editing && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(req.params.id)) {
    return res.status(400).json({ message: 'Identificador inválido' });
  }
  const body = req.body || {};
  const data = {};
  for (const field of ['nombre', 'email', 'telefono', 'responsable']) {
    if (typeof body[field] !== 'string' || !body[field].trim() || body[field].length > 320) {
      return res.status(400).json({ message: 'Completá los datos del lubricentro' });
    }
    data[field] = body[field].trim();
  }
  for (const field of ['direccion', 'ciudad', 'provincia']) {
    if (body[field] === undefined) continue;
    if (typeof body[field] !== 'string' || body[field].length > 320) return res.status(400).json({ message: 'La ubicación no es válida' });
    data[field] = body[field].trim();
  }
  data.email = data.email.toLowerCase();
  if (!validSlug(body.slug)) return res.status(400).json({ message: 'Ingresá una dirección única de 2 a 63 caracteres: letras minúsculas, números y guiones. Evitá nombres reservados como login o api.' });
  data.slug = body.slug;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) return res.status(400).json({ message: 'Ingresá un correo válido' });
  const changePassword = !editing || (body.password !== undefined && body.password !== '');
  if (changePassword && (typeof body.password !== 'string' || body.password.length < 6 || body.password.length > 128)) {
    return res.status(400).json({ message: 'La contraseña debe tener entre 6 y 128 caracteres' });
  }
  try {
    let passwordHash = null;
    if (changePassword) {
      const salt = randomBytes(16).toString('hex');
      const hash = await deriveKey(body.password, salt, 64);
      passwordHash = `scrypt:${salt}:${hash.toString('hex')}`;
    }
    const record = editing ? await store.update(req.params.id, data, passwordHash) : await store.create(data, passwordHash);
    if (!record) return res.status(404).json({ message: 'Lubricentro no encontrado' });
    if (editing) revokeTenant(record.id);
    publishDesktopAccess(record);
    publishProfileChange(record.id, record.slug, record.estado === 'Activo');
    publishRootChange();
    res.status(editing ? 200 : 201).json(record);
  } catch (error) { fail(res, error); }
}

router.post('/', save);
router.put('/:id', save);

router.patch('/:id/desktop', async (req, res) => {
  const { desktopEnabled, desktopHistoryEnabled } = req.body || {};
  if (!require('../desktop-history').uuid.test(req.params.id) || typeof desktopEnabled !== 'boolean' || typeof desktopHistoryEnabled !== 'boolean' || (!desktopEnabled && desktopHistoryEnabled)) return res.status(400).json({ message: 'Elegí el acceso de escritorio y del historial online' });
  try {
    const record = await store.setDesktopAccess(req.params.id, desktopEnabled, desktopHistoryEnabled);
    if (!record) return res.status(404).json({ message: 'Lubricentro no encontrado' });
    publishProfileChange(record.id, record.slug);
    publishDesktopAccess(record);
    publishRootChange();
    res.json(record);
  } catch (cause) { fail(res, cause); }
});

router.patch('/:id/estado', async (req, res) => {
  const estado = req.body && req.body.estado;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(req.params.id) || !['Activo', 'Inactivo'].includes(estado)) {
    return res.status(400).json({ message: 'Estado o identificador inválido' });
  }
  try {
    const record = await store.updateStatus(req.params.id, estado);
    if (!record) return res.status(404).json({ message: 'Lubricentro no encontrado' });
    if (estado === 'Inactivo') revokeTenant(record.id);
    publishDesktopAccess(record);
    publishProfileChange(record.id, record.slug, estado === 'Activo');
    publishRootChange();
    res.json(record);
  } catch (error) { fail(res, error); }
});

module.exports = router;
