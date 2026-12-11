import type { DeliveryRecord, FuelFill } from '../types.ts';
import { addDays, parseISO, round2 } from './format.ts';

/**
 * Controle de combustível e estimativa de consumo (método do tanque).
 *
 * Como funciona: os litros colocados num abastecimento repõem o que foi
 * gasto desde o abastecimento anterior. Então, entre dois abastecimentos:
 *   consumo (km/L) = km percorridos no intervalo ÷ litros do abastecimento
 *                    que fecha o intervalo.
 * Km do intervalo, em ordem de confiança:
 *   1. diferença de odômetro (painel) entre os dois abastecimentos;
 *   2. kmSinceLast informado na mão no abastecimento que fecha;
 *   3. soma dos km dos registros de entrega no período (data > anterior e
 *      data <= atual).
 * Médias são ponderadas (soma de km ÷ soma de litros), não média de médias.
 * Com menos de 3 abastecimentos tudo é rotulado "estimativa".
 */

export interface FuelInterval {
  fill: FuelFill; // abastecimento que fecha o intervalo
  km: number;
  kmSource: 'odometro' | 'manual' | 'registros';
  kmPerLiter: number;
  days: number;
}

export interface FuelStats {
  fills: FuelFill[]; // ordenados por data
  intervals: FuelInterval[];
  /** true enquanto houver menos de 3 abastecimentos. */
  isEstimate: boolean;
  avgKmPerLiter: number | null;
  avgPricePerLiter: number | null; // ponderado pelos litros dos intervalos
  costPerKm: number | null; // avgPricePerLiter / avgKmPerLiter
  avgDailyCost: number | null; // custo dos intervalos / dias cobertos
  costPerDelivery: number | null; // custo dos intervalos / pacotes no período
  avgKmPerDay: number | null;
  lastFill: FuelFill | null;
  /** Previsão de quando o último abastecimento acaba. */
  forecast: { daysLeft: number; endDate: string; rangeKm: number | null } | null;
}

const DAY_MS = 86_400_000;
const daysBetween = (a: string, b: string): number =>
  Math.round((parseISO(b).getTime() - parseISO(a).getTime()) / DAY_MS);

export const sortFills = (fills: FuelFill[]): FuelFill[] =>
  [...fills].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));

function intervalKm(prev: FuelFill, fill: FuelFill, records: DeliveryRecord[]):
  { km: number; source: FuelInterval['kmSource'] } | null {
  if (prev.odometer !== undefined && fill.odometer !== undefined) {
    const km = fill.odometer - prev.odometer;
    if (km > 0) return { km, source: 'odometro' };
  }
  if (fill.kmSinceLast !== undefined && fill.kmSinceLast > 0) {
    return { km: fill.kmSinceLast, source: 'manual' };
  }
  const km = records
    .filter((r) => r.date > prev.date && r.date <= fill.date)
    .reduce((s, r) => s + (r.km ?? 0), 0);
  if (km > 0) return { km, source: 'registros' };
  return null;
}

