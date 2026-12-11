import { netEarning, type DeliveryRecord, type PaymentMarks, type Platform } from '../types';
import { parseISO, round2, toISO } from './format';

/**
 * Calendário de pagamento quinzenal (regra atual, informada pelo Diegoo):
 * - iMile: dias 1–15 pagos dia 25 do mês seguinte;
 *          dias 16–fim pagos dia 10 do segundo mês seguinte.
 * - J&T:   dias 1–15 pagos dia 30 do mesmo mês (ou último dia, em mês curto);
 *          dias 16–fim pagos dia 15 do mês seguinte.
 *
 * TODO: períodos anteriores a 21/09/2026 mantêm o "calendário antigo" no app
 * atual, mas a regra exata dele não foi levantada. Aqui vale a regra nova para
 * todos os períodos — confirmar a regra antiga e ajustar `dueDateFor` se
 * os vencimentos antigos precisarem bater com o app atual.
 */

export interface PaymentGroup {
  key: string; // `${platform}:${periodStart}`
  platform: Platform;
  periodStart: string; // YYYY-MM-DD (dia 1 ou 16)
  periodEnd: string; // YYYY-MM-DD (dia 15 ou último do mês)
  dueDate: string; // YYYY-MM-DD
  records: DeliveryRecord[];
  packages: number;
  gross: number;
  net: number;
  paid: boolean;
  paidAt?: string;
}

const lastDayOfMonth = (y: number, m: number) => new Date(y, m + 1, 0).getDate();

export function periodOf(iso: string): { start: string; end: string } {
  const d = parseISO(iso);
  const y = d.getFullYear();
  const m = d.getMonth();
  if (d.getDate() <= 15) {
    return { start: toISO(new Date(y, m, 1)), end: toISO(new Date(y, m, 15)) };
  }
  return { start: toISO(new Date(y, m, 16)), end: toISO(new Date(y, m, lastDayOfMonth(y, m))) };
}

export function dueDateFor(platform: Platform, periodStartISO: string): string {
  const d = parseISO(periodStartISO);
  const y = d.getFullYear();
  const m = d.getMonth();
  const firstHalf = d.getDate() === 1;
  if (platform === 'jt') {
    if (firstHalf) return toISO(new Date(y, m, Math.min(30, lastDayOfMonth(y, m))));
    return toISO(new Date(y, m + 1, 15));
  }
  // imile
  if (firstHalf) return toISO(new Date(y, m + 1, 25));
  return toISO(new Date(y, m + 2, 10));
}

export function groupPayments(records: DeliveryRecord[], marks: PaymentMarks): PaymentGroup[] {
  const groups = new Map<string, PaymentGroup>();
  for (const r of records) {
    const { start, end } = periodOf(r.date);
    const key = `${r.platform}:${start}`;
    let g = groups.get(key);
    if (!g) {
      g = {
        key,
        platform: r.platform,
        periodStart: start,
        periodEnd: end,
        dueDate: dueDateFor(r.platform, start),
        records: [],
        packages: 0,
        gross: 0,
        net: 0,
        paid: Boolean(marks[key]),
        paidAt: marks[key]?.paidAt,
      };
      groups.set(key, g);
    }
    g.records.push(r);
    g.packages += r.packages;
    g.gross = round2(g.gross + r.grossEarning);
    g.net = round2(g.net + netEarning(r));
  }
  return [...groups.values()].sort((a, b) => b.dueDate.localeCompare(a.dueDate));
}

/** Total ainda a receber (grupos não marcados como pagos), opcionalmente por transportadora. */
export function totalToReceive(groups: PaymentGroup[], platform?: Platform): number {
  return round2(
    groups
      .filter((g) => !g.paid && (!platform || g.platform === platform))
      .reduce((sum, g) => sum + g.gross, 0),
  );
}
