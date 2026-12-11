import { Fragment, useState } from 'react';
import { DEFAULT_FUEL_PRICE, type DeliveryRecord, type FuelFill } from '../types';
import { brl, fmtNum, formatDateBR, formatDateLong, newId, round2, todayISO } from '../lib/format';
import { computeFuelStats } from '../lib/fuel';
import { AccCard, ChevronIcon, DetailBox, DetailGrid, FuelIcon, PencilIcon, TrashIcon } from './ui';

interface Props {
  fills: FuelFill[];
  records: DeliveryRecord[];
  onSave: (fill: FuelFill, isEdit: boolean) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

const parseNum = (v: string): number => Number(v.replace(',', '.'));
const fmt = (v: number, digits = 1): string =>
  v.toLocaleString('pt-BR', { minimumFractionDigits: digits, maximumFractionDigits: digits });

export default function Fuel({ fills, records, onSave, onDelete }: Props) {
  const stats = computeFuelStats(fills, records);
  const lastPrice = stats.lastFill?.pricePerLiter ?? DEFAULT_FUEL_PRICE;

  const [editing, setEditing] = useState<FuelFill | null>(null);
  const [date, setDate] = useState(todayISO());
  const [totalCost, setTotalCost] = useState('');
  const [price, setPrice] = useState(String(lastPrice).replace('.', ','));
  const [liters, setLiters] = useState('');
  const [litersTouched, setLitersTouched] = useState(false);
  const [odometer, setOdometer] = useState('');
  const [kmSinceLast, setKmSinceLast] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);

  const cost = parseNum(totalCost) || 0;
  const priceNum = parseNum(price) || 0;
  const autoLiters = cost > 0 && priceNum > 0 ? cost / priceNum : 0;
  const litersNum = litersTouched ? parseNum(liters) || 0 : autoLiters;

  function startEdit(fill: FuelFill) {
    setEditing(fill);
    setDate(fill.date);
    setTotalCost(String(fill.totalCost).replace('.', ','));
    setPrice(String(fill.pricePerLiter).replace('.', ','));
    setLiters(String(fill.liters).replace('.', ','));
    setLitersTouched(true);
    setOdometer(fill.odometer?.toString() ?? '');
    setKmSinceLast(fill.kmSinceLast?.toString() ?? '');
    setError('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function resetForm() {
    setEditing(null);
    setDate(todayISO());
    setTotalCost('');
    setPrice(String(lastPrice).replace('.', ','));
    setLiters('');
    setLitersTouched(false);
    setOdometer('');
    setKmSinceLast('');
    setError('');
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!date) { setError('Informe a data do abastecimento.'); return; }
    if (cost <= 0) { setError('Informe o valor total abastecido.'); return; }
    if (priceNum <= 0) { setError('Informe o preço do litro.'); return; }
    if (litersNum <= 0) { setError('Litros precisa ser maior que zero.'); return; }
    const odo = odometer === '' ? undefined : parseNum(odometer);
    const kmManual = kmSinceLast === '' ? undefined : parseNum(kmSinceLast);
    if ((odo !== undefined && !(odo > 0)) || (kmManual !== undefined && kmManual < 0)) {
      setError('Confira o odômetro / km rodados.');
      return;
    }
    setSaving(true);
    try {
      const fill: FuelFill = {
        id: editing?.id ?? newId(),
        date,
        totalCost: round2(cost),
        pricePerLiter: priceNum,
        liters: round2(litersNum),
      };
      if (odo !== undefined) fill.odometer = odo;
      if (kmManual !== undefined) fill.kmSinceLast = kmManual;
      await onSave(fill, Boolean(editing));
      resetForm();
    } finally {
      setSaving(false);
    }
  }

  const intervalByFill = new Map(stats.intervals.map((i) => [i.fill.id, i]));
  const estimateBadge = stats.isEstimate && stats.fills.length > 0 && (
    <span className="badge estimate">estimativa</span>
  );