export function computeFuelStats(fills: FuelFill[], records: DeliveryRecord[]): FuelStats {
  const sorted = sortFills(fills);
  const intervals: FuelInterval[] = [];
  for (let i = 1; i < sorted.length; i++) {
    const prev = sorted[i - 1];
    const fill = sorted[i];
    if (fill.liters <= 0) continue;
    const found = intervalKm(prev, fill, records);
    if (!found) continue;
    intervals.push({
      fill,
      km: round2(found.km),
      kmSource: found.source,
      kmPerLiter: found.km / fill.liters,
      days: Math.max(1, daysBetween(prev.date, fill.date)),
    });
  }

  const totalKm = intervals.reduce((s, i) => s + i.km, 0);
  const totalLiters = intervals.reduce((s, i) => s + i.fill.liters, 0);
  const totalCost = intervals.reduce((s, i) => s + i.fill.totalCost, 0);
  const totalDays = intervals.reduce((s, i) => s + i.days, 0);

  const avgKmPerLiter = totalLiters > 0 ? totalKm / totalLiters : null;
  const avgPricePerLiter = totalLiters > 0 ? totalCost / totalLiters : null;
  const costPerKm =
    avgKmPerLiter && avgPricePerLiter ? avgPricePerLiter / avgKmPerLiter : null;
  const avgDailyCost = totalDays > 0 ? totalCost / totalDays : null;
  const avgKmPerDay = totalDays > 0 ? totalKm / totalDays : null;

  let costPerDelivery: number | null = null;
  if (intervals.length > 0 && sorted.length > 1) {
    const from = sorted[0].date;
    const to = sorted[sorted.length - 1].date;
    const packages = records
      .filter((r) => r.date > from && r.date <= to)
      .reduce((s, r) => s + r.packages, 0);
    if (packages > 0) costPerDelivery = totalCost / packages;
  }

  const lastFill = sorted.length ? sorted[sorted.length - 1] : null;
  let forecast: FuelStats['forecast'] = null;
  if (lastFill && avgKmPerLiter && avgKmPerDay) {
    const rangeKm = lastFill.liters * avgKmPerLiter;
    const daysLeft = rangeKm / avgKmPerDay;
    forecast = { daysLeft, rangeKm, endDate: addDays(lastFill.date, Math.round(daysLeft)) };
  } else if (lastFill && avgDailyCost) {
    const daysLeft = lastFill.totalCost / avgDailyCost;
    forecast = { daysLeft, rangeKm: null, endDate: addDays(lastFill.date, Math.round(daysLeft)) };
  }

  return {
    fills: sorted,
    intervals,
    isEstimate: sorted.length < 3,
    avgKmPerLiter,
    avgPricePerLiter,
    costPerKm,
    avgDailyCost,
    costPerDelivery,
    avgKmPerDay,
    lastFill,
    forecast,
  };
}

export interface DayFuelCost {
  cost: number;
  /** true quando veio de estimativa (km × custo/km ou custo médio diário). */
  estimated: boolean;
  source: 'manual' | 'km' | 'media-diaria' | 'nenhum';
}

/**
 * Custo de combustível de um dia (todos os registros daquela data juntos,
 * para não contar duas vezes quando há iMile e J&T no mesmo dia).
 * Prioridade: valor manual lançado no registro > km do dia × custo/km >
 * custo médio diário dos abastecimentos. Sem intervalos entre
 * abastecimentos ainda não há estimativa (decisão do dono: esperar os
 * dados reais em vez de chutar um consumo médio).
 */
export function dayFuelCost(dayRecords: DeliveryRecord[], stats: FuelStats): DayFuelCost {
  const manual = dayRecords.reduce((sum, r) => sum + (r.fuelCost ?? 0), 0);
  if (manual > 0) return { cost: round2(manual), estimated: false, source: 'manual' };
  const km = dayRecords.reduce((sum, r) => sum + (r.km ?? 0), 0);
  if (km > 0 && stats.costPerKm) {
    return { cost: round2(km * stats.costPerKm), estimated: true, source: 'km' };
  }
  if (stats.avgDailyCost) {
    return { cost: round2(stats.avgDailyCost), estimated: true, source: 'media-diaria' };
  }
  return { cost: 0, estimated: false, source: 'nenhum' };
}

/** Lucro líquido de um conjunto de registros, descontando o combustível dia a dia. */
export function netWithFuel(
  records: DeliveryRecord[],
  stats: FuelStats,
): { gross: number; fuel: number; net: number; estimated: boolean; hasFuel: boolean } {
  const gross = round2(records.reduce((s, r) => s + r.grossEarning, 0));
  const byDay = new Map<string, DeliveryRecord[]>();
  for (const r of records) byDay.set(r.date, [...(byDay.get(r.date) ?? []), r]);
  let fuel = 0;
  let estimated = false;
  for (const dayRecords of byDay.values()) {
    const d = dayFuelCost(dayRecords, stats);
    fuel += d.cost;
    if (d.estimated && d.cost > 0) estimated = true;
  }
  fuel = round2(fuel);
  return { gross, fuel, net: round2(gross - fuel), estimated, hasFuel: fuel > 0 };
}
