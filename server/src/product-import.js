const { normalizeProductDetails } = require('./product-details');
function normalizeImport(rows) {
  if (!Array.isArray(rows) || !rows.length || rows.length > 2000) throw new Error('Importá entre 1 y 2000 productos por archivo');
  const ids = new Set();
  return rows.map((row, index) => {
    const fail = (message) => { throw new Error(`Fila ${index + 2}: ${message}`); };
    if (!row || typeof row !== 'object') fail('producto inválido');
    const { id = '', nombre, descripcion = '', precio, stock, barcode } = row;
    if (barcode !== undefined && (typeof barcode !== 'string' || (barcode.trim() && !/^(?!.*[<>])[\p{L}\p{M}\p{N}\p{P}\p{S}]{1,64}$/u.test(barcode.trim())))) fail('código de etiqueta inválido');
    if (typeof id !== 'string' || (id && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))) fail('ID inválido');
    if (id && ids.has(id.toLowerCase())) fail('ID repetido');
    if (id) ids.add(id.toLowerCase());
    if (typeof nombre !== 'string' || !nombre.trim() || nombre.length > 120) fail('nombre obligatorio, máximo 120 caracteres');
    if (typeof descripcion !== 'string' || descripcion.length > 1000) fail('descripción de hasta 1000 caracteres');
    if (!['string', 'number'].includes(typeof precio) || !/^\d{1,10}(\.\d{1,2})?$/.test(String(precio))) fail('precio inválido, usá hasta dos decimales');
    if (!Number.isInteger(stock) || stock < 0 || stock > 2147483647) fail('stock inválido, usá unidades enteras desde 0');
    let details;
    try { details = normalizeProductDetails(row); } catch (error) { fail(error.message); }
    let pricing = {};
    if (row.costo !== undefined) {
      try { pricing = require('./product-pricing').normalizeProductPricing({ costo: row.costo, precio, pricingMode: 'sale' }); }
      catch (error) { fail(error.message); }
    }
    return { id: id.toLowerCase(), nombre: nombre.trim(), descripcion: descripcion.trim(), precio: String(precio), stock, ...(barcode !== undefined ? { barcode: barcode.trim().toUpperCase() } : {}), ...details, ...pricing };
  });
}
module.exports = { normalizeImport };
