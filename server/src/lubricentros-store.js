const { Pool } = require('pg');
const customers = require('./customers-store');
const sales = require('./sales-store');
const statistics = require('./statistics-store');
let pool;
let ready;

async function database() {
  if (!pool) {
    if (!process.env.DATABASE_URL && !process.env.DB_HOST) {
      const error = new Error('Configurá DATABASE_URL en el servidor para registrar lubricentros');
      error.status = 503;
      throw error;
    }
    const connection = process.env.DATABASE_URL ? { connectionString: process.env.DATABASE_URL } : {
      host: process.env.DB_HOST, port: process.env.DB_PORT || 5432,
      user: process.env.DB_USER, password: process.env.DB_PASSWORD, database: process.env.DB_DATABASE,
    };
    pool = new Pool({ ...connection, connectionTimeoutMillis: 10000 });
  }
  if (!ready) {
    ready = pool.query(`CREATE TABLE IF NOT EXISTS panel_lubricentros (
      id UUID PRIMARY KEY,
      nombre TEXT NOT NULL,
      slug TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      telefono TEXT NOT NULL,
      direccion TEXT NOT NULL,
      ciudad TEXT NOT NULL,
      provincia TEXT NOT NULL,
      responsable TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      estado TEXT NOT NULL DEFAULT 'Activo' CHECK (estado IN ('Activo', 'Inactivo')),
      fecha_alta TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    ALTER TABLE panel_lubricentros ADD COLUMN IF NOT EXISTS slug TEXT;
    UPDATE panel_lubricentros SET slug = 'lubricentro-' || id::text WHERE slug IS NULL;
    CREATE UNIQUE INDEX IF NOT EXISTS panel_lubricentros_slug_unique ON panel_lubricentros(slug);
    ALTER TABLE panel_lubricentros ALTER COLUMN slug SET NOT NULL;
    ALTER TABLE panel_lubricentros ADD COLUMN IF NOT EXISTS auth_version INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE panel_lubricentros ADD COLUMN IF NOT EXISTS desktop_enabled BOOLEAN NOT NULL DEFAULT FALSE;
    ALTER TABLE panel_lubricentros ADD COLUMN IF NOT EXISTS desktop_edition BOOLEAN NOT NULL DEFAULT FALSE;
    ALTER TABLE panel_lubricentros ADD COLUMN IF NOT EXISTS desktop_history_enabled BOOLEAN NOT NULL DEFAULT FALSE;
    CREATE TABLE IF NOT EXISTS desktop_devices (
      id UUID PRIMARY KEY, lubricentro_id UUID NOT NULL REFERENCES panel_lubricentros(id) ON DELETE CASCADE,
      revoked BOOLEAN NOT NULL DEFAULT FALSE
    );
    ALTER TABLE desktop_devices ADD COLUMN IF NOT EXISTS auth_version INTEGER NOT NULL DEFAULT 0;
    CREATE TABLE IF NOT EXISTS desktop_histories (
      lubricentro_id UUID NOT NULL REFERENCES panel_lubricentros(id) ON DELETE CASCADE,
      vehicle_id UUID NOT NULL, patente TEXT NOT NULL, history_token TEXT NOT NULL,
      payload JSONB NOT NULL, updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY(lubricentro_id, vehicle_id), UNIQUE(lubricentro_id, patente), UNIQUE(history_token)
    );
    -- La edición refleja la opción actual de root, no el historial de dispositivos.
    -- Repara comercios que volvieron a web y conservaron la marca anterior.
    UPDATE panel_lubricentros SET desktop_edition=desktop_enabled
      WHERE desktop_edition IS DISTINCT FROM desktop_enabled;
    ALTER TABLE panel_lubricentros ADD COLUMN IF NOT EXISTS cover_image BYTEA;
    ALTER TABLE panel_lubricentros ADD COLUMN IF NOT EXISTS profile_image BYTEA;
    ALTER TABLE panel_lubricentros ADD COLUMN IF NOT EXISTS cover_image_key TEXT;
    ALTER TABLE panel_lubricentros ADD COLUMN IF NOT EXISTS profile_image_key TEXT;
    ALTER TABLE panel_lubricentros ADD COLUMN IF NOT EXISTS google_reviews_url TEXT NOT NULL DEFAULT '';
    ALTER TABLE panel_lubricentros ADD COLUMN IF NOT EXISTS google_maps_url TEXT NOT NULL DEFAULT '';
    ALTER TABLE panel_lubricentros ADD COLUMN IF NOT EXISTS opening_hours JSONB NOT NULL DEFAULT '[]';
    ALTER TABLE panel_lubricentros ADD COLUMN IF NOT EXISTS business_open BOOLEAN;
    ALTER TABLE panel_lubricentros ADD COLUMN IF NOT EXISTS temporarily_closed BOOLEAN NOT NULL DEFAULT FALSE;
    ALTER TABLE panel_lubricentros ADD COLUMN IF NOT EXISTS show_product_prices BOOLEAN NOT NULL DEFAULT TRUE;
    ALTER TABLE panel_lubricentros ADD COLUMN IF NOT EXISTS show_product_stock BOOLEAN NOT NULL DEFAULT FALSE;
    CREATE TABLE IF NOT EXISTS lubricentro_servicios (
      id UUID PRIMARY KEY,
      lubricentro_id UUID NOT NULL REFERENCES panel_lubricentros(id) ON DELETE CASCADE,
      nombre VARCHAR(120) NOT NULL,
      descripcion VARCHAR(1000) NOT NULL DEFAULT ''
    );
    CREATE INDEX IF NOT EXISTS lubricentro_servicios_comercio_idx ON lubricentro_servicios(lubricentro_id);
    ALTER TABLE lubricentro_servicios ADD COLUMN IF NOT EXISTS emoji TEXT NOT NULL DEFAULT '🔧';
    ALTER TABLE lubricentro_servicios ADD COLUMN IF NOT EXISTS precio NUMERIC(12,2) CHECK (precio >= 0);
    ALTER TABLE lubricentro_servicios ADD COLUMN IF NOT EXISTS precio_camioneta NUMERIC(12,2) CHECK (precio_camioneta >= 0);
    CREATE TABLE IF NOT EXISTS lubricentro_productos (
      id UUID PRIMARY KEY,
      lubricentro_id UUID NOT NULL REFERENCES panel_lubricentros(id) ON DELETE CASCADE,
      nombre VARCHAR(120) NOT NULL,
      descripcion VARCHAR(1000) NOT NULL DEFAULT '',
      precio NUMERIC(12,2) NOT NULL CHECK (precio >= 0)
    );
    CREATE INDEX IF NOT EXISTS lubricentro_productos_comercio_idx ON lubricentro_productos(lubricentro_id);
    ALTER TABLE lubricentro_productos ADD COLUMN IF NOT EXISTS image_key TEXT;
    ALTER TABLE lubricentro_productos ADD COLUMN IF NOT EXISTS stock INTEGER NOT NULL DEFAULT 0 CHECK (stock >= 0);
    ALTER TABLE lubricentro_productos ADD COLUMN IF NOT EXISTS barcode TEXT NOT NULL DEFAULT '';
    ALTER TABLE lubricentro_productos ADD COLUMN IF NOT EXISTS marca TEXT NOT NULL DEFAULT '';
    ALTER TABLE lubricentro_productos ADD COLUMN IF NOT EXISTS modelo TEXT NOT NULL DEFAULT '';
    ALTER TABLE lubricentro_productos ADD COLUMN IF NOT EXISTS compatibilidad TEXT NOT NULL DEFAULT '';
    ALTER TABLE lubricentro_productos ADD COLUMN IF NOT EXISTS costo NUMERIC(12,2) CHECK (costo >= 0);
    ALTER TABLE lubricentro_productos ADD COLUMN IF NOT EXISTS porcentaje NUMERIC(6,2);
    ALTER TABLE lubricentro_productos DROP CONSTRAINT IF EXISTS lubricentro_productos_porcentaje_check;
    ALTER TABLE lubricentro_productos ADD CONSTRAINT lubricentro_productos_porcentaje_check CHECK (porcentaje >= -100);
    CREATE UNIQUE INDEX IF NOT EXISTS lubricentro_productos_barcode_unique ON lubricentro_productos(lubricentro_id, barcode) WHERE barcode <> '';
    ${customers.schema}
    ${sales.schema}
    CREATE INDEX IF NOT EXISTS lubricentro_atenciones_periodo_idx ON lubricentro_atenciones(lubricentro_id, fecha);
    `).catch((error) => { ready = null; throw error; });
  }
  await ready;
  return pool;
}

