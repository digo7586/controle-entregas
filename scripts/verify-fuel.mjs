// Verificação rápida dos cálculos de combustível + compatibilidade do backup.
// Rodar: node scripts/verify-fuel.mjs [caminho-do-backup-antigo.json]
import { readFileSync, existsSync } from 'node:fs';
import { computeFuelStats, dayFuelCost, netWithFuel } from '../src/lib/fuel.ts';
import { groupPayments, totalsToReceive } from '../src/lib/payments.ts';
import { parseImportJSON, backupToJSON } from '../src/lib/transfer.ts';

let failures = 0;
const check = (name, cond, extra = '') => {
  console.log(`${cond ? 'OK  ' : 'FALHA'} ${name} ${extra}`);
  if (!cond) failures++;
};
const near = (a, b, tol = 0.01) => a !== null && Math.abs(a - b) <= tol;

// Cenário do Diegoo: R$ 150 de álcool a R$ 3,97/L, dura ~5 dias.
const liters = 150 / 3.97;
check('litros 150/3,97 ≈ 37,78', near(liters, 37.78), `= ${liters.toFixed(2)} L`);

const fill = (id, date, odometer) => ({
  id, date, totalCost: 150, pricePerLiter: 3.97,
  liters: Math.round(liters * 100) / 100, odometer,
});
// 340 km em 5 dias (68 km/dia no painel), depois mais 340 km.
const fills = [fill('a', '2026-12-01', 100000), fill('b', '2026-12-06', 100340), fill('c', '2026-12-11', 100680)];
const records = [
  { id: 'r1', date: '2026-12-10', platform: 'jt', packages: 100, pricePerPackage: 2.3, packagesValue: 230, bonus: 0, grossEarning: 230, km: 28 },
  { id: 'r2', date: '2026-12-11', platform: 'jt', packages: 90, pricePerPackage: 2.3, packagesValue: 207, bonus: 0, grossEarning: 207 },
  { id: 'r3', date: '2026-12-11', platform: 'imile', packages: 10, pricePerPackage: 2.2, packagesValue: 22, bonus: 0, grossEarning: 22, fuelCost: 40 },
];
const stats = computeFuelStats(fills, records);
check('consumo ≈ 9,0 km/L (340 km / 37,78 L)', near(stats.avgKmPerLiter, 9.0, 0.05), `= ${stats.avgKmPerLiter?.toFixed(2)}`);
check('custo/km ≈ R$ 0,44 (3,97 / 9,0)', near(stats.costPerKm, 0.44, 0.01), `= ${stats.costPerKm?.toFixed(3)}`);
check('custo/dia = R$ 30 (150 / 5 dias)', near(stats.avgDailyCost, 30), `= ${stats.avgDailyCost}`);
check('não é mais estimativa com 3 abastecimentos', stats.isEstimate === false);
check('previsão ~5 dias / ~340 km', near(stats.forecast?.daysLeft, 5, 0.1) && near(stats.forecast?.rangeKm, 340, 2),
  `= ${stats.forecast?.daysLeft.toFixed(1)} dias, ${stats.forecast?.rangeKm.toFixed(0)} km, até ${stats.forecast?.endDate}`);

// Estimativa por km do dia e prioridade do manual.
const byKm = dayFuelCost([records[0]], stats);
check('dia com 28 km estima ≈ R$ 12,35', byKm.estimated && near(byKm.cost, 28 * stats.costPerKm, 0.02), `= ${byKm.cost}`);
const byDay = dayFuelCost([records[1]], stats);
check('dia sem km usa custo médio diário R$ 30', byDay.source === 'media-diaria' && near(byDay.cost, 30));
const manual = dayFuelCost([records[1], records[2]], stats);
check('manual tem prioridade (R$ 40, sem duplicar no dia)', manual.source === 'manual' && manual.cost === 40);
const net = netWithFuel(records, stats);
check('líquido = bruto − combustível estimado/manual', near(net.net, net.gross - net.fuel) && net.estimated);

// Receber líquido: combustível do dia rateado entre as transportadoras.
// 10/12 só J&T com 28 km (estimado ≈ R$ 12,35); 11/12 J&T bruto 207 +
// iMile bruto 22 com manual R$ 40 → rateio 207/229 e 22/229 de R$ 40.
const groups = groupPayments(records, {}, stats);
const jtGroup = groups.find((g) => g.platform === 'jt');
const imileGroup = groups.find((g) => g.platform === 'imile');
check('rateio do dia misto fecha nos centavos (36,16 + 3,84 = 40)',
  near(jtGroup.fuel - byKm.cost, 36.16, 0.02) && near(imileGroup.fuel, 3.84, 0.02),
  `= J&T combustível ${jtGroup.fuel}, iMile ${imileGroup.fuel}`);
check('líquido da quinzena = bruto − combustível rateado',
  near(jtGroup.net, jtGroup.gross - jtGroup.fuel) && near(imileGroup.net, 22 - 3.84, 0.02) &&
  jtGroup.fuelEstimated === true && imileGroup.fuelEstimated === false,
  `= J&T líquido ${jtGroup.net}, iMile líquido ${imileGroup.net}`);
const totals = totalsToReceive(groups);
check('total a receber líquido = bruto − combustível, com estimativa sinalizada',
  near(totals.net, totals.gross - totals.fuel) && totals.hasFuel && totals.fuelEstimated,
  `= bruto ${totals.gross}, combustível ${totals.fuel}, líquido ${totals.net}`);
const noFuelGroups = groupPayments(records.map(({ fuelCost: _fuelCost, km: _km, ...r }) => r), {}, computeFuelStats([], records));
check('sem dados de combustível, líquido = bruto (hasFuel=false)',
  noFuelGroups.every((g) => g.net === g.gross && g.fuel === 0 && !g.hasFuel));

// Sem odômetro: km vem dos registros de entrega no período.
const noOdo = fills.map(({ odometer, ...f }) => f);
const recKm = Array.from({ length: 5 }, (_, i) => ({
  id: `k${i}`, date: `2026-12-0${2 + i}`, platform: 'jt', packages: 90,
  pricePerPackage: 2.3, packagesValue: 207, bonus: 0, grossEarning: 207, km: 68,
}));
const stats2 = computeFuelStats(noOdo.slice(0, 2), recKm);
check('sem odômetro usa km dos registros (340 km)', near(stats2.avgKmPerLiter, 9.0, 0.05),
  `= ${stats2.avgKmPerLiter?.toFixed(2)} km/L, fonte ${stats2.intervals[0]?.kmSource}`);
check('estimativa sinalizada com <3 abastecimentos', stats2.isEstimate === true);

// Backup antigo (só registros) continua importando; novo inclui abastecimentos.
const backupPath = process.argv[2];
if (backupPath && existsSync(backupPath)) {
  const old = parseImportJSON(readFileSync(backupPath, 'utf8'));
  check('backup antigo importa 226/226', old.records.length === 226, `= ${old.records.length}`);
  check('backup antigo sem abastecimentos', old.fuelFills.length === 0);
  const roundtrip = parseImportJSON(backupToJSON(old.records, fills));
  check('backup novo roundtrip registros+abastecimentos',
    roundtrip.records.length === 226 && roundtrip.fuelFills.length === 3);
} else {
  console.log('AVISO backup antigo não informado/inexistente — pulei o teste 226/226');
}

process.exit(failures ? 1 : 0);
