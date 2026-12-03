// 検算テスト: node --test tests/
const test = require('node:test');
const assert = require('node:assert/strict');
const RULES = require('../data/rules.js');
const E = require('../js/engine.js');

const find = (results, id) => results.find((r) => r.id === id);

const base = {
  employer: 'company', timing: 'before', retireDate: '2026-12-31', age: 55,
  plan: 'job', wantsTraining: false,
  koyouHoken: 'yes', reason: 'jiko', insuredYears: 15, recent12in24: 'yes', recent6in12: 'yes',
  monthlyPay: 300000, priorJikoCount: 0, trainingRelease: 'no', hwDate: null
};

test('賃金日額: 月給30万円 → 10,000円', () => {
  assert.equal(E.calcWageDaily(300000), 10000);
});

test('検算1: 55歳・月給30万円・加入15年・自己都合 → 6,307円 / 28日 176,596円 / 120日 756,840円', () => {
  const r = E.calcBasicDaily(RULES, { age: 55, wageDaily: 10000, date: '2026-12-31' });
  assert.equal(r.daily, 6307);
  assert.equal(r.groupId, '45_59');
  assert.equal(E.benefitDays(RULES, { age: 55, years: 15, reason: 'jiko', date: '2026-12-31' }), 120);
  const card = find(E.evaluate(RULES, base), 'kihon');
  assert.equal(card.status, 'likely');
  assert.equal(card.amount.daily, 6307);
  assert.equal(card.amount.per28, 176596);
  assert.equal(card.amount.days, 120);
  assert.equal(card.amount.total, 756840);
});

test('検算2: 59歳と60歳で計算式が切り替わる', () => {
  const a59 = E.calcBasicDaily(RULES, { age: 59, wageDaily: 10000, date: '2026-12-31' });
  const a60 = E.calcBasicDaily(RULES, { age: 60, wageDaily: 10000, date: '2026-12-31' });
  assert.equal(a59.groupId, '45_59');
  assert.equal(a60.groupId, '60_64');
  assert.equal(a59.daily, 6307);
  // 60〜64歳: min(0.8w−0.35((w−5480)/(12120−5480))w, 0.05w+12120×0.4) = min(5617.4…, 5348) → 5,348
  assert.equal(a60.daily, 5348);
});

test('検算2: 65歳は高年齢求職者給付金（一時金）', () => {
  const res = E.evaluate(RULES, { ...base, age: 65 });
  assert.equal(find(res, 'kihon'), undefined);
  const k = find(res, 'kourei');
  assert.ok(k);
  assert.equal(k.amount.days, 50);
  // 30歳未満の式・上限を使う: w=10,000 → 6,307円 × 50日
  assert.equal(k.amount.daily, 6307);
  assert.equal(k.amount.total, 315350);
});

test('上限・下限', () => {
  assert.equal(E.calcBasicDaily(RULES, { age: 50, wageDaily: 30000, date: '2026-12-31' }).daily, 9110);
  assert.equal(E.calcBasicDaily(RULES, { age: 62, wageDaily: 30000, date: '2026-12-31' }).daily, 7830);
  assert.equal(E.calcBasicDaily(RULES, { age: 50, wageDaily: 2000, date: '2026-12-31' }).daily, 2562);
});

test('所定給付日数: 会社都合50代20年以上は330日、自己都合20年以上は150日', () => {
  assert.equal(E.benefitDays(RULES, { age: 55, years: 25, reason: 'kaisha', date: '2026-12-31' }), 330);
  assert.equal(E.benefitDays(RULES, { age: 55, years: 25, reason: 'jiko', date: '2026-12-31' }), 150);
});

test('給付制限: 令和7年4月以降の自己都合は1か月、過去5年2回以上は3か月、教育訓練で解除', () => {
  assert.equal(E.kyufuSeigenMonths(RULES, { date: '2026-12-31', reason: 'jiko', priorJikoCount: 0, trainingRelease: 'no' }), 1);
  assert.equal(E.kyufuSeigenMonths(RULES, { date: '2026-12-31', reason: 'jiko', priorJikoCount: 2, trainingRelease: 'no' }), 3);
  assert.equal(E.kyufuSeigenMonths(RULES, { date: '2026-12-31', reason: 'jiko', priorJikoCount: 0, trainingRelease: 'yes' }), 0);
  assert.equal(E.kyufuSeigenMonths(RULES, { date: '2026-12-31', reason: 'kaisha', priorJikoCount: 0, trainingRelease: 'no' }), 0);
});

test('受給資格: 自己都合で離職前2年に12か月未満なら対象外', () => {
  const card = find(E.evaluate(RULES, { ...base, recent12in24: 'no' }), 'kihon');
  assert.equal(card.status, 'no');
});

