import { useState, type ReactNode } from 'react';
import {
  PLATFORM_LABEL, sumBonus,
  type DeliveryRecord, type FuelFill, type PaymentMarks, type Platform,
} from '../types';
import { addDays, brl, parseISO, quinzenaLabel, round2, todayISO, weekStart } from '../lib/format';
import { groupPayments, periodOf, totalsToReceive, type PaymentGroup } from '../lib/payments';
import { computeFuelStats, dayFuelCost, netWithFuel, type FuelStats } from '../lib/fuel';
import { SvgIcon } from './ui';

interface Props {
  records: DeliveryRecord[];
  marks: PaymentMarks;
  fuelFills: FuelFill[];
  goRegister: () => void;
  onEdit: (record: DeliveryRecord) => void;
  onDelete: (id: string) => Promise<void>;
}

type PeriodFilter = 'all' | '30d' | 'month' | 'year';

const sum = (rs: DeliveryRecord[], f: (r: DeliveryRecord) => number) =>
  round2(rs.reduce((s, r) => s + f(r), 0));

const DollarIcon = () => (
  <SvgIcon size={18}><path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" /></SvgIcon>
);
const TrendIcon = () => (
  <SvgIcon size={18}><path d="m22 7-8.5 8.5-5-5L2 17" /><path d="M16 7h6v6" /></SvgIcon>
);
const BoxIcon = () => (
  <SvgIcon size={18}>
    <path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z" />
    <path d="m3.3 7 8.7 5 8.7-5M12 22V12" />
  </SvgIcon>
);
const CalendarIcon = () => (
  <SvgIcon size={18}>
    <path d="M8 2v4M16 2v4" /><rect x="3" y="4" width="18" height="18" rx="2" /><path d="M3 10h18" />
  </SvgIcon>
);

/** Card empilhado do Início antigo: ícone em quadrado + rótulo/valor/sub. */
function SummaryCard({ icon, label, records, sub, fuelStats }: {
  icon: ReactNode;
  label: string;
  records: DeliveryRecord[];
  sub: string;
  fuelStats: FuelStats;
}) {
  const { gross, fuel, net, estimated, hasFuel } = netWithFuel(records, fuelStats);
  return (
    <div className="card summary-card">
      <span className="summary-icon" aria-hidden>{icon}</span>
      <span className="summary-main">
        <span className="summary-label">{label}</span>
        <strong className="summary-value">{brl(hasFuel ? net : gross)}</strong>
        <span className="summary-sub">
          {sub}
          {hasFuel ? ` · líquido${estimated ? ' (estimativa)' : ''}, bruto ${brl(gross)} − combustível ${brl(fuel)}` : ''}
        </span>
      </span>
    </div>
  );
}

const MONTHS_LONG = [
  'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
];

/** Quinzena -> '1° DEZ 2026' / '2° DEZ 2026' (faixa de próximos pagamentos). */
function periodBandLabel(g: PaymentGroup): string {
  return quinzenaLabel(g.periodStart).toUpperCase();
}

/** '2027-01-25' -> '25 de janeiro de 2027'. */
function dueLongLabel(iso: string): string {
  const d = parseISO(iso);
  return `${d.getDate()} de ${MONTHS_LONG[d.getMonth()]} de ${d.getFullYear()}`;
}

