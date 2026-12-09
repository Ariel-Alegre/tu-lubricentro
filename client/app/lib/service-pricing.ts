export type PricedService = { nombre: string; precio?: string | null };

export function serviceLaborTotal(names: string[], services: PricedService[]): string | null {
  let cents = 0, priced = false;
  for (const name of new Set(names.map((value) => value.trim()))) {
    const price = services.find((service) => service.nombre === name)?.precio;
    if (price == null || !/^\d{1,10}(\.\d{1,2})?$/.test(price)) continue;
    const [whole, fraction = ''] = price.split('.');
    cents += Number(whole) * 100 + Number(fraction.padEnd(2, '0')); priced = true;
  }
  return priced ? `${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, '0')}` : null;
}
