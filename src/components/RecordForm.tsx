import { useMemo, useState } from 'react';
import { bonusAmountOf, isSundayISO, PLATFORM_LABEL, sundayBonusFor, type DeliveryRecord, type Platform, type Settings } from '../types';
import { brl, fmtNum, newId, round2, todayISO } from '../lib/format';
import { DetailBox, DetailGrid } from './ui';

interface Props {
  settings: Settings;
  editing: DeliveryRecord | null;
  onSave: (record: DeliveryRecord) => Promise<void>;
  onCancelEdit: () => void;
}

export default function RecordForm({ settings, editing, onSave, onCancelEdit }: Props) {
  const [date, setDate] = useState(editing?.date ?? todayISO());
  const [platform, setPlatform] = useState<Platform>(editing?.platform ?? 'jt');
  const [packagesOut, setPackagesOut] = useState(editing?.packagesOut?.toString() ?? '');
  const [packages, setPackages] = useState(editing?.packages.toString() ?? '');
  const [km, setKm] = useState(editing?.km?.toString() ?? '');
  const [fuelCost, setFuelCost] = useState(editing?.fuelCost?.toString() ?? '');
  const [bonusOn, setBonusOn] = useState(false);
  // Bônus manual (qualquer transportadora, ex.: iMile de domingo R$ 50).
  // Ao editar, vem pré-preenchido com o bônus já existente no registro.
  const [manualBonus, setManualBonus] = useState(
    editing && bonusAmountOf(editing) > 0 ? String(bonusAmountOf(editing)) : '',
  );
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  // Registro antigo mantém a tarifa salva; novo usa a tarifa atual das Configurações.
  const rate = editing && editing.platform === platform ? editing.pricePerPackage : settings.rates[platform];
  const out = packagesOut === '' ? undefined : Number(packagesOut);
  const delivered = packages === '' ? 0 : Number(packages);
  const fuel = fuelCost === '' ? 0 : Number(fuelCost.replace(',', '.'));

  // Bônus manual vale para qualquer transportadora e soma ao total.
  // O checkbox J&T continua: bônus automático das Configurações quando
  // saiu o mínimo e entregou todos (soma por cima do manual, se houver).
  // Editando registro que já tinha bônus, o valor está no campo manual,
  // então o checkbox automático não aparece para não duplicar.
  const manualBonusValue = manualBonus === '' ? 0 : Number(manualBonus.replace(',', '.'));
  const editingHadBonus = editing ? bonusAmountOf(editing) > 0 : false;
  const bonusEligible =
    !editingHadBonus &&
    platform === 'jt' && out !== undefined && out >= settings.bonusMinPackagesOut && delivered === out && out > 0;
  const autoBonus = bonusEligible && bonusOn ? settings.bonusAmount : 0;
  // Domingo: +bônus automático (padrão R$ 50) em qualquer transportadora,
  // inclusive editando domingo que estava sem bônus. Se o registro de
  // domingo já tinha bônus, ele está no campo manual — não soma de novo.
  const sundayAuto = editingHadBonus && editing && isSundayISO(editing.date)
    ? 0
    : sundayBonusFor(date, settings);
  const bonusAmount = round2((Number.isFinite(manualBonusValue) ? manualBonusValue : 0) + autoBonus + sundayAuto);
  const packagesValue = round2(delivered * rate);
  const gross = round2(packagesValue + bonusAmount);

  const validation = useMemo(() => {
    if (out !== undefined && delivered > out) return 'Entregues não pode ser maior que os pacotes que saíram.';
    if (delivered < 0 || (out !== undefined && out < 0)) return 'Quantidade não pode ser negativa.';
    if (manualBonus !== '' && (!Number.isFinite(manualBonusValue) || manualBonusValue < 0)) {
      return 'Bônus manual precisa ser um valor válido, zero ou maior.';
    }
    return '';
  }, [out, delivered, manualBonus, manualBonusValue]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (validation) { setError(validation); return; }
    if (!date) { setError('Informe a data.'); return; }
    setSaving(true);
    try {
      const record: DeliveryRecord = {
        id: editing?.id ?? newId(),
        date,
        platform,
        packages: delivered,
        pricePerPackage: rate,
        packagesValue,
        bonus: bonusAmount,
        grossEarning: gross,
      };
      if (out !== undefined) record.packagesOut = out;
      if (bonusAmount > 0) record.jtBonusAmount = bonusAmount;
      if (km !== '') record.km = Number(km.replace(',', '.'));
      if (fuelCost !== '') record.fuelCost = fuel;
      await onSave(record);
    } finally {
      setSaving(false);
    }
  }

  return (
    <section>
      <h2 className="section-title">{editing ? 'Editar registro' : 'Novo registro'}</h2>
      <p className="section-sub">Um dia de entregas por registro</p>
      <div className="card form-card">
      <form onSubmit={submit}>
        <label>
          Data
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
        </label>

        <fieldset>
          <legend>Transportadora</legend>
          <div className="segmented">
            {(['imile', 'jt'] as Platform[]).map((p) => (
              <button
                key={p}
                type="button"
                className={platform === p ? `seg active platform-${p}` : 'seg'}
                onClick={() => setPlatform(p)}
              >
                {PLATFORM_LABEL[p]}
              </button>
            ))}
          </div>
        </fieldset>

        <div className="grid cards-2">
          <label>
            Quantos pacotes saíram?
            <input type="number" min="0" inputMode="numeric" value={packagesOut}
              onChange={(e) => setPackagesOut(e.target.value)} placeholder="Ex.: 100" />
          </label>
          <label>
            Quantos foram entregues?
            <input type="number" min="0" inputMode="numeric" value={packages}
              onChange={(e) => setPackages(e.target.value)} placeholder="Ex.: 95" required />
          </label>
          <label>
            Km rodados (opcional)
            <input type="number" min="0" step="0.1" inputMode="decimal" value={km}
              onChange={(e) => setKm(e.target.value)} placeholder="Ex.: 42,5" />
          </label>
          <label>
            Combustível R$ (opcional, só informativo — não desconta do total)
            <input type="number" min="0" step="0.01" inputMode="decimal" value={fuelCost}
              onChange={(e) => setFuelCost(e.target.value)} placeholder="Ex.: 35,00" />
          </label>
          <label>
            Bônus manual R$ (opcional, extra além dos automáticos — soma ao total)
            <input type="number" min="0" step="0.01" inputMode="decimal" value={manualBonus}
              onChange={(e) => setManualBonus(e.target.value)} placeholder="Ex.: 50,00" />
          </label>
        </div>

        <p className="hint">Valor por pacote: {brl(rate)}</p>
        {sundayAuto > 0 && (
          <p className="hint">Domingo: bônus automático de {brl(sundayAuto)} já somado ao total.</p>
        )}

        {bonusEligible && (
          <label className="check">
            <input type="checkbox" checked={bonusOn} onChange={(e) => setBonusOn(e.target.checked)} />
            {`Adicionar bônus J&T de ${brl(settings.bonusAmount)} (saiu ${settings.bonusMinPackagesOut}+ e entregou todos)`}
          </label>
        )}

        {(validation || error) && <p className="alert" role="alert">{validation || error}</p>}

        <DetailGrid>
          <DetailBox label="Valor por pacote">{brl(rate)}</DetailBox>
          <DetailBox label="Valor dos pacotes">{brl(packagesValue)}</DetailBox>
          <DetailBox label="Bônus">{brl(bonusAmount)}</DetailBox>
          <DetailBox label="Total do dia" strong>{brl(gross)}</DetailBox>
          {km !== '' && <DetailBox label="Km rodados">{fmtNum(Number(km.replace(',', '.')) || 0)} km</DetailBox>}
          {fuel > 0 && <DetailBox label="Combustível (informativo)">{brl(fuel)}</DetailBox>}
        </DetailGrid>

        <div className="actions">
          {editing && <button type="button" className="btn" onClick={onCancelEdit}>Cancelar</button>}
          <button type="submit" className="btn primary" disabled={saving || Boolean(validation)}>
            {saving ? 'Salvando…' : 'Salvar registro'}
          </button>
        </div>
      </form>
      </div>
    </section>
  );
}
