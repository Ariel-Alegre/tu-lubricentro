const { createHash, randomBytes } = require('node:crypto');
function createHistorySync({ db, store, cloud, credentials, saveStatus }) {
  const controller = new AbortController();
  let running, rerun = false, stopped = false;
  let revision = 0, completed = -1, accessRevision = 0;
  let state = { historyEnabled: false, planDisabled: false, online: false, pending: true, lastSync: null, message: 'Verificando historial online...' };
  const status = () => ({ ...state });
  async function run() {
    const accessAtStart = accessRevision;
    const credential = credentials();
    if (stopped) return status();
    if (!credential) {
      state = { ...state, historyEnabled: false, online: false, pending: true, message: 'Vinculá el historial online desde la aplicación para compartirlo con tus clientes.' };
      return status();
    }
    try {
      const remote = await cloud('/status', credential.token, undefined, { signal: controller.signal });
      if (stopped || accessAtStart !== accessRevision) return status();
      state = { ...state, historyEnabled: remote.historyEnabled, planDisabled: !remote.historyEnabled, online: true, message: remote.historyEnabled ? 'Sincronizando historial...' : 'Hablá con tu proveedor y actualizá tu plan para habilitar el historial online, QR y WhatsApp.' };
      if (!remote.historyEnabled) return status();
      if (completed === revision) { state.pending = false; state.message = 'Historial online actualizado'; return status(); }
      const currentRevision = revision;
      const owner = await store.findAccountById(credential.accountId);
      if (!owner) throw new Error('No se encontró el comercio local');
      const vehicles = (await db.query('SELECT id, patente, history_token FROM lubricentro_vehiculos WHERE lubricentro_id=$1 ORDER BY id', [owner.id])).rows;
      for (const vehicle of vehicles) {
        if (stopped || accessAtStart !== accessRevision) return status();
        if (!vehicle.history_token) {
          vehicle.history_token = randomBytes(32).toString('hex');
          await db.query('UPDATE lubricentro_vehiculos SET history_token=$1 WHERE id=$2 AND lubricentro_id=$3', [vehicle.history_token, vehicle.id, owner.id]);
        }
        const history = await store.publicCustomerHistoryByPlate(owner.slug, vehicle.patente);
        if (!history) continue;
        const payload = { vehicleId: vehicle.id, token: vehicle.history_token, patente: history.patente, marca: history.marca, modelo: history.modelo, visitas: history.visitas };
        const hash = createHash('sha256').update(JSON.stringify(payload)).digest('hex');
        const previous = (await db.query('SELECT fingerprint FROM desktop_sync_state WHERE vehicle_id=$1', [vehicle.id])).rows[0];
        if (previous?.fingerprint === hash) continue;
        if (stopped || accessAtStart !== accessRevision) return status();
        await cloud('/history', credential.token, payload, { signal: controller.signal });
        await db.query('INSERT INTO desktop_sync_state(vehicle_id,fingerprint) VALUES($1,$2) ON CONFLICT(vehicle_id) DO UPDATE SET fingerprint=$2', [vehicle.id, hash]);
      }
      if (stopped || accessAtStart !== accessRevision) return status();
      completed = currentRevision;
      state = { ...state, pending: completed !== revision, lastSync: new Date().toISOString(), message: 'Historial online actualizado' };
    } catch (cause) {
      if (stopped || accessAtStart !== accessRevision) return status();
      const revoked = cause.status === 401 || cause.status === 403;
      const invalid = cause.status === 400 || cause.status === 409;
      state = { ...state, online: invalid, pending: true, ...(revoked ? { historyEnabled: false } : {}), message: revoked ? 'Historial online deshabilitado. Revisá el acceso con el administrador.' : invalid ? cause.message : 'Sin Internet: tus datos están guardados en esta PC. El historial se actualizará al reconectar.' };
    } finally { saveStatus?.(status()); }
    return status();
  }
  function sync() {
    if (running) { rerun = true; return running; }
    running = (async () => { do { rerun = false; await run(); } while (rerun && !stopped); return status(); })().finally(() => { running = null; });
    return running;
  }
  return {
    sync, status,
    applyAccess(access) {
      if (stopped) return;
      accessRevision++;
      const enabled = access.available && access.historyEnabled;
      state = { ...state, historyEnabled: enabled, planDisabled: access.available && !enabled, online: access.available, pending: true,
        message: enabled ? 'Sincronizando historial...' : 'Hablá con tu proveedor y actualizá tu plan para habilitar el historial online, QR y WhatsApp.' };
      saveStatus?.(status());
      if (enabled) void sync();
    },
    markDirty() { revision++; state.pending = true; },
    async stop() { stopped = true; controller.abort(); if (running) await running; },
  };
}
module.exports = { createHistorySync };
