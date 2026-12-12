function normalizePeriod(from, to) {
  const valid = (value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !value.startsWith('0000') && Number.isFinite(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
  const fail = (message) => Object.assign(new Error(message), { status: 400 });
  if (!valid(from) || !valid(to)) throw fail('Elegí fechas válidas en Desde y Hasta');
  const days = (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000 + 1;
  if (days < 1) throw fail('La fecha Hasta debe ser igual o posterior a Desde');
  if (days > 3660) throw fail('Consultá períodos de hasta 10 años');
  return { from, to, grouping: days > 90 ? 'month' : 'day' };
}

function methods({ database }) {
  return {
    async statistics(owner, period) {
      const result = await (await database()).query(`
        WITH sales AS (
          SELECT fecha, total, metodo_pago, items, estado FROM lubricentro_ventas
          WHERE lubricentro_id=$1 AND estado <> 'cancelado'
            AND fecha >= ($2::date::timestamp AT TIME ZONE 'America/Argentina/Buenos_Aires')
            AND fecha < (($3::date + INTERVAL '1 day') AT TIME ZONE 'America/Argentina/Buenos_Aires')
        ), sale_breakdown AS (
          SELECT s.*, COALESCE(detail.service_amount,0) AS service_amount,
            COALESCE(detail.service_units,0) AS service_units, detail.product_lines,
            COALESCE(detail.product_units,0) AS product_units
          FROM sales s CROSS JOIN LATERAL (
            SELECT SUM((item->>'subtotal')::numeric) FILTER (WHERE item->>'type'='service') AS service_amount,
              SUM((item->>'cantidad')::bigint) FILTER (WHERE item->>'type'='service') AS service_units,
              COUNT(*) FILTER (WHERE COALESCE(item->>'type','product') IN ('product','manual_product')) AS product_lines,
              SUM((item->>'cantidad')::bigint) FILTER (WHERE COALESCE(item->>'type','product') IN ('product','manual_product')) AS product_units
            FROM jsonb_array_elements(s.items) AS entry(item)
          ) detail
        ), visits AS (
          SELECT fecha, monto, mano_obra, metodo_pago FROM lubricentro_atenciones
          WHERE lubricentro_id=$1 AND fecha >= $2::date AND fecha <= $3::date
        ), sale_summary AS (
          SELECT COUNT(*) FILTER (WHERE product_lines > 0 AND estado='pagado') AS count,
            COALESCE(SUM(product_units) FILTER (WHERE estado='pagado'),0) AS units,
            COALESCE(SUM(total-service_amount) FILTER (WHERE estado='pagado'),0) AS amount,
            COALESCE(SUM(total) FILTER (WHERE estado='pagado'),0) AS total_amount,
            COALESCE(SUM(service_amount) FILTER (WHERE estado='pagado'),0) AS service_amount,
            COALESCE(SUM(service_units),0) AS service_units,
            COALESCE(SUM(service_units) FILTER (WHERE estado='pagado'),0) AS paid_service_units,
            COALESCE(SUM(total) FILTER (WHERE estado='pendiente'),0) AS pending_amount,
            COUNT(*) FILTER (WHERE estado='pendiente') AS pending_count FROM sale_breakdown
        ), visit_summary AS (
          SELECT COUNT(*) AS count,
            COUNT(*) FILTER (WHERE metodo_pago IS NOT NULL AND mano_obra IS NOT NULL) AS paid_count,
            COALESCE(SUM(mano_obra) FILTER (WHERE metodo_pago IS NOT NULL),0) AS paid,
            COALESCE(SUM(mano_obra) FILTER (WHERE metodo_pago IS NOT NULL),0) AS labor,
            0::numeric AS product_amount,
            0::numeric AS unallocated,
            COALESCE(SUM(mano_obra) FILTER (WHERE metodo_pago IS NULL),0) AS pending_labor,
            0::numeric AS pending_products,
            COUNT(*) FILTER (WHERE metodo_pago IS NULL AND mano_obra IS NOT NULL) AS pending_count,
            COALESCE(SUM(mano_obra) FILTER (WHERE metodo_pago IS NULL),0) AS pending,
            COUNT(*) FILTER (WHERE mano_obra IS NULL) AS unpriced_count
          FROM visits
        ), events AS (
          SELECT date_trunc($4, fecha AT TIME ZONE 'America/Argentina/Buenos_Aires')::date AS period, total-service_amount AS amount, 'sales' AS source FROM sale_breakdown WHERE product_lines > 0 AND estado='pagado'
          UNION ALL
          SELECT date_trunc($4, fecha AT TIME ZONE 'America/Argentina/Buenos_Aires')::date, service_amount, 'services' FROM sale_breakdown WHERE service_units > 0 AND estado='pagado'
          UNION ALL
          SELECT date_trunc($4, fecha::timestamp)::date, mano_obra, 'services' FROM visits WHERE metodo_pago IS NOT NULL AND mano_obra IS NOT NULL
        ), breakdown_events AS (
          SELECT date_trunc($4, fecha AT TIME ZONE 'America/Argentina/Buenos_Aires')::date AS period,
            total-service_amount AS products, service_amount AS labor, 0::numeric AS unallocated FROM sale_breakdown WHERE estado='pagado'
          UNION ALL
          SELECT date_trunc($4, fecha::timestamp)::date, 0::numeric, mano_obra, 0::numeric FROM visits WHERE metodo_pago IS NOT NULL AND mano_obra IS NOT NULL
        ), breakdown_grouped AS (
          SELECT period,SUM(products) AS products,SUM(labor) AS labor,SUM(unallocated) AS unallocated FROM breakdown_events GROUP BY period
        ), grouped AS (
          SELECT period, SUM(CASE WHEN source='sales' THEN amount ELSE 0 END) AS sales,
            SUM(CASE WHEN source='services' THEN amount ELSE 0 END) AS services FROM events GROUP BY period
        ), buckets AS (
          SELECT g.period::date AS period FROM generate_series(date_trunc($4,$2::date::timestamp),date_trunc($4,$3::date::timestamp),
            CASE WHEN $4='day' THEN INTERVAL '1 day' ELSE INTERVAL '1 month' END) AS g(period)
        ), payment_events AS (
          SELECT total AS amount, metodo_pago AS method FROM sales WHERE estado='pagado'
          UNION ALL
          SELECT mano_obra, metodo_pago FROM visits WHERE metodo_pago IS NOT NULL AND mano_obra IS NOT NULL
        ), payments AS (
          SELECT method, SUM(amount) AS amount, COUNT(*) AS operations FROM payment_events GROUP BY method
        ), products AS (
          SELECT COALESCE(item->>'productId','manual:' || lower(btrim(item->>'nombre'))) AS id, COALESCE(MAX(p.nombre),MAX(item->>'nombre')) AS nombre,
            SUM((item->>'cantidad')::bigint) AS units, SUM((item->>'subtotal')::numeric) AS amount
          FROM sales s CROSS JOIN LATERAL jsonb_array_elements(s.items) AS entry(item)
          LEFT JOIN lubricentro_productos p ON p.id::text=item->>'productId' AND p.lubricentro_id=$1
          WHERE COALESCE(item->>'type','product') IN ('product','manual_product') AND s.estado='pagado'
          GROUP BY COALESCE(item->>'productId','manual:' || lower(btrim(item->>'nombre')))
        )
        SELECT jsonb_build_object(
          'summary', (SELECT jsonb_build_object(
            'income',(s.total_amount+v.paid)::text, 'sales',s.amount::text,'salesCount',s.count,
            'productIncome',(s.amount+v.product_amount)::text,'laborIncome',(s.service_amount+v.labor)::text,'unallocatedIncome',v.unallocated::text,
            'pendingLabor',(v.pending_labor+COALESCE((SELECT SUM(service_amount) FROM sale_breakdown WHERE estado='pendiente'),0))::text,
            'pendingProducts',(v.pending_products+COALESCE((SELECT SUM(total-service_amount) FROM sale_breakdown WHERE estado='pendiente'),0))::text,
            'services',(v.paid+s.service_amount)::text,'servicesCount',v.count+s.service_units,'paidServicesCount',v.paid_count+s.paid_service_units,
            'pending',(v.pending+s.pending_amount)::text,'pendingCount',v.pending_count+s.pending_count,'unpricedCount',v.unpriced_count,
            'averageSale',COALESCE(ROUND(s.amount/NULLIF(s.count,0),2),0)::text,
            'units',s.units
          ) FROM sale_summary s CROSS JOIN visit_summary v),
          'series', (SELECT COALESCE(jsonb_agg(jsonb_build_object('date',to_char(b.period,'YYYY-MM-DD'),
            'sales',COALESCE(g.sales,0)::text,'services',COALESCE(g.services,0)::text,
            'products',COALESCE(d.products,0)::text,'labor',COALESCE(d.labor,0)::text,'unallocated',COALESCE(d.unallocated,0)::text) ORDER BY b.period),'[]'::jsonb) FROM buckets b LEFT JOIN grouped g USING(period) LEFT JOIN breakdown_grouped d USING(period)),
          'payments',(SELECT COALESCE(jsonb_agg(jsonb_build_object('method',method,'amount',amount::text,'operations',operations) ORDER BY amount DESC,method),'[]'::jsonb) FROM payments),
          'topProducts',(SELECT COALESCE(jsonb_agg(jsonb_build_object('id',id,'nombre',nombre,'units',units,'amount',amount::text) ORDER BY units DESC,amount DESC,nombre),'[]'::jsonb)
            FROM (SELECT * FROM products ORDER BY units DESC,amount DESC,nombre LIMIT 10) ranked)
        ) AS data
      `, [owner, period.from, period.to, period.grouping]);
      return { ...period, ...result.rows[0].data };
    },
  };
}
module.exports = { methods, normalizePeriod };
