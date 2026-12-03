const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizeProductPricing } = require('../src/product-pricing');

test('precio de venta: recargo sobre costo, centavos y límites', async () => {
  const { calculateSalePrice } = await import('../../client/app/lib/products.ts');
  for (const [costo, porcentaje, precio] of [['1000', '50', '1500.00'], ['100', '0', '100.00'], ['0', '50', '0.00'], ['0.01', '50', '0.02'], ['1234.56', '12.5', '1388.88'], ['9999999999.99', '0', '9999999999.99']]) {
    assert.equal(normalizeProductPricing({ costo, porcentaje }).precio, precio);
    assert.equal(calculateSalePrice(costo, porcentaje), precio);
  }
  assert.deepEqual(normalizeProductPricing({}), {});
  assert.deepEqual(normalizeProductPricing({ costo: null, porcentaje: null }), { costo: null, porcentaje: null });
  for (const body of [{ costo: '-1', porcentaje: '50' }, { costo: '10', porcentaje: '-5' }, { costo: true, porcentaje: 50 }, { costo: '10' }, { costo: '10', porcentaje: '1.234' }, { costo: '9999999999.99', porcentaje: '50' }]) assert.throws(() => normalizeProductPricing(body));
  assert.equal(calculateSalePrice('9999999999.99', '50'), null);
});
