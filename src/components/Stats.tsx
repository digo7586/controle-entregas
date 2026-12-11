import { useRef, useState } from 'react';
import { PLATFORM_LABEL, sumBonus, type DeliveryRecord, type FuelFill, type Platform, type Settings } from '../types';
import { brl, round2, todayISO } from '../lib/format';
import {
  backupToJSON, download, parseImportCSV, parseImportJSON, recordsToCSV,
  type ImportedBackup,
} from '../lib/transfer';
import { computeFuelStats, netWithFuel } from '../lib/fuel';
import SettingsScreen from './Settings';
import { AccCard, DetailBox, DetailGrid, MiniStats, PlatformSeal } from './ui';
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
  const [openPlatform, setOpenPlatform] = useState<Platform | null>(null);
  const totalPackages = records.reduce((s, r) => s + r.packages, 0);
  const totalValue = round2(records.reduce((s, r) => s + r.grossEarning, 0));
  const fuelStats = computeFuelStats(fuelFills, records);
  const { net: totalNet, estimated: netEstimated, hasFuel } = netWithFuel(records, fuelStats);
  const totalKm = round2(records.reduce((s, r) => s + (r.km ?? 0), 0));
  const totalBonus = sumBonus(records);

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
      <div className="page-head"><div className="page-head-main">
        <h2 className="section-title">Estatísticas</h2>
        <p className="section-sub">{records.length} registros no total · desempenho e resultados</p>
      </div></div>

      <h3 className="list-title caps">Desempenho geral</h3>

      <MiniStats items={[
        { label: 'Total', value: brl(totalValue) },
        { label: 'Pacotes', value: totalPackages.toLocaleString('pt-BR') },
        { label: 'Bônus', value: brl(totalBonus) },
      ]} />

      <div className="grid cards-2">
        <div className="card stat">
          <span className="stat-label">{hasFuel ? `Lucro líquido total${netEstimated ? ' (estimativa)' : ''}` : 'Média por registro'}</span>
          <strong className="stat-value">{brl(hasFuel ? totalNet : records.length ? round2(totalValue / records.length) : 0)}</strong>
          {totalKm > 0 && <span className="stat-sub">{totalKm.toLocaleString('pt-BR')} km rodados</span>}
        </div>
        <div className="card stat">
          <span className="stat-label">Média por registro</span>
          <strong className="stat-value">{brl(records.length ? round2(totalValue / records.length) : 0)}</strong>
          <span className="stat-sub">{records.length} registros · {totalPackages.toLocaleString('pt-BR')} pacotes</span>
        </div>
      </div>

      <h3 className="list-title caps">Comparação entre transportadoras</h3>
      <ul className="record-list">
        {(['imile', 'jt'] as Platform[]).map((p) => {
          const rs = records.filter((r) => r.platform === p);
          const gross = round2(rs.reduce((sum, r) => sum + r.grossEarning, 0));
          const bonus = sumBonus(rs);
          const packages = rs.reduce((sum, r) => sum + r.packages, 0);
          const net = netWithFuel(rs, fuelStats);
          return (
            <AccCard
              key={p}
              open={openPlatform === p}
              onToggle={() => setOpenPlatform(openPlatform === p ? null : p)}
              head={
                <>
                  <PlatformSeal platform={p} />
                  <span className="acc-main">
                    <strong className="acc-title">{PLATFORM_LABEL[p]}</strong>
                    <span className="acc-sub">{rs.length} registros · {packages.toLocaleString('pt-BR')} pacotes</span>
                  </span>
                  <span className="acc-side">
                    <strong className="acc-value">{brl(gross)}</strong>
                    <span className="acc-sub">total bruto</span>
                  </span>
                </>
              }
            >
              <DetailGrid>
                <DetailBox label="Registros">{rs.length}</DetailBox>
                <DetailBox label="Pacotes">{packages.toLocaleString('pt-BR')}</DetailBox>
                <DetailBox label="Bônus">{brl(bonus)}</DetailBox>
                <DetailBox label="Média por registro">{brl(rs.length ? round2(gross / rs.length) : 0)}</DetailBox>
                <DetailBox label="Bruto">{brl(gross)}</DetailBox>
                <DetailBox label="Líquido" strong>{brl(net.hasFuel ? net.net : gross)}</DetailBox>
              </DetailGrid>
            </AccCard>
          );
        })}
      </ul>

      <h3 className="list-title caps">Dados</h3>
      <div className="card">
        <h3>Backup e transferência</h3>
        <p className="hint"><strong>Exportar JSON</strong> salva registros e abastecimentos (backup completo). <strong>Exportar CSV</strong> leva só os registros, para abrir em planilha. <strong>Importar backup</strong> restaura um JSON/CSV — inclusive o backup antigo do app atual — substituindo itens com o mesmo id.</p>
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
        <>
        <h3 className="list-title caps">Conta</h3>
        <div className="card">
          <h3>Sua conta</h3>
          <p className="row-line">
            <span>{user.nome ? `${user.nome} · ` : ''}{user.email}</span>
            <button className="btn small" onClick={() => void signOut()}>Sair</button>
          </p>
          <p className="hint">Seus dados estão salvos na nuvem e aparecem em qualquer aparelho com este login.</p>
        </div>
        </>
      )}

      <h3 className="list-title caps">Configurações</h3>

      <SettingsScreen
        key={JSON.stringify(settings)}
        settings={settings}
        onSave={onSaveSettings}
      />
    </section>
  );
}
