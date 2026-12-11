import { useRef, useState } from 'react';
import { PLATFORM_LABEL, type DeliveryRecord, type FuelFill, type Platform, type Settings } from '../types';
import { brl, round2, todayISO } from '../lib/format';
import {
  backupToJSON, download, parseImportCSV, parseImportJSON, recordsToCSV,
  type ImportedBackup,
} from '../lib/transfer';
import { computeFuelStats, netWithFuel } from '../lib/fuel';
import SettingsScreen from './Settings';
import { useAuth } from '../auth/AuthGate';

interface Props {
  records: DeliveryRecord[];
  fuelFills: FuelFill[];
  settings: Settings;
  onImport: (backup: ImportedBackup) => Promise<{ imported: number; importedFills: number; total: number }>;
  onSaveSettings: (settings: Settings) => Promise<void>;
}

export default function Stats({ records, fuelFills, settings, onImport, onSaveSettings }: Props) {
  const { user, signOut } = useAuth();
  const fileRef = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState('');
  const [importing, setImporting] = useState(false);
  const totalPackages = records.reduce((s, r) => s + r.packages, 0);
  const totalValue = round2(records.reduce((s, r) => s + r.grossEarning, 0));
  const fuelStats = computeFuelStats(fuelFills, records);
  const { net: totalNet, estimated: netEstimated, hasFuel } = netWithFuel(records, fuelStats);
  const totalKm = round2(records.reduce((s, r) => s + (r.km ?? 0), 0));

  async function handleFile(file: File) {
    try {
      const text = await file.text();
      const backup: ImportedBackup = file.name.toLowerCase().endsWith('.csv')
        ? { records: parseImportCSV(text), fuelFills: [] }
        : parseImportJSON(text);
      if (backup.records.length === 0 && backup.fuelFills.length === 0) {
        setMessage('Nenhum registro válido encontrado no arquivo.');
        return;
      }
      setImporting(true);
      setMessage('Importando…');
      const { imported, importedFills, total } = await onImport(backup);
      setMessage(
        `${imported} registros importados` +
        (importedFills ? ` e ${importedFills} abastecimentos` : '') +
        `. Total agora: ${total} registros.`,
      );
    } catch (err) {
      setMessage(err instanceof Error && err.message
        ? `Não consegui importar: ${err.message}`
        : 'Não consegui ler esse arquivo. Confira se é o backup JSON ou CSV do app.');
    } finally {
      setImporting(false);
    }
  }

  return (
    <section>
      <h2 className="section-title">Estatísticas</h2>
      <div className="grid cards-4">
        <div className="card stat"><span className="stat-label">Total de registros</span><strong className="stat-value">{records.length}</strong></div>
        <div className="card stat"><span className="stat-label">Total de pacotes</span><strong className="stat-value">{totalPackages}</strong></div>
        <div className="card stat"><span className="stat-label">Valor total (bruto)</span><strong className="stat-value">{brl(totalValue)}</strong></div>
        <div className="card stat">
          <span className="stat-label">{hasFuel ? `Lucro líquido total${netEstimated ? ' (estimativa)' : ''}` : 'Média por registro'}</span>
          <strong className="stat-value">{brl(hasFuel ? totalNet : records.length ? round2(totalValue / records.length) : 0)}</strong>
          {totalKm > 0 && <span className="stat-sub">{totalKm} km rodados</span>}
        </div>
      </div>

      <div className="card">
        <h3>Por transportadora</h3>
        {(['imile', 'jt'] as Platform[]).map((p) => {
          const rs = records.filter((r) => r.platform === p);
          return (
            <p key={p} className="row-line">
              <span className={`badge platform-${p}`}>{PLATFORM_LABEL[p]}</span>
              <span>{rs.length} registros · {rs.reduce((s, r) => s + r.packages, 0)} pacotes</span>
              <strong>{brl(round2(rs.reduce((s, r) => s + r.grossEarning, 0)))}</strong>
            </p>
          );
        })}
      </div>

      <div className="card">
        <h3>Dados</h3>
        <p className="hint">Backup JSON inclui registros e abastecimentos; o backup antigo do app atual também é aceito. CSV leva só os registros. Importar substitui itens com o mesmo id.</p>
        <div className="actions">
          <button className="btn" disabled={records.length === 0 && fuelFills.length === 0}
            onClick={() => download(`entregas-backup-${todayISO()}.json`, backupToJSON(records, fuelFills), 'application/json')}>
            Exportar JSON
          </button>
          <button className="btn" disabled={records.length === 0}
            onClick={() => download(`entregas-backup-${todayISO()}.csv`, recordsToCSV(records), 'text/csv')}>
            Exportar CSV
          </button>
          <button className="btn primary" disabled={importing} onClick={() => fileRef.current?.click()}>{importing ? 'Importando…' : 'Importar backup'}</button>
          <input
            ref={fileRef}
            type="file"
            accept=".json,.csv,application/json,text/csv"
            hidden
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void handleFile(file);
              e.target.value = '';
            }}
          />
        </div>
        {message && <p className="hint" role="status">{message}</p>}
      </div>

      {user && (
        <div className="card">
          <h3>Conta</h3>
          <p className="row-line">
            <span>{user.nome ? `${user.nome} · ` : ''}{user.email}</span>
            <button className="btn small" onClick={() => void signOut()}>Sair</button>
          </p>
          <p className="hint">Seus dados estão salvos na nuvem e aparecem em qualquer aparelho com este login.</p>
        </div>
      )}

      <SettingsScreen
        key={JSON.stringify(settings)}
        settings={settings}
        onSave={onSaveSettings}
      />
    </section>
  );
}
