(function () {
  'use strict';
  const root = document.getElementById('app');
  const rules = window.RULES, engine = window.Engine;
  const yn = [['yes', 'はい'], ['no', 'いいえ'], ['unknown', '分からない']];
  const civil = a => ['national', 'local', 'sdf'].includes(a.employer);
  const soldier = a => a.employer === 'sdf' && a.sdfType === 'jieikan';
  const job = a => a.plan !== 'treat' || a.wantsTraining;
  const treat = a => a.plan !== 'job';
  const retirementRoute = a => soldier(a) || (civil(a) && a.koyouHoken === 'no');
  // 雇用保険の基本手当を受けられる見込みがはっきりしている人には、職業訓練受講給付金の質問を出さない
  const kihonLikely = a => !retirementRoute(a) && a.koyouHoken === 'yes' && !(typeof a.age === 'number' && a.age >= 65) &&
    (a.recent12in24 === 'yes' || (['kaisha', 'keiyaku', 'seitouJiko'].includes(a.reason) && a.recent6in12 === 'yes'));
  const needKunren = a => a.wantsTraining && !kihonLikely(a);
  const helpInsurance = '給与明細の「雇用保険」の控除額、雇用保険被保険者証を確認してください。見つからない場合は、人事・給与担当に聞けます。';
  const insurerNames = { kyoukai: '協会けんぽ', kumiai: '健康保険組合', bouei: '防衛省共済組合', kkr: '国家公務員の共済組合', chikyosai: '地方公務員の共済組合' };
  const insurerName = a => insurerNames[a.healthInsurer] || '今の健康保険・共済組合';
  const helpHealth = '資格確認書や資格情報のお知らせ、保険証に記載された保険者名を確認してください。雇用保険とは別の制度です。番号の入力は不要です。';
  const choose = (key, label, options, when) => ({ key, label, type: 'choice', options, when });
  const number = (key, label, unit, max, when) => ({ key, label, type: 'number', unit, max, when });
  const dateField = (key, label) => ({ key, label, type: 'date' });
  const steps = [
    { id: 'employer', title: 'どのような勤務先ですか？', help: '退職する勤務先での身分を選んでください。任用通知書や人事担当でも確認できます。', fields: [choose('employer', '勤務先・身分', [['company', '一般企業'], ['national', '国家公務員'], ['local', '地方公務員'], ['sdf', '自衛官・防衛省の職員'], ['other', 'その他・分からない']])] },
    { id: 'sdf', title: '自衛官ですか、事務官等ですか？', when: a => a.employer === 'sdf', help: '辞令や人事担当で確認してください。自衛官と事務官等では、雇用保険の適用が異なります。', fields: [choose('sdfType', '身分', [['jieikan', '自衛官'], ['jimukan', '防衛省の事務官等'], ['unknown', '分からない']])] },
    { id: 'retire', title: 'いつ退職しますか？', help: '退職予定日で構いません。未定の場合は「分からない・未定」を選べます。年齢は退職する日時点の満年齢です。', fields: [choose('timing', '現在の状況', [['before', 'これから退職する'], ['after', 'すでに退職した'], ['unknown', '分からない']]), dateField('retireDate', '退職日・退職予定日'), number('age', '退職日時点の年齢', '歳', 120)] },
    { id: 'plan', title: '退職後、どのように過ごす予定ですか？', help: '今の見通しで選んでください。まだ決まっていなければ、求職と療養の両方を確認できます。', fields: [choose('plan', 'これからの予定', [['job', 'すぐに仕事を探せる'], ['treat', '病気やけがで療養する'], ['unknown', 'まだ分からない']]), { key: 'wantsTraining', type: 'checkbox', label: '職業訓練に興味がある' }] },
    { id: 'appointment', title: '任用形態を教えてください', when: a => civil(a) && !soldier(a), help: '辞令や任用通知書を確認してください。雇用保険と退職手当の適用は、勤務時間・任用期間などでも変わります。', fields: [choose('appointment', '任用形態', [['regular', '常勤'], ['reappointed', '再任用'], ['kikanGyomu', '期間業務職員など国の非常勤'], ['kaikeiFull', '会計年度任用職員（フルタイム）'], ['kaikeiPart', '会計年度任用職員（パートタイム）'], ['otherNonRegular', 'その他の非常勤'], ['unknown', '分からない']])] },
    { id: 'local', title: '自治体名を入れますか？', when: a => a.employer === 'local', help: '自治体名を入れると、窓口への質問文に反映します。分からない場合や入力したくない場合は、空欄で進めます。住所は入力しないでください。', fields: [{ key: 'localGovName', type: 'text', label: '自治体名（任意）' }] },
    { id: 'insurance', title: '雇用保険に加入していますか？', when: a => !soldier(a), help: helpInsurance, fields: [choose('koyouHoken', '雇用保険への加入', yn)] },
    { id: 'soldierNotice', title: '退職手当の制度を確認します', when: soldier, help: '自衛官は雇用保険の適用外です。所属部隊等の人事（援護・退職手当）担当に、退職票と失業者の退職手当について確認できます。', note: '自衛官は雇用保険の適用外のため、失業者の退職手当を確認します。', fields: [] },
    { id: 'reason', title: '退職の理由を教えてください', when: job, help: '離職票の離職理由を確認します。病気・介護・通勤困難などがある場合は、自己都合でも扱いが変わることがあります。最終判断はハローワークが行います。', fields: [choose('reason', '離職理由', [['jiko', '自分の都合'], ['seitouJiko', '病気・介護など正当な理由のある自己都合'], ['keiyaku', '契約が更新されなかった'], ['kaisha', '解雇・倒産・退職勧奨など'], ['teinen', '定年'], ['unknown', '分からない']])] },
    { id: 'eligibility', title: '雇用保険に加入していた期間を確認します', when: a => job(a) && !retirementRoute(a) && a.koyouHoken !== 'no', help: '離職票・雇用保険被保険者証を確認してください。1か月の数え方には賃金の支払日数などの条件があります。加入先が変わった期間を合算できるかもハローワークで確認できます。', fields: [choose('recent12in24', '離職前2年間に、通算12か月以上加入していましたか？', yn, a => typeof a.age !== 'number' || a.age < 65), choose('recent6in12', '離職前1年間に、通算6か月以上加入していましたか？', yn, a => a.age >= 65 || a.reason == null || ['kaisha', 'keiyaku', 'seitouJiko', 'unknown'].includes(a.reason))] },
    { id: 'years', title: '加入年数・勤続年数を教えてください', when: job, help: '雇用保険の加入期間は被保険者証・離職票・ハローワークで確認できます。退職手当の制度が適用される方は、算定に使う勤続年数を人事に確認してください。半年は0.5年と入力できます。', fields: [number('insuredYears', a => retirementRoute(a) ? '退職手当の算定に使う勤続年数' : '雇用保険の加入年数（適用制度が未確認の場合は人事に確認）', '年', 100)] },
    { id: 'pay', title: '退職前の額面月給は、平均いくらですか？', when: job, help: '退職前6か月の給与明細の額面額を合計し、6で割ります。残業代・手当を含め、賞与は除いてください。手取り額ではありません。', fields: [number('monthlyPay', '離職前6か月の額面月給の平均', '円', 100000000)] },
    { id: 'jiko', title: '自己都合退職の給付制限を確認します', when: a => job(a) && a.reason === 'jiko', help: '過去の受給資格者証などで受給資格決定の回数を確認します。教育訓練は、教育訓練給付の対象講座や公共職業訓練など、解除の対象となるものかをハローワークで確認してください。', fields: [choose('priorJikoCount', '過去5年に、正当な理由のない自己都合退職で受給資格決定を受けた回数', [[0, '0回'], [1, '1回'], [2, '2回以上'], ['unknown', '分からない']]), choose('trainingRelease', '給付制限の解除対象となる教育訓練を受けましたか、または受けていますか？', yn)] },
    { id: 'allowance', title: '退職手当の額を教えてください', when: a => job(a) && retirementRoute(a), help: '一般の退職手当の支給額・見込額を、人事・給与担当に確認してください。分からない場合は、金額を出さずに確認事項をご案内します。', fields: [number('taishokuTeateAmount', '一般の退職手当の額・見込額', '円', 1000000000)] },
    { id: 'hw', title: 'ハローワークに失業保険の手続きに行く日は決まっていますか？', when: a => job(a) && !retirementRoute(a), help: '退職後、離職票（公務員は退職票）を持ってハローワークで求職の申込みをする日です。手数料はかかりません。未定なら空欄のまま「次へ」で進めます。入力すると、最初の振込がいつ頃になりそうかの目安を出します。', fields: [dateField('hwDate', 'ハローワークに行く予定日（任意）')] },
    { id: 'income', title: '職業訓練受講給付金（月10万円）の条件を確認します', when: needKunren, help: '雇用保険の失業給付を受けられない人が職業訓練に通うとき、月10万円と交通費を受け取れる制度です。条件は、職業訓練に通っている間の収入と資産の見込みで判定します（本人の月収8万円以下、世帯の月収30万円以下、世帯の金融資産300万円以下）。退職前の給料ではありません。本人分は世帯分にも含めます。収入に含むものや世帯の範囲はハローワークで確認できます。', fields: [number('selfIncome', '訓練に通う間の本人の月収（アルバイトなど）', '円', 100000000), number('householdIncome', '訓練に通う間の、本人を含む世帯の月収', '円', 100000000), number('assets', '世帯の預貯金などの金融資産', '円', 10000000000)] },
    { id: 'training', title: '職業訓練受講給付金のその他の条件を確認します', when: needKunren, help: '原則として訓練実施日すべてへの出席が必要です。やむを得ない欠席は、理由の証明と8割以上の出席などの条件があります。以前の受給記録はハローワークで確認できます。', fields: [choose('ownsOtherRealEstate', '現在住んでいるところ以外に土地・建物を所有していますか？', yn), choose('canAttend', '訓練実施日すべてに出席できますか？', yn), choose('prevKunren6y', '過去6年以内に職業訓練受講給付金を受けましたか？', yn)] },
    { id: 'injury', title: '療養の原因は、仕事や通勤に関係しますか？', when: treat, help: '仕事や通勤との関係が不明な場合も、そのまま進めます。病名やけがの詳しい内容は入力しないでください。', fields: [choose('injuryCause', '仕事・通勤との関係', [['work', '仕事中・仕事が原因'], ['commute', '通勤中'], ['private', '仕事・通勤とは無関係'], ['unknown', '分からない']])] },
    { id: 'health', title: '健康保険・共済の加入先を教えてください', when: a => treat(a) && !['work', 'commute'].includes(a.injuryCause), help: helpHealth, fields: [choose('healthInsurer', '退職前に加入している健康保険・共済', [['kyoukai', '協会けんぽ'], ['kumiai', '健康保険組合'], ['bouei', '防衛省共済組合'], ['kkr', '国家公務員の共済組合'], ['chikyosai', '地方公務員の共済組合'], ['kokuho', '国民健康保険'], ['unknown', '分からない']])] },
    { id: 'healthYear', title: a => '退職日まで、' + insurerName(a) + 'に続けて1年以上加入していますか？', when: healthQuestions, note: a => '前の質問で選んだ「' + insurerName(a) + '」（健康保険・共済）の加入期間です。雇用保険の加入期間ではありません。', help: '保険証・資格確認書の「資格取得年月日」、または人事担当・加入先で確認できます。退職日の前日まで途切れずに1年以上あるかを見ます。健康保険では、任意継続・共済組合・国民健康保険の期間は数えません。', fields: [choose('insured1yr', a => insurerName(a) + 'に、退職日まで続けて1年以上加入', yn)] },
    { id: 'status', title: '退職時点の状態を教えてください', when: healthQuestions, help: '傷病手当金を受けられる状態かどうかは、待期完成・働けない状態などを加入先が確認します。自衛官等には退職時に受給していなくても支給できる特例があります。', fields: [choose('statusAtRetire', '退職時点の状態・見込み', [['receiving', '傷病手当金を受けている'], ['unableNotReceiving', '働けないが、まだ受けていない'], ['working', '働いている・働ける状態'], ['unknown', '分からない']]), choose('workOnLastDay', '退職日に出勤しますか（あいさつ等を含む）？', yn)] },
    { id: 'standard', title: a => insurerName(a) + 'の標準報酬月額の平均を教えてください', when: healthQuestions, help: '標準報酬月額は、保険料や傷病手当金を計算するために、毎月の給料（基本給・手当・残業代・通勤手当。賞与は除く）を区切りのよい金額に当てはめたものです。例：月給29万〜31万円なら30万円。原則4〜6月の給料の平均で決まり、9月から1年間使われます。加入先から届く決定通知や人事・給与担当で確認できます。分からなければ「分からない」にして額面月給を入れてください。等級表に当てはめて試算します。12か月未満の方は加入期間の平均を確認してください。', fields: [number('stdMonthly', '支給開始前の標準報酬月額の平均', '円', 100000000), number('monthlyPayForStd', '標準報酬月額が分からない場合：退職前の額面月給（通勤手当・残業代込み、1か月分）', '円', 100000000, a => typeof a.monthlyPay !== 'number'), choose('months12', '支給開始前の加入期間は12か月以上ですか？', yn)] }
  ];
  function healthQuestions(a) { return treat(a) && !['work', 'commute'].includes(a.injuryCause) && a.healthInsurer !== 'kokuho'; }
  const labels = {};
  steps.forEach(s => s.fields.forEach(f => { labels[f.key] = f; }));
  let answers = {}, stepId = 'employer';
  const shown = () => steps.filter(s => !s.when || s.when(answers));
  const visibleFields = s => s.fields.filter(f => !f.when || f.when(answers));
  function el(tag, text, cls) { const e = document.createElement(tag); if (text != null) e.textContent = text; if (cls) e.className = cls; return e; }
  function button(text, fn, cls) { const b = el('button', text, cls); b.type = 'button'; b.addEventListener('click', fn); return b; }
  function labelOf(f) { return typeof f.label === 'function' ? f.label(answers) : f.label; }
  function focusTitle() { const h = root.querySelector('h2'); if (h) { h.tabIndex = -1; h.focus(); } }
  function prune() {
    const active = new Set(); shown().forEach(s => visibleFields(s).forEach(f => active.add(f.key)));
    Object.keys(answers).forEach(key => { if (!active.has(key)) delete answers[key]; });
  }
  function collect(form, step) {
    const data = new FormData(form);
    for (const f of visibleFields(step)) {
      if (f.type === 'checkbox') { answers[f.key] = data.has(f.key); continue; }
      if (f.type === 'choice') {
        const raw = data.get(f.key); answers[f.key] = raw == null ? null : f.options.find(o => String(o[0]) === raw)[0];
      } else if (data.has(f.key + '_unknown')) answers[f.key] = f.type === 'date' ? null : 'unknown';
      else if (f.type === 'number') {
        const raw = String(data.get(f.key) || '').replace(/[,，\s]/g, '').replace(/[０-９]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0xfee0));
        const n = Number(raw);
        if (raw && (!/^\d+(\.\d+)?$/.test(raw) || !Number.isFinite(n) || n < 0 || n > f.max || (f.key !== 'insuredYears' && !Number.isInteger(n)))) {
          const error = form.querySelector('#form-error'); error.textContent = labelOf(f) + 'を0〜' + f.max.toLocaleString('ja-JP') + 'の' + (f.key === 'insuredYears' ? '数値' : '整数') + 'で入力してください。'; form.elements.namedItem(f.key).focus(); return false;
        }
        if (raw && ['monthlyPay', 'stdMonthly', 'monthlyPayForStd'].includes(f.key) && n > 2000000 && form.dataset.largeOk !== f.key + ':' + n) {
          // 年収を入れてしまった可能性。もう一度「次へ」を押せばそのまま進める
          const error = form.querySelector('#form-error');
          error.textContent = labelOf(f) + 'に ' + n.toLocaleString('ja-JP') + '円 が入っています。年収ではありませんか？ 1か月分の金額を入れてください（年収の場合は、おおよそ12〜16で割った額です）。この金額で正しい場合は、もう一度「次へ」を押してください。';
          form.dataset.largeOk = f.key + ':' + n; form.elements.namedItem(f.key).focus(); return false;
        }
        answers[f.key] = raw ? n : null;
      } else { const raw = String(data.get(f.key) || '').trim(); answers[f.key] = raw || null; }
    }
    prune(); return true;
  }
  function field(f) {
    const box = el('fieldset', null, 'field'), legend = el('legend', labelOf(f)); box.append(legend);
    const value = answers[f.key];
    if (f.type === 'choice') {
      for (const [v, text] of f.options) {
        const label = el('label', null, 'choice'), input = document.createElement('input');
        input.type = 'radio'; input.name = f.key; input.value = v; input.checked = value === v;
        label.append(input, el('span', text)); box.append(label);
      }
    } else if (f.type === 'checkbox') {
      const label = el('label', null, 'choice'), input = document.createElement('input'); input.type = 'checkbox'; input.name = f.key; input.checked = !!value; label.append(input, el('span', '興味がある')); box.append(label);
    } else {
      const input = document.createElement('input'); input.name = f.key; input.id = 'input-' + f.key; input.autocomplete = 'off'; input.setAttribute('aria-label', labelOf(f));
      input.type = f.type === 'date' ? 'date' : 'text';
      if (f.type === 'number') { input.inputMode = 'numeric'; input.maxLength = 20; }
      if (f.type === 'text') input.maxLength = 80;
      if (f.type === 'date') { input.min = '1900-01-01'; input.max = '2199-12-31'; }
      input.value = value == null || value === 'unknown' ? '' : value;
      const row = el('div', null, 'input-row'); row.append(input); if (f.unit) row.append(el('span', f.unit)); box.append(row);
      if (f.type !== 'text') {
        const label = el('label', null, 'unknown-choice'), check = document.createElement('input'); check.type = 'checkbox'; check.name = f.key + '_unknown'; check.checked = value === 'unknown';
        input.disabled = check.checked;
        check.addEventListener('change', () => { input.disabled = check.checked; if (check.checked) input.value = ''; });
        label.append(check, el('span', f.type === 'date' ? '分からない・未定' : '分からない')); box.append(label);
      } else box.append(el('p', '分からない場合は、空欄で進めます。', 'hint'));
    }
    return box;
  }
  function renderStep(moveFocus) {
    const list = shown(), index = Math.max(0, list.findIndex(s => s.id === stepId)), step = list[index]; stepId = step.id;
    root.replaceChildren();
    const progress = el('div', null, 'progress-area'); progress.append(el('p', '質問 ' + (index + 1) + ' / ' + list.length + '（回答に応じて質問数が変わります）', 'hint'));
    const bar = document.createElement('progress'); bar.max = list.length; bar.value = index + 1; bar.setAttribute('aria-label', '質問の進み具合'); progress.append(bar); root.append(progress);
    const form = document.createElement('form'); form.className = 'panel';
    const back = button('← 戻る', () => { if (collect(form, step)) { const current = shown(), i = current.findIndex(s => s.id === stepId); if (i > 0) stepId = current[i - 1].id; renderStep(true); } }, 'back'); back.disabled = index === 0; form.append(back);
    form.append(el('h2', typeof step.title === 'function' ? step.title(answers) : step.title));
    if (step.note) form.append(el('p', typeof step.note === 'function' ? step.note(answers) : step.note, 'notice'));
    form.append(el('p', '分からない項目は、未回答のままでも進めます。', 'hint'));
    visibleFields(step).forEach(f => form.append(field(f)));
    const details = el('details'); details.append(el('summary', '確認方法'), el('p', step.help)); form.append(details);
    const error = el('p', '', 'error'); error.id = 'form-error'; error.setAttribute('role', 'alert'); form.append(error);
    const next = el('button', index === list.length - 1 ? '結果を見る →' : '次へ →', 'primary'); next.type = 'submit'; form.append(next);
    form.addEventListener('submit', event => { event.preventDefault(); if (!collect(form, step)) return; const current = shown(), i = current.findIndex(s => s.id === stepId); if (i < current.length - 1) { stepId = current[i + 1].id; renderStep(true); } else renderResults(); });
    root.append(form); if (moveFocus) focusTitle();
  }
  const money = n => n.toLocaleString('ja-JP') + '円';
  function listBlock(parent, title, items) { if (!items.length) return; parent.append(el('h3', title)); const ul = el('ul'); items.forEach(text => ul.append(el('li', text))); parent.append(ul); }
  function paragraph(parent, title, text) { parent.append(el('h3', title), el('p', text)); }
  function amountView(c) {
    const box = el('div', null, 'amount');
    if (!c.amount) { box.append(el('p', '金額はまだ算出できません。下の不足情報や窓口での確認事項をご覧ください。')); return box; }
    const a = c.amount, dl = el('dl');
    const row = (name, value) => { dl.append(el('dt', name), el('dd', value)); };
    if (c.id === 'kihon') {
      row('1日分', money(a.daily)); row('28日すべて認定された場合の例', money(a.per28)); row('全日数（' + a.days + '日）受給した場合の総額', money(a.total)); row('計算に使った賃金日額', money(a.wageDaily)); row('年齢区分', a.groupLabel);
    } else if (c.id === 'kourei') { row('1日分に相当する額', money(a.daily)); row('一時金（' + a.days + '日分）', money(a.total)); }
    else if (c.id === 'shitsugyoshaTaishoku') {
      row('支給上限の目安（基本手当日額相当額 × 差し引き後の日数）', money(a.total)); row('基本手当日額相当額', money(a.daily)); row('失業等給付相当額（' + a.days + '日）', money(a.equivalentTotal)); row('退職手当額から算出した待期日数', a.waitingDays + '日'); row('差し引き後の支給日数', a.payDays + '日');
    } else if (c.id === 'shoubyou') { row('計算に使った標準報酬月額' + (a.estimated ? '（月給から当てはめた試算）' : ''), money(a.stdMonthly)); row('1日分（' + a.insurerLabel + '）', money(a.daily)); row('4週間の例（' + a.daysPer4Weeks + '日分）', money(a.per4Weeks)); }
    else if (c.id === 'kunren') row('要件を満たした場合の月額', money(a.monthly));
    box.append(dl, el('p', c.status === 'no' ? '入力条件では対象外です。表示額は計算上の参考値で、支給見込みではありません。' : 'すべての要件・認定を満たした場合の目安です。支給を保証するものではありません。', 'hint')); return box;
  }
  async function copyText(text, feedback, source) {
    try { if (!navigator.clipboard || !window.isSecureContext) throw new Error('fallback'); await navigator.clipboard.writeText(text); feedback.textContent = 'コピーしました。'; }
    catch (_) {
      const area = document.createElement('textarea'); area.value = text; area.setAttribute('aria-label', 'コピーする質問文'); area.className = 'copy-fallback'; root.append(area); area.select();
      let copied = false; try { copied = document.execCommand('copy'); } catch (_) { /* manual selection remains available */ }
      area.remove();
      if (copied) feedback.textContent = 'コピーしました。';
      else { const range = document.createRange(); range.selectNodeContents(source); const selection = window.getSelection(); selection.removeAllRanges(); selection.addRange(range); feedback.textContent = '質問文を選択しました。長押し、またはコピーの操作でコピーしてください。'; }
    }
  }
  function renderResults() {
    prune();
    const complete = {};
    Object.keys(labels).forEach(key => { complete[key] = Object.prototype.hasOwnProperty.call(answers, key) ? answers[key] : null; });
    complete.wantsTraining = !!answers.wantsTraining;
    const cards = engine.evaluate(rules, complete); root.replaceChildren();
    root.append(el('p', '確認が終わりました', 'eyebrow'), el('h2', '使える可能性のある制度'));
    const badgeText = { likely: '✓ 対象の可能性あり', check: '？ 追加確認が必要', no: '− 入力条件では対象外' };
    if (cards.length) {
      const overview = el('nav', null, 'panel overview'); overview.setAttribute('aria-label', '判定の一覧');
      const ol = el('ul', null, 'overview-list');
      overview.append(el('h3', 'まず確認すること'), el('p', '「追加確認が必要」の制度は、下の「聞く先」に「確認すること」を聞けば判定できます。', 'hint'));
      cards.forEach(c => {
        const li = el('li', null, 'overview-item');
        li.append(el('span', badgeText[c.status], 'badge ' + c.status), el('strong', c.title));
        const dl = el('dl', null, 'overview-detail');
        const add = (k, v) => { if (v) dl.append(el('dt', k), el('dd', v)); };
        if (c.status === 'no') add('理由', c.reasons.find(r => /満たし|対象外|超えて|以上です/.test(r)) || c.reasons[0]);
        else {
          add(c.status === 'check' ? '聞く先' : '手続き先', c.askWhere);
          if (c.status === 'check' && c.checkPoints.length) { const ul = el('ul'); c.checkPoints.forEach(p => ul.append(el('li', p))); dl.append(el('dt', '確認すること')); const dd = el('dd'); dd.append(ul); dl.append(dd); }
          const amt = c.amount && (c.amount.total || c.amount.per4Weeks || c.amount.monthly);
          if (amt) add('金額の目安', c.id === 'shoubyou' ? '4週間で' + money(c.amount.per4Weeks) : c.id === 'kunren' ? '月' + money(c.amount.monthly) : '総額' + money(c.amount.total));
        }
        li.append(dl);
        const row = el('div', null, 'overview-actions');
        const feedback = el('p', '', 'hint'); feedback.setAttribute('role', 'status');
        if (c.status !== 'no') row.append(button('聞く一文をコピー', () => copyText(c.askLine, feedback, li), 'secondary copy-button'));
        const more = el('a', '詳しく見る ↓', 'more-link'); more.href = '#result-' + c.id; row.append(more);
        li.append(row, feedback); ol.append(li);
      });
      overview.append(ol); root.append(overview);
    }
    const summary = el('details', null, 'panel input-summary'); summary.append(el('summary', '入力内容のまとめ（タップで開く）'));
    const dl = el('dl', null, 'summary-list');
    shown().forEach(s => visibleFields(s).forEach(f => {
      const value = answers[f.key]; let text;
      if (value == null) text = '未回答';
      else if (f.type === 'choice') { const option = f.options.find(o => o[0] === value); text = option ? option[1] : '分からない'; }
      else if (f.type === 'checkbox') text = value ? '興味がある' : '希望なし';
      else if (value === 'unknown') text = '分からない';
      else text = typeof value === 'number' ? value.toLocaleString('ja-JP') + (f.unit || '') : value;
      dl.append(el('dt', labelOf(f)), el('dd', text));
    })); summary.append(dl);
    root.append(el('p', 'これは試算であり、支給を保証するものではありません。最終判断は各制度の窓口で行います。', 'notice'));
    const v = engine.selectKihonVersion(rules, answers.retireDate || rules.dataCheckedAt);
    summary.append(el('p', '制度データの確認日：' + rules.dataCheckedAt + ' ／ 基本手当のデータ版の適用日：' + v.effectiveFrom, 'hint'));
    if (!answers.retireDate) summary.append(el('p', '退職日が未定のため、制度データの確認日時点で試算しています。', 'hint'));
    root.append(summary);
    if (!cards.length) root.append(el('p', '今回の入力では、案内できる給付カードはありません。雇用保険の加入や今後の予定を確認し、ハローワーク・加入先の保険者にご相談ください。', 'panel'));
    if (answers.healthInsurer === 'kokuho' && treat(answers)) root.append(el('p', '国民健康保険については、このアプリでは傷病手当金を試算しません。加入先の自治体に独自の給付の有無を確認してください。', 'notice'));
    for (const c of cards) {
      const section = el('section', null, 'panel result-card'); section.id = 'result-' + c.id;
      const badges = { likely: '✓ 対象の可能性あり', check: '？ 追加確認が必要', no: '− 入力条件では対象外' };
      section.append(el('span', badges[c.status], 'badge ' + c.status), el('h2', c.title));
      if (c.id !== 'route') section.append(el('h3', '金額の目安'), amountView(c));
      listBlock(section, '判定の理由', c.reasons);
      if (c.id !== 'route') { paragraph(section, '計算方法・確認する条件', c.method); paragraph(section, '支給期間', c.period); paragraph(section, '初回振込の見通し', (c.firstPayment.date ? c.firstPayment.date + '。' : '') + c.firstPayment.text); }
      paragraph(section, '窓口', c.window);
      section.append(el('h3', '窓口で聞く一文（聞く先：' + c.askWhere + '）')); const quote = el('blockquote', c.askLine); section.append(quote);
      const feedback = el('p', '', 'hint'); feedback.setAttribute('role', 'status'); section.append(button('質問文をコピー', () => copyText(c.askLine, feedback, quote), 'secondary copy-button'), feedback);
      listBlock(section, '不足している情報', c.missing);
      const details = el('details', null, 'sources'); details.append(el('summary', '出典・適用日')); const ul = el('ul');
      c.sources.forEach(s => { const li = el('li'), link = el('a', s.title); link.href = s.url; link.target = '_blank'; link.rel = 'noopener noreferrer'; li.append(link, el('p', '適用日・確認時点：' + s.applies, 'hint')); ul.append(li); }); details.append(ul, el('p', 'リンクを開くと、外部の公式サイトに移動します。回答内容は送信しません。', 'hint')); section.append(details); root.append(section);
    }
    if (cards.length) {
      const checklist = el('section', null, 'panel checklist'); checklist.append(el('h2', '退職前に誰に何を確認するか'), el('p', '退職後の方も、同じ窓口で確認できます。'));
      cards.forEach(c => { const label = el('label', null, 'check-item'), input = document.createElement('input'); input.type = 'checkbox'; const text = el('span'); text.append(el('strong', c.askWhere), el('span', c.askLine)); label.append(input, text); checklist.append(label); }); root.append(checklist);
    }
    const actions = el('div', null, 'actions'); actions.append(button('回答を修正', () => { stepId = 'employer'; renderStep(true); }, 'primary'), button('印刷する', () => window.print(), 'secondary'), button('最初から', () => { answers = {}; stepId = 'employer'; renderStep(true); }, 'secondary')); root.append(actions); focusTitle();
  }
  let printDetails = [];
  window.addEventListener('beforeprint', () => {
    printDetails = Array.from(root.querySelectorAll('details')).filter(d => !d.open);
    printDetails.forEach(d => { d.open = true; });
  });
  window.addEventListener('afterprint', () => {
    printDetails.forEach(d => { d.open = false; }); printDetails = [];
  });
  renderStep(false);
})();
