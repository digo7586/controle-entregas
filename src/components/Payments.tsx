import { useState } from 'react';
import { PLATFORM_LABEL, type DeliveryRecord, type PaymentMarks, type Platform } from '../types';
import { brl, formatDateBR } from '../lib/format';
import { groupPayments, totalToReceive } from '../lib/payments';

type PlatformFilter = 'all' | Platform;
type StatusFilter = 'all' | 'open' | 'paid';

interface Props {
  records: DeliveryRecord[];
  marks: PaymentMarks;
  onTogglePaid: (key: string, paid: boolean) => Promise<void>;
}

export default function Payments({ records, marks, onTogglePaid }: Props) {
  const [platform, setPlatform] = useState<PlatformFilter>('all');
  const [status, setStatus] = useState<StatusFilter>('all');
  const groups = groupPayments(records, marks);
  const filtered = groups.filter(
    (g) =>
      (platform === 'all' || g.platform === platform) &&
      (status === 'all' || (status === 'paid') === g.paid),
  );

  return (
    <section>
      <h2 className="section-title">Pagamentos</h2>
      <p className="hint">Recebimentos quinzenais por transportadora</p>

      <div className="card total-receive">
        <span>TOTAL A RECEBER</span>
        <strong>{brl(totalToReceive(groups))}</strong>
      </div>

      <div className="segmented filters">
        {([['all', 'Todos'], ['imile', 'iMile'], ['jt', 'J&T']] as [PlatformFilter, string][]).map(([v, l]) => (
          <button key={v} className={platform === v ? 'seg active' : 'seg'} onClick={() => setPlatform(v)}>{l}</button>
        ))}
      </div>
      <div className="segmented filters">
        {([['all', 'Todos'], ['open', 'A receber'], ['paid', 'Pago']] as [StatusFilter, string][]).map(([v, l]) => (
          <button key={v} className={status === v ? 'seg active' : 'seg'} onClick={() => setStatus(v)}>{l}</button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <p className="empty-line">Nenhum pagamento encontrado.</p>
      ) : (
        <ul className="record-list">
          {filtered.map((g) => (
            <li key={g.key} className="card record">
              <div className="record-main">
                <strong>{formatDateBR(g.periodStart)} a {formatDateBR(g.periodEnd)}</strong>
                <span className={`badge platform-${g.platform}`}>{PLATFORM_LABEL[g.platform]}</span>
                <span>{g.packages} pacotes · vence em {formatDateBR(g.dueDate)}</span>
                <span className={g.paid ? 'status paid' : 'status open'}>{g.paid ? 'Pago' : 'A receber'}</span>
              </div>
              <div className="record-side">
                <strong>{brl(g.gross)}</strong>
                <button className="btn small" onClick={() => void onTogglePaid(g.key, !g.paid)}>
                  {g.paid ? 'Desmarcar pago' : 'Marcar como pago'}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <footer className="rules">
        <p><strong>iMile:</strong> dias 1–15 pagos dia 25 do mês seguinte; dias 16–fim pagos dia 10 do segundo mês seguinte.</p>
        <p><strong>J&T:</strong> dias 1–15 pagos dia 30 do mesmo mês (ou último dia); dias 16–fim pagos dia 15 do mês seguinte.</p>
      </footer>
    </section>
  );
}
