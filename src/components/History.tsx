import { Fragment, useState } from 'react';
import { bonusAmountOf, PLATFORM_LABEL, sumBonus, type DeliveryRecord, type FuelFill, type Platform } from '../types';
import { brl, fmtNum, formatDateLong, round2 } from '../lib/format';
import { computeFuelStats } from '../lib/fuel';
import { ChevronIcon, DetailBox, DetailGrid, MiniStats, PencilIcon, TrashIcon } from './ui';
import RecordCard, { recordFuel } from './RecordCard';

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
  const totalBonus = sumBonus(filtered);
  const toggle = (id: string) => setOpenId(openId === id ? null : id);

  return (
    <section>
      <div className="page-head">
        <div className="page-head-main">
          <h2 className="section-title">Histórico</h2>
          <p className="section-sub">{filtered.length} registros · toque num registro para ver os detalhes</p>
        </div>
      </div>

      <div className="segmented filters" role="group" aria-label="Filtrar por transportadora">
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
        <div className="card empty">
          <h3>Nenhum registro encontrado</h3>
          <p>Registre um dia de entregas ou troque o filtro acima.</p>
        </div>
      ) : (
        <>
          <ul className="record-list mobile-only">
            {filtered.map((r) => (
              <RecordCard
                key={r.id}
                record={r}
                all={records}
                fuelStats={fuelStats}
                open={openId === r.id}
                onToggle={() => toggle(r.id)}
                onEdit={onEdit}
                onDelete={onDelete}
              />
            ))}
          </ul>

          <div className="card table-card desktop-only">
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Data</th>
                    <th>Transportadora</th>
                    <th className="num">Saíram</th>
                    <th className="num">Entregues</th>
                    <th className="num">Bônus</th>
                    <th className="num">Total do dia</th>
                    <th aria-label="Detalhes" />
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((r) => {
                    const bonus = bonusAmountOf(r);
                    const fuel = recordFuel(r, records, fuelStats);
                    const open = openId === r.id;
                    return (
                      <Fragment key={r.id}>
                        <tr className="row-clickable" onClick={() => toggle(r.id)} aria-expanded={open}>
                          <td><strong>{formatDateLong(r.date)}</strong></td>
                          <td><span className={`badge platform-${r.platform}`}>{PLATFORM_LABEL[r.platform]}</span></td>
                          <td className="num">{r.packagesOut ?? '—'}</td>
                          <td className="num">{r.packages}</td>
                          <td className="num">{bonus > 0 ? `+${brl(bonus)}` : '—'}</td>
                          <td className="num"><strong>{brl(r.grossEarning)}</strong></td>
                          <td className="num">
                            <span className="acc-chev" style={open ? { transform: 'rotate(180deg)' } : undefined}>
                              <ChevronIcon />
                            </span>
                          </td>
                        </tr>
                        {open && (
                          <tr className="detail-row">
                            <td colSpan={7}>
                              <DetailGrid>
                                <DetailBox label="Empresa">{PLATFORM_LABEL[r.platform]}</DetailBox>
                                <DetailBox label="Saíram">{r.packagesOut ?? '—'}</DetailBox>
                                <DetailBox label="Entregues">{r.packages}</DetailBox>
                                <DetailBox label="Não entregues">
                                  {r.packagesOut !== undefined ? Math.max(0, r.packagesOut - r.packages) : '—'}
                                </DetailBox>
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
                                  <DetailBox label="Líquido do dia" strong>
                                    {brl(round2(r.grossEarning - fuel.cost))}
                                  </DetailBox>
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
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
