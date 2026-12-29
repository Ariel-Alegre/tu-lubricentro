import type { PaymentMethod } from './customers';
export type Statistics = {
  from: string; to: string; grouping: 'day' | 'month';
  profitability?: { costedRevenue: string; merchandiseCost: string | null; grossProfit: string | null; grossMargin: string | null; costedUnits: number; missingCostRevenue: string; missingCostUnits: number };
  summary: { income: string; productIncome: string; laborIncome: string; unallocatedIncome: string; pendingLabor: string; pendingProducts: string; sales: string; salesCount: number; services: string; servicesCount: number; paidServicesCount: number; pending: string; pendingCount: number; unpricedCount: number; averageSale: string; units: number };
  series: { date: string; sales: string; services: string; products: string; labor: string; unallocated: string }[];
  payments: { method: PaymentMethod; amount: string; operations: number }[];
  topProducts: { id: string; nombre: string; units: number; amount: string }[];
};
export function argentinaToday() {
  const parts = new Intl.DateTimeFormat('en', { timeZone: 'America/Argentina/Buenos_Aires', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
  const get = (type: string) => parts.find((part) => part.type === type)!.value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}