const PUBLIC_COLUMNS = 'id, nombre, slug, email, telefono, direccion, ciudad, provincia, responsable, estado, desktop_edition AS "desktopEdition", desktop_enabled AS "desktopEnabled", desktop_history_enabled AS "desktopHistoryEnabled", opening_hours AS "openingHours", temporarily_closed AS "temporarilyClosed", show_product_prices AS "showProductPrices", show_product_stock AS "showProductStock", google_reviews_url AS "reviewsUrl", google_maps_url AS "mapsUrl", fecha_alta AS "fechaAlta", (cover_image_key IS NOT NULL OR cover_image IS NOT NULL) AS "hasCover", (profile_image_key IS NOT NULL OR profile_image IS NOT NULL) AS "hasProfile"';
const PRODUCT_COLUMNS = 'id, nombre, descripcion, precio, stock, barcode, marca, modelo, compatibilidad, costo, porcentaje, image_key IS NOT NULL AS "hasImage"';

async function transaction(work) {
  const client = await (await database()).connect();
  try { await client.query('BEGIN'); const result = await work(client); await client.query('COMMIT'); return result; }
  catch (error) { await client.query('ROLLBACK'); throw error; }
  finally { client.release(); }
}

module.exports = {
  async publicDirectory({ query = '', page = 1 } = {}) {
    const db = await database();
    const pattern = `%${query.replace(/[\\%_]/g, '\\$&')}%`;
    const where = "estado='Activo' AND NOT desktop_edition AND (nombre ILIKE $1 OR ciudad ILIKE $1 OR provincia ILIKE $1)";
    const total = Number((await db.query(`SELECT COUNT(*) AS total FROM panel_lubricentros WHERE ${where}`, [pattern])).rows[0].total);
    const rows = (await db.query(`SELECT nombre, slug, ciudad, provincia, (cover_image_key IS NOT NULL OR cover_image IS NOT NULL) AS "hasCover", (profile_image_key IS NOT NULL OR profile_image IS NOT NULL) AS "hasProfile"
      FROM panel_lubricentros WHERE ${where} ORDER BY LOWER(nombre), slug LIMIT 12 OFFSET $2`, [pattern, (page - 1) * 12])).rows;
    return { rows, total, page, pageSize: 12 };
  },
  async savePhone(account, telefono) {
    return (await (await database()).query(`UPDATE panel_lubricentros SET telefono=$1
      WHERE id=$2 AND estado='Activo' AND auth_version=$3 RETURNING ${PUBLIC_COLUMNS}`, [telefono, account.id, account.auth_version])).rows[0];
  },
  async setTemporarilyClosed(account, closed) {
    return (await (await database()).query(`UPDATE panel_lubricentros SET temporarily_closed=$1
      WHERE id=$2 AND estado='Activo' AND auth_version=$3 RETURNING ${PUBLIC_COLUMNS}`, [closed, account.id, account.auth_version])).rows[0];
  },
  async saveOpeningHours(account, openingHours) {
    return (await (await database()).query(`UPDATE panel_lubricentros SET opening_hours=$1::jsonb, business_open=NULL
      WHERE id=$2 AND estado='Activo' AND auth_version=$3 RETURNING ${PUBLIC_COLUMNS}`, [JSON.stringify(openingHours), account.id, account.auth_version])).rows[0];
  },
  async saveMapsUrl(account, url) {
    return (await (await database()).query(`UPDATE panel_lubricentros SET google_maps_url=$1
      WHERE id=$2 AND estado='Activo' AND auth_version=$3 RETURNING ${PUBLIC_COLUMNS}`, [url, account.id, account.auth_version])).rows[0];
  },
  async saveReviewsUrl(account, url) {
    return (await (await database()).query(`UPDATE panel_lubricentros SET google_reviews_url=$1
      WHERE id=$2 AND estado='Activo' AND auth_version=$3 RETURNING ${PUBLIC_COLUMNS}`, [url, account.id, account.auth_version])).rows[0];
  },
  async changePassword(account, passwordHash) {
    return (await (await database()).query(`UPDATE panel_lubricentros SET password_hash=$1, auth_version=auth_version+1
      WHERE id=$2 AND estado='Activo' AND auth_version=$3 AND password_hash=$4 RETURNING id`,
    [passwordHash, account.id, account.auth_version, account.password_hash])).rows[0];
  },
  ...customers.methods({ database, transaction }),
  ...sales.methods({ database, transaction }),
  ...statistics.methods({ database }),
  async listProducts(id) {
    return (await (await database()).query(`SELECT ${PRODUCT_COLUMNS} FROM lubricentro_productos WHERE lubricentro_id=$1 ORDER BY nombre, id`, [id])).rows;
  },
  async publicProducts(slug) {
    const rows = (await (await database()).query(`SELECT p.id, p.nombre, p.descripcion, CASE WHEN l.show_product_prices THEN p.precio END AS precio, CASE WHEN l.show_product_stock THEN p.stock END AS stock, p.marca, p.modelo, p.compatibilidad, p.image_key IS NOT NULL AS "hasImage" FROM lubricentro_productos p JOIN panel_lubricentros l ON l.id=p.lubricentro_id WHERE l.slug=$1 AND l.estado='Activo' AND p.stock > 0 ORDER BY p.nombre, p.id`, [slug])).rows;
    return rows.map(({ precio, stock, ...product }) => ({ ...product, ...(precio != null ? { precio } : {}), ...(stock != null ? { stock } : {}) }));
  },
  async saveProductVisibility(account, options) {
    return (await (await database()).query(`UPDATE panel_lubricentros SET show_product_prices=COALESCE($1,show_product_prices), show_product_stock=COALESCE($2,show_product_stock) WHERE id=$3 AND estado='Activo' AND auth_version=$4 RETURNING ${PUBLIC_COLUMNS}`, [options.showProductPrices ?? null, options.showProductStock ?? null, account.id, account.auth_version])).rows[0];
  },
  async createProduct(account, data) {
    const { randomUUID } = require('crypto');
    return (await (await database()).query(`INSERT INTO lubricentro_productos (id, lubricentro_id, nombre, descripcion, precio, stock, barcode, marca, modelo, compatibilidad, costo, porcentaje)
      SELECT $1, id, $2, $3, $4, $7, $8, $9, $10, $11, $12, $13 FROM panel_lubricentros WHERE id=$5 AND estado='Activo' AND auth_version=$6
      RETURNING ${PRODUCT_COLUMNS}`, [randomUUID(), data.nombre, data.descripcion, data.precio, account.id, account.auth_version, data.stock ?? 0, data.barcode ?? '', data.marca ?? '', data.modelo ?? '', data.compatibilidad ?? '', data.costo ?? null, data.porcentaje ?? null])).rows[0];
  },
  async importProducts(account, products) {
    return transaction(async (client) => {
      const active = (await client.query("SELECT id FROM panel_lubricentros WHERE id=$1 AND estado='Activo' AND auth_version=$2 FOR UPDATE", [account.id, account.auth_version])).rows[0];
      if (!active) { const error = new Error('Tu acceso cambió. Volvé a iniciar sesión.'); error.status = 403; throw error; }
      let created = 0; let updated = 0;
      let batch = [];
      const fields = 'id uuid,nombre text,descripcion text,precio numeric,stock integer,barcode text,marca text,modelo text,compatibilidad text,costo numeric,porcentaje numeric';
      async function flush() {
        const updates = batch.filter((product) => product.id);
        if (updates.length) {
          const saved = await client.query(`UPDATE lubricentro_productos p SET nombre=d.nombre,descripcion=d.descripcion,precio=d.precio,stock=d.stock,
            barcode=COALESCE(d.barcode,p.barcode),marca=COALESCE(d.marca,p.marca),modelo=COALESCE(d.modelo,p.modelo),compatibilidad=COALESCE(d.compatibilidad,p.compatibilidad),
            costo=COALESCE(d.costo,p.costo),porcentaje=CASE WHEN d.costo IS NOT NULL THEN d.porcentaje ELSE p.porcentaje END
            FROM jsonb_to_recordset($2::jsonb) AS d(${fields}) WHERE p.lubricentro_id=$1 AND p.id=d.id RETURNING p.id`, [account.id, JSON.stringify(updates)]);
          if (saved.rows.length !== updates.length) {
            const found = new Set(saved.rows.map((row) => row.id)); const missing = updates.find((product) => !found.has(product.id));
            const error = new Error(`El producto ${missing?.nombre || ''} no existe en este comercio. Revisá su ID.`); error.status = 400; throw error;
          }
          updated += saved.rows.length;
        }
        const inserts = batch.filter((product) => !product.id).map((product) => ({ ...product, id: require('crypto').randomUUID() }));
        if (inserts.length) {
          const saved = await client.query(`INSERT INTO lubricentro_productos(id,lubricentro_id,nombre,descripcion,precio,stock,barcode,marca,modelo,compatibilidad,costo,porcentaje)
            SELECT d.id,$1,d.nombre,d.descripcion,d.precio,d.stock,COALESCE(d.barcode,''),COALESCE(d.marca,''),COALESCE(d.modelo,''),COALESCE(d.compatibilidad,''),d.costo,d.porcentaje
            FROM jsonb_to_recordset($2::jsonb) AS d(${fields}) RETURNING id`, [account.id, JSON.stringify(inserts)]);
          created += saved.rows.length;
        }
        batch = [];
      }
      for await (const product of products) { batch.push(product); if (batch.length === 200) await flush(); }
      if (batch.length) await flush();
      return { created, updated };
    });
  },
  async updateProduct(account, id, data) {
    return (await (await database()).query(`UPDATE lubricentro_productos p SET nombre=$1, descripcion=$2, precio=$3, stock=COALESCE($7, p.stock), barcode=COALESCE($8, p.barcode), marca=COALESCE($9, p.marca), modelo=COALESCE($10, p.modelo), compatibilidad=COALESCE($11,p.compatibilidad), costo=CASE WHEN $14 THEN $12::numeric ELSE p.costo END, porcentaje=CASE WHEN $14 THEN $13::numeric ELSE p.porcentaje END FROM panel_lubricentros l
      WHERE p.id=$4 AND p.lubricentro_id=$5 AND l.id=p.lubricentro_id AND l.estado='Activo' AND l.auth_version=$6
      RETURNING p.id, p.nombre, p.descripcion, p.precio, p.stock, p.barcode, p.marca, p.modelo, p.compatibilidad, p.costo, p.porcentaje, p.image_key IS NOT NULL AS "hasImage"`, [data.nombre, data.descripcion, data.precio, id, account.id, account.auth_version, data.stock ?? null, data.barcode ?? null, data.marca ?? null, data.modelo ?? null, data.compatibilidad ?? null, data.costo ?? null, data.porcentaje ?? null, data.costo !== undefined])).rows[0];
  },
  async deleteProduct(account, id) {
    return (await (await database()).query(`DELETE FROM lubricentro_productos p USING panel_lubricentros l
      WHERE p.id=$1 AND p.lubricentro_id=$2 AND l.id=p.lubricentro_id AND l.estado='Activo' AND l.auth_version=$3 RETURNING p.id, p.image_key AS "_imageKey"`, [id, account.id, account.auth_version])).rows[0];
  },
  async findOwnedProduct(ownerId, id) {
    return (await (await database()).query(`SELECT ${PRODUCT_COLUMNS} FROM lubricentro_productos WHERE id=$1 AND lubricentro_id=$2`, [id, ownerId])).rows[0];
  },
  async saveProductImage(account, id, key) {
    return transaction(async (client) => {
      const current = (await client.query(`SELECT p.image_key AS "previousKey" FROM lubricentro_productos p JOIN panel_lubricentros l ON l.id=p.lubricentro_id
        WHERE p.id=$1 AND p.lubricentro_id=$2 AND l.estado='Activo' AND l.auth_version=$3 FOR UPDATE OF l, p`, [id, account.id, account.auth_version])).rows[0];
      if (!current) return null;
      const record = (await client.query(`UPDATE lubricentro_productos SET image_key=$1 WHERE id=$2 RETURNING ${PRODUCT_COLUMNS}`, [key, id])).rows[0];
      return { record, previousKey: current.previousKey };
    });
  },
  async getProductImage(slug, id) {
    const record = (await (await database()).query(`SELECT p.image_key AS key FROM lubricentro_productos p JOIN panel_lubricentros l ON l.id=p.lubricentro_id WHERE p.id=$1 AND l.slug=$2 AND l.estado='Activo'`, [id, slug])).rows[0];
    return record && record.key ? record : null;
  },
  async listServices(id) {
    return (await (await database()).query('SELECT id, nombre, descripcion, emoji, precio, precio_camioneta AS "precioCamioneta" FROM lubricentro_servicios WHERE lubricentro_id=$1 ORDER BY nombre, id', [id])).rows;
  },
  async publicServices(slug) {
    return (await (await database()).query(`SELECT s.id, s.nombre, s.descripcion, s.emoji FROM lubricentro_servicios s JOIN panel_lubricentros l ON l.id=s.lubricentro_id WHERE l.slug=$1 AND l.estado='Activo' ORDER BY s.nombre, s.id`, [slug])).rows;
  },
  async createService(account, data) {
    const { randomUUID } = require('crypto');
    return (await (await database()).query(`INSERT INTO lubricentro_servicios (id, lubricentro_id, nombre, descripcion, emoji, precio, precio_camioneta)
      SELECT $1, id, $2, $3, $6, $7::numeric, $8::numeric FROM panel_lubricentros WHERE id=$4 AND estado='Activo' AND auth_version=$5
      RETURNING id, nombre, descripcion, emoji, precio, precio_camioneta AS "precioCamioneta"`, [randomUUID(), data.nombre, data.descripcion, account.id, account.auth_version, data.emoji ?? '🔧', data.precio ?? null, data.precioCamioneta ?? null])).rows[0];
  },
  async updateService(account, serviceId, data) {
    return (await (await database()).query(`UPDATE lubricentro_servicios s SET nombre=$1, descripcion=$2, emoji=COALESCE($6, s.emoji), precio=CASE WHEN $8 THEN $7::numeric ELSE s.precio END, precio_camioneta=CASE WHEN $10 THEN $9::numeric ELSE s.precio_camioneta END FROM panel_lubricentros l
      WHERE s.id=$3 AND s.lubricentro_id=$4 AND l.id=s.lubricentro_id AND l.estado='Activo' AND l.auth_version=$5
      RETURNING s.id, s.nombre, s.descripcion, s.emoji, s.precio, s.precio_camioneta AS "precioCamioneta"`, [data.nombre, data.descripcion, serviceId, account.id, account.auth_version, data.emoji ?? null, data.precio ?? null, data.precio !== undefined, data.precioCamioneta ?? null, data.precioCamioneta !== undefined])).rows[0];
  },
  async deleteService(account, serviceId) {
    return (await (await database()).query(`DELETE FROM lubricentro_servicios s USING panel_lubricentros l
      WHERE s.id=$1 AND s.lubricentro_id=$2 AND l.id=s.lubricentro_id AND l.estado='Activo' AND l.auth_version=$3 RETURNING s.id`, [serviceId, account.id, account.auth_version])).rows[0];
  },
  initialize: database,
  // Inyección explícita para el almacenamiento local. Nunca lee las credenciales de Railway.
  useDatabase(adapter) {
    if (pool || ready) throw new Error('La base de datos ya está abierta');
    pool = adapter;
  },
  async setDesktopAccess(id, enabled, historyEnabled) {
    return transaction(async (client) => {
      const record = (await client.query(`UPDATE panel_lubricentros SET desktop_enabled=$2, desktop_history_enabled=$3, desktop_edition=$2 WHERE id=$1 RETURNING ${PUBLIC_COLUMNS}`, [id, enabled, enabled && historyEnabled])).rows[0];
      if (!enabled) await client.query('UPDATE desktop_devices SET revoked=TRUE WHERE lubricentro_id=$1', [id]);
      return record;
    });
  },
  async close() {
    if (pool) await pool.end();
    pool = null;
    ready = null;
  },
  async list() {
    return (await (await database()).query(`SELECT ${PUBLIC_COLUMNS} FROM panel_lubricentros ORDER BY fecha_alta DESC`)).rows;
  },
  async findBySlug(slug) {
    return (await (await database()).query(`SELECT nombre, slug, telefono, direccion, ciudad, provincia, opening_hours AS "openingHours", temporarily_closed AS "temporarilyClosed", show_product_prices AS "showProductPrices", show_product_stock AS "showProductStock", google_reviews_url AS "reviewsUrl", google_maps_url AS "mapsUrl", (cover_image_key IS NOT NULL OR cover_image IS NOT NULL) AS "hasCover", (profile_image_key IS NOT NULL OR profile_image IS NOT NULL) AS "hasProfile" FROM panel_lubricentros WHERE slug=$1 AND estado='Activo' AND NOT desktop_edition`, [slug])).rows[0];
  },
  async findAccountBySlug(slug) {
    return (await (await database()).query(`SELECT ${PUBLIC_COLUMNS}, password_hash, auth_version FROM panel_lubricentros WHERE slug=$1`, [slug])).rows[0];
  },
  async findAccountByEmail(email) {
    return (await (await database()).query(`SELECT ${PUBLIC_COLUMNS}, password_hash, auth_version FROM panel_lubricentros WHERE email=$1`, [email])).rows[0];
  },
  async findAccountById(id) {
    return (await (await database()).query(`SELECT ${PUBLIC_COLUMNS}, password_hash, auth_version FROM panel_lubricentros WHERE id=$1`, [id])).rows[0];
  },
  async saveImage(id, version, kind, key) {
    const column = { cover: 'cover_image', profile: 'profile_image' }[kind];
    if (!column) throw new Error('Tipo de imagen inválido');
    return transaction(async (client) => {
      const current = (await client.query(`SELECT ${column}_key AS "previousKey" FROM panel_lubricentros WHERE id=$1 AND estado='Activo' AND auth_version=$2 FOR UPDATE`, [id, version])).rows[0];
      if (!current) return null;
      const record = (await client.query(`UPDATE panel_lubricentros SET ${column}_key=$1, ${column}=NULL WHERE id=$2 RETURNING ${PUBLIC_COLUMNS}`, [key, id])).rows[0];
      return { record, previousKey: current.previousKey };
    });
  },
  async getImage(slug, kind) {
    const column = { cover: 'cover_image', profile: 'profile_image' }[kind];
    if (!column) return null;
    const row = (await (await database()).query(`SELECT ${column}_key AS key, ${column} AS image FROM panel_lubricentros WHERE slug=$1 AND estado='Activo'`, [slug])).rows[0];
    return row && row.key ? { key: row.key } : row && row.image;
  },
  async create(data, passwordHash) {
    const { randomUUID } = require('crypto');
    const values = [randomUUID(), data.nombre, data.email, data.telefono, data.direccion ?? '', data.ciudad ?? '', data.provincia ?? '', data.responsable, passwordHash, data.slug];
    return (await (await database()).query(`INSERT INTO panel_lubricentros
      (id, nombre, email, telefono, direccion, ciudad, provincia, responsable, password_hash, slug)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING ${PUBLIC_COLUMNS}`, values)).rows[0];
  },
  async updateStatus(id, estado) {
    return (await (await database()).query(`UPDATE panel_lubricentros SET estado=$1,
      auth_version=auth_version + CASE WHEN estado<>$1 THEN 1 ELSE 0 END
      WHERE id=$2 RETURNING ${PUBLIC_COLUMNS}`, [estado, id])).rows[0];
  },
  async update(id, data, passwordHash) {
    const values = [data.nombre, data.slug, data.email, data.telefono, data.direccion, data.ciudad, data.provincia, data.responsable, passwordHash, id];
    return (await (await database()).query(`UPDATE panel_lubricentros SET
      nombre=$1, slug=$2, email=$3, telefono=$4, direccion=COALESCE($5,direccion), ciudad=COALESCE($6,ciudad), provincia=COALESCE($7,provincia), responsable=$8,
      password_hash=COALESCE($9, password_hash), auth_version=auth_version+1
      WHERE id=$10 RETURNING ${PUBLIC_COLUMNS}`, values)).rows[0];
  },
};
