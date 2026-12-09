export type VehicleKind = 'auto' | 'camioneta';
export type PricedService = { nombre: string; precio?: string | null; precioCamioneta?: string | null };
export function servicePrice(service: PricedService | undefined, kind: VehicleKind | null) {
  return kind === 'auto' ? service?.precio : kind === 'camioneta' ? service?.precioCamioneta : null;
}

export function serviceLaborTotal(names: string[], services: PricedService[], kind: VehicleKind | null = 'auto'): string | null {
  let cents = 0, priced = false;
  for (const name of new Set(names.map((value) => value.trim()))) {
    const price = servicePrice(services.find((service) => service.nombre === name), kind);
    if (price == null || !/^\d{1,10}(\.\d{1,2})?$/.test(price)) continue;
    const [whole, fraction = ''] = price.split('.');
    cents += Number(whole) * 100 + Number(fraction.padEnd(2, '0')); priced = true;
  }
  return priced ? `${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, '0')}` : null;
}
