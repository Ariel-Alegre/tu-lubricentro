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
        ), product_cost_lines AS (
          SELECT (item->>'subtotal')::numeric AS revenue, (item->>'cantidad')::bigint AS quantity,
            (item->>'costoUnitario')::numeric AS unit_cost
          FROM sales s CROSS JOIN LATERAL jsonb_array_elements(s.items) AS entry(item)
          WHERE s.estado='pagado' AND COALESCE(item->>'type','product') IN ('product','manual_product')
        ), profitability AS (
          SELECT COALESCE(SUM(revenue) FILTER (WHERE unit_cost IS NOT NULL),0) AS costed_revenue,
            COALESCE(SUM(unit_cost * quantity) FILTER (WHERE unit_cost IS NOT NULL),0) AS cost,
            COALESCE(SUM(quantity) FILTER (WHERE unit_cost IS NOT NULL),0) AS costed_units,
            COALESCE(SUM(revenue) FILTER (WHERE unit_cost IS NULL),0) AS missing_revenue,
            COALESCE(SUM(quantity) FILTER (WHERE unit_cost IS NULL),0) AS missing_units
          FROM product_cost_lines
        ), legacy_visits AS (
          SELECT fecha, mano_obra, metodo_pago FROM lubricentro_atenciones
          WHERE lubricentro_id=$1 AND ingreso_historico
            AND fecha >= $2::date AND fecha <= $3::date AND mano_obra IS NOT NULL
        ), legacy_summary AS (
          SELECT COUNT(*) AS count,
            COUNT(*) FILTER (WHERE metodo_pago IS NOT NULL) AS paid_count,
            COALESCE(SUM(mano_obra) FILTER (WHERE metodo_pago IS NOT NULL),0) AS paid,
            COUNT(*) FILTER (WHERE metodo_pago IS NULL) AS pending_count,
            COALESCE(SUM(mano_obra) FILTER (WHERE metodo_pago IS NULL),0) AS pending
          FROM legacy_visits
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
        ), events AS (
          SELECT date_trunc($4, fecha AT TIME ZONE 'America/Argentina/Buenos_Aires')::date AS period, total-service_amount AS amount, 'sales' AS source FROM sale_breakdown WHERE product_lines > 0 AND estado='pagado'
          UNION ALL
          SELECT date_trunc($4, fecha AT TIME ZONE 'America/Argentina/Buenos_Aires')::date, service_amount, 'services' FROM sale_breakdown WHERE service_units > 0 AND estado='pagado'
          UNION ALL
          SELECT date_trunc($4, fecha::timestamp)::date, mano_obra, 'services' FROM legacy_visits WHERE metodo_pago IS NOT NULL
        ), breakdown_events AS (
          SELECT date_trunc($4, fecha AT TIME ZONE 'America/Argentina/Buenos_Aires')::date AS period,
            total-service_amount AS products, service_amount AS labor, 0::numeric AS unallocated FROM sale_breakdown WHERE estado='pagado'
          UNION ALL
          SELECT date_trunc($4, fecha::timestamp)::date, 0::numeric, mano_obra, 0::numeric FROM legacy_visits WHERE metodo_pago IS NOT NULL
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
          SELECT mano_obra, metodo_pago FROM legacy_visits WHERE metodo_pago IS NOT NULL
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
          'profitability', (SELECT jsonb_build_object(
            'costedRevenue',p.costed_revenue::text,
            'merchandiseCost',CASE WHEN p.costed_units=0 AND p.missing_units>0 THEN NULL ELSE p.cost::text END,
            'grossProfit',CASE WHEN p.costed_units=0 AND p.missing_units>0 THEN NULL ELSE (p.costed_revenue-p.cost)::text END,
            'grossMargin',ROUND((p.costed_revenue-p.cost)*100/NULLIF(p.costed_revenue,0),2)::text,
            'costedUnits',p.costed_units,'missingCostRevenue',p.missing_revenue::text,'missingCostUnits',p.missing_units
          ) FROM profitability p),
          'summary', (SELECT jsonb_build_object(
            'income',(s.total_amount+h.paid)::text, 'sales',s.amount::text,'salesCount',s.count,
            'productIncome',s.amount::text,'laborIncome',(s.service_amount+h.paid)::text,'unallocatedIncome','0',
            'pendingLabor',(h.pending+COALESCE((SELECT SUM(service_amount) FROM sale_breakdown WHERE estado='pendiente'),0))::text,
            'pendingProducts',COALESCE((SELECT SUM(total-service_amount) FROM sale_breakdown WHERE estado='pendiente'),0)::text,
            'services',(s.service_amount+h.paid)::text,'servicesCount',s.service_units+h.count,'paidServicesCount',s.paid_service_units+h.paid_count,
            'pending',(s.pending_amount+h.pending)::text,'pendingCount',s.pending_count+h.pending_count,'unpricedCount',0,
            'averageSale',COALESCE(ROUND(s.amount/NULLIF(s.count,0),2),0)::text,
            'units',s.units
          ) FROM sale_summary s CROSS JOIN legacy_summary h),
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
