import { PLATFORM_LABEL, type DeliveryRecord, type FuelFill, type PaymentMarks, type Platform } from '../types';
import { addDays, brl, formatDayShort, round2, todayISO, weekStart } from '../lib/format';
import { groupPayments, periodOf, totalsToReceive } from '../lib/payments';
import { computeFuelStats, dayFuelCost, netWithFuel, type FuelStats } from '../lib/fuel';

interface Props {
  records: DeliveryRecord[];
  marks: PaymentMarks;
  fuelFills: FuelFill[];
  goRegister: () => void;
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

export default function Dashboard({ records, marks, fuelFills, goRegister }: Props) {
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

  if (records.length === 0) {
    return (
      <section className="empty">
        <h2>Nenhum registro ainda</h2>
        <p>Registre seu primeiro dia de entregas ou importe o backup do app atual em Estatísticas.</p>
        <button className="btn primary" onClick={goRegister}>Registrar entregas</button>
      </section>
    );
  }

  return (
    <section>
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
