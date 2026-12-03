function normalizeProductPricing(body) {
  if (body.costo === undefined && body.porcentaje === undefined) return {};
  if (body.costo == null && body.porcentaje == null) return { costo: null, porcentaje: null };
  const valid = (value, digits) => ['string', 'number'].includes(typeof value) && new RegExp(`^\\d{1,${digits}}(\\.\\d{1,2})?$`).test(String(value));
  if (!valid(body.costo, 10) || !valid(body.porcentaje, 4)) throw new Error('Ingresá un costo válido y un porcentaje entre 0 y 9999,99, con hasta dos decimales');
  const scaled = (value) => { const [whole, fraction = ''] = String(value).split('.'); return BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0')); };
  const cents = (scaled(body.costo) * (10000n + scaled(body.porcentaje)) + 5000n) / 10000n;
  if (cents > 999999999999n) throw new Error('El precio de venta calculado supera el máximo permitido');
  return { costo: String(body.costo), porcentaje: String(body.porcentaje), precio: `${cents / 100n}.${String(cents % 100n).padStart(2, '0')}` };
}
module.exports = { normalizeProductPricing };