export default function Dashboard({ records, marks, fuelFills, goRegister }: Props) {
  const [period, setPeriod] = useState<PeriodFilter>('all');
  const fuelStats = computeFuelStats(fuelFills, records);
  const today = todayISO();
  const week = weekStart(today);
  const quinzena = periodOf(today);
  const groups = groupPayments(records, marks, fuelStats);

  // Seletor de período filtra o TOTAL GERAL e os cards por transportadora
  // (Hoje/Semana/Quinzena e Próximos pagamentos são sempre os atuais).
  const inPeriod = (r: DeliveryRecord): boolean => {
    if (period === '30d') return r.date > addDays(today, -30) && r.date <= today;
    if (period === 'month') return r.date.startsWith(today.slice(0, 7));
    if (period === 'year') return r.date.startsWith(today.slice(0, 4));
    return true;
  };
  const periodRecords = records.filter(inPeriod);
  const periodLabel = {
    all: 'Todos os períodos', '30d': 'Últimos 30 dias', month: 'Este mês', year: 'Este ano',
  }[period];

  const todayRecords = records.filter((r) => r.date === today);
  const weekRecords = records.filter((r) => r.date >= week && r.date <= addDays(week, 6));
  const quinzenaRecords = records.filter((r) => r.date >= quinzena.start && r.date <= quinzena.end);
  const quinzenaAtualLabel = quinzenaLabel(quinzena.start);

  // Próximo pagamento de cada transportadora (quinzena aberta que vence antes).
  const nextPayments = (['imile', 'jt'] as Platform[])
    .map((p) => groups
      .filter((g) => g.platform === p && !g.paid)
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate))[0])
    .filter((g): g is PaymentGroup => Boolean(g))
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));

  const last7 = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6));
  const dayCosts = last7.map((day) => dayFuelCost(records.filter((r) => r.date === day), fuelStats));
  const dayNet = last7.map((day, i) =>
    round2(sum(records.filter((r) => r.date === day), (r) => r.grossEarning) - dayCosts[i].cost));
  const dayHasFuel = dayCosts.some((d) => d.cost > 0);
  const dayEstimated = dayCosts.some((d) => d.estimated && d.cost > 0);
  const maxDay = Math.max(...dayNet, 0);
  // Eixo em 4 degraus redondos, como no antigo (R$380/285/190/95/0).
  const axisMax = Math.max(100, Math.ceil(maxDay / 100) * 100);
  const axisSteps = [1, 0.75, 0.5, 0.25, 0].map((f) => Math.round(axisMax * f));

  if (records.length === 0) {
    return (
      <section>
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
      <div className="page-head">
        <div className="page-head-main">
          <h2 className="section-title">Início</h2>
          <p className="section-sub">Resumo operacional e financeiro das suas entregas</p>
        </div>
        <button className="btn primary" onClick={goRegister}>+ Registrar entregas</button>
      </div>
      <label className="period-select">
        <span className="sr-only">Período</span>
        <select value={period} onChange={(e) => setPeriod(e.target.value as PeriodFilter)}>
          <option value="all">Todos os períodos</option>
          <option value="30d">Últimos 30 dias</option>
          <option value="month">Este mês</option>
          <option value="year">Este ano</option>
        </select>
      </label>

      <div className="kpi-grid">
      <SummaryCard
        icon={<DollarIcon />} label="HOJE" records={todayRecords} fuelStats={fuelStats}
        sub={`${todayRecords.reduce((s, r) => s + r.packages, 0).toLocaleString('pt-BR')} pacotes`}
      />
      <SummaryCard
        icon={<TrendIcon />} label="SEMANA" records={weekRecords} fuelStats={fuelStats}
        sub="Total semanal"
      />
      <SummaryCard
        icon={<BoxIcon />} label="QUINZENA ATUAL" records={quinzenaRecords} fuelStats={fuelStats}
        sub={quinzenaAtualLabel}
      />
      <SummaryCard
        icon={<TrendIcon />} label="TOTAL GERAL" records={periodRecords} fuelStats={fuelStats}
        sub={`${periodRecords.reduce((s, r) => s + r.packages, 0).toLocaleString('pt-BR')} pacotes${period === 'all' ? '' : ` · ${periodLabel.toLowerCase()}`}`}
      />
      </div>

      <div className="grid cards-2 platform-cards">
        {(['imile', 'jt'] as Platform[]).map((p) => {
          const rs = periodRecords.filter((r) => r.platform === p);
          const t = totalsToReceive(groups, p);
          return (
            <div key={p} className={`card platform-card platform-${p}`}>
              <div className="platform-head">
                <strong className={`platform-name platform-${p}`}>{PLATFORM_LABEL[p]}</strong>
                <span className={`badge platform-${p}`}>A receber</span>
              </div>
              <span className="summary-sub">{t.hasFuel ? `Líquido${t.fuelEstimated ? ' (estimativa)' : ''}` : 'Total a receber'}</span>
              <strong className="platform-value">{brl(t.net)}</strong>
              {t.hasFuel && (
                <span className="summary-sub">bruto {brl(t.gross)} − combustível {brl(t.fuel)}</span>
              )}
              <div className="platform-meta">
                <div><span>Pacotes</span><strong>{rs.reduce((s, r) => s + r.packages, 0).toLocaleString('pt-BR')}</strong></div>
                <div><span>Bônus</span><strong>{brl(sumBonus(rs))}</strong></div>
                <div><span>Registros</span><strong>{rs.length}</strong></div>
              </div>
            </div>
          );
        })}
      </div>

      {nextPayments.length > 0 && (
        <>
          <h3 className="list-title caps">PRÓXIMOS PAGAMENTOS</h3>
          {nextPayments.map((g) => (
            <div key={g.key} className={`pay-band platform-${g.platform}`}>
              <span className="pay-band-icon" aria-hidden><CalendarIcon /></span>
              <span className="pay-band-main">
                <strong>{PLATFORM_LABEL[g.platform].toUpperCase()} · {periodBandLabel(g)}</strong>
                <span>{dueLongLabel(g.dueDate)}{g.hasFuel ? ` · líquido${g.fuelEstimated ? ' (estimativa)' : ''}` : ''}</span>
              </span>
              <strong className="pay-band-value">{brl(g.net)}</strong>
            </div>
          ))}
        </>
      )}

      <div className="card chart-card">
        <h3>Lucro{dayHasFuel ? ` líquido${dayEstimated ? ' (estimativa)' : ''}` : ''} — Últimos 7 dias</h3>
        <p className="chart-legend"><i aria-hidden /> Lucro por dia (R$)</p>
        <div className="chart-wrap">
          <div className="chart-axis" aria-hidden>
            {axisSteps.map((v) => <span key={v}>R${v.toLocaleString('pt-BR')}</span>)}
          </div>
          <div className="chart" role="img" aria-label="Gráfico de lucro dos últimos 7 dias">
            {last7.map((day, i) => (
              <div key={day} className="chart-col">
                <div className="chart-track">
                  <div
                    className="chart-bar"
                    title={`${day.slice(8, 10)}/${day.slice(5, 7)}: ${brl(dayNet[i])}`}
                    style={{ height: `${Math.max(dayNet[i] > 0 ? 2 : 0, (dayNet[i] / axisMax) * 100)}%` }}
                  />
                </div>
                <span className="chart-label">
                  {day.slice(8, 10)}/{day.slice(5, 7)}
                </span>
              </div>
            ))}
          </div>
        </div>
        {!dayHasFuel && <p className="hint">Registre abastecimentos na aba Combustível para ver o lucro líquido estimado.</p>}
      </div>
    </section>
  );
}
