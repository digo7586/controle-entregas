import type { DeliveryRecord, PaymentMarks, Platform } from '../types';
import { parseISO, round2, toISO } from './format.ts';
import { dayFuelCost, type FuelStats } from './fuel.ts';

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
  /** Combustível do período já rateado p/ esta quinzena/transportadora. */
  fuel: number;
  /** Líquido = bruto − combustível (o dinheiro que sobra na mão). */
  net: number;
  /** true quando algum dia do período usou combustível estimado. */
  fuelEstimated: boolean;
  /** false quando não há dado de combustível: líquido = bruto. */
  hasFuel: boolean;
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

/**
 * Agrupa por quinzena/transportadora já descontando o combustível.
 *
 * O custo de combustível é calculado por dia (dayFuelCost: manual >
 * km × custo/km > custo médio diário, sem duplicar quando há iMile e J&T
 * no mesmo dia) e atribuído à quinzena/transportadora dos registros
 * daquele dia. Com duas transportadoras no mesmo dia, o custo do dia é
 * rateado proporcional ao bruto de cada uma no dia (sem bruto no dia,
 * proporcional aos pacotes; sem pacotes, meio a meio). O rateio fecha
 * nos centavos: o resto do arredondamento vai para a maior fatia.
 * Sem `fuelStats` (ou sem dados de combustível), só o valor manual
 * lançado nos registros é descontado; sem nenhum, líquido = bruto.
 */
export function groupPayments(
  records: DeliveryRecord[],
  marks: PaymentMarks,
  fuelStats?: FuelStats,
): PaymentGroup[] {
  const groups = new Map<string, PaymentGroup>();
  const groupOf = (r: DeliveryRecord): PaymentGroup => {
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
        fuel: 0,
        net: 0,
        fuelEstimated: false,
        hasFuel: false,
        paid: Boolean(marks[key]),
        paidAt: marks[key]?.paidAt,
      };
      groups.set(key, g);
    }
    return g;
  };
  for (const r of records) {
    const g = groupOf(r);
    g.records.push(r);
    g.packages += r.packages;
    g.gross = round2(g.gross + r.grossEarning);
  }

  // Combustível dia a dia, rateado entre as transportadoras do dia.
  const byDay = new Map<string, DeliveryRecord[]>();
  for (const r of records) byDay.set(r.date, [...(byDay.get(r.date) ?? []), r]);
  for (const dayRecords of byDay.values()) {
    const day = fuelStats
      ? dayFuelCost(dayRecords, fuelStats)
      : {
          cost: round2(dayRecords.reduce((s, r) => s + (r.fuelCost ?? 0), 0)),
          estimated: false,
        };
    if (day.cost <= 0) continue;

    const perPlatform = new Map<Platform, { gross: number; packages: number }>();
    for (const r of dayRecords) {
      const p = perPlatform.get(r.platform) ?? { gross: 0, packages: 0 };
      p.gross += r.grossEarning;
      p.packages += r.packages;
      perPlatform.set(r.platform, p);
    }
    const dayGross = [...perPlatform.values()].reduce((s, p) => s + p.gross, 0);
    const dayPackages = [...perPlatform.values()].reduce((s, p) => s + p.packages, 0);
    const shares = [...perPlatform.entries()].map(([platform, p]) => ({
      platform,
      share: dayGross > 0
        ? p.gross / dayGross
        : dayPackages > 0
          ? p.packages / dayPackages
          : 1 / perPlatform.size,
    }));
    let allocated = 0;
    const amounts = shares.map(({ platform, share }) => {
      const amount = round2(day.cost * share);
      allocated = round2(allocated + amount);
      return { platform, share, amount };
    });
    const remainder = round2(day.cost - allocated);
    if (remainder !== 0 && amounts.length) {
      const biggest = amounts.reduce((a, b) => (b.share > a.share ? b : a));
      biggest.amount = round2(biggest.amount + remainder);
    }
    for (const { platform, amount } of amounts) {
      if (amount === 0) continue;
      const g = groupOf(dayRecords.find((r) => r.platform === platform)!);
      g.fuel = round2(g.fuel + amount);
      if (day.estimated) g.fuelEstimated = true;
    }
  }

  for (const g of groups.values()) {
    g.hasFuel = g.fuel > 0;
    g.net = round2(g.gross - g.fuel);
  }
  return [...groups.values()].sort((a, b) => b.dueDate.localeCompare(a.dueDate));
}

export interface ReceiveTotals {
  gross: number;
  fuel: number;
  net: number;
  fuelEstimated: boolean;
  hasFuel: boolean;
}

/** Totais ainda a receber (grupos não pagos), líquido já sem o combustível. */
export function totalsToReceive(groups: PaymentGroup[], platform?: Platform): ReceiveTotals {
  const open = groups.filter((g) => !g.paid && (!platform || g.platform === platform));
  const gross = round2(open.reduce((s, g) => s + g.gross, 0));
  const fuel = round2(open.reduce((s, g) => s + g.fuel, 0));
  return {
    gross,
    fuel,
    net: round2(gross - fuel),
    fuelEstimated: open.some((g) => g.fuelEstimated && g.fuel > 0),
    hasFuel: fuel > 0,
  };
}

/** Total líquido ainda a receber (bruto − combustível), opcionalmente por transportadora. */
export function totalToReceive(groups: PaymentGroup[], platform?: Platform): number {
  return totalsToReceive(groups, platform).net;
}
