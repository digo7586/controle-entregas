import { useState } from 'react';
import type { DeliveryRecord, FuelFill, Platform } from '../types';
import { brl, round2 } from '../lib/format';
import { computeFuelStats } from '../lib/fuel';
import { MiniStats } from './ui';
import RecordCard from './RecordCard';

type Filter = 'all' | Platform;

interface Props {
  records: DeliveryRecord[];
  fuelFills: FuelFill[];
  onEdit: (record: DeliveryRecord) => void;
  onDelete: (id: string) => Promise<void>;
}

export default function History({ records, fuelFills, onEdit, onDelete }: Props) {
  const [filter, setFilter] = useState<Filter>('all');
  const [openId, setOpenId] = useState<string | null>(null);
  const fuelStats = computeFuelStats(fuelFills, records);
  const filtered = records
    .filter((r) => filter === 'all' || r.platform === filter)
    .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
  const totalPackages = filtered.reduce((s, r) => s + r.packages, 0);
  const totalValue = round2(filtered.reduce((s, r) => s + r.grossEarning, 0));
  const totalBonus = round2(filtered.reduce((s, r) => s + (r.jtBonusAmount ?? 0), 0));

  return (
    <section>
      <h2 className="section-title">Histórico</h2>
      <p className="section-sub">{filtered.length} registros</p>

      <div className="segmented filters">
        {([['all', 'Todos'], ['imile', 'iMile'], ['jt', 'J&T']] as [Filter, string][]).map(([value, label]) => (
          <button key={value} className={filter === value ? 'seg active' : 'seg'}
            onClick={() => { setFilter(value); setOpenId(null); }}>
            {label}
          </button>
        ))}
      </div>

      <MiniStats items={[
        { label: 'Total', value: brl(totalValue) },
        { label: 'Pacotes', value: totalPackages.toLocaleString('pt-BR') },
        { label: 'Bônus', value: brl(totalBonus) },
      ]} />

      {filtered.length === 0 ? (
        <p className="empty-line">Nenhum registro encontrado.</p>
      ) : (
        <ul className="record-list">
          {filtered.map((r) => (
            <RecordCard
              key={r.id}
              record={r}
              all={records}
              fuelStats={fuelStats}
              open={openId === r.id}
              onToggle={() => setOpenId(openId === r.id ? null : r.id)}
              onEdit={onEdit}
              onDelete={onDelete}
            />
          ))}
        </ul>
      )}
    </section>
  );
}