  return (
    <section>
      <div className="page-head"><div className="page-head-main">
      <h2 className="section-title">Combustível</h2>
      <p className="section-sub">
        Registre cada abastecimento com o km do painel (odômetro). Com dois
        abastecimentos o app já calcula o consumo do carro; a partir do
        terceiro, a estimativa fica confiável.
      </p>
      </div></div>

      <div className="grid cards-4">
        <div className="card stat">
          <span className="stat-label">Consumo médio {estimateBadge}</span>
          <strong className="stat-value">
            {stats.avgKmPerLiter ? `${fmt(stats.avgKmPerLiter)} km/L` : '—'}
          </strong>
          <span className="stat-sub">
            {stats.avgKmPerLiter ? 'método do tanque' : 'precisa de 2 abastecimentos com km'}
          </span>
        </div>
        <div className="card stat">
          <span className="stat-label">Custo por km {estimateBadge}</span>
          <strong className="stat-value">{stats.costPerKm ? brl(stats.costPerKm) : '—'}</strong>
          <span className="stat-sub">
            {stats.avgPricePerLiter ? `litro médio ${brl(stats.avgPricePerLiter)}` : 'sem dados ainda'}
          </span>
        </div>
        <div className="card stat">
          <span className="stat-label">Custo médio por dia {estimateBadge}</span>
          <strong className="stat-value">{stats.avgDailyCost ? brl(stats.avgDailyCost) : '—'}</strong>
          <span className="stat-sub">
            {stats.costPerDelivery
              ? `${brl(stats.costPerDelivery)} por pacote entregue`
              : 'entre abastecimentos'}
          </span>
        </div>
        <div className="card stat">
          <span className="stat-label">Último abastecimento</span>
          <strong className="stat-value">{stats.lastFill ? brl(stats.lastFill.totalCost) : '—'}</strong>
          <span className="stat-sub">
            {stats.lastFill
              ? `${formatDateBR(stats.lastFill.date)} · ${fmt(stats.lastFill.liters, 2)} L`
              : 'nenhum registrado'}
          </span>
          {stats.forecast && (
            <span className="stat-sub">
              Deve durar ~{fmt(stats.forecast.daysLeft)} dias (até {formatDateBR(stats.forecast.endDate)})
              {stats.forecast.rangeKm ? ` · ~${fmt(stats.forecast.rangeKm, 0)} km` : ''}
            </span>
          )}
        </div>
      </div>

      <section className="card form-card">
        <h3>{editing ? 'Editar abastecimento' : 'Novo abastecimento'}</h3>
        <form onSubmit={submit}>
          <div className="grid cards-2">
            <label>
              Data
              <input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
            </label>
            <label>
              Valor total (R$)
              <input inputMode="decimal" value={totalCost} placeholder="Ex.: 150,00"
                onChange={(e) => setTotalCost(e.target.value)} required />
            </label>
            <label>
              Preço do litro (R$)
              <input inputMode="decimal" value={price}
                onChange={(e) => setPrice(e.target.value)} required />
            </label>
            <label>
              Litros
              <input inputMode="decimal"
                value={litersTouched ? liters : autoLiters ? fmt(autoLiters, 2) : ''}
                placeholder="calculado sozinho"
                onChange={(e) => { setLiters(e.target.value); setLitersTouched(true); }} />
            </label>
            <label>
              Odômetro do painel (km) — recomendado
              <input inputMode="numeric" value={odometer} placeholder="Ex.: 152340"
                onChange={(e) => setOdometer(e.target.value)} />
            </label>
            <label>
              Km desde o último abastecimento (opcional)
              <input inputMode="decimal" value={kmSinceLast} placeholder="se não anotou o painel"
                onChange={(e) => setKmSinceLast(e.target.value)} />
            </label>
          </div>
          <p className="hint">
            Litros = valor ÷ preço do litro, calculado automaticamente (dá para ajustar na mão).
            Anotar o odômetro a cada abastecimento é o que faz o consumo sair certo.
          </p>
          {error && <p className="alert" role="alert">{error}</p>}
          <div className="actions">
            {editing && (
              <button type="button" className="btn" onClick={resetForm}>Cancelar edição</button>
            )}
            <button type="submit" className="btn primary" disabled={saving}>
              {saving ? 'Salvando…' : editing ? 'Salvar alterações' : 'Salvar abastecimento'}
            </button>
          </div>
        </form>
      </section>

      <h3 className="list-title">Abastecimentos</h3>
      {stats.fills.length === 0 ? (
        <div className="card empty"><h3>Nenhum abastecimento ainda</h3><p>Registre o primeiro abastecimento no formulário acima para começar a medir o consumo.</p></div>
      ) : (
        <>
        <ul className="record-list mobile-only">
          {[...stats.fills].reverse().map((fill) => {
            const interval = intervalByFill.get(fill.id);
            return (
              <AccCard
                key={fill.id}
                open={openId === fill.id}
                onToggle={() => setOpenId(openId === fill.id ? null : fill.id)}
                head={
                  <>
                    <span className="seal seal-fuel"><FuelIcon /></span>
                    <span className="acc-main">
                      <strong className="acc-title">{formatDateLong(fill.date)}</strong>
                      <span className="acc-sub">
                        {fmt(fill.liters, 2)} L a {brl(fill.pricePerLiter)}/L
                        {interval ? ` · ${fmt(interval.kmPerLiter)} km/L` : ''}
                      </span>
                    </span>
                    <span className="acc-side">
                      <strong className="acc-value">{brl(fill.totalCost)}</strong>
                      <span className="acc-sub">abastecimento</span>
                    </span>
                  </>
                }
              >
                <DetailGrid>
                  <DetailBox label="Valor total" strong>{brl(fill.totalCost)}</DetailBox>
                  <DetailBox label="Litros">{fmt(fill.liters, 2)} L</DetailBox>
                  <DetailBox label="Preço do litro">{brl(fill.pricePerLiter)}</DetailBox>
                  <DetailBox label="Odômetro (painel)">
                    {fill.odometer !== undefined ? `${fill.odometer.toLocaleString('pt-BR')} km` : '—'}
                  </DetailBox>
                  <DetailBox label="Trip desde o último">
                    {fill.kmSinceLast !== undefined ? `${fmtNum(fill.kmSinceLast, 0)} km` : '—'}
                  </DetailBox>
                  {interval ? (
                    <>
                      <DetailBox label="Km no intervalo">
                        {fmt(interval.km, 0)} km em {interval.days} dia(s)
                        {interval.kmSource === 'registros' ? ' (km dos registros)' : ''}
                      </DetailBox>
                      <DetailBox label="Consumo" strong>{fmt(interval.kmPerLiter)} km/L</DetailBox>
                    </>
                  ) : (
                    <DetailBox label="Consumo">primeiro abastecimento — sai no próximo</DetailBox>
                  )}
                </DetailGrid>
                <div className="acc-actions">
                  <button className="btn acc-btn" onClick={() => startEdit(fill)}>
                    <PencilIcon /> Editar
                  </button>
                  <button
                    className="btn acc-btn danger"
                    onClick={() => { if (confirm('Excluir este abastecimento?')) void onDelete(fill.id); }}
                  >
                    <TrashIcon /> Excluir
                  </button>
                </div>
              </AccCard>
            );
          })}
        </ul>

        <div className="card table-card desktop-only">
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Data</th><th className="num">Litros</th><th className="num">Preço/L</th>
                  <th className="num">Odômetro</th><th className="num">Consumo</th>
                  <th className="num">Valor</th><th aria-label="Detalhes" />
                </tr>
              </thead>
              <tbody>
                {[...stats.fills].reverse().map((fill) => {
                  const interval = intervalByFill.get(fill.id);
                  const open = openId === fill.id;
                  return (
                    <Fragment key={fill.id}>
                      <tr className="row-clickable" onClick={() => setOpenId(open ? null : fill.id)} aria-expanded={open}>
                        <td><strong>{formatDateLong(fill.date)}</strong></td>
                        <td className="num">{fmt(fill.liters, 2)} L</td>
                        <td className="num">{brl(fill.pricePerLiter)}</td>
                        <td className="num">{fill.odometer !== undefined ? `${fill.odometer.toLocaleString('pt-BR')} km` : '—'}</td>
                        <td className="num">{interval ? `${fmt(interval.kmPerLiter)} km/L` : '—'}</td>
                        <td className="num"><strong>{brl(fill.totalCost)}</strong></td>
                        <td className="num"><span className="acc-chev" style={open ? { transform: 'rotate(180deg)' } : undefined}><ChevronIcon /></span></td>
                      </tr>
                      {open && (
                        <tr key={`${fill.id}-detail`} className="detail-row">
                          <td colSpan={7}>
                            <DetailGrid>
                              <DetailBox label="Valor total" strong>{brl(fill.totalCost)}</DetailBox>
                              <DetailBox label="Litros">{fmt(fill.liters, 2)} L</DetailBox>
                              <DetailBox label="Preço do litro">{brl(fill.pricePerLiter)}</DetailBox>
                              <DetailBox label="Odômetro (painel)">{fill.odometer !== undefined ? `${fill.odometer.toLocaleString('pt-BR')} km` : '—'}</DetailBox>
                              <DetailBox label="Trip desde o último">{fill.kmSinceLast !== undefined ? `${fmtNum(fill.kmSinceLast, 0)} km` : '—'}</DetailBox>
                              {interval ? (
                                <>
                                  <DetailBox label="Km no intervalo">{fmt(interval.km, 0)} km em {interval.days} dia(s){interval.kmSource === 'registros' ? ' (km dos registros)' : ''}</DetailBox>
                                  <DetailBox label="Consumo" strong>{fmt(interval.kmPerLiter)} km/L</DetailBox>
                                </>
                              ) : (
                                <DetailBox label="Consumo">primeiro abastecimento — sai no próximo</DetailBox>
                              )}
                            </DetailGrid>
                            <div className="acc-actions">
                              <button className="btn acc-btn" onClick={() => startEdit(fill)}><PencilIcon /> Editar</button>
                              <button className="btn acc-btn danger" onClick={() => { if (confirm('Excluir este abastecimento?')) void onDelete(fill.id); }}><TrashIcon /> Excluir</button>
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
