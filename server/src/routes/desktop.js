const { Router } = require('express');
const jwt = require('jsonwebtoken');
const store = require('../lubricentros-store');
const { verifyPassword } = require('../tenant-auth');
const { uuid, publicSnapshot } = require('../desktop-history');
const { publishCustomersChange } = require('../realtime');
const router = Router();
const issuer = 'tu-lubricentro', audience = 'desktop-history';
function error(res, cause) {
  if (cause.code === '23505') return res.status(409).json({ message: 'Hay otra instalación con esa patente o referencia de historial. Revisá la vinculación con el administrador.' });
  return res.status(cause.status || 503).json({ message: cause.status ? cause.message : 'No se pudo conectar el historial online' });
}

router.post('/activate', async (req, res) => {
  const { email, password, deviceId } = req.body || {};
  if (typeof email !== 'string' || email.length > 320 || typeof password !== 'string' || password.length > 128 || !uuid.test(deviceId || '')) return res.status(400).json({ message: 'Completá el correo y la contraseña' });
  try {
    const account = await store.findAccountByEmail(email.trim().toLowerCase());
    if (!account || !await verifyPassword(password, account.password_hash)) return res.status(401).json({ message: 'Correo o contraseña incorrectos' });
    if (account.estado !== 'Activo' || !account.desktopEnabled) return res.status(403).json({ message: 'El administrador debe habilitar la versión de escritorio para este comercio' });
    const db = await store.initialize();
    // Un identificador de dispositivo nunca se puede trasladar a otro comercio.
    const device = (await db.query(`INSERT INTO desktop_devices(id,lubricentro_id) VALUES($1,$2)
      ON CONFLICT(id) DO UPDATE SET revoked=FALSE, auth_version=desktop_devices.auth_version+1 WHERE desktop_devices.lubricentro_id=EXCLUDED.lubricentro_id RETURNING id,auth_version`, [deviceId, account.id])).rows[0];
    if (!device) return res.status(409).json({ message: 'Este dispositivo pertenece a otro comercio' });
    const token = jwt.sign({ role: 'desktop', deviceId, version: device.auth_version }, process.env.ADMIN_JWT_SECRET, { algorithm: 'HS256', issuer, audience, subject: account.id });
    res.set('Cache-Control', 'no-store').json({ token, historyEnabled: account.desktopHistoryEnabled, account: { id: account.id, nombre: account.nombre, slug: account.slug, email: account.email, telefono: account.telefono, responsable: account.responsable } });
  } catch (cause) { error(res, cause); }
});
router.use(async (req, res, next) => {
  let payload;
  try {
    payload = jwt.verify((req.headers.authorization || '').replace(/^Bearer /, ''), process.env.ADMIN_JWT_SECRET, { algorithms: ['HS256'], issuer, audience });
    if (payload.role !== 'desktop' || !uuid.test(payload.deviceId || '') || !uuid.test(payload.sub || '') || !Number.isInteger(payload.version)) throw new Error();
  } catch { return res.status(401).json({ message: 'Volvé a vincular el historial online desde la aplicación' }); }
  try {
    const db = await store.initialize();
    const account = await store.findAccountById(payload.sub);
    const device = (await db.query('SELECT id FROM desktop_devices WHERE id=$1 AND lubricentro_id=$2 AND NOT revoked AND auth_version=$3', [payload.deviceId, payload.sub, payload.version])).rows[0];
    if (!device || !account || account.estado !== 'Activo' || !account.desktopEnabled) return res.status(403).json({ message: 'El acceso online del dispositivo está deshabilitado' });
    req.desktopAccount = account;
    req.desktopDevice = { id: payload.deviceId, version: payload.version };
    next();
  } catch (cause) { error(res, cause); }
});
router.get('/status', (req, res) => res.set('Cache-Control', 'no-store').json({ historyEnabled: req.desktopAccount.desktopHistoryEnabled, slug: req.desktopAccount.slug }));
router.put('/history', async (req, res) => {
  try {
    const snapshot = publicSnapshot(req.body);
    const db = await store.initialize();
    const client = await db.connect();
    try {
      await client.query('BEGIN');
      // La revocación y el guardado toman el mismo bloqueo: no hay escrituras después de desactivar.
      const active = (await client.query(`SELECT id FROM panel_lubricentros WHERE id=$1 AND estado='Activo' AND desktop_enabled AND desktop_history_enabled FOR UPDATE`, [req.desktopAccount.id])).rows[0];
      if (!active) { await client.query('ROLLBACK'); return res.status(403).json({ message: 'El historial online y QR está deshabilitado' }); }
      const device = (await client.query('SELECT id FROM desktop_devices WHERE id=$1 AND lubricentro_id=$2 AND NOT revoked AND auth_version=$3 FOR UPDATE', [req.desktopDevice.id, active.id, req.desktopDevice.version])).rows[0];
      if (!device) { await client.query('ROLLBACK'); return res.status(403).json({ message: 'El dispositivo fue desvinculado' }); }
      const { vehicleId, token, ...payload } = snapshot;
      await client.query(`INSERT INTO desktop_histories(lubricentro_id,vehicle_id,patente,history_token,payload) VALUES($1,$2,$3,$4,$5::jsonb)
        ON CONFLICT(lubricentro_id,vehicle_id) DO UPDATE SET patente=EXCLUDED.patente, history_token=EXCLUDED.history_token, payload=EXCLUDED.payload, updated_at=NOW()`, [active.id, vehicleId, payload.patente, token, JSON.stringify(payload)]);
      await client.query('COMMIT');
      publishCustomersChange(active.id, vehicleId);
      res.json({ ok: true });
    } catch (cause) { await client.query('ROLLBACK'); throw cause; }
    finally { client.release(); }
  } catch (cause) { error(res, cause); }
});
module.exports = router;
