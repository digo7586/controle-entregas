import { useCallback, useEffect, useState } from 'react';
import { repo } from './data';
import { DEFAULT_SETTINGS, type DeliveryRecord, type FuelFill, type PaymentMarks, type Settings } from './types';
import Dashboard from './components/Dashboard';
import RecordForm from './components/RecordForm';
import History from './components/History';
import Payments from './components/Payments';
import Stats from './components/Stats';
import Fuel from './components/Fuel';

type Tab = 'inicio' | 'registrar' | 'historico' | 'receber' | 'combustivel' | 'estatisticas';

const TABS: { id: Tab; label: string; icon: string }[] = [
  { id: 'inicio', label: 'Início', icon: '⌂' },
  { id: 'registrar', label: 'Registrar', icon: '+' },
  { id: 'historico', label: 'Histórico', icon: '☰' },
  { id: 'receber', label: 'Receber', icon: 'R$' },
  { id: 'combustivel', label: 'Combustível', icon: '⛽' },
  { id: 'estatisticas', label: 'Estatísticas', icon: '▥' },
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

  const reload = useCallback(async () => {
    try {
      const [r, s, m, f] = await Promise.all([repo.listRecords(), repo.getSettings(), repo.getPaymentMarks(), repo.listFuelFills()]);
      setRecords(r);
      setSettings(s);
      setMarks(m);
      setFuelFills(f);
      setLoadError('');
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Não consegui carregar seus dados.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void reload(); }, [reload]);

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
        <div>
          <h1>Controle de Entregas</h1>
          <p>Acompanhe suas entregas e rendimentos</p>
        </div>
      </header>

      <main className="app-main">
        {loading ? (
          <p className="empty-line">Carregando…</p>
        ) : loadError ? (
          <div className="card login-card">
            <p className="login-warning" role="alert">{loadError}</p>
            <button className="btn primary" onClick={() => { setLoading(true); void reload(); }}>
              Tentar de novo
            </button>
          </div>
        ) : (
          <>
            {tab === 'inicio' && <Dashboard records={records} marks={marks} fuelFills={fuelFills} goRegister={() => setTab('registrar')} />}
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
                records={records}
                onEdit={(r) => { setEditing(r); setTab('registrar'); }}
                onDelete={async (id) => { await repo.deleteRecord(id); await reload(); }}
              />
            )}
            {tab === 'receber' && (
              <Payments
                records={records}
                fuelFills={fuelFills}
                marks={marks}
                onTogglePaid={async (key, paid) => setMarks(await repo.setPaymentPaid(key, paid))}
              />
            )}
            {tab === 'combustivel' && (
              <Fuel
                fills={fuelFills}
                records={records}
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
                records={records}
                fuelFills={fuelFills}
                settings={settings}
                onImport={async (backup) => {
                  await repo.importRecords(backup.records);
                  if (backup.fuelFills.length) await repo.importFuelFills(backup.fuelFills);
                  await reload();
                }}
                onSaveSettings={async (s) => setSettings(await repo.saveSettings(s))}
              />
            )}
          </>
        )}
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
            <span>{t.label}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}
