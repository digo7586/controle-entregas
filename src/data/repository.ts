import type { DeliveryRecord, FuelFill, PaymentMarks, Settings } from '../types';

/**
 * Camada de dados isolada. As telas só conhecem esta interface assíncrona.
 * Hoje: implementação localStorage (localStorageRepo).
 * Próxima fase: ApiRepo chamando a API REST (Render + MySQL no Railway),
 * com login — sem reescrever nenhuma tela, só trocar a implementação em ./index.ts.
 */
export interface DeliveryRepository {
  listRecords(): Promise<DeliveryRecord[]>;
  createRecord(record: DeliveryRecord): Promise<DeliveryRecord>;
  updateRecord(record: DeliveryRecord): Promise<DeliveryRecord>;
  deleteRecord(id: string): Promise<void>;
  /** Importação em massa (backup JSON/CSV). Registros com mesmo id são substituídos. */
  importRecords(records: DeliveryRecord[]): Promise<{ imported: number }>;
  getSettings(): Promise<Settings>;
  saveSettings(settings: Settings): Promise<Settings>;
  getPaymentMarks(): Promise<PaymentMarks>;
  setPaymentPaid(key: string, paid: boolean): Promise<PaymentMarks>;
  listFuelFills(): Promise<FuelFill[]>;
  createFuelFill(fill: FuelFill): Promise<FuelFill>;
  updateFuelFill(fill: FuelFill): Promise<FuelFill>;
  deleteFuelFill(id: string): Promise<void>;
  /** Importação em massa (backup JSON). Mesmo id é substituído. */
  importFuelFills(fills: FuelFill[]): Promise<{ imported: number }>;
}
