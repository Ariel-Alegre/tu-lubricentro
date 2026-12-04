const { randomUUID, createHash } = require('crypto');
const fail = (status, message) => Object.assign(new Error(message), { status });
const uuid = (value) => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
const paymentMethods = new Set(['efectivo', 'transferencia', 'debito', 'credito', 'mercado_pago', 'otro']);
const cents = (price) => { const [whole, decimal = ''] = price.split('.'); return BigInt(whole) * 100n + BigInt(decimal.padEnd(2, '0')); };
const money = (value) => `${value / 100n}.${String(value % 100n).padStart(2, '0')}`;
const columns = 'id, fecha, total, metodo_pago AS "metodoPago", items';

const schema = `CREATE TABLE IF NOT EXISTS lubricentro_ventas (
  id UUID PRIMARY KEY,
  lubricentro_id UUID NOT NULL REFERENCES panel_lubricentros(id) ON DELETE CASCADE,
  solicitud_id UUID NOT NULL,
  request_hash TEXT NOT NULL,
  fecha TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  total NUMERIC(12,2) NOT NULL CHECK (total >= 0),
  metodo_pago VARCHAR(32) NOT NULL CHECK (metodo_pago IN ('efectivo','transferencia','debito','credito','mercado_pago','otro')),
  items JSONB NOT NULL,
  UNIQUE (lubricentro_id, solicitud_id)
);
CREATE INDEX IF NOT EXISTS lubricentro_ventas_fecha_idx ON lubricentro_ventas(lubricentro_id, fecha DESC, id DESC);`;

function normalizeSale(body) {
  if (!body || !uuid(body.solicitudId) || !paymentMethods.has(body.metodoPago) || !Array.isArray(body.items) || !body.items.length || body.items.length > 100) throw fail(400, 'Agregá productos o servicios y elegí un método de pago válido');
  const ids = new Set();
  const items = body.items.map((item) => {
    if (item?.type === 'service') {
      if (!uuid(item.serviceId) || typeof item.nombre !== 'string' || !item.nombre.trim() || item.nombre.length > 120 || !Number.isInteger(item.cantidad) || item.cantidad < 1 || item.cantidad > 1000000 || typeof item.precio !== 'string' || !/^\d{1,10}(\.\d{1,2})?$/.test(item.precio)) throw fail(400, 'Ingresá una descripción, cantidad e importe válidos para el servicio manual');
      const serviceId = item.serviceId.toLowerCase();
      if (ids.has(`service:${serviceId}`)) throw fail(400, 'Cada servicio debe aparecer una sola vez en la venta');
      ids.add(`service:${serviceId}`);
      return { type: 'service', serviceId, nombre: item.nombre.trim(), cantidad: item.cantidad, precio: money(cents(item.precio)) };
    }
    if (item?.type !== undefined && item.type !== 'product') throw fail(400, 'Tipo de ítem inválido');
    if (!item || !uuid(item.productId) || !Number.isInteger(item.cantidad) || item.cantidad < 1 || item.cantidad > 1000000 || typeof item.precio !== 'string' || !/^\d{1,10}(\.\d{1,2})?$/.test(item.precio)) throw fail(400, 'Revisá los productos, cantidades y precios de la venta');
    if (item.precioManual !== undefined && typeof item.precioManual !== 'boolean') throw fail(400, 'Indicá si el precio fue modificado para esta venta');
    const productId = item.productId.toLowerCase();
    if (ids.has(productId)) throw fail(400, 'Cada producto debe aparecer una sola vez en la venta');
    ids.add(productId);
    return { productId, cantidad: item.cantidad, precio: money(cents(item.precio)), ...(item.precioManual ? { precioManual: true } : {}) };
  }).sort((a, b) => (a.productId || `service:${a.serviceId}`).localeCompare(b.productId || `service:${b.serviceId}`));
  return { solicitudId: body.solicitudId.toLowerCase(), metodoPago: body.metodoPago, items };
}

