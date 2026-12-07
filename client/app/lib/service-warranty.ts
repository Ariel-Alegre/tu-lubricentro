const dayMs = 86400000;
function dateOnly(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) return null;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value ? date : null;
}

// Calendar days, independent of the browser timezone. The expiry date is inclusive.
export function serviceWarranty(serviceDate: string, days: number | null | undefined, referenceDay: string) {
  const start = dateOnly(serviceDate);
  if (!start || typeof days !== 'number' || !Number.isInteger(days) || days < 1 || days > 3650) return null;
  const end = new Date(start.getTime() + days * dayMs);
  const expiresOn = end.toISOString().slice(0, 10);
  const current = dateOnly(referenceDay);
  const remainingDays = current ? Math.max(0, Math.round((end.getTime() - current.getTime()) / dayMs)) : null;
  const state = !current ? null : current < start ? 'pendiente' : current > end ? 'vencida' : 'vigente';
  return { days, expiresOn, remainingDays, state };
}
