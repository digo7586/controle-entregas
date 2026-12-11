import type { DeliveryRecord, FuelFill, Platform } from '../types';
import { newId, round2 } from './format.ts';

/** Exportação/importação compatíveis com o backup do app atual (JSON e CSV). */

const CSV_COLUMNS = [
  'id', 'date', 'platform', 'packages', 'packagesOut', 'pricePerPackage',
  'packagesValue', 'bonus', 'grossEarning', 'jtBonusAmount', 'km', 'fuelCost',
] as const;

export function recordsToJSON(records: DeliveryRecord[]): string {
  return JSON.stringify([...records].sort((a, b) => a.date.localeCompare(b.date)), null, 2);
}

/** Backup completo novo: registros + abastecimentos. */
export function backupToJSON(records: DeliveryRecord[], fuelFills: FuelFill[]): string {
  return JSON.stringify(
    {
      records: [...records].sort((a, b) => a.date.localeCompare(b.date)),
      fuelFills: [...fuelFills].sort((a, b) => a.date.localeCompare(b.date)),
    },
    null,
    2,
  );
}

export function recordsToCSV(records: DeliveryRecord[]): string {
  const lines = [CSV_COLUMNS.join(',')];
  for (const r of [...records].sort((a, b) => a.date.localeCompare(b.date))) {
    lines.push(CSV_COLUMNS.map((c) => {
      const v = r[c];
      return v === undefined || v === null ? '' : String(v);
    }).join(','));
  }
  return lines.join('\n');
}

function num(v: unknown): number | undefined {
  if (v === undefined || v === null || v === '') return undefined;
  const n = typeof v === 'number' ? v : Number(String(v).replace(',', '.'));
  return Number.isFinite(n) ? n : undefined;
}

/** Normaliza um objeto qualquer (backup antigo ou CSV) para DeliveryRecord; null se inválido. */
export function normalizeRecord(raw: Record<string, unknown>): DeliveryRecord | null {
  const date = String(raw.date ?? '').slice(0, 10);
  const platform = raw.platform as Platform;
  const packages = num(raw.packages);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || (platform !== 'imile' && platform !== 'jt') || packages === undefined) {
    return null;
  }
  const pricePerPackage = num(raw.pricePerPackage) ?? 0;
  const packagesValue = round2(num(raw.packagesValue) ?? packages * pricePerPackage);
  // No backup antigo `bonus` é o VALOR em R$ (20/50/70), não 0/1, e
  // jtBonusAmount quase nunca existe. O valor também sai de bruto − pacotes.
  const rawBonus = num(raw.bonus) ?? 0;
  const rawGross = num(raw.grossEarning);
  const diff = rawGross !== undefined ? round2(rawGross - packagesValue) : 0;
  const bonusAmount = Math.max(num(raw.jtBonusAmount) ?? 0, rawBonus > 1 ? rawBonus : 0, diff > 0 ? diff : 0);
  const bonus = bonusAmount;
  const grossEarning = round2(rawGross ?? packagesValue + bonusAmount);
  const record: DeliveryRecord = {
    id: String(raw.id || newId()),
    date,
    platform,
    packages,
    pricePerPackage,
    packagesValue,
    bonus,
    grossEarning,
  };
  const packagesOut = num(raw.packagesOut);
  if (packagesOut !== undefined) record.packagesOut = packagesOut;
  if (bonusAmount > 0) record.jtBonusAmount = bonusAmount;
  const km = num(raw.km);
  if (km !== undefined) record.km = km;
  const fuelCost = num(raw.fuelCost);
  if (fuelCost !== undefined) record.fuelCost = fuelCost;
  return record;
}

export function normalizeFuelFill(raw: Record<string, unknown>): FuelFill | null {
  const date = String(raw.date ?? '').slice(0, 10);
  const totalCost = num(raw.totalCost);
  const pricePerLiter = num(raw.pricePerLiter);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || totalCost === undefined || !pricePerLiter) return null;
  const fill: FuelFill = {
    id: String(raw.id || newId()),
    date,
    totalCost: round2(totalCost),
    pricePerLiter,
    liters: num(raw.liters) ?? round2(totalCost / pricePerLiter),
  };
  const odometer = num(raw.odometer);
  if (odometer !== undefined) fill.odometer = odometer;
  const kmSinceLast = num(raw.kmSinceLast);
  if (kmSinceLast !== undefined) fill.kmSinceLast = kmSinceLast;
  return fill;
}

export interface ImportedBackup {
  records: DeliveryRecord[];
  fuelFills: FuelFill[];
}

/**
 * Aceita o backup antigo (array de registros, sem abastecimentos) e o novo
 * ({ records, fuelFills }).
 */
export function parseImportJSON(text: string): ImportedBackup {
  const data: unknown = JSON.parse(text);
  const obj = (data ?? {}) as { records?: unknown[]; fuelFills?: unknown[] };
  const list: unknown[] = Array.isArray(data) ? data : Array.isArray(obj.records) ? obj.records : [];
  const fills: unknown[] = Array.isArray(obj.fuelFills) ? obj.fuelFills : [];
  return {
    records: list
      .map((item) => normalizeRecord(item as Record<string, unknown>))
      .filter((r): r is DeliveryRecord => r !== null),
    fuelFills: fills
      .map((item) => normalizeFuelFill(item as Record<string, unknown>))
      .filter((f): f is FuelFill => f !== null),
  };
}

export function parseImportCSV(text: string): DeliveryRecord[] {
  const lines = text.trim().split(/\r?\n/);
  if (lines.length < 2) return [];
  const header = lines[0].split(',').map((h) => h.trim());
  const out: DeliveryRecord[] = [];
  for (const line of lines.slice(1)) {
    if (!line.trim()) continue;
    const cells = line.split(',');
    const raw: Record<string, unknown> = {};
    header.forEach((h, i) => { raw[h] = cells[i]?.trim(); });
    const record = normalizeRecord(raw);
    if (record) out.push(record);
  }
  return out;
}

export function download(filename: string, content: string, type: string): void {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
