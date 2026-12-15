import { useState } from 'react';
import { PLATFORM_LABEL, type Platform, type Settings } from '../types';
import { brl } from '../lib/format';

interface Props {
  settings: Settings;
  onSave: (settings: Settings) => Promise<void>;
}

export default function SettingsScreen({ settings, onSave }: Props) {
  const [imile, setImile] = useState(String(settings.rates.imile).replace('.', ','));
  const [jt, setJt] = useState(String(settings.rates.jt).replace('.', ','));
  const [bonusAmount, setBonusAmount] = useState(String(settings.bonusAmount).replace('.', ','));
  const [bonusMin, setBonusMin] = useState(String(settings.bonusMinPackagesOut));
  const [sundayBonus, setSundayBonus] = useState(String(settings.sundayBonusAmount ?? 50).replace('.', ','));
  const [saved, setSaved] = useState(false);

  const parse = (v: string) => Number(v.replace(',', '.'));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const rates: Record<Platform, number> = { imile: parse(imile), jt: parse(jt) };
    if ([rates.imile, rates.jt, parse(bonusAmount), parse(bonusMin), parse(sundayBonus)].some((n) => !Number.isFinite(n) || n < 0)) return;
    await onSave({ rates, bonusAmount: parse(bonusAmount), bonusMinPackagesOut: parse(bonusMin), sundayBonusAmount: parse(sundayBonus) });
    setSaved(true);
  }

  return (
    <section className="card form-card">
      <h2>Configurações</h2>
      <p className="hint">
        As tarifas valem para registros novos. Registros antigos mantêm o valor por pacote
        que já está salvo neles.
      </p>
      <form onSubmit={submit}>
        <div className="grid cards-2">
          <label>
            {PLATFORM_LABEL.imile} — valor por pacote (R$)
            <input inputMode="decimal" value={imile} onChange={(e) => { setImile(e.target.value); setSaved(false); }} />
          </label>
          <label>
            {PLATFORM_LABEL.jt} — valor por pacote (R$)
            <input inputMode="decimal" value={jt} onChange={(e) => { setJt(e.target.value); setSaved(false); }} />
          </label>
          <label>
            Bônus J&T (R$)
            <input inputMode="decimal" value={bonusAmount} onChange={(e) => { setBonusAmount(e.target.value); setSaved(false); }} />
          </label>
          <label>
            Bônus de domingo (R$, automático, qualquer transportadora)
            <input inputMode="decimal" value={sundayBonus} onChange={(e) => { setSundayBonus(e.target.value); setSaved(false); }} />
          </label>
          <label>
            Bônus a partir de quantos pacotes saindo
            <input type="number" min="0" inputMode="numeric" value={bonusMin}
              onChange={(e) => { setBonusMin(e.target.value); setSaved(false); }} />
          </label>
        </div>
        <p className="hint">
          Bônus atual: {brl(parse(bonusAmount) || 0)} quando saem {bonusMin || 0}+ pacotes na J&T e todos são entregues.
        </p>
        <div className="actions">
          {saved && <span className="hint" role="status">Configurações salvas.</span>}
          <button type="submit" className="btn primary">Salvar configurações</button>
        </div>
      </form>
    </section>
  );
}
