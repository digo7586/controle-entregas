import { PLATFORM_LABEL, type DeliveryRecord, type FuelFill, type PaymentMarks, type Platform } from '../types';
import { addDays, brl, formatDayShort, round2, todayISO, weekStart } from '../lib/format';
import { groupPayments, periodOf, totalsToReceive } from '../lib/payments';
import { computeFuelStats, dayFuelCost, netWithFuel, type FuelStats } from '../lib/fuel';
import { useState } from 'react';
import RecordCard from './RecordCard';

interface Props {
  records: DeliveryRecord[];
  marks: PaymentMarks;
  fuelFills: FuelFill[];
  goRegister: () => void;
  onEdit: (record: DeliveryRecord) => void;
  onDelete: (id: string) => Promise<void>;
}

const sum = (rs: DeliveryRecord[], f: (r: DeliveryRecord) => number) =>
  round2(rs.reduce((s, r) => s + f(r), 0));

function PeriodCard({ label, records, fuelStats }: {
  label: string; records: DeliveryRecord[]; fuelStats: FuelStats;
}) {
  const { gross, fuel, net, estimated, hasFuel } = netWithFuel(records, fuelStats);
  const packages = records.reduce((s, r) => s + r.packages, 0);
  return (
    <div className="card stat">
      <span className="stat-label">
        {label}{hasFuel ? (estimated ? ' · líquido (estimativa)' : ' · líquido') : ''}
      </span>
      <strong className="stat-value">{brl(hasFuel ? net : gross)}</strong>
      <span className="stat-sub">
        {packages} pacotes{hasFuel ? ` · bruto ${brl(gross)} · combustível ${brl(fuel)}` : ''}
      </span>
    </div>
  );
}

export default function Dashboard({ records, marks, fuelFills, goRegister, onEdit, onDelete }: Props) {
  const [openId, setOpenId] = useState<string | null>(null);
  const fuelStats = computeFuelStats(fuelFills, records);
  const today = todayISO();
  const week = weekStart(today);
  const quinzena = periodOf(today);
  const groups = groupPayments(records, marks, fuelStats);

  const last7 = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6));
  const dayCosts = last7.map((day) => dayFuelCost(records.filter((r) => r.date === day), fuelStats));
  const dayNet = last7.map((day, i) =>
    round2(sum(records.filter((r) => r.date === day), (r) => r.grossEarning) - dayCosts[i].cost));
  const dayHasFuel = dayCosts.some((d) => d.cost > 0);
  const dayEstimated = dayCosts.some((d) => d.estimated && d.cost > 0);
  const max = Math.max(...dayNet, 1);

  const month = today.slice(0, 7);
  const monthRecords = records.filter((r) => r.date.startsWith(month));
  const monthNet = netWithFuel(monthRecords, fuelStats);
  const receive = totalsToReceive(groups);
  const monthLabel = new Date(`${month}-15T12:00:00`).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });

  if (records.length === 0) {
    return (
      <section>
        <div className="hero">
          <span className="hero-label">Total a receber (líquido)</span>
          <strong className="hero-value">{brl(0)}</strong>
          <span className="hero-sub">Nenhum registro ainda</span>
        </div>
        <div className="card empty">
          <h2>Nenhum registro ainda</h2>
          <p>Registre seu primeiro dia de entregas ou importe o backup do app atual em Estatísticas.</p>
          <button className="btn primary" onClick={goRegister}>Registrar entregas</button>
        </div>
      </section>
    );
  }

  return (
    <section>
      <div className="hero">
        <span className="hero-label">Total a receber (líquido){receive.fuelEstimated ? ' · estimativa' : ''}</span>
        <strong className="hero-value">{brl(receive.net)}</strong>
        <span className="hero-sub">
          {monthLabel}: {brl(monthNet.hasFuel ? monthNet.net : monthNet.gross)}
          {monthNet.hasFuel ? ' líquido' : ' bruto'} · {monthRecords.reduce((acc, r) => acc + r.packages, 0)} pacotes
        </span>
        <span className="hero-chips">
          {(['imile', 'jt'] as Platform[]).map((p) => {
            const t = totalsToReceive(groups, p);
            return <span key={p} className="hero-chip">{PLATFORM_LABEL[p]} · {brl(t.net)}</span>;
          })}
        </span>
      </div>

      <div className="grid cards-4">
        <PeriodCard label="Hoje" records={records.filter((r) => r.date === today)} fuelStats={fuelStats} />
        <PeriodCard label="Semana" records={records.filter((r) => r.date >= week && r.date <= addDays(week, 6))} fuelStats={fuelStats} />
        <PeriodCard label="Quinzena atual" records={records.filter((r) => r.date >= quinzena.start && r.date <= quinzena.end)} fuelStats={fuelStats} />
        <PeriodCard label="Total geral" records={records} fuelStats={fuelStats} />
      </div>

      <div className="grid cards-2">
        {(['imile', 'jt'] as Platform[]).map((p) => {
          const t = totalsToReceive(groups, p);
          return (
            <div key={p} className={`card stat platform-${p}`}>
              <span className="stat-label">
                {PLATFORM_LABEL[p]} — a receber (líquido){t.fuelEstimated ? ' (estimativa)' : ''}
              </span>
              <strong className="stat-value">{brl(t.net)}</strong>
              <span className="stat-sub">
                {t.hasFuel
                  ? `bruto ${brl(t.gross)} · combustível${t.fuelEstimated ? ' estimado' : ''} −${brl(t.fuel)}`
                  : 'sem desconto de combustível (registre abastecimentos)'}
              </span>
            </div>
          );
        })}
      </div>

      <h3 className="list-title">Últimos dias</h3>
      <ul className="record-list">
        {[...records]
          .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id))
          .slice(0, 5)
          .map((r) => (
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

      <div className="card">
        <h3>{dayHasFuel ? `Lucro líquido${dayEstimated ? ' (estimativa)' : ''}` : 'Ganhos (bruto)'} — últimos 7 dias</h3>
        <div className="chart" role="img" aria-label="Gráfico dos últimos 7 dias">
          {last7.map((day, i) => (
            <div key={day} className="chart-col">
              <span className="chart-value">{dayNet[i] > 0 ? brl(dayNet[i]) : ''}</span>
              <div className="chart-bar" style={{ height: `${Math.max(2, (dayNet[i] / max) * 100)}%` }} />
              <span className="chart-label">{formatDayShort(day)}</span>
            </div>
          ))}
        </div>
        {!dayHasFuel && <p className="hint">Registre abastecimentos na aba Combustível para ver o lucro líquido estimado.</p>}
      </div>
    </section>
  );
}
