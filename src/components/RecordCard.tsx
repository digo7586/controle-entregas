import { bonusAmountOf, PLATFORM_LABEL, type DeliveryRecord } from '../types';
import { brl, fmtNum, formatDateLong, round2 } from '../lib/format';
import { dayFuelCost, type FuelStats } from '../lib/fuel';
import { AccCard, DetailBox, DetailGrid, PencilIcon, PlatformSeal, TrashIcon } from './ui';

/**
 * Combustível do registro: manual lançado nele, ou a fatia estimada do dia
 * (rateada pelo bruto entre as transportadoras do mesmo dia, como no Receber).
 */
export function recordFuel(
  record: DeliveryRecord,
  all: DeliveryRecord[],
  fuelStats?: FuelStats,
): { cost: number; estimated: boolean } {
  if (record.fuelCost) return { cost: record.fuelCost, estimated: false };
  if (!fuelStats) return { cost: 0, estimated: false };
  const day = all.filter((r) => r.date === record.date);
  const { cost, estimated } = dayFuelCost(day, fuelStats);
  if (cost <= 0) return { cost: 0, estimated: false };
  const dayGross = day.reduce((s, r) => s + r.grossEarning, 0);
  const share = dayGross > 0 ? record.grossEarning / dayGross : 1 / day.length;
  return { cost: round2(cost * share), estimated };
}

/** Card compacto de um dia de entregas, clicável, igual ao app antigo. */
export default function RecordCard({ record: r, all, fuelStats, open, onToggle, onEdit, onDelete }: {
  record: DeliveryRecord;
  all: DeliveryRecord[];
  fuelStats?: FuelStats;
  open: boolean;
  onToggle: () => void;
  onEdit: (record: DeliveryRecord) => void;
  onDelete: (id: string) => Promise<void>;
}) {
  const bonus = bonusAmountOf(r);
  const fuel = recordFuel(r, all, fuelStats);
  const out = r.packagesOut;
  const notDelivered = out !== undefined ? Math.max(0, out - r.packages) : undefined;

  return (
    <AccCard
      open={open}
      onToggle={onToggle}
      head={
        <>
          <PlatformSeal platform={r.platform} />
          <span className="acc-main">
            <strong className="acc-title">{formatDateLong(r.date)}</strong>
            <span className="acc-sub">
              {PLATFORM_LABEL[r.platform]} · {r.packages}{out !== undefined ? `/${out}` : ''} pacotes
            </span>
          </span>
          {bonus > 0 && (
            <span className="bonus-seal">+{brl(bonus)}<small>BÔNUS</small></span>
          )}
          <span className="acc-side">
            <strong className="acc-value">{brl(r.grossEarning)}</strong>
            <span className="acc-sub">{bonus > 0 ? 'com bônus' : 'total do dia'}</span>
          </span>
        </>
      }
    >
      <DetailGrid>
        <DetailBox label="Empresa">{PLATFORM_LABEL[r.platform]}</DetailBox>
        <DetailBox label="Saíram">{out ?? '—'}</DetailBox>
        <DetailBox label="Entregues">{r.packages}</DetailBox>
        <DetailBox label="Não entregues">{notDelivered ?? '—'}</DetailBox>
        <DetailBox label="Valor por pacote">{brl(r.pricePerPackage)}</DetailBox>
        <DetailBox label="Valor dos pacotes">{brl(r.packagesValue)}</DetailBox>
        <DetailBox label="Bônus">{brl(bonus)}</DetailBox>
        <DetailBox label="Total do dia" strong>{brl(r.grossEarning)}</DetailBox>
        {r.km !== undefined && <DetailBox label="Km rodados">{fmtNum(r.km)} km</DetailBox>}
        {fuel.cost > 0 && (
          <DetailBox label={fuel.estimated ? 'Combustível (estimado)' : 'Combustível'}>
            −{brl(fuel.cost)}
          </DetailBox>
        )}
        {fuel.cost > 0 && (
          <DetailBox label="Líquido do dia" strong>{brl(round2(r.grossEarning - fuel.cost))}</DetailBox>
        )}
      </DetailGrid>
      <div className="acc-actions">
        <button className="btn acc-btn" onClick={() => onEdit(r)}>
          <PencilIcon /> Editar
        </button>
        <button
          className="btn acc-btn danger"
          onClick={() => { if (confirm('Excluir este registro?')) void onDelete(r.id); }}
        >
          <TrashIcon /> Excluir
        </button>
      </div>
    </AccCard>
  );
}
