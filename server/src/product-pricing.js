function normalizeProductPricing(body) {
  if (body.pricingMode !== undefined && !['sale', 'markup'].includes(body.pricingMode)) throw new Error('Modo de cálculo inválido');
  if (body.costo === undefined && body.porcentaje === undefined) return {};
  if (body.costo == null && body.porcentaje == null) return { costo: null, porcentaje: null };
  const valid = (value, digits) => ['string', 'number'].includes(typeof value) && new RegExp(`^\\d{1,${digits}}(\\.\\d{1,2})?$`).test(String(value));
  if (body.pricingMode === 'sale') {
    if (!valid(body.costo, 10) || !valid(body.precio, 10)) throw new Error('Ingresá un costo y un precio de venta válidos');
    const cents = (value) => { const [whole, fraction = ''] = String(value).split('.'); return BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0')); };
    const cost = cents(body.costo);
    if (cost === 0n) return { costo: String(body.costo), porcentaje: null, precio: String(body.precio) };
    const difference = cents(body.precio) - cost;
    const magnitude = difference < 0n ? -difference : difference;
    const percentage = (magnitude * 10000n + cost / 2n) / cost;
    if (percentage > 999999n) throw new Error('El porcentaje calculado supera el máximo de 9999,99%');
    return { costo: String(body.costo), precio: String(body.precio), porcentaje: `${difference < 0n && percentage !== 0n ? '-' : ''}${percentage / 100n}.${String(percentage % 100n).padStart(2, '0')}` };
  }
  if (!valid(body.costo, 10) || !valid(String(body.porcentaje).replace(/^-/, ''), 4) || Number(body.porcentaje) < -100) throw new Error('Ingresá un costo válido y un porcentaje entre -100 y 9999,99, con hasta dos decimales');
  const scaled = (value) => { const [whole, fraction = ''] = String(value).split('.'); return BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0')); };
  const percentage = String(body.porcentaje).startsWith('-') ? -scaled(String(body.porcentaje).slice(1)) : scaled(body.porcentaje);
  const cents = (scaled(body.costo) * (10000n + percentage) + 5000n) / 10000n;
  if (cents > 999999999999n) throw new Error('El precio de venta calculado supera el máximo permitido');
  return { costo: String(body.costo), porcentaje: String(body.porcentaje), precio: `${cents / 100n}.${String(cents % 100n).padStart(2, '0')}` };
}
module.exports = { normalizeProductPricing };
