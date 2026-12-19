import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { repo } from './data';
import { onApiSlow } from './data/apiRepo';
import { DEFAULT_SETTINGS, type DeliveryRecord, type FuelFill, type PaymentMarks, type Settings } from './types';
import Dashboard from './components/Dashboard';
import RecordForm from './components/RecordForm';
import History from './components/History';
import Payments from './components/Payments';
import Stats from './components/Stats';
import Fuel from './components/Fuel';
import { visivelNaExibicao } from './lib/visibilidade';

type Tab = 'inicio' | 'registrar' | 'historico' | 'receber' | 'combustivel' | 'estatisticas';

/** Ícones SVG inline estilo Lucide (stroke currentColor). */
function Icon({ children }: { children: ReactNode }) {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor"
      strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {children}
    </svg>
  );
}

const TABS: { id: Tab; label: string; icon: ReactNode }[] = [
  {
    id: 'inicio', label: 'Início',
    icon: <Icon><path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /><path d="M9 22V12h6v10" /></Icon>,
  },
  {
    id: 'registrar', label: 'Registrar',
    icon: <Icon><circle cx="12" cy="12" r="10" /><path d="M12 8v8M8 12h8" /></Icon>,
  },
  {
    id: 'historico', label: 'Histórico',
    icon: <Icon><path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" /></Icon>,
  },
  {
    id: 'receber', label: 'Receber',
    icon: <Icon><path d="M21 12V7H5a2 2 0 0 1 0-4h14v4" /><path d="M3 5v14a2 2 0 0 0 2 2h16v-5" /><path d="M18 12a2 2 0 0 0 0 4h4v-4Z" /></Icon>,
  },
  {
    id: 'combustivel', label: 'Combustível',
    icon: <Icon><path d="M3 22h12M4 9h10M14 22V4a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v18" /><path d="M14 13h2a2 2 0 0 1 2 2v2a2 2 0 0 0 4 0V9.8a2 2 0 0 0-.6-1.4L18 5" /></Icon>,
  },
  {
    id: 'estatisticas', label: 'Estatísticas',
    icon: <Icon><path d="M3 3v18h18" /><path d="M18 17V9M13 17V5M8 17v-3" /></Icon>,
  },
];

export default function App() {
  const [tab, setTab] = useState<Tab>('inicio');
  const [records, setRecords] = useState<DeliveryRecord[]>([]);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [marks, setMarks] = useState<PaymentMarks>({});
  const [fuelFills, setFuelFills] = useState<FuelFill[]>([]);
  const [editing, setEditing] = useState<DeliveryRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [slow, setSlow] = useState(false);

  // Exibição: só a partir da data de corte (ver lib/visibilidade.ts).
  // `records`/`fuelFills` completos seguem existindo p/ backup/exportação.
  const visibleRecords = records.filter((r) => visivelNaExibicao(r.date));
  const visibleFuelFills = fuelFills.filter((f) => visivelNaExibicao(f.date));

  useEffect(() => {
    onApiSlow(setSlow);
    return () => onApiSlow(null);
  }, []);

  const reload = useCallback(async (): Promise<DeliveryRecord[]> => {
    try {
      const [r, s, m, f] = await Promise.all([repo.listRecords(), repo.getSettings(), repo.getPaymentMarks(), repo.listFuelFills()]);
      setRecords(r);
      setSettings(s);
      setMarks(m);
      setFuelFills(f);
      setLoadError('');
      return r;
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Não consegui carregar seus dados.');
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void reload().catch(() => {}); }, [reload]);

  async function saveRecord(record: DeliveryRecord) {
    if (editing) await repo.updateRecord(record);
    else await repo.createRecord(record);
    setEditing(null);
    await reload();
    setTab('historico');
  }

  return (
    <div className="app">
      <header className="app-header">
        <span className="app-logo">
          <img src="/icons/icon-192.png" alt="Logo Controle de Entregas: pacote, rota e moeda" width="38" height="38" />
        </span>
        <div className="app-title">
          <h1>Controle de Entregas</h1>
          <p>Suas entregas e rendimentos</p>
        </div>
      </header>

      <main className="app-main">
        {slow && !loadError && (
          <p className="slow-banner" role="status">Acordando o servidor… pode levar até um minuto na primeira vez.</p>
        )}
        {loading ? (
          <p className="empty-line">{slow ? 'Acordando o servidor…' : 'Carregando…'}</p>
        ) : loadError ? (
          <div className="card login-card">
            <p className="login-warning" role="alert">{loadError}</p>
            <button className="btn primary" onClick={() => { setLoading(true); void reload().catch(() => {}); }}>
              Tentar de novo
            </button>
          </div>
        ) : (
          <>
            {tab === 'inicio' && (
              <Dashboard
                records={visibleRecords}
                marks={marks}
                fuelFills={visibleFuelFills}
                goRegister={() => setTab('registrar')}
                onEdit={(r) => { setEditing(r); setTab('registrar'); }}
                onDelete={async (id) => { await repo.deleteRecord(id); await reload(); }}
              />
            )}
            {tab === 'registrar' && (
              <RecordForm
                key={editing?.id ?? 'novo'}
                settings={settings}
                editing={editing}
                onSave={saveRecord}
                onCancelEdit={() => { setEditing(null); setTab('historico'); }}
              />
            )}
            {tab === 'historico' && (
              <History
                records={visibleRecords}
                fuelFills={visibleFuelFills}
                onEdit={(r) => { setEditing(r); setTab('registrar'); }}
                onDelete={async (id) => { await repo.deleteRecord(id); await reload(); }}
              />
            )}
            {tab === 'receber' && (
              <Payments
                records={visibleRecords}
                fuelFills={visibleFuelFills}
                marks={marks}
                onTogglePaid={async (key, paid) => setMarks(await repo.setPaymentPaid(key, paid))}
              />
            )}
            {tab === 'combustivel' && (
              <Fuel
                fills={visibleFuelFills}
                records={visibleRecords}
                onSave={async (fill, isEdit) => {
                  if (isEdit) await repo.updateFuelFill(fill);
                  else await repo.createFuelFill(fill);
                  await reload();
                }}
                onDelete={async (id) => { await repo.deleteFuelFill(id); await reload(); }}
              />
            )}
            {tab === 'estatisticas' && (
              <Stats
                records={visibleRecords}
                backupRecords={records}
                backupFuelFills={fuelFills}
                settings={settings}
                onImport={async (backup) => {
                  const { imported } = await repo.importRecords(backup.records);
                  let importedFills = 0;
                  if (backup.fuelFills.length) {
                    importedFills = (await repo.importFuelFills(backup.fuelFills)).imported;
                  }
                  const fresh = await reload();
                  return { imported, importedFills, total: fresh.length };
                }}
                onSaveSettings={async (s) => setSettings(await repo.saveSettings(s))}
              />
            )}
          </>
        )}
        <footer className="hint" style={{ textAlign: 'center', padding: '24px 0 8px' }}>
          DomingosTech &amp; Code
        </footer>
      </main>

      <nav className="tabbar" aria-label="Navegação principal">
        {TABS.map((t) => (
          <button
            key={t.id}
            className={tab === t.id ? 'tab active' : 'tab'}
            onClick={() => { setTab(t.id); if (t.id !== 'registrar') setEditing(null); }}
            aria-current={tab === t.id ? 'page' : undefined}
          >
            <span className="tab-icon" aria-hidden>{t.icon}</span>
            <span className="tab-label">{t.label}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}
