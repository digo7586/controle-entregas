export const brl = (v: number): string =>
  v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

export const round2 = (v: number): number => Math.round(v * 100) / 100;

export const todayISO = (): string => toISO(new Date());

export function toISO(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** 'YYYY-MM-DD' -> Date local (sem deslocamento de fuso). */
export function parseISO(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export const formatDateBR = (iso: string): string =>
  parseISO(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' });

export const formatDayShort = (iso: string): string =>
  parseISO(iso).toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit' });

/** '2026-12-10' -> '10 dez 2026' (data por extenso do app antigo). */
export const formatDateLong = (iso: string): string =>
  parseISO(iso)
    .toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' })
    .replace(/ de /g, ' ')
    .replace(/\./g, '');

/** '2026-12-01' (início da quinzena) -> '1° Dez 2026'; dia 16 -> '2° Dez 2026'. */
export const quinzenaLabel = (periodStart: string): string => {
  const d = parseISO(periodStart);
  const mon = d
    .toLocaleDateString('pt-BR', { month: 'short' })
    .replace(/\./g, '');
  return `${d.getDate() <= 15 ? '1' : '2'}° ${mon[0].toUpperCase()}${mon.slice(1)} ${d.getFullYear()}`;
};

/** Número pt-BR com casas fixas (km, litros). */
export const fmtNum = (v: number, digits = 1): string =>
  v.toLocaleString('pt-BR', { minimumFractionDigits: digits, maximumFractionDigits: digits });

export function addDays(iso: string, days: number): string {
  const d = parseISO(iso);
  d.setDate(d.getDate() + days);
  return toISO(d);
}

/** Segunda-feira da semana de `iso`. */
export function weekStart(iso: string): string {
  const d = parseISO(iso);
  const dow = (d.getDay() + 6) % 7; // seg=0
  return addDays(iso, -dow);
}

export const newId = (): string =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `id-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