function methods({ database, transaction }) {
  return {
    async listSales(ownerId, page = 1) {
      const db = await database();
      const total = Number((await db.query('SELECT COUNT(*) AS total FROM lubricentro_ventas WHERE lubricentro_id=$1', [ownerId])).rows[0].total);
      const rows = (await db.query(`SELECT ${columns} FROM lubricentro_ventas WHERE lubricentro_id=$1 ORDER BY fecha DESC, id DESC LIMIT 20 OFFSET $2`, [ownerId, (page - 1) * 20])).rows;
      return { rows, total, page, pageSize: 20 };
    },
    async createSale(account, data) {
      return transaction(async (client) => {
        const active = (await client.query("SELECT id FROM panel_lubricentros WHERE id=$1 AND estado='Activo' AND auth_version=$2 FOR UPDATE", [account.id, account.auth_version])).rows[0];
        if (!active) throw fail(403, 'Tu acceso cambió. Volvé a iniciar sesión.');
        const hash = createHash('sha256').update(JSON.stringify({ metodoPago: data.metodoPago, items: data.items })).digest('hex');
        const previous = (await client.query(`SELECT ${columns}, request_hash FROM lubricentro_ventas WHERE lubricentro_id=$1 AND solicitud_id=$2`, [account.id, data.solicitudId])).rows[0];
        if (previous) {
          if (previous.request_hash !== hash) throw fail(409, 'Esta confirmación ya corresponde a otra venta. Revisá el historial.');
          const { request_hash, ...sale } = previous;
          return { sale, created: false };
        }
        const productItems = data.items.filter((item) => item.type !== 'service');
        const products = productItems.length ? (await client.query('SELECT id, nombre, barcode, marca, modelo, compatibilidad, precio, stock FROM lubricentro_productos WHERE lubricentro_id=$1 AND id=ANY($2::uuid[]) ORDER BY id FOR UPDATE', [account.id, productItems.map((item) => item.productId)])).rows : [];
        if (products.length !== productItems.length) throw fail(409, 'Algún producto ya no está disponible en tu lubricentro. Revisá la venta.');
        let total = 0n;
        const items = data.items.map((item) => {
          if (item.type === 'service') {
            const subtotal = cents(item.precio) * BigInt(item.cantidad); total += subtotal;
            return { ...item, subtotal: money(subtotal) };
          }
          const product = products.find((p) => p.id === item.productId);
          if (product.stock < item.cantidad) throw fail(409, `Stock insuficiente para ${product.nombre}. Disponible: ${product.stock}.`);
          if (!item.precioManual && cents(product.precio) !== cents(item.precio)) throw fail(409, `Cambió el precio de ${product.nombre}. Actualizá los precios antes de confirmar.`);
          const subtotal = cents(item.precio) * BigInt(item.cantidad); total += subtotal;
          return { productId: product.id, nombre: product.nombre, barcode: product.barcode, marca: product.marca, modelo: product.modelo, compatibilidad: product.compatibilidad, precio: item.precio, cantidad: item.cantidad, subtotal: money(subtotal), ...(item.precioManual ? { precioManual: true, precioCatalogo: product.precio } : {}) };
        });
        if (total > 999999999999n) throw fail(400, 'El total de la venta supera el importe permitido');
        for (const item of items) if (item.type !== 'service') await client.query('UPDATE lubricentro_productos SET stock=stock-$1 WHERE lubricentro_id=$2 AND id=$3', [item.cantidad, account.id, item.productId]);
        const sale = (await client.query(`INSERT INTO lubricentro_ventas (id,lubricentro_id,solicitud_id,request_hash,total,metodo_pago,items) VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb) RETURNING ${columns}`, [randomUUID(), account.id, data.solicitudId, hash, money(total), data.metodoPago, JSON.stringify(items)])).rows[0];
        return { sale, created: true };
      });
    },
  };
}
module.exports = { schema, methods, normalizeSale };
