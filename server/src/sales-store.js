const { randomUUID, createHash } = require('crypto');
const fail = (status, message) => Object.assign(new Error(message), { status });
const uuid = (value) => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
const paymentMethods = new Set(['efectivo', 'transferencia', 'debito', 'credito', 'mercado_pago', 'otro']);
const cents = (price) => { const [whole, decimal = ''] = price.split('.'); return BigInt(whole) * 100n + BigInt(decimal.padEnd(2, '0')); };
const money = (value) => `${value / 100n}.${String(value % 100n).padStart(2, '0')}`;
const columns = 'id, fecha, total, metodo_pago AS "metodoPago", items, estado';
const states = new Set(['pagado', 'pendiente', 'cancelado']);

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
CREATE INDEX IF NOT EXISTS lubricentro_ventas_fecha_idx ON lubricentro_ventas(lubricentro_id, fecha DESC, id DESC);
ALTER TABLE lubricentro_ventas ADD COLUMN IF NOT EXISTS estado TEXT NOT NULL DEFAULT 'pagado' CHECK (estado IN ('pagado','pendiente','cancelado'));`;

function normalizeSale(body) {
  if (!body || !uuid(body.solicitudId) || !paymentMethods.has(body.metodoPago) || !Array.isArray(body.items) || !body.items.length || body.items.length > 100) throw fail(400, 'Agregá productos o servicios y elegí un método de pago válido');
  const estado = body.estado === undefined ? 'pagado' : body.estado;
  if (!['pagado', 'pendiente'].includes(estado)) throw fail(400, 'Elegí Pagado o Pendiente para registrar la venta');
  const ids = new Set();
  const items = body.items.map((item) => {
    if (item?.type === 'manual_product') {
      if (!uuid(item.manualId) || typeof item.nombre !== 'string' || !item.nombre.trim() || item.nombre.length > 120 || !Number.isInteger(item.cantidad) || item.cantidad < 1 || item.cantidad > 1000000 || typeof item.precio !== 'string' || !/^\d{1,10}(\.\d{1,2})?$/.test(item.precio)) throw fail(400, 'Ingresá un nombre, cantidad y precio válidos para la venta rápida');
      const manualId = item.manualId.toLowerCase();
      const hasCost = item.costoUnitario !== undefined && item.costoUnitario !== null && item.costoUnitario !== '';
      if (hasCost && (typeof item.costoUnitario !== 'string' || !/^\d{1,10}(\.\d{1,2})?$/.test(item.costoUnitario))) throw fail(400, 'Ingresá un costo unitario válido para la venta rápida');
      if (ids.has(`manual:${manualId}`)) throw fail(400, 'Cada producto manual debe aparecer una sola vez en la venta');
      ids.add(`manual:${manualId}`);
      return { type: 'manual_product', manualId, nombre: item.nombre.trim(), cantidad: item.cantidad, precio: money(cents(item.precio)), ...(hasCost ? { costoUnitario: money(cents(item.costoUnitario)) } : {}) };
    }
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
  }).sort((a, b) => (a.productId || (a.type === 'manual_product' ? `manual:${a.manualId}` : `service:${a.serviceId}`)).localeCompare(b.productId || (b.type === 'manual_product' ? `manual:${b.manualId}` : `service:${b.serviceId}`)));
  return { solicitudId: body.solicitudId.toLowerCase(), metodoPago: body.metodoPago, items, estado };
}

function normalizeSaleState(body) {
  if (!body || !states.has(body.estado) || !states.has(body.estadoAnterior)) throw fail(400, 'Elegí un estado válido para la venta');
  if (body.metodoPago !== undefined && (body.estado !== 'pagado' || !paymentMethods.has(body.metodoPago))) throw fail(400, 'Elegí un método de pago válido');
  return { estado: body.estado, estadoAnterior: body.estadoAnterior, metodoPago: body.metodoPago };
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
        // Mantener la huella de las ventas pagadas anteriores a los estados.
        const hash = createHash('sha256').update(JSON.stringify({ metodoPago: data.metodoPago, items: data.items, ...(data.estado === 'pendiente' ? { estado: data.estado } : {}) })).digest('hex');
        const previous = (await client.query(`SELECT ${columns}, request_hash FROM lubricentro_ventas WHERE lubricentro_id=$1 AND solicitud_id=$2`, [account.id, data.solicitudId])).rows[0];
        if (previous) {
          if (previous.request_hash !== hash) throw fail(409, 'Esta confirmación ya corresponde a otra venta. Revisá el historial.');
          const { request_hash, ...sale } = previous;
          return { sale, created: false };
        }
        const productItems = data.items.filter((item) => item.productId);
        const products = productItems.length ? (await client.query('SELECT id, nombre, barcode, marca, modelo, compatibilidad, precio, costo, stock FROM lubricentro_productos WHERE lubricentro_id=$1 AND id=ANY($2::uuid[]) ORDER BY id FOR UPDATE', [account.id, productItems.map((item) => item.productId)])).rows : [];
        if (products.length !== productItems.length) throw fail(409, 'Algún producto ya no está disponible en tu lubricentro. Revisá la venta.');
        let total = 0n;
        const items = data.items.map((item) => {
          if (item.type === 'service' || item.type === 'manual_product') {
            const subtotal = cents(item.precio) * BigInt(item.cantidad); total += subtotal;
            return { ...item, subtotal: money(subtotal) };
          }
          const product = products.find((p) => p.id === item.productId);
          if (product.stock < item.cantidad) throw fail(409, `Stock insuficiente para ${product.nombre}. Disponible: ${product.stock}.`);
          if (!item.precioManual && cents(product.precio) !== cents(item.precio)) throw fail(409, `Cambió el precio de ${product.nombre}. Actualizá los precios antes de confirmar.`);
          const subtotal = cents(item.precio) * BigInt(item.cantidad); total += subtotal;
          // El costo queda congelado en la venta, incluso si después cambia el catálogo.
          return { productId: product.id, nombre: product.nombre, barcode: product.barcode, marca: product.marca, modelo: product.modelo, compatibilidad: product.compatibilidad, precio: item.precio, cantidad: item.cantidad, subtotal: money(subtotal), ...(product.costo != null ? { costoUnitario: money(cents(product.costo)) } : {}), ...(item.precioManual ? { precioManual: true, precioCatalogo: product.precio } : {}) };
        });
        if (total > 999999999999n) throw fail(400, 'El total de la venta supera el importe permitido');
        for (const item of items) if (item.productId) await client.query('UPDATE lubricentro_productos SET stock=stock-$1 WHERE lubricentro_id=$2 AND id=$3', [item.cantidad, account.id, item.productId]);
        const sale = (await client.query(`INSERT INTO lubricentro_ventas (id,lubricentro_id,solicitud_id,request_hash,total,metodo_pago,items,estado) VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8) RETURNING ${columns}`, [randomUUID(), account.id, data.solicitudId, hash, money(total), data.metodoPago, JSON.stringify(items), data.estado || 'pagado'])).rows[0];
        return { sale, created: true };
      });
    },
    async updateSaleState(account, id, data) {
      return transaction(async (client) => {
        const active = (await client.query("SELECT id FROM panel_lubricentros WHERE id=$1 AND estado='Activo' AND auth_version=$2 FOR UPDATE", [account.id, account.auth_version])).rows[0];
        if (!active) throw fail(403, 'Tu acceso cambió. Volvé a iniciar sesión.');
        const current = (await client.query(`SELECT ${columns} FROM lubricentro_ventas WHERE lubricentro_id=$1 AND id=$2 FOR UPDATE`, [account.id, id])).rows[0];
        if (!current) throw fail(404, 'Venta no encontrada');
        const method = data.metodoPago || current.metodoPago;
        if (current.estado === data.estado && method === current.metodoPago) return { sale: current, changed: false };
        if (current.estado !== data.estadoAnterior) throw fail(409, 'El estado de esta venta cambió. Actualizá el historial antes de continuar.');
        if (current.estado === 'cancelado') throw fail(409, 'Una venta cancelada no se puede reactivar. Registrá una nueva venta.');
        if (data.estado === 'cancelado') {
          for (const item of current.items) if (item.productId) {
            try { await client.query('UPDATE lubricentro_productos SET stock=stock+$1 WHERE lubricentro_id=$2 AND id=$3', [item.cantidad, account.id, item.productId]); }
            catch (cause) { if (cause.code === '22003') throw fail(409, 'No se pudo devolver el stock porque supera el máximo permitido. Revisá el producto.'); throw cause; }
          }
        }
        const sale = (await client.query(`UPDATE lubricentro_ventas SET estado=$1, metodo_pago=$2 WHERE lubricentro_id=$3 AND id=$4 RETURNING ${columns}`, [data.estado, method, account.id, id])).rows[0];
        return { sale, changed: true };
      });
    },
  };
}
module.exports = { schema, methods, normalizeSale, normalizeSaleState };
