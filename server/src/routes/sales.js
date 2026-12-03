const { Router } = require('express');
const { requireTenant } = require('../tenant-auth');
const store = require('../lubricentros-store');
const { normalizeSale } = require('../sales-store');
const { publishProfileChange } = require('../realtime');
const router = Router({ mergeParams: true });
router.use(requireTenant);
function error(res, cause) { res.status(cause.status || 503).json({ message: cause.status ? cause.message : 'No se pudo completar la operación. Reintentá con la misma venta.' }); }
router.get('/', async (req, res) => {
  const page = Number(req.query.page ?? 1);
  if (!Number.isInteger(page) || page < 1 || page > 1000000) return res.status(400).json({ message: 'Página inválida' });
  try { res.set('Cache-Control', 'no-store').json(await store.listSales(req.tenant.id, page)); } catch (cause) { error(res, cause); }
});
router.post('/', async (req, res) => {
  try {
    const result = await store.createSale(req.tenant, normalizeSale(req.body));
    if (result.created) publishProfileChange(req.tenant.id, req.tenant.slug, true, 'products');
    res.status(result.created ? 201 : 200).set('Cache-Control', 'no-store').json({ sale: result.sale });
  } catch (cause) { error(res, cause); }
});
module.exports = router;
