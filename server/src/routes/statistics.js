const { Router } = require('express');
const { requireTenant } = require('../tenant-auth');
const { normalizePeriod } = require('../statistics-store');
const store = require('../lubricentros-store');
const router = Router({ mergeParams: true });
router.use(requireTenant);
router.get('/', async (req, res) => {
  try {
    const period = normalizePeriod(req.query.from, req.query.to);
    res.set('Cache-Control','no-store').json(await store.statistics(req.tenant.id, period));
  } catch (error) { res.status(error.status || 503).json({ message: error.status ? error.message : 'No se pudieron consultar las estadísticas. Reintentá en unos momentos.' }); }
});
module.exports = router;
