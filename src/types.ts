export type Platform = 'imile' | 'jt';

export const PLATFORM_LABEL: Record<Platform, string> = {
  imile: 'iMile',
  jt: 'J&T',
};

/**
 * Registro de um dia de entregas.
 * Formato compatível com o backup do app atual (Lovable):
 * id, date, platform, packages (entregues), packagesOut (saíram, opcional),
 * pricePerPackage, packagesValue, bonus, grossEarning, jtBonusAmount (opcional).
 * km e fuelCost são campos novos, opcionais.
 */
export interface DeliveryRecord {
  id: string;
  date: string; // YYYY-MM-DD
  platform: Platform;
  packages: number; // entregues
  packagesOut?: number; // saíram
  pricePerPackage: number;
  packagesValue: number; // packages * pricePerPackage
  bonus: number; // valor do bônus em R$ (formato antigo: 0, 20, 50, 70…)
  grossEarning: number; // packagesValue + bônus
  jtBonusAmount?: number; // valor do bônus aplicado, quando houve (espelho de bonus)
  km?: number; // novo: km rodados no dia
  fuelCost?: number; // novo: combustível gasto no dia (R$)
}

export interface Settings {
  rates: Record<Platform, number>; // valor por pacote entregue
  bonusAmount: number; // bônus J&T (R$)
  bonusMinPackagesOut: number; // mínimo de pacotes que saíram p/ bônus
  sundayBonusAmount: number; // bônus automático de domingo (R$), qualquer transportadora
}

export const DEFAULT_SETTINGS: Settings = {
  rates: { imile: 2.2, jt: 2.3 },
  bonusAmount: 10,
  bonusMinPackagesOut: 120,
  sundayBonusAmount: 50,
};

/** A data (YYYY-MM-DD) cai num domingo? Meio-dia UTC evita fuso virar o dia. */
export const isSundayISO = (date: string): boolean =>
  /^\d{4}-\d{2}-\d{2}$/.test(date) && new Date(`${date}T12:00:00Z`).getUTCDay() === 0;

/** Bônus automático de domingo para a data (0 em dia útil). */
export const sundayBonusFor = (date: string, settings: Settings): number =>
  isSundayISO(date) ? (settings.sundayBonusAmount ?? DEFAULT_SETTINGS.sundayBonusAmount) : 0;

/** Marca de pagamento quinzenal como pago. Chave: `${platform}:${periodStart}` */
export type PaymentMarks = Record<string, { paidAt: string }>;

export const netEarning = (r: DeliveryRecord): number => r.grossEarning - (r.fuelCost ?? 0);

/**
 * Valor do bônus do registro (R$). No backup antigo `bonus` já é o valor
 * (20/50/70) e `jtBonusAmount` quase nunca existe; registros já gravados
 * no banco perderam o valor (bonus virou 0/1), mas ele é recuperável por
 * bruto − valor dos pacotes. Vale a maior fonte conhecida.
 */
export const bonusAmountOf = (r: DeliveryRecord): number => {
  const diff = Math.round((r.grossEarning - r.packagesValue) * 100) / 100;
  return Math.max(r.jtBonusAmount ?? 0, r.bonus > 1 ? r.bonus : 0, diff > 0 ? diff : 0);
};

export const sumBonus = (records: DeliveryRecord[]): number =>
  Math.round(records.reduce((s, r) => s + bonusAmountOf(r), 0) * 100) / 100;

/**
 * Abastecimento de combustível.
 * liters normalmente é calculado (totalCost / pricePerLiter), mas pode ser
 * ajustado na mão. odometer (km do painel) é o jeito mais confiável de
 * medir consumo; kmSinceLast é alternativa manual.
 */
export interface FuelFill {
  id: string;
  date: string; // YYYY-MM-DD
  totalCost: number; // valor total pago (R$)
  pricePerLiter: number; // preço do litro (R$)
  liters: number; // litros abastecidos
  odometer?: number; // km no painel no momento do abastecimento
  kmSinceLast?: number; // km rodados desde o abastecimento anterior (manual)
}

/** Preço inicial do litro (álcool) até existir um abastecimento registrado. */
export const DEFAULT_FUEL_PRICE = 3.97;
