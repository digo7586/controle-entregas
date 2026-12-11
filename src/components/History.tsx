import { useState } from 'react';
import { PLATFORM_LABEL, netEarning, type DeliveryRecord, type Platform } from '../types';
import { brl, formatDateBR, round2 } from '../lib/format';

type Filter = 'all' | Platform;

interface Props {
  records: DeliveryRecord[];
  onEdit: (record: DeliveryRecord) => void;
  onDelete: (id: string) => Promise<void>;
}

export default function History({ records, onEdit, onDelete }: Props) {
  const [filter, setFilter] = useState<Filter>('all');
  const filtered = records
    .filter((r) => filter === 'all' || r.platform === filter)
    .sort((a, b) => b.date.localeCompare(a.date));
  const totalPackages = filtered.reduce((s, r) => s + r.packages, 0);
  const totalValue = round2(filtered.reduce((s, r) => s + r.grossEarning, 0));

  return (
    <section>
      <div className="segmented filters">
        {([['all', 'Todos'], ['imile', 'iMile'], ['jt', 'J&T']] as [Filter, string][]).map(([value, label]) => (
          <button key={value} className={filter === value ? 'seg active' : 'seg'} onClick={() => setFilter(value)}>
            {label}
          </button>
        ))}
      </div>

      <div className="grid cards-3">
        <div className="card stat"><span className="stat-label">Registros</span><strong className="stat-value">{filtered.length}</strong></div>
        <div className="card stat"><span className="stat-label">Total de pacotes</span><strong className="stat-value">{totalPackages}</strong></div>
        <div className="card stat"><span className="stat-label">Valor total</span><strong className="stat-value">{brl(totalValue)}</strong></div>
      </div>

      {filtered.length === 0 ? (
        <p className="empty-line">Nenhum registro encontrado.</p>
      ) : (
        <ul className="record-list">
          {filtered.map((r) => (
            <li key={r.id} className="card record">
              <div className="record-main">
                <strong>{formatDateBR(r.date)}</strong>
                <span className={`badge platform-${r.platform}`}>{PLATFORM_LABEL[r.platform]}</span>
                <span>
                  {r.packages} entregues{r.packagesOut !== undefined ? ` de ${r.packagesOut}` : ''}
                  {r.jtBonusAmount ? ` · bônus ${brl(r.jtBonusAmount)}` : ''}
                  {r.km !== undefined ? ` · ${r.km} km` : ''}
                  {r.fuelCost ? ` · combustível ${brl(r.fuelCost)}` : ''}
                </span>
              </div>
              <div className="record-side">
                <strong>{brl(r.grossEarning)}</strong>
                {r.fuelCost ? <span className="stat-sub">líquido {brl(netEarning(r))}</span> : null}
                <span className="record-actions">
                  <button className="btn small" onClick={() => onEdit(r)}>Editar</button>
                  <button
                    className="btn small danger"
                    onClick={() => { if (confirm('Excluir este registro?')) void onDelete(r.id); }}
                  >
                    Excluir
                  </button>
                </span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
