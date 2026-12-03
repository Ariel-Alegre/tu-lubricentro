const limits = { marca: 80, modelo: 120, compatibilidad: 1000 };
function normalizeProductDetails(body) {
  const details = {};
  for (const [field, max] of Object.entries(limits)) {
    if (body[field] === undefined) continue;
    if (typeof body[field] !== 'string' || body[field].length > max) throw new Error(`${field === 'modelo' ? 'Modelo o referencia' : field === 'marca' ? 'Marca' : 'Compatibilidad'} debe ser texto de hasta ${max} caracteres`);
    details[field] = body[field].trim();
  }
  return details;
}
module.exports = { normalizeProductDetails };
