(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Engine = factory();
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';
  const knownNumber = v => typeof v === 'number' && Number.isFinite(v) && v >= 0;
  const unknown = v => v == null || v === 'unknown';
  const yen = n => n.toLocaleString('ja-JP') + '円';
  function version(items, key, date) {
    const sorted = items.slice().sort((a, b) => b[key].localeCompare(a[key]));
    return (date && sorted.find(v => v[key] <= date)) || (date ? sorted[sorted.length - 1] : sorted[0]);
  }
  function calcWageDaily(monthlyPay) { return Math.floor(monthlyPay * 6 / 180); }
  function selectKihonVersion(rules, date) { return version(rules.kihonTeate.versions, 'effectiveFrom', date); }
  function calcBasicDaily(rules, a) {
    const v = selectKihonVersion(rules, a.date);
    const g = a.age >= 65 ? v.ageGroups.find(g => g.id === v.koureiUsesGroup) : v.ageGroups.find(g => a.age >= g.minAge && a.age <= g.maxAge);
    if (!g || !knownNumber(a.wageDaily)) throw new RangeError('年齢と賃金日額を確認してください。');
    const w = Math.max(v.wageDailyMin, Math.min(a.wageDaily, g.wageDailyMax));
    let y, formula;
    if (a.wageDaily > g.wageDailyMax) { y = g.dailyMax; formula = '賃金日額が上限を超えるため、基本手当日額の上限を適用'; }
    else if (w < g.r80Upper) { y = w * 0.8; formula = '賃金日額 × 80％'; }
    else if (w <= g.taperUpper) {
      y = 0.8 * w - g.k * ((w - g.r80Upper) / (g.taperUpper - g.r80Upper)) * w;
      formula = '0.8 × w − ' + g.k + ' × ((w − ' + g.r80Upper + ') ÷ (' + g.taperUpper + ' − ' + g.r80Upper + ')) × w';
      if (g.alt) { y = Math.min(y, g.alt.rate * w + g.taperUpper * g.alt.plusRateOfTaperUpper); formula += ' と ' + g.alt.rate + ' × w ＋ ' + g.taperUpper + ' × ' + g.alt.plusRateOfTaperUpper + ' の低い方'; }
    } else { y = g.lowRate * w; formula = '賃金日額 × ' + (g.lowRate * 100) + '％'; }
    return { daily: Math.max(v.dailyMin, Math.min(g.dailyMax, Math.floor(y + 1e-9))), groupId: a.age >= 65 ? 'kourei' : g.id, formulaText: formula + '。w は上下限適用後の賃金日額。1円未満を切り捨て、日額の上下限を適用。' };
  }
  function benefitDays(rules, a) {
    const t = rules.kihonTeate.benefitDays;
    const i = a.years < 1 ? 0 : a.years < 5 ? 1 : a.years < 10 ? 2 : a.years < 20 ? 3 : 4;
    const key = a.age < 30 ? 'u30' : a.age < 35 ? '30_34' : a.age < 45 ? '35_44' : a.age < 60 ? '45_59' : '60_64';
    const row = a.reason === 'kaisha' || (a.reason === 'keiyaku' && a.date && a.date <= t.tokuteiRiyuuSpecialUntil) ? t.tokutei[key] : t.general;
    return row[i] == null ? row[i - 1] : row[i];
  }
  function kyufuSeigenMonths(rules, a) {
    if (a.reason !== 'jiko' || a.trainingRelease === 'yes') return 0;
    const r = version(rules.kihonTeate.kyufuSeigen.rules, 'from', a.date);
    return a.priorJikoCount >= 2 ? r.repeatMonths : r.months;
  }
  function calcShitsugyoshaTeate(rules, a) {
    const waitingDays = Math.floor(a.taishokuTeate / a.daily);
    const payDays = Math.max(0, a.days - waitingDays);
    return { equivalentTotal: a.daily * a.days, waitingDays, payDays, total: a.daily * payDays };
  }
  // 額面月給を標準報酬月額の等級に当てはめる（標準報酬月額が分からない人の試算用）
  function estimateStdMonthly(rules, monthlyPay) {
    const g = rules.hyoujunHoshu.grades.find(([, upper]) => upper == null || monthlyPay < upper);
    return g[0];
  }
  function calcShoubyouDaily(rules, a) {
    const k = rules.shoubyouTeate[a.insurer];
    const daily = a.insurer === 'kenpo' ? Math.round(Math.round(a.avgStandardMonthly / k.divisor / 10) * 10 * k.rate) : Math.floor(a.avgStandardMonthly / k.divisor * k.rate);
    const daysPer4Weeks = a.insurer === 'kenpo' ? 28 : 20;
    const result = { daily, daysPer4Weeks, per4Weeks: daily * daysPer4Weeks, formulaText: '標準報酬月額の平均 ÷ ' + k.divisor + ' × 2/3。' + k.rounding + '。4週間の例は' + daysPer4Weeks + '日分。' };
    if (a.insurer === 'kyosai') result.roundingNote = '端数処理・支給対象日は加入先に要確認。';
    return result;
  }
  function card(id, title, sources, window) {
    return { id, title, status: 'check', reasons: [], amount: null, method: '窓口で条件と計算方法を確認してください。', period: '窓口で確認してください。', firstPayment: { date: null, text: '申請・認定・審査の日程を窓口で確認してください。' }, window, askLine: '私の条件で利用できますか。必要な書類と申請期限を教えてください。', sources: sources || [], missing: [] };
  }
  function payment(rules, a, months, lump) {
    const text = '退職後、会社から離職票が届きます（多くは退職後10日前後）。手続日（求職申込）から待期' + rules.kihonTeate.waitingDays + '日→' + (months ? '給付制限' + months + 'か月→' : '') + (lump ? 'ハローワークが指定する認定日（認定は1回）' : '初回認定日（ハローワークが指定、手続日から約4週間後〔給付制限がある場合は制限明け後〕）') + '→認定日から通常1週間程度で振込。' + (lump ? '一時金として支給されます。' : '初回の支給対象は待期・制限明け後の日数のみです。その後は4週間ごとに認定・振込を受けます。');
    if (!a.hwDate) return { date: null, text: text + '手続日が決まっていないため日付は出せません。' };
    // Calendar months are clamped to month end; use UTC to avoid timezone shifts.
    const d = new Date(a.hwDate + 'T00:00:00Z');
    if (!Number.isFinite(d.getTime())) return { date: null, text: text + '手続日を確認してください。' };
    d.setUTCDate(d.getUTCDate() + rules.kihonTeate.waitingDays);
    const day = d.getUTCDate(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + months);
    const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
    d.setUTCDate(Math.min(day, last) + rules.kihonTeate.ninteiCycleDays);
    return { date: (d.getUTCMonth() + 1) + '月' + d.getUTCDate() + '日ごろ以降（初回認定日はハローワークが指定するため確定ではありません）', text: text + '日付は待期・給付制限と認定・振込までの期間を置いた目安です。' };
  }
  function evaluate(rules, answers) {
    const a = answers || {}, out = [], k = rules.kihonTeate;
    const date = a.retireDate || rules.dataCheckedAt, v = selectKihonVersion(rules, date);
    const civil = ['national', 'local', 'sdf'].includes(a.employer);
    const soldier = a.employer === 'sdf' && a.sdfType === 'jieikan';
    const target = soldier ? 'shitsugyoshaTaishoku' : civil ? (a.koyouHoken === 'yes' ? 'kihon' : a.koyouHoken === 'no' ? 'shitsugyoshaTaishoku' : 'unknown') : (a.koyouHoken === 'no' ? 'none' : 'kihon');
    const hw = '住所地を管轄するハローワーク';
    const personnel = a.employer === 'local' ? '自治体の人事課' : a.employer === 'sdf' ? '所属部隊等の人事（援護・退職手当）担当' : '退職時の所属庁の人事・給与（退職手当）担当';
    const special = ['kaisha', 'keiyaku', 'seitouJiko'].includes(a.reason);
    const seek = a.plan === 'job' || unknown(a.plan) || a.wantsTraining;
    const need = (c, key, label) => { if (!knownNumber(a[key])) c.missing.push(label); };
    const calcMissing = c => {
      need(c, 'monthlyPay', '離職前6か月の額面月給（残業代・手当込み、賞与除く）');
      need(c, 'age', '退職日時点の年齢');
      need(c, 'insuredYears', target === 'shitsugyoshaTaishoku' ? '勤続年数' : '雇用保険の加入年数');
    };
    const dateNotes = c => {
      if (!a.retireDate) c.reasons.push('退職日が未定のため、制度データの確認日時点の基準による試算です。');
      if (date < v.effectiveFrom) c.reasons.push('旧基準の可能性があります。保存されている最古版で試算しているため、当時の基準を窓口で確認してください。');
      if (unknown(a.reason)) c.reasons.push('離職理由で日数が増える可能性があります。');
    };
    if (civil) {
      const c = card('route', 'あなたが確認するのは：' + (target === 'kihon' ? '雇用保険の基本手当' : target === 'shitsugyoshaTaishoku' ? '失業者の退職手当' : '人事への確認が必要'), rules.shitsugyoshaTaishokuTeate.sources, personnel);
      c.target = target; c.status = target === 'unknown' ? 'check' : 'likely';
      c.reasons.push(soldier ? '自衛官は雇用保険の適用外です。失業者の退職手当を確認します。' : '給与明細の「雇用保険」欄に控除額があれば基本手当側です。雇用保険被保険者証や人事担当でも確認できます。');
      const appointments = { regular: '常勤', reappointed: '再任用', kikanGyomu: '期間業務職員など国の非常勤', kaikeiFull: '会計年度任用職員・フルタイム', kaikeiPart: '会計年度任用職員・パートタイム', otherNonRegular: 'その他の非常勤' };
      const form = appointments[a.appointment] || (soldier ? '自衛官' : '任用形態は未確認');
      if (target === 'kihon') c.askLine = '私（' + form + '）は雇用保険に加入しているので、退職後は雇用保険の基本手当の対象という理解でよいですか。雇用保険の被保険者期間と、離職票をいつ交付してもらえるかも教えてください。';
      else if (target === 'shitsugyoshaTaishoku') c.askLine = '私（' + form + '）は雇用保険に加入していないので、退職後は失業者の退職手当の対象という理解でよいですか。退職手当の算定に使う勤続期間と、退職票をいつ交付してもらえるかも教えてください。';
      else c.askLine = '私の任用形態（' + form + '）では、退職後に雇用保険の基本手当と、退職手当条例等による失業者の退職手当のどちらが適用されますか。雇用保険の被保険者期間（または退職手当の勤続期間）と、離職票または退職票のどちらが交付されるかも教えてください。';
      if (a.employer === 'local' && target !== 'kihon') c.askLine += (a.localGovName || '自治体') + 'の退職手当条例の名称と条文番号も教えてください。';
      if (target === 'unknown') c.missing.push('雇用保険の加入・適用される退職手当制度');
      out.push(c);
    }
    let basic;
    if (seek && (target === 'kihon' || target === 'unknown')) {
      const older = knownNumber(a.age) && a.age >= 65;
      const c = card(older ? 'kourei' : 'kihon', older ? '高年齢求職者給付金' : '雇用保険の基本手当', v.sources.concat(k.benefitDays.sources, k.kyufuSeigen.sources), hw);
      const eligibility = older ? a.recent6in12 : special ? (a.recent6in12 === 'yes' || a.recent12in24 === 'yes' ? 'yes' : a.recent6in12) : a.recent12in24;
      c.status = eligibility === 'no' ? 'no' : eligibility === 'yes' && a.koyouHoken === 'yes' && knownNumber(a.age) ? 'likely' : 'check';
      c.reasons.push((older || special ? '離職前1年に6か月以上（基本手当では離職前2年に12か月以上でも可）' : '離職前2年に12か月以上') + 'の加入が必要です。' + (eligibility === 'no' ? '入力された加入期間では要件を満たしません。' : '加入期間と離職理由の最終判断はハローワークが行います。'));
      if (unknown(eligibility)) c.missing.push(older || special ? '離職前1年の加入月数' : '離職前2年の加入月数');
      if (a.koyouHoken !== 'yes') { c.missing.push('雇用保険の加入'); c.reasons.push('給与明細などで雇用保険の加入を確認してください。'); }
      calcMissing(c);
      if (knownNumber(a.monthlyPay) && knownNumber(a.age) && knownNumber(a.insuredYears)) {
        const wageDaily = calcWageDaily(a.monthlyPay), d = calcBasicDaily(rules, { age: a.age, wageDaily, date });
        const days = older ? (a.insuredYears >= 1 ? k.benefitDays.koureiDays.over1 : k.benefitDays.koureiDays.under1) : benefitDays(rules, { age: a.age, years: a.insuredYears, reason: a.reason, date });
        c.amount = older ? { daily: d.daily, days, total: d.daily * days } : { wageDaily, daily: d.daily, per28: d.daily * 28, days, total: d.daily * days, groupLabel: v.ageGroups.find(g => g.id === d.groupId).label };
        c.method = '額面月給平均 × 6 ÷ 180（1円未満切り捨て）で賃金日額を求めます。' + d.formulaText;
      }
      const months = kyufuSeigenMonths(rules, { date: a.retireDate, reason: a.reason, priorJikoCount: a.priorJikoCount, trainingRelease: a.trainingRelease });
      if (months) c.reasons.push('自己都合退職による給付制限は' + months + 'か月です。');
      if (a.reason === 'jiko') {
        c.reasons.push('病気・介護・通勤困難など正当な理由があれば特定理由離職者になる可能性があります。', k.kyufuSeigen.trainingRelease);
        if (unknown(a.priorJikoCount)) { c.reasons.push('過去5年の自己都合受給回数が不明のため、通常の給付制限で試算しています。2回以上は3か月となる場合があります。'); c.missing.push('過去5年の自己都合受給回数'); }
        if (unknown(a.trainingRelease)) c.missing.push('給付制限が解除される教育訓練の受講状況');
      }
      if (a.reason === 'seitouJiko') c.reasons.push('正当な理由のある自己都合として認められれば、自己都合の給付制限はありません。');
      c.period = older ? '一時金です。加入1年以上は50日分、1年未満は30日分。認定は1回です。受給期限は原則として離職日の翌日から1年間です。' : k.receivePeriod;
      c.firstPayment = payment(rules, a, months, older);
      c.askLine = '私の離職理由で給付制限はありますか。教育訓練で制限が解除される講座はどれですか。加入期間と必要な書類も確認したいです。';
      if (unknown(a.plan) || a.plan === 'treat') { c.status = c.status === 'no' ? 'no' : 'check'; c.reasons.push('働く意思と能力があり、求職活動ができることが必要です。療養中など働けない間は受給できません。'); }
      dateNotes(c); out.push(c); if (!older) basic = c;
    }
    if (target === 'shitsugyoshaTaishoku' || (target === 'unknown' && seek)) {
      const r = rules.shitsugyoshaTaishokuTeate;
      const c = card('shitsugyoshaTaishoku', '失業者の退職手当', r.sources, personnel + 'で退職票を受け取り、ハローワークで求職申込と失業の認定');
      calcMissing(c); need(c, 'taishokuTeateAmount', '一般の退職手当の支給額・見込額');
      const short = knownNumber(a.insuredYears) && a.insuredYears * 12 < (special ? r.minServiceMonthsTokutei : r.minServiceMonths);
      if (c.missing.length === 0) {
        const d = calcBasicDaily(rules, { age: a.age, wageDaily: calcWageDaily(a.monthlyPay), date });
        const days = benefitDays(rules, { age: a.age, years: a.insuredYears, reason: a.reason, date });
        const amount = calcShitsugyoshaTeate(rules, { daily: d.daily, days, taishokuTeate: a.taishokuTeateAmount });
        c.amount = Object.assign({ daily: d.daily, days }, amount, { cap: amount.equivalentTotal - a.taishokuTeateAmount });
        c.status = amount.payDays === 0 ? 'no' : a.employer === 'local' ? 'check' : 'likely';
        c.method = '額面月給平均 × 6 ÷ 180で賃金日額を求めます。' + d.formulaText + r.waitingDaysRule + '支給上限の目安＝基本手当日額相当額×（所定給付日数相当−待期日数）。内閣人事局の計算例と同じ方法です。';
        if (!amount.payDays) c.reasons.push('入力条件では、一般の退職手当が失業等給付相当額以上です。');
      }
      if (short) { c.status = 'no'; c.reasons.push('入力された勤続期間は必要な月数を満たしていません。'); }
      c.reasons.push('受給要件：' + r.withinYear + '。求職の申込と失業の認定が必要です。所属庁とハローワークで確認してください。', '待期の扱い：退職手当額から算出する待期日数とは別に、ハローワークでの7日の待期・自己都合の給付制限相当の扱いを所属庁とハローワークで確認してください。');
      if (a.plan === 'treat') { if (c.status === 'likely') c.status = 'check'; c.reasons.push('療養中で働けない間の受給と受給期間延長は、所属庁とハローワークで確認してください。'); }
      if (a.employer === 'local') c.reasons.push(r.localNote);
      if (target === 'unknown') { if (c.status === 'likely') c.status = 'check'; c.reasons.unshift('雇用保険と退職手当のどちらが適用されるか未確認のため、両方の目安を表示しています。人事への確認後に、該当する方だけを見てください。'); }
      c.period = r.withinYear;
      c.firstPayment = { date: null, text: '所属庁から退職票を受け取る→ハローワークで求職の申込み→失業の認定（原則4週間に1回）。受け取った一般の退職手当の額に応じた待期日数' + (c.amount ? '（入力条件では' + c.amount.waitingDays + '日）' : '') + 'を過ぎた後の、認定を受けた日の分が支給されます。支払うのは元の勤務先（所属庁）で、振込時期は退職手当の額や手続きの時期で大きく変わるため、日付は出せません。所属庁の退職手当担当に確認してください。' };
      c.askLine = '私の勤続期間と退職手当額で、失業者の退職手当の支給上限、待期日数、給付制限相当の扱いはどうなりますか。退職票の交付と求職申込・失業認定の手順も教えてください。';
      dateNotes(c); out.push(c);
    }
    if (a.wantsTraining) {
      if (basic && basic.status !== 'no') {
        const t = k.technicalTraining;
        const c = card('koukyouKunren', '公共職業訓練と基本手当の延長', k.kyufuSeigen.sources, hw);
        c.reasons.push(t.note, 'ハローワークの受講指示が条件です。受講の可否と対象講座を確認してください。');
        c.method = '受講手当は1日' + yen(t.jukouTeateDaily) + '、上限' + yen(t.jukouTeateMax) + '。通所手当は月額上限' + yen(t.tsuushoMax) + 'です。';
        c.period = '受講指示に基づく訓練期間。基本手当の延長の可否はハローワークが判断します。';
        c.askLine = '受講指示を受けられますか。基本手当の延長、受講手当、通所手当の条件を教えてください。';
        out.push(c);
      }
      if (!basic || basic.status !== 'likely') {
        const t = rules.kunrenKyufukin, c = card('kunren', '職業訓練受講給付金', t.sources, hw);
        c.status = 'likely';
        [['selfIncome', '本人月収', t.selfIncomeMax], ['householdIncome', '世帯月収', t.householdIncomeMax], ['assets', '世帯金融資産', t.assetsMax]].forEach(([key, label, max]) => {
          if (!knownNumber(a[key])) c.missing.push(label);
          else if (a[key] > max) { c.status = 'no'; c.reasons.push(label + 'が' + yen(max) + 'を超えています。'); }
        });
        [['ownsOtherRealEstate', '現在の住まい以外の土地・建物の所有', 'no'], ['canAttend', '訓練への出席', 'yes'], ['prevKunren6y', '過去6年以内の受給', 'no']].forEach(([key, label, pass]) => {
          if (unknown(a[key])) c.missing.push(label);
          else if (a[key] !== pass) { c.status = 'no'; c.reasons.push(label + 'の条件を満たしていません。'); }
        });
        if (c.status !== 'no' && c.missing.length) c.status = 'check';
        if (target === 'unknown' || (knownNumber(a.age) && a.age >= 65 && a.koyouHoken !== 'no')) { if (c.status === 'likely') c.status = 'check'; c.reasons.push('雇用保険などの受給資格・受給終了の状況を確認してください。'); }
        c.reasons.push(t.target, t.attendance, ...t.otherReqs, '通所手当のみの特例：本人月収' + yen(t.tsuushoOnlySelfIncomeMax) + '以下・世帯月収' + yen(t.tsuushoOnlyHouseholdIncomeMax) + '以下の場合も、他の条件と合わせて確認してください。');
        if (target === 'shitsugyoshaTaishoku') { if (c.status === 'likely') c.status = 'check'; }
        if (basic && basic.status === 'check') { if (c.status === 'likely') c.status = 'check'; c.reasons.unshift('雇用保険の基本手当を受けられる場合は、この給付金ではなく公共職業訓練と基本手当の延長が対象です。受けられない場合に確認してください。'); } if (target === 'shitsugyoshaTaishoku') c.reasons.push('失業者の退職手当の受給資格がある場合も、訓練受講の可否を所属庁・ハローワークで確認してください。');
        c.amount = { monthly: t.monthly }; c.method = '収入・資産・出席などの要件を満たす場合は月額' + yen(t.monthly) + '。通所手当等は別に審査されます。';
        c.period = '対象となる訓練の受講期間。支給単位ごとに申請・審査があります。';
        c.askLine = '私の収入・世帯の状況で職業訓練受講給付金を受けられますか。通所手当のみの特例や必要な証明書も教えてください。'; out.push(c);
      }
    }
    if (a.plan === 'treat' || unknown(a.plan)) {
      if (a.injuryCause !== 'private') {
        const title = a.employer === 'local' ? '公務災害（地方公務員災害補償基金）' : civil ? '公務災害の補償' : '労災保険（休業（補償）等給付）';
        const c = card('rousai', title, rules.rousai.sources, a.employer === 'local' ? '人事課→地方公務員災害補償基金の支部' : civil ? '所属省庁（部隊）の災害補償担当' : '労働基準監督署');
        c.reasons.push('仕事中・通勤中が原因の場合は、労災・公務災害として認められるかを確認します。');
        if (unknown(a.injuryCause)) c.missing.push('仕事・通勤との関係');
        c.method = civil ? rules.rousai.koumuKyugyou : rules.rousai.kyugyou;
        c.askLine = '仕事や通勤によるけが・病気として補償を受けられますか。退職後の請求方法と必要な書類を教えてください。'; out.push(c);
      }
      if ((a.injuryCause === 'private' || unknown(a.injuryCause)) && a.healthInsurer !== 'kokuho') {
        const insurer = ['kyoukai', 'kumiai'].includes(a.healthInsurer) ? 'kenpo' : ['bouei', 'kkr', 'chikyosai'].includes(a.healthInsurer) ? 'kyosai' : null;
        const s = insurer && rules.shoubyouTeate[insurer];
        const boueiSpecial = a.healthInsurer === 'bouei' && soldier;
        const c = card('shoubyou', '退職後の傷病手当金', s ? s.sources : rules.shoubyouTeate.kenpo.sources.concat(rules.shoubyouTeate.kyosai.sources), '加入していた健康保険・共済組合の給付担当');
        if (!insurer) c.missing.push('加入先');
        if (s) {
          c.status = a.statusAtRetire === 'receiving' || (a.statusAtRetire === 'unableNotReceiving' && insurer === 'kenpo') ? 'likely' : a.statusAtRetire === 'working' && !boueiSpecial ? 'no' : 'check';
          c.reasons.push(...s.continuation, s.waiting);
          if (a.statusAtRetire === 'working' && !boueiSpecial) c.reasons.push('退職時に働ける状態という入力では、退職後の継続給付の条件を満たしません。');
          if (insurer === 'kenpo' && a.workOnLastDay !== 'no' && c.status === 'likely') { c.status = 'check'; c.reasons.push('退職日の出勤（あいさつ等を含む）は継続給付に影響します。事前に加入先に確認してください。'); }
          if (boueiSpecial) { c.reasons.unshift('自衛官等の特例：' + rules.shoubyouTeate.kyosai.bouei.special + '。下の一般的な条件より、この特例を先に確認してください。'); c.sources = c.sources.concat(rules.shoubyouTeate.kyosai.bouei.sources); }
          if (a.healthInsurer === 'kumiai') c.reasons.push('健保組合ごとに付加給付がある場合があります。');
          if (insurer === 'kyosai') c.reasons.push('加入先の公式資料で端数処理・支給対象日を確認してください。土日など勤務を要しない日は対象外です。');
          const payForStd = knownNumber(a.monthlyPay) ? a.monthlyPay : knownNumber(a.monthlyPayForStd) ? a.monthlyPayForStd : null;
          const std = knownNumber(a.stdMonthly) ? a.stdMonthly : payForStd != null ? estimateStdMonthly(rules, payForStd) : null;
          if (std != null) {
            const d = calcShoubyouDaily(rules, { insurer, avgStandardMonthly: std });
            const estimated = !knownNumber(a.stdMonthly);
            c.amount = { daily: d.daily, daysPer4Weeks: d.daysPer4Weeks, per4Weeks: d.per4Weeks, insurerLabel: insurer === 'kenpo' ? '健康保険' : '共済組合', stdMonthly: std, estimated };
            c.method = d.formulaText;
            if (estimated) {
              c.reasons.push('標準報酬月額が分からないため、額面月給' + yen(payForStd) + 'を等級表に当てはめた標準報酬月額' + yen(std) + 'で試算しています。実際の標準報酬月額は加入先・人事で確認してください。');
              c.sources = c.sources.concat(rules.hyoujunHoshu.sources);
            }
          } else c.missing.push('支給開始前の標準報酬月額の平均（分からなければ額面月給）');
          if (a.months12 === 'no') {
            c.reasons.push(insurer === 'kenpo' ? '加入12か月未満の場合、加入期間の標準報酬月額の平均と所定の比較額の低い方を使います。比較額は支給開始日で選びます（' + s.under12Compare.map(x => x.from + '以降：' + yen(x.amount)).join('、') + '）。表示額は入力した平均額のみでの仮計算です。' : '加入12か月未満の場合の比較額・計算方法は共済組合に確認してください。表示額は仮計算です。');
          }
          if (unknown(a.months12)) c.missing.push('支給開始前の加入期間が12か月以上か');
          c.period = s.period;
        }
        if (a.insured1yr === 'no') { c.status = 'no'; c.reasons.push('退職日まで継続1年以上の加入という条件を満たしていません。自衛官等の特例にも1年以上の条件があります。'); }
        else if (a.insured1yr !== 'yes') { if (c.status !== 'no') c.status = 'check'; c.missing.push('退職日まで継続1年以上の加入'); }
        if (unknown(a.statusAtRetire)) c.missing.push('退職時点の受給・勤務の状態');
        if (insurer === 'kenpo' && unknown(a.workOnLastDay)) c.missing.push('退職日に出勤するか');
        if (unknown(a.injuryCause)) { if (c.status === 'likely') c.status = 'check'; c.reasons.push('仕事・通勤が原因の場合は労災・公務災害の窓口で確認してください。'); }
        c.firstPayment = { date: null, text: a.healthInsurer === 'bouei' ? '初めての方は「傷病手当金相談シート・同意書」を提出→共済組合から請求の案内→月ごとの請求書（医師の証明つき）に、退職後は就労状況申告書と振込口座が分かる書類（通帳の写しなど）を添えて、書留など配達記録が残る方法で市ヶ谷センターへ郵送→審査後に振込。退職後は電子申請が使えず、紙で申請します。振込時期は共済組合の支給スケジュールで確認してください。' : '申請書（医師の意見欄つき）を提出→審査後に振込。退職後は1か月ごと等の請求単位で申請します。審査期間は加入先に確認してください。' };
        c.askLine = boueiSpecial ? '自衛官等の特例（退職日まで1年以上組合員で、退職時に受給していなくても支給できる扱い）は私の場合に当てはまりますか。' : '退職後も傷病手当金を継続して受けるには、退職日までにどの書類と状態が必要ですか。退職日に出勤（あいさつ等）すると対象外になりますか。'; out.push(c);
      }
      if (a.plan === 'treat') {
        const c = card('jukyuEnchou', '受給期間の延長', k.versions[0].sources, target === 'shitsugyoshaTaishoku' ? personnel + '・ハローワーク' : hw);
        c.reasons.push('30日以上働けないときは、基本手当（または失業者の退職手当）の受給期間を最長3年延長できる場合があります。', '傷病手当金を受けている間は基本手当は受けられません。');
        c.period = '最長3年延長。受給できる日数がその分増える制度ではありません。';
        c.method = '金銭の支給ではなく、働ける状態になってから受給するための期限延長です。';
        c.firstPayment = { date: null, text: '延長の手続き自体による振込はありません。' };
        c.askLine = '30日以上働けない場合の受給期間延長について、申請期限、必要書類、代理申請や郵送の可否を教えてください。'; out.push(c);
      }
    }
    // 聞く先（短い窓口名）と、追加確認で最初に確かめること
    const insurerWhere = { kyoukai: '協会けんぽ（加入している都道府県支部）', kumiai: '加入している健康保険組合', bouei: '防衛省共済組合 市ヶ谷センター（退職後は書留などで郵送）', kkr: '加入している国家公務員の共済組合', chikyosai: '加入している地方公務員の共済組合' };
    const personnelShort = a.employer === 'local' ? (a.localGovName ? a.localGovName + 'の人事課' : '自治体の人事課') : a.employer === 'sdf' ? '所属部隊等の人事（援護・退職手当）担当' : a.employer === 'national' ? '所属庁の人事・給与（退職手当）担当' : '勤務先の人事・給与担当';
    out.forEach(c => {
      const where = {
        route: personnelShort,
        kihon: hw, kourei: hw, koukyouKunren: hw, kunren: hw,
        shitsugyoshaTaishoku: personnelShort,
        rousai: c.window,
        shoubyou: insurerWhere[a.healthInsurer] || '加入していた健康保険・共済組合',
        jukyuEnchou: target === 'shitsugyoshaTaishoku' ? personnelShort + '・' + hw : hw
      }[c.id] || c.window;
      c.askWhere = where;
      const points = [];
      if (c.id === 'route' && target === 'unknown') points.push('雇用保険の基本手当と失業者の退職手当のどちらが適用されるか');
      if ((c.id === 'kihon' || c.id === 'kourei') && (a.plan === 'treat' || unknown(a.plan))) points.push('働ける状態になってから受給できるか（受給期間延長の要否）');
      if ((c.id === 'kihon' || c.id === 'kourei') && target === 'unknown') points.push('雇用保険が適用されるか');
      if (c.id === 'shitsugyoshaTaishoku' && a.employer === 'local') points.push(personnelShort.replace(/の人事課$/, '') + 'の退職手当条例で失業者の退職手当が支給されるか');
      if (c.id === 'shitsugyoshaTaishoku' && target === 'unknown') points.push('失業者の退職手当の対象になるか');
      if (c.id === 'shitsugyoshaTaishoku' && a.plan === 'treat') points.push('療養中の受給と受給期間延長の扱い');
      if (c.id === 'koukyouKunren') points.push('公共職業訓練の受講指示を受けられるか');
      if (c.id === 'kunren' && target === 'shitsugyoshaTaishoku') points.push('失業者の退職手当の受給資格があっても訓練を受講できるか');
      if (c.id === 'kunren' && basic && basic.status === 'check') points.push('雇用保険の基本手当を受けられるか（受けられない場合のみこの給付金）');
      if (c.id === 'kunren' && knownNumber(a.age) && a.age >= 65 && a.koyouHoken !== 'no') points.push('高年齢求職者給付金の受給資格がある場合に、この給付金の対象になるか');
      if (c.id === 'shoubyou' && unknown(a.injuryCause)) points.push('仕事・通勤と無関係の病気・けがとして扱えるか（関係があれば労災・公務災害）');
      if (c.id === 'rousai') points.push('仕事・通勤が原因の病気・けがとして補償を受けられるか');
      if (c.id === 'shoubyou') {
        if (a.healthInsurer === 'bouei' && soldier && a.statusAtRetire !== 'receiving') points.push('自衛官等の特例（退職時に受給していなくても支給できる扱い）が当てはまるか');
        if (['bouei', 'kkr', 'chikyosai'].includes(a.healthInsurer) && a.statusAtRetire === 'unableNotReceiving' && !(a.healthInsurer === 'bouei' && soldier)) points.push('退職時にまだ受けていなくても継続給付の対象になるか');
        if (['kyoukai', 'kumiai'].includes(a.healthInsurer) && a.workOnLastDay === 'yes') points.push('退職日に出勤すると継続給付の対象外にならないか');
        if (a.months12 === 'no') points.push('加入12か月未満の場合の日額の計算');
      }
      if (c.id === 'shoubyou' && c.amount && c.amount.estimated) points.push('実際の標準報酬月額（試算は月給から' + yen(c.amount.stdMonthly) + 'と仮定）');
      if (c.id === 'jukyuEnchou') points.push('受給期間延長の申請時期と必要書類');
      c.checkPoints = points.concat(c.id === 'rousai' ? [] : c.missing.map(m => m + 'の確認'));
      c.askLine = '〔聞く先：' + where + '〕' + c.askLine;
    });
    return out;
  }
  return { estimateStdMonthly, calcWageDaily, selectKihonVersion, calcBasicDaily, benefitDays, kyufuSeigenMonths, calcShitsugyoshaTeate, calcShoubyouDaily, evaluate };
});
