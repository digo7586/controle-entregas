// Teste do bônus: no backup antigo `bonus` é o VALOR em R$ (20/50/70),
// não 0/1, e jtBonusAmount quase nunca existe. Rodar: npm run test:bonus
import { parseImportJSON, parseImportCSV, normalizeRecord } from '../src/lib/transfer.ts';
import { bonusAmountOf, sumBonus, isSundayISO, sundayBonusFor, DEFAULT_SETTINGS } from '../src/types.ts';

let failures = 0;
const check = (name, cond) => {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}`);
  if (!cond) failures++;
};

// Backup antigo (array), como o do Lovable
const old = JSON.stringify([
  { id: 'a', date: '2026-12-06', platform: 'imile', packages: 115, packagesOut: 115, pricePerPackage: 2.2, packagesValue: 253, bonus: 50, grossEarning: 303, jtBonusAmount: 0 },
  { id: 'b', date: '2026-10-11', platform: 'jt', packages: 129, packagesOut: 130, pricePerPackage: 2.3, packagesValue: 296.7, bonus: 70, grossEarning: 366.7 },
  { id: 'c', date: '2026-12-10', platform: 'imile', packages: 128, packagesOut: 129, pricePerPackage: 2.2, packagesValue: 281.6, bonus: 0, grossEarning: 281.6 },
]);
const { records } = parseImportJSON(old);
check('importa 3 registros do backup antigo', records.length === 3);
check('bônus iMile R$ 50 lido do campo bonus', bonusAmountOf(records[0]) === 50);
check('bônus J&T R$ 70 sem jtBonusAmount', bonusAmountOf(records[1]) === 70);
check('sem bônus = 0', bonusAmountOf(records[2]) === 0);
check('soma de bônus = R$ 120', sumBonus(records) === 120);
check('bonus gravado como valor', records[0].bonus === 50 && records[0].jtBonusAmount === 50);

// Registro já gravado no banco antes da correção: bonus=1, sem valor;
// recupera por bruto − valor dos pacotes.
const legacy = { id: 'x', date: '2026-11-01', platform: 'jt', packages: 106, pricePerPackage: 2.3, packagesValue: 243.8, bonus: 1, grossEarning: 293.8 };
check('legado bonus=1 recupera R$ 50 pelo bruto', bonusAmountOf(legacy) === 50);

// Registro novo criado no app (jtBonusAmount presente)
const fresh = normalizeRecord({
  id: 'n', date: '2026-12-11', platform: 'jt', packages: 120, packagesOut: 120,
  pricePerPackage: 2.3, packagesValue: 276, bonus: 10, grossEarning: 286, jtBonusAmount: 10,
});
check('registro novo mantém bônus de R$ 10', bonusAmountOf(fresh) === 10 && fresh.bonus === 10);

// CSV antigo
const csv = [
  'id,date,platform,packages,packagesOut,pricePerPackage,packagesValue,bonus,grossEarning,jtBonusAmount,km,fuelCost',
  'a,2026-12-06,imile,115,115,2.2,253,50,303,0,,',
].join('\n');
check('CSV antigo lê bônus de R$ 50', sumBonus(parseImportCSV(csv)) === 50);

// Bônus automático de domingo: 13/12/2026 é domingo, 14/12 é segunda.
check('13/12/2026 é domingo', isSundayISO('2026-12-13') === true);
check('14/12/2026 não é domingo', isSundayISO('2026-12-14') === false);
check('domingo soma R$ 50 automático', sundayBonusFor('2026-12-13', DEFAULT_SETTINGS) === 50);
check('dia útil sem bônus de domingo', sundayBonusFor('2026-12-14', DEFAULT_SETTINGS) === 0);
check('valor de domingo configurável', sundayBonusFor('2026-12-13', { ...DEFAULT_SETTINGS, sundayBonusAmount: 80 }) === 80);

if (failures) { console.error(`${failures} falha(s)`); process.exit(1); }
console.log('test:bonus OK');