test('内閣人事局の計算例: 賃金日額8,182円・27歳・勤続1年・退職手当191,505円 → 5,717円×57日=325,869円', () => {
  const d = E.calcBasicDaily(RULES, { age: 27, wageDaily: 8182, date: '2026-12-31' }).daily;
  assert.equal(d, 5717);
  const s = E.calcShitsugyoshaTeate(RULES, { daily: d, days: 90, taishokuTeate: 191505 });
  assert.equal(s.waitingDays, 33);
  assert.equal(s.payDays, 57);
  assert.equal(s.total, 325869);
});

test('検算3: 雇用保険に加入している地方公務員 → 基本手当を確認', () => {
  const res = E.evaluate(RULES, { ...base, employer: 'local', appointment: 'kaikeiPart', koyouHoken: 'yes' });
  assert.equal(find(res, 'route').target, 'kihon');
  assert.ok(find(res, 'kihon'));
  assert.equal(find(res, 'shitsugyoshaTaishoku'), undefined);
});

test('検算3: 退職手当制度が適用される国家公務員 → 失業者の退職手当（差額を上限表示）', () => {
  const res = E.evaluate(RULES, { ...base, employer: 'national', appointment: 'regular', koyouHoken: 'no', taishokuTeateAmount: 500000 });
  assert.equal(find(res, 'route').target, 'shitsugyoshaTaishoku');
  assert.equal(find(res, 'kihon'), undefined);
  const s = find(res, 'shitsugyoshaTaishoku');
  assert.ok(['likely', 'check'].includes(s.status));
  // 相当額 6,307×120=756,840、待期日数 floor(500,000/6,307)=79、支給日数41 → 上限 258,587円
  assert.equal(s.amount.equivalentTotal, 756840);
  assert.equal(s.amount.waitingDays, 79);
  assert.equal(s.amount.payDays, 41);
  assert.equal(s.amount.total, 258587);
});

test('国家公務員: 退職手当が相当額以上なら入力条件では対象外', () => {
  const res = E.evaluate(RULES, { ...base, employer: 'national', appointment: 'regular', koyouHoken: 'no', taishokuTeateAmount: 8000000 });
  assert.equal(find(res, 'shitsugyoshaTaishoku').status, 'no');
});

test('検算3: 適用制度が分からない会計年度任用職員 → 人事に確認する質問文', () => {
  const res = E.evaluate(RULES, { ...base, employer: 'local', appointment: 'kaikeiFull', koyouHoken: 'unknown', localGovName: '〇〇市' });
  const route = find(res, 'route');
  assert.equal(route.target, 'unknown');
  assert.equal(route.status, 'check');
  assert.match(route.askLine, /雇用保険/);
  assert.match(route.askLine, /退職手当/);
});

test('検算4: 同じ標準報酬月額30万円でも 健保 6,667円×28日 / 防衛省共済 9,090円×20日', () => {
  const k = E.calcShoubyouDaily(RULES, { insurer: 'kenpo', avgStandardMonthly: 300000 });
  const b = E.calcShoubyouDaily(RULES, { insurer: 'kyosai', avgStandardMonthly: 300000 });
  assert.equal(k.daily, 6667);
  assert.equal(k.daysPer4Weeks, 28);
  assert.equal(k.per4Weeks, 186676);
  assert.equal(b.daily, 9090);
  assert.equal(b.daysPer4Weeks, 20);
  assert.equal(b.per4Weeks, 181800);
});

const treat = {
  employer: 'company', timing: 'before', retireDate: '2026-12-31', age: 52, plan: 'treat',
  injuryCause: 'private', healthInsurer: 'kyoukai', insured1yr: 'yes', statusAtRetire: 'receiving',
  workOnLastDay: 'no', stdMonthly: 300000, months12: 'yes'
};

test('療養: 協会けんぽで受給中 → 継続給付の可能性あり', () => {
  const c = find(E.evaluate(RULES, treat), 'shoubyou');
  assert.equal(c.status, 'likely');
  assert.equal(c.amount.daily, 6667);
});

test('療養: 業務・通勤が原因なら労災/公務災害の相談を案内', () => {
  const res = E.evaluate(RULES, { ...treat, injuryCause: 'work' });
  assert.ok(find(res, 'rousai'));
  const res2 = E.evaluate(RULES, { ...treat, employer: 'national', injuryCause: 'commute', healthInsurer: 'kkr' });
  assert.match(find(res2, 'rousai').title, /公務災害/);
});

test('検算5: 退職時に受給していない自衛官（1年以上組合員）→ 追加確認', () => {
  const res = E.evaluate(RULES, { ...treat, employer: 'sdf', sdfType: 'jieikan', healthInsurer: 'bouei', statusAtRetire: 'working' });
  const c = find(res, 'shoubyou');
  assert.equal(c.status, 'check');
  assert.equal(c.amount.daily, 9090);
});

