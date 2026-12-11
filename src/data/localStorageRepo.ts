import { DEFAULT_SETTINGS, type DeliveryRecord, type FuelFill, type PaymentMarks, type Settings } from '../types';
import type { DeliveryRepository } from './repository';

const RECORDS_KEY = 'controle-entregas:records:v1';
const SETTINGS_KEY = 'controle-entregas:settings:v1';
const PAYMENTS_KEY = 'controle-entregas:payment-marks:v1';
const FUEL_KEY = 'controle-entregas:fuel-fills:v1';

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown): void {
  localStorage.setItem(key, JSON.stringify(value));
}

/** Implementação atual: tudo no aparelho (localStorage), sem conta. */
export class LocalStorageRepository implements DeliveryRepository {
  async listRecords(): Promise<DeliveryRecord[]> {
    return read<DeliveryRecord[]>(RECORDS_KEY, []);
  }

  async createRecord(record: DeliveryRecord): Promise<DeliveryRecord> {
    const records = await this.listRecords();
    write(RECORDS_KEY, [...records, record]);
    return record;
  }

  async updateRecord(record: DeliveryRecord): Promise<DeliveryRecord> {
    const records = await this.listRecords();
    write(RECORDS_KEY, records.map((r) => (r.id === record.id ? record : r)));
    return record;
  }

  async deleteRecord(id: string): Promise<void> {
    const records = await this.listRecords();
    write(RECORDS_KEY, records.filter((r) => r.id !== id));
  }

  async importRecords(incoming: DeliveryRecord[]): Promise<{ imported: number }> {
    const byId = new Map((await this.listRecords()).map((r) => [r.id, r]));
    for (const r of incoming) byId.set(r.id, r);
    write(RECORDS_KEY, [...byId.values()]);
    return { imported: incoming.length };
  }

  async getSettings(): Promise<Settings> {
    const saved = read<Partial<Settings>>(SETTINGS_KEY, {});
    return {
      ...DEFAULT_SETTINGS,
      ...saved,
      rates: { ...DEFAULT_SETTINGS.rates, ...(saved.rates ?? {}) },
    };
  }

  async saveSettings(settings: Settings): Promise<Settings> {
    write(SETTINGS_KEY, settings);
    return settings;
  }

  async getPaymentMarks(): Promise<PaymentMarks> {
    return read<PaymentMarks>(PAYMENTS_KEY, {});
  }

  async setPaymentPaid(key: string, paid: boolean): Promise<PaymentMarks> {
    const marks = await this.getPaymentMarks();
    if (paid) marks[key] = { paidAt: new Date().toISOString() };
    else delete marks[key];
    write(PAYMENTS_KEY, marks);
    return marks;
  }

  async listFuelFills(): Promise<FuelFill[]> {
    return read<FuelFill[]>(FUEL_KEY, []);
  }

  async createFuelFill(fill: FuelFill): Promise<FuelFill> {
    write(FUEL_KEY, [...(await this.listFuelFills()), fill]);
    return fill;
  }

  async updateFuelFill(fill: FuelFill): Promise<FuelFill> {
    const fills = await this.listFuelFills();
    write(FUEL_KEY, fills.map((f) => (f.id === fill.id ? fill : f)));
    return fill;
  }

  async deleteFuelFill(id: string): Promise<void> {
    const fills = await this.listFuelFills();
    write(FUEL_KEY, fills.filter((f) => f.id !== id));
  }

  async importFuelFills(incoming: FuelFill[]): Promise<{ imported: number }> {
    const byId = new Map((await this.listFuelFills()).map((f) => [f.id, f]));
    for (const f of incoming) byId.set(f.id, f);
    write(FUEL_KEY, [...byId.values()]);
    return { imported: incoming.length };
  }
}
