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
  for (const body of [{ costo: '-1', porcentaje: '50' }, { costo: '10', porcentaje: '-101' }, { costo: true, porcentaje: 50 }, { costo: '10' }, { costo: '10', porcentaje: '1.234' }, { costo: '9999999999.99', porcentaje: '50' }]) assert.throws(() => normalizeProductPricing(body));
  assert.equal(calculateSalePrice('9999999999.99', '50'), null);
});

test('editar la venta calcula el porcentaje y conserva el precio exacto', async () => {
  const { calculateMarkup, calculateSalePrice } = await import('../../client/app/lib/products.ts');
  for (const [costo, precio, porcentaje] of [['1000', '1500', '50.00'], ['3', '4', '33.33'], ['100000', '100001', '0.00'], ['1000', '900', '-10.00'], ['1000', '0', '-100.00'], ['1000', '1000', '0.00']]) {
    assert.equal(calculateMarkup(costo, precio), porcentaje);
    assert.deepEqual(normalizeProductPricing({ costo, precio, porcentaje: '99', pricingMode: 'sale' }), { costo, precio, porcentaje });
  }
  assert.equal(calculateSalePrice('1000', '-10'), '900.00');
  assert.equal(calculateMarkup('0', '500'), null);
  assert.deepEqual(normalizeProductPricing({ costo: '0', precio: '500', porcentaje: null, pricingMode: 'sale' }), { costo: '0', precio: '500', porcentaje: null });
  for (const body of [{ costo: '0.01', precio: '1000' }, { costo: '1', precio: '-1' }, { costo: '1', precio: true }, { costo: '-1', precio: '10' }]) assert.throws(() => normalizeProductPricing({ ...body, pricingMode: 'sale' }));
});