test('防衛省の事務官等で退職時に働けている → 入力条件では対象外', () => {
  const res = E.evaluate(RULES, { ...treat, employer: 'sdf', sdfType: 'jimukan', healthInsurer: 'bouei', statusAtRetire: 'working' });
  assert.equal(find(res, 'shoubyou').status, 'no');
});

test('若年定年退職者給付金は判定しない', () => {
  const res = E.evaluate(RULES, { ...base, employer: 'sdf', sdfType: 'jieikan', koyouHoken: 'no', appointment: 'regular' });
  assert.equal(res.some((r) => /若年定年/.test(r.title)), false);
  assert.equal(find(res, 'route').target, 'shitsugyoshaTaishoku');
});

test('職業訓練: 雇用保険の受給資格なし＋収入・資産要件内 → 職業訓練受講給付金の可能性', () => {
  const res = E.evaluate(RULES, {
    ...base, wantsTraining: true, recent12in24: 'no', koyouHoken: 'yes',
    selfIncome: 50000, householdIncome: 200000, assets: 1000000, ownsOtherRealEstate: 'no', canAttend: 'yes', prevKunren6y: 'no'
  });
  assert.equal(find(res, 'kunren').status, 'likely');
});

test('金額が出せないときは不足情報を1つずつ返す', () => {
  const c = find(E.evaluate(RULES, { ...base, monthlyPay: null }), 'kihon');
  assert.equal(c.amount, null);
  assert.ok(c.missing.length >= 1);
  assert.ok(c.missing.every((m) => typeof m === 'string'));
});

test('初回振込は手続日未定なら日付を断定しない', () => {
  const c = find(E.evaluate(RULES, base), 'kihon');
  assert.equal(c.firstPayment.date, null);
  assert.ok(c.firstPayment.text.length > 0);
});

test('失業者の退職手当: 初回振込は日付を出さず、待期日数を含む流れを示す', () => {
  const res = E.evaluate(RULES, { ...base, employer: 'national', appointment: 'regular', koyouHoken: 'no', taishokuTeateAmount: 500000, hwDate: '2027-01-06' });
  const s = find(res, 'shitsugyoshaTaishoku');
  assert.equal(s.firstPayment.date, null);
  assert.match(s.firstPayment.text, /退職票/);
  assert.match(s.firstPayment.text, /79日/);
});

test('窓口で聞く一文には聞く先（窓口名）が入る', () => {
  const res = E.evaluate(RULES, { ...treat, employer: 'sdf', sdfType: 'jieikan', healthInsurer: 'bouei', statusAtRetire: 'working' });
  for (const c of res) assert.match(c.askLine, /^〔聞く先：.+〕/);
  assert.match(find(res, 'shoubyou').askLine, /防衛省共済組合/);
});

test('「追加確認が必要」のカードには、確認すること（checkPoints）が必ず1つ以上ある', () => {
  const cases = [
    { ...treat, employer: 'sdf', sdfType: 'jieikan', healthInsurer: 'bouei', statusAtRetire: 'working', injuryCause: 'unknown' },
    { ...base, employer: 'local', appointment: 'kaikeiFull', koyouHoken: 'unknown' },
    { ...base, age: 65, wantsTraining: true }
  ];
  for (const a of cases) for (const c of E.evaluate(RULES, a)) if (c.status === 'check') assert.ok(c.checkPoints.length > 0, c.id);
});

test('標準報酬月額の等級（令和8年度保険料額表）: 30.5万円→30万円、31万円→32万円、上限139万円', () => {
  assert.equal(E.estimateStdMonthly(RULES, 305000), 300000);
  assert.equal(E.estimateStdMonthly(RULES, 310000), 320000);
  assert.equal(E.estimateStdMonthly(RULES, 62999), 58000);
  assert.equal(E.estimateStdMonthly(RULES, 5000000), 1390000);
});

test('標準報酬月額が分からなくても、額面月給から当てはめて試算（試算と明示）', () => {
  const c = find(E.evaluate(RULES, { ...treat, stdMonthly: 'unknown', monthlyPayForStd: 305000 }), 'shoubyou');
  assert.equal(c.amount.stdMonthly, 300000);
  assert.equal(c.amount.estimated, true);
  assert.equal(c.amount.daily, 6667);
  assert.ok(c.reasons.some((r) => /当てはめた/.test(r)));
  const none = find(E.evaluate(RULES, { ...treat, stdMonthly: 'unknown' }), 'shoubyou');
  assert.equal(none.amount, null);
});
