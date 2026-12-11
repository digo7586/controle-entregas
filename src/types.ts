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
  bonus: number; // 0 ou 1 no formato antigo (bônus aplicado?)
  grossEarning: number; // packagesValue + (jtBonusAmount ?? 0)
  jtBonusAmount?: number; // valor do bônus aplicado, quando houve
  km?: number; // novo: km rodados no dia
  fuelCost?: number; // novo: combustível gasto no dia (R$)
}

export interface Settings {
  rates: Record<Platform, number>; // valor por pacote entregue
  bonusAmount: number; // bônus J&T (R$)
  bonusMinPackagesOut: number; // mínimo de pacotes que saíram p/ bônus
}

export const DEFAULT_SETTINGS: Settings = {
  rates: { imile: 2.2, jt: 2.3 },
  bonusAmount: 10,
  bonusMinPackagesOut: 120,
};

/** Marca de pagamento quinzenal como pago. Chave: `${platform}:${periodStart}` */
export type PaymentMarks = Record<string, { paidAt: string }>;

export const netEarning = (r: DeliveryRecord): number => r.grossEarning - (r.fuelCost ?? 0);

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
