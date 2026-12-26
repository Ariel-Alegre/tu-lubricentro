const jwt = require('jsonwebtoken');
const store = require('./lubricentros-store');
const { uuid } = require('./desktop-history');
const issuer = 'tu-lubricentro', audience = 'desktop-history';

async function authenticateDesktop(token) {
  let payload;
  try {
    payload = jwt.verify(token, process.env.ADMIN_JWT_SECRET, { algorithms: ['HS256'], issuer, audience });
    if (payload.role !== 'desktop' || !uuid.test(payload.deviceId || '') || !uuid.test(payload.sub || '') || !Number.isInteger(payload.version)) throw new Error();
  } catch { throw Object.assign(new Error('Volvé a vincular el historial online desde la aplicación'), { status: 401 }); }
  const db = await store.initialize();
  const account = await store.findAccountById(payload.sub);
  const device = (await db.query('SELECT id FROM desktop_devices WHERE id=$1 AND lubricentro_id=$2 AND NOT revoked AND auth_version=$3', [payload.deviceId, payload.sub, payload.version])).rows[0];
  if (!device || !account || account.estado !== 'Activo' || !account.desktopEnabled) throw Object.assign(new Error('El acceso online del dispositivo está deshabilitado'), { status: 403 });
  return { account, device: { id: payload.deviceId, version: payload.version } };
}
function desktopAccess(account) {
  const available = Boolean(account.desktopEnabled && account.estado === 'Activo');
  return { available, historyEnabled: available && Boolean(account.desktopHistoryEnabled) };
}
module.exports = { authenticateDesktop, desktopAccess, issuer, audience };
