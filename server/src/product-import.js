const { normalizeProductDetails } = require('./product-details');
function normalizeImport(rows, { ids = new Set(), offset = 0 } = {}) {
  if (!Array.isArray(rows) || !rows.length) throw new Error('El archivo debe contener al menos un producto');
  return rows.map((row, index) => {
    const fail = (message) => { throw new Error(`Fila ${offset + index + 2}: ${message}`); };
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

async function* normalizeImportStream(source) {
  const decoder = new (require('node:string_decoder').StringDecoder)('utf8');
  const ids = new Set(); let pending = '', bytes = 0, count = 0;
  const fail = (status, message) => Object.assign(new Error(message), { status });
  function row(line) {
    if (Buffer.byteLength(line) > 64 * 1024) throw fail(400, `Fila ${count + 2}: los datos del producto son demasiado largos`);
    let value;
    try { value = JSON.parse(line); } catch { throw fail(400, `Fila ${count + 2}: datos inválidos`); }
    try { const product = normalizeImport([value], { ids, offset: count })[0]; count++; return product; }
    catch (error) { error.status = 400; throw error; }
  }
  const chunks = typeof source.iterator === 'function' ? source.iterator({ destroyOnReturn: false }) : source;
  for await (const chunk of chunks) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    bytes += buffer.length;
    if (bytes > 100 * 1024 * 1024) throw fail(413, 'Los datos de los productos superan los 100 MB por envío');
    pending += decoder.write(buffer);
    let end;
    while ((end = pending.indexOf('\n')) >= 0) {
      const line = pending.slice(0, end); pending = pending.slice(end + 1);
      if (line.trim()) yield row(line);
    }
    if (Buffer.byteLength(pending) > 64 * 1024) throw fail(400, `Fila ${count + 2}: los datos del producto son demasiado largos`);
  }
  pending += decoder.end();
  if (pending.trim()) yield row(pending);
  if (!count) throw fail(400, 'El archivo debe contener al menos un producto');
}
module.exports = { normalizeImport, normalizeImportStream };
