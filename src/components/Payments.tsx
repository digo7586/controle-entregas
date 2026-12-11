import { useState } from 'react';
import { PLATFORM_LABEL, type DeliveryRecord, type FuelFill, type PaymentMarks, type Platform } from '../types';
import { brl, formatDateBR, formatDateLong, quinzenaLabel } from '../lib/format';
import { groupPayments, totalsToReceive } from '../lib/payments';
import { computeFuelStats } from '../lib/fuel';
import { AccCard, DetailBox, DetailGrid, MiniStats, PlatformSeal } from './ui';

type PlatformFilter = 'all' | Platform;
type StatusFilter = 'all' | 'open' | 'paid';

interface Props {
  records: DeliveryRecord[];
  fuelFills: FuelFill[];
  marks: PaymentMarks;
  onTogglePaid: (key: string, paid: boolean) => Promise<void>;
}

export default function Payments({ records, fuelFills, marks, onTogglePaid }: Props) {
  const [platform, setPlatform] = useState<PlatformFilter>('all');
  const [status, setStatus] = useState<StatusFilter>('all');
  const [openKey, setOpenKey] = useState<string | null>(null);
  const groups = groupPayments(records, marks, computeFuelStats(fuelFills, records));
  const totals = totalsToReceive(groups);
  const receivedNet = groups.filter((g) => g.paid).reduce((sum, g) => sum + g.net, 0);
  const openCount = groups.filter((g) => !g.paid).length;
  const filtered = groups.filter(
    (g) =>
      (platform === 'all' || g.platform === platform) &&
      (status === 'all' || (status === 'paid') === g.paid),
  );

  return (
    <section>
      <div className="page-head">
        <div className="page-head-main">
          <h2 className="section-title">Pagamentos</h2>
          <p className="section-sub">Recebimentos quinzenais por transportadora, já descontando o combustível</p>
        </div>
      </div>

      <div className="card total-receive">
        <span>TOTAL A RECEBER (LÍQUIDO){totals.fuelEstimated ? ' (estimativa)' : ''}</span>
        <strong>{brl(totals.net)}</strong>
        {totals.hasFuel ? (
          <span className="total-receive-sub">
            Bruto {brl(totals.gross)} · Combustível{totals.fuelEstimated ? ' estimado' : ''} −{brl(totals.fuel)}
          </span>
        ) : (
          <span className="total-receive-sub">
            Bruto {brl(totals.gross)} · sem desconto de combustível (registre abastecimentos)
          </span>
        )}
      </div>

      <MiniStats items={[
        { label: 'A receber', value: brl(totals.net) },
        { label: 'Recebido', value: brl(receivedNet) },
        { label: 'Pendentes', value: String(openCount) },
      ]} />

      <div className="filter-row">
        <div className="segmented filters" role="group" aria-label="Filtrar por transportadora">
          {([['all', 'Todos'], ['imile', 'iMile'], ['jt', 'J&T']] as [PlatformFilter, string][]).map(([v, l]) => (
            <button key={v} className={platform === v ? 'seg active' : 'seg'} onClick={() => setPlatform(v)}>{l}</button>
          ))}
        </div>
        <div className="segmented filters" role="group" aria-label="Filtrar por status">
          {([['all', 'Todos'], ['open', 'A receber'], ['paid', 'Pago']] as [StatusFilter, string][]).map(([v, l]) => (
            <button key={v} className={status === v ? 'seg active' : 'seg'} onClick={() => setStatus(v)}>{l}</button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="card empty"><h3>Nenhum pagamento encontrado</h3><p>Troque os filtros acima para ver outras quinzenas.</p></div>
      ) : (
        <ul className="record-list">
          {filtered.map((g) => (
            <AccCard
              key={g.key}
              open={openKey === g.key}
              onToggle={() => setOpenKey(openKey === g.key ? null : g.key)}
              head={
                <>
                  <PlatformSeal platform={g.platform} />
                  <span className="acc-main">
                    <strong className="acc-title wrap">
                      {quinzenaLabel(g.periodStart)}
                    </strong>
                    <span className="acc-sub">
                      {PLATFORM_LABEL[g.platform]} · {g.packages.toLocaleString('pt-BR')} pacotes · vence {formatDateLong(g.dueDate)}
                    </span>
                  </span>
                  <span className="acc-side">
                    <strong className="acc-value">{brl(g.net)}</strong>
                    <span className={g.paid ? 'status paid' : 'status open'}>
                      {g.paid ? 'Pago' : 'A receber'}
                    </span>
                  </span>
                </>
              }
            >
              <DetailGrid>
                <DetailBox label="Empresa">{PLATFORM_LABEL[g.platform]}</DetailBox>
                <DetailBox label="Período">{formatDateLong(g.periodStart)} a {formatDateLong(g.periodEnd)}</DetailBox>
                <DetailBox label="Vencimento">{formatDateBR(g.dueDate)}</DetailBox>
                <DetailBox label="Pacotes">{g.packages.toLocaleString('pt-BR')}</DetailBox>
                <DetailBox label="Registros">{g.records.length}</DetailBox>
                <DetailBox label="Bruto">{brl(g.gross)}</DetailBox>
                <DetailBox label={g.fuelEstimated ? 'Combustível (estimado)' : 'Combustível'}>
                  {g.hasFuel ? `−${brl(g.fuel)}` : 'sem desconto'}
                </DetailBox>
                <DetailBox label="Líquido" strong>{brl(g.net)}</DetailBox>
                <DetailBox label="Status">{g.paid ? 'Pago' : 'A receber'}</DetailBox>
              </DetailGrid>
              <div className="acc-actions">
                <button
                  className={`btn acc-btn${g.paid ? '' : ' primary'}`}
                  onClick={() => void onTogglePaid(g.key, !g.paid)}
                >
                  {g.paid ? 'Desmarcar pago' : 'Marcar como pago'}
                </button>
              </div>
            </AccCard>
          ))}
        </ul>
      )}

      <footer className="rules">
        <p>O líquido é o bruto menos o combustível do período (manual, ou estimado pelos abastecimentos/km). Com iMile e J&T no mesmo dia, o combustível do dia é dividido proporcional ao bruto de cada uma.</p>
        <p><strong>iMile:</strong> dias 1–15 pagos dia 25 do mês seguinte; dias 16–fim pagos dia 10 do segundo mês seguinte.</p>
        <p><strong>J&T:</strong> dias 1–15 pagos dia 30 do mesmo mês (ou último dia); dias 16–fim pagos dia 15 do mês seguinte.</p>
      </footer>
    </section>
  );
}
