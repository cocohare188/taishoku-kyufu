(function () {
  'use strict';
  const root = document.getElementById('app');
  const rules = window.RULES, engine = window.Engine;
  const yn = [['yes', 'はい'], ['no', 'いいえ'], ['unknown', '分かりません']];
  const civil = a => ['national', 'local', 'sdf'].includes(a.employer);
  const soldier = a => a.employer === 'sdf' && a.sdfType === 'jieikan';
  const job = a => a.plan !== 'treat' || a.wantsTraining;
  const treat = a => a.plan !== 'job';
  const retirementRoute = a => soldier(a) || (civil(a) && a.koyouHoken === 'no');
  // 雇用保険の基本手当を受けられる見込みがはっきりしている人には、職業訓練受講給付金の質問を出さない
  const kihonLikely = a => !retirementRoute(a) && a.koyouHoken === 'yes' && !(typeof a.age === 'number' && a.age >= 65) &&
    (a.recent12in24 === 'yes' || (['kaisha', 'keiyaku', 'seitouJiko'].includes(a.reason) && a.recent6in12 === 'yes'));
  const needKunren = a => a.wantsTraining && !kihonLikely(a);
  const helpInsurance = '給与明細の「雇用保険」の欄を見ると分かります。雇用保険被保険者証（加入したときの書類）でも確認できます。見つからなければ、人事・給与担当に聞いてみましょう。';
  const insurerNames = { kyoukai: '協会けんぽ', kumiai: '健康保険組合', bouei: '防衛省共済組合', kkr: '国家公務員の共済組合', chikyosai: '地方公務員の共済組合' };
  const insurerName = a => insurerNames[a.healthInsurer] || '今の健康保険・共済組合';
  const helpHealth = '資格確認書・資格情報のお知らせ・保険証の「保険者名」を見てください。例：「全国健康保険協会」なら協会けんぽです。雇用保険とは別の制度です。番号は入れなくて大丈夫です。';
  const choose = (key, label, options, when) => ({ key, label, type: 'choice', options, when });
  const number = (key, label, unit, max, when) => ({ key, label, type: 'number', unit, max, when });
  const dateField = (key, label) => ({ key, label, type: 'date' });
  const steps = [
    { id: 'employer', title: 'お勤め先はどちらですか？', help: '今のお仕事に近いものを選んでください。例：市役所にお勤めなら「地方公務員」です。辞令（仕事や立場を知らせる書類）や人事担当でも確認できます。', fields: [choose('employer', 'お勤め先と、お仕事の立場を選んでください', [['company', '会社に勤めています'], ['national', '国家公務員です'], ['local', '地方公務員です'], ['sdf', '自衛官・防衛省の職員です'], ['other', 'その他・分かりません']])] },
    { id: 'sdf', title: '自衛官と事務官など、どちらのお仕事ですか？', when: a => a.employer === 'sdf', help: '辞令や人事担当に聞くと分かります。自衛官と事務官などでは、使える制度が違います。', fields: [choose('sdfType', 'お仕事の立場を選んでください', [['jieikan', '自衛官です'], ['jimukan', '防衛省の事務官などです'], ['unknown', '分かりません']])] },
    { id: 'retire', title: '退職するのは、いつごろですか？', help: '予定の日で大丈夫です。まだ決まっていなければ空欄で大丈夫です。年齢は、辞める日の年齢を入れます。例：その日に55歳なら「55」です。', fields: [choose('timing', '今の状況に近いものを選んでください', [['before', 'これから辞める予定です'], ['after', 'すでに辞めています'], ['unknown', '分かりません']]), dateField('retireDate', '辞める日を入れてください（予定・空欄でOKです）'), number('age', '辞めるとき、何歳ですか？', '歳', 120)] },
    { id: 'plan', title: '辞めたあとは、どう過ごす予定ですか？', help: '今の気持ちに近いものを選んでください。まだ決まっていなければ、仕事探しと療養（病気やけがを治すこと）の両方を確認できます。', fields: [choose('plan', 'これからの予定を選んでください', [['job', 'すぐに仕事を探せます'], ['treat', '病気やけがを治す予定です'], ['unknown', 'まだ分かりません']]), { key: 'wantsTraining', type: 'checkbox', label: '職業訓練（仕事に役立つことを学ぶ講座）に興味はありますか？' }] },
    { id: 'appointment', title: 'どのような働き方で採用されていますか？', when: a => civil(a) && !soldier(a), help: '辞令や任用通知書（採用条件が書かれた書類）を見ると分かります。例：勤務時間や契約期間によって、雇用保険と退職手当のどちらを使うかが変わります。', fields: [choose('appointment', '採用されたときの働き方を選んでください', [['regular', '常勤です'], ['reappointed', '再任用（定年後にもう一度採用）です'], ['kikanGyomu', '期間業務職員など、国の非常勤です'], ['kaikeiFull', '会計年度任用職員（フルタイム）です'], ['kaikeiPart', '会計年度任用職員（パートタイム）です'], ['otherNonRegular', 'その他の非常勤です'], ['unknown', '分かりません']])] },
    { id: 'local', title: 'お勤め先の市区町村・都道府県の名前は分かりますか？', when: a => a.employer === 'local', help: '入れた名前は、窓口で聞く質問文に使います。例：「〇〇市」です。分からなければ、空欄で大丈夫です。住所は入れないでください。', fields: [{ key: 'localGovName', type: 'text', label: 'お勤め先の自治体名を入れてください（空欄でOKです）' }] },
    { id: 'insurance', title: 'お給料から雇用保険料が引かれていますか？', when: a => !soldier(a), help: helpInsurance, fields: [choose('koyouHoken', '雇用保険料は引かれていますか？', yn)] },
    { id: 'soldierNotice', title: '退職手当の制度を、一緒に確認しましょう', when: soldier, help: '自衛官は雇用保険の対象ではありません。所属部隊などの人事担当に聞いてみましょう。「退職票（辞めたことを知らせる書類）」と「失業者の退職手当（仕事を探す間の給付）」を確認できます。', note: '自衛官の方は、失業者の退職手当（仕事を探す間の給付）を確認しましょう。', fields: [] },
    { id: 'reason', title: '辞める理由に近いものを選んでください', when: job, help: '離職票（辞めたあとに勤務先から届く書類）に書かれる理由です。例：病気・介護・通勤が難しい場合は、自分の都合でも扱いが変わることがあります。最後はハローワークが確認します。', fields: [choose('reason', '辞める理由を選んでください', [['jiko', '自分の都合で辞めます'], ['seitouJiko', '病気や介護など、やむを得ない理由で辞めます'], ['keiyaku', '契約が更新されませんでした'], ['kaisha', '会社の都合です（解雇・倒産・辞めてほしいと言われたなど）'], ['teinen', '定年で辞めます'], ['unknown', '分かりません']])] },
    { id: 'eligibility', title: '雇用保険には、どれくらい入っていましたか？', when: a => job(a) && !retirementRoute(a) && a.koyouHoken !== 'no', help: '離職票や雇用保険被保険者証を見ると分かります。1か月と数えるには、お給料が出た日数などの条件があります。例：転職前の期間も足せるかは、ハローワークで確認できます。', fields: [choose('recent12in24', '辞める前の2年間で、合わせて12か月以上入っていましたか？', yn, a => typeof a.age !== 'number' || a.age < 65), choose('recent6in12', '辞める前の1年間で、合わせて6か月以上入っていましたか？', yn, a => a.age >= 65 || a.reason == null || ['kaisha', 'keiyaku', 'seitouJiko', 'unknown'].includes(a.reason))] },
    { id: 'years', title: '保険に入っていた年数や、勤めた年数は分かりますか？', when: job, help: '雇用保険に入っていた期間は、被保険者証・離職票やハローワークで確認できます。退職手当の制度を使う方は、計算に使う年数を人事に聞いてください。例：15年半なら「15.5」です。', fields: [number('insuredYears', a => retirementRoute(a) ? '退職手当の計算に使う、勤めた年数を入れてください' : '雇用保険に入っていた年数を入れてください（分からなければ人事に聞けます）', '年', 100)] },
    { id: 'pay', title: '辞める前の半年の、1か月のお給料（額面）はいくらくらいですか？', when: job, help: '額面は、税金や保険料が引かれる前の金額です。辞める前の半年分を足して、6で割ります。残業代や手当も入れます。ボーナスは入れません。例：月30万円なら「300000」です。', fields: [number('monthlyPay', '半年の平均で、1か月のお給料を入れてください', '円', 100000000)] },
    { id: 'jiko', title: '自分の都合で辞めたあとの、待つ期間を確認しましょう', when: a => job(a) && a.reason === 'jiko', help: '過去の受給資格者証（失業手当の手続きでもらう書類）で回数を確認できます。対象の講座を受けると、給付制限（支給まで待つ期間）がなくなる場合があります。例：公共職業訓練などです。どの講座が対象かは、ハローワークに聞いてください。', fields: [choose('priorJikoCount', '過去5年に、自分の都合で辞めて失業手当の受給資格が認められたのは何回ですか？（病気・介護などの正当な理由がある場合は除きます）', [[0, '0回です'], [1, '1回です'], [2, '2回以上です'], ['unknown', '分かりません']]), choose('trainingRelease', '給付制限（支給まで待つ期間）をなくせる講座を受けましたか？ または、今受けていますか？', yn)] },
    { id: 'allowance', title: '退職金（一般の退職手当）は、いくらくらいですか？', when: a => job(a) && retirementRoute(a), help: '人事・給与担当に、退職金の見込額を聞いてみましょう。例：50万円なら「500000」です。分からなければ空欄で大丈夫です。金額を出す代わりに、窓口で聞くことをご案内します。', fields: [number('taishokuTeateAmount', '退職金の金額を入れてください（見込額で大丈夫です）', '円', 1000000000)] },
    { id: 'hw', title: 'ハローワークに手続きに行く日は、決まっていますか？', when: a => job(a) && !retirementRoute(a), help: '辞めたあとに、離職票などを持って仕事探しの登録をする日です。手数料はかかりません。まだ決まっていなければ、空欄で大丈夫です。日付を入れると、最初の振込時期の目安が分かります。', fields: [dateField('hwDate', 'ハローワークに行く予定日を入れてください（空欄でOKです）')] },
    { id: 'income', title: '職業訓練に通う間の、収入や貯金はどれくらいですか？', when: needKunren, help: '職業訓練受講給付金は、失業給付を受けられない方が訓練に通う間の給付です。条件を満たすと、月10万円と交通費を受け取れます。訓練中の見込みを入れてください。辞める前のお給料ではありません。目安の条件は、ご本人の月収8万円以下、ご本人を含む世帯の月収30万円以下、貯金や株式など300万円以下です。例：あなたの月収5万円、ご家族の月収15万円なら、世帯の欄は「200000」です。どこまでを収入や世帯に含めるかは、ハローワークで確認できます。', fields: [number('selfIncome', '訓練に通う間、あなたの月収はいくらですか？（アルバイトなど）', '円', 100000000), number('householdIncome', '訓練に通う間、あなたとご家族を合わせた月収はいくらですか？', '円', 100000000), number('assets', 'あなたとご家族の貯金や株式などは、合わせていくらですか？', '円', 10000000000)] },
    { id: 'training', title: '職業訓練の給付金について、もう少し教えてください', when: needKunren, help: '原則として、訓練がある日はすべて出席する必要があります。やむを得ず休む場合は、理由が分かる書類や8割以上の出席などが必要です。前に給付金を受けたか分からなければ、ハローワークに聞けます。', fields: [choose('ownsOtherRealEstate', '今のお住まいのほかに、土地や建物を持っていますか？', yn), choose('canAttend', '訓練がある日は、すべて出席できそうですか？', yn), choose('prevKunren6y', '過去6年以内に職業訓練受講給付金を受けましたか？', yn)] },
    { id: 'injury', title: '病気やけがは、仕事や通勤が原因ですか？', when: treat, help: '例：通勤途中のけがなら「通勤中です」を選んでください。原因が分からなければ、そのまま進めて大丈夫です。病名やけがの詳しい内容は入れないでください。', fields: [choose('injuryCause', '仕事や通勤との関係を選んでください', [['work', '仕事中・仕事が原因です'], ['commute', '通勤中です'], ['private', '仕事や通勤とは関係ありません'], ['unknown', '分かりません']])] },
    { id: 'health', title: '今は、どちらの健康保険・共済に入っていますか？', when: a => treat(a) && !['work', 'commute'].includes(a.injuryCause), help: helpHealth, fields: [choose('healthInsurer', '辞める前の健康保険・共済を選んでください', [['kyoukai', '協会けんぽ'], ['kumiai', '健康保険組合'], ['bouei', '防衛省共済組合'], ['kkr', '国家公務員の共済組合'], ['chikyosai', '地方公務員の共済組合'], ['kokuho', '国民健康保険'], ['unknown', '分かりません']])] },
    { id: 'healthYear', title: a => '辞める日まで、' + insurerName(a) + 'に続けて1年以上入っていますか？', when: healthQuestions, note: a => '前の質問で選んだ「' + insurerName(a) + '」（健康保険・共済）の加入期間です。雇用保険の加入期間ではありません。', help: '保険証・資格確認書の「資格取得年月日（保険に入り始めた日）」を見るか、人事や加入先に聞いてください。辞める前日まで途切れずに1年以上あるかを確認します。健康保険では、任意継続（辞めたあとも前の保険を続ける制度）・共済・国民健康保険の期間は数えません。', fields: [choose('insured1yr', a => insurerName(a) + 'に、辞める日まで続けて1年以上入っていますか？', yn)] },
    { id: 'status', title: '辞めるときの体の状態に近いものを選んでください', when: healthQuestions, help: '傷病手当金は、病気やけがで働けない間の給付です。加入先が、待期（支給前に休む期間）を終えているか、働けない状態かを確認します。自衛官などには、辞めるときに受け取っていなくても支給できる特例があります。', fields: [choose('statusAtRetire', '辞めるときの状態を選んでください（今の見通しで大丈夫です）', [['receiving', '傷病手当金を受けています'], ['unableNotReceiving', '働けませんが、まだ受けていません'], ['working', '働いています・働ける状態です'], ['unknown', '分かりません']]), choose('workOnLastDay', '辞める当日は出勤しますか？（あいさつだけの場合も含みます）', yn)] },
    { id: 'standard', title: a => insurerName(a) + 'の標準報酬月額（保険料の計算に使う月給の区分）は分かりますか？', when: healthQuestions, help: '標準報酬月額は、保険料や傷病手当金を計算するために、毎月の給料（基本給・手当・残業代・通勤手当。賞与は除く）を区切りのよい金額に当てはめたものです。例：月給29万〜31万円なら30万円。原則4〜6月の給料の平均で決まり、9月から1年間使われます。加入先から届く決定通知や人事・給与担当で確認できます。分からなければ「分からない」にして額面月給を入れてください。等級表に当てはめて試算します。12か月未満の方は加入期間の平均を確認してください。', fields: [number('stdMonthly', '受給が始まる前の、標準報酬月額の平均を入れてください', '円', 100000000), number('monthlyPayForStd', '区分が分からなければ、辞める前の月給を入れてください（税金などを引く前・通勤手当や残業代込み）', '円', 100000000, a => typeof a.monthlyPay !== 'number'), choose('months12', '受給が始まる前に、健康保険・共済に12か月以上入っていますか？', yn)] }
  ];
  function healthQuestions(a) { return treat(a) && !['work', 'commute'].includes(a.injuryCause) && a.healthInsurer !== 'kokuho'; }
  const questionIcons = { employer:'🏢', sdf:'🏢', retire:'📅', plan:'🌱', appointment:'📄', local:'🏠', insurance:'📄', soldierNotice:'📄', reason:'🤝', eligibility:'📅', years:'📅', pay:'💴', jiko:'📄', allowance:'💰', hw:'🏢', income:'💴', training:'📚', injury:'🩺', health:'🏥', healthYear:'📅', status:'🩺', standard:'💴' };
  const example = f => f.key === 'age' ? '55' : f.key === 'insuredYears' ? '15.5' : f.key === 'assets' ? '1000000' : '300000';
  const labels = {};
  steps.forEach(s => s.fields.forEach(f => { labels[f.key] = f; }));
  let answers = {}, stepId = 'employer';
  // ゲームから来た人には、登録した内容を先に入れておく。まだ答えていない欄だけに使う。
  let gameAnswers = fromGame((window.Handoff && window.Handoff.data) || null);
  function fromGame(g) {
    if (!g) return {};
    const today = new Date(), pad = n => String(n).padStart(2, '0');
    const todayIso = today.getFullYear() + '-' + pad(today.getMonth() + 1) + '-' + pad(today.getDate());
    const a = { timing: g.retireDate >= todayIso ? 'before' : 'after', retireDate: g.retireDate };
    if (g.age != null) a.age = g.age;
    if (g.years != null) a.insuredYears = g.years;
    if (g.pay != null) { a.monthlyPay = g.pay; a.monthlyPayForStd = g.pay; }
    if (g.civil && g.bonus > 0) a.taishokuTeateAmount = g.bonus;
    if (g.helloWorkDate) a.hwDate = g.helloWorkDate;
    return a;
  }
  const valueOf = key => Object.prototype.hasOwnProperty.call(answers, key) ? answers[key] : gameAnswers[key];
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
          const error = form.querySelector('#form-error'); error.textContent = '数字をもう一度確認してみてください（例：' + example(f) + '）。0〜' + f.max.toLocaleString('ja-JP') + 'の範囲で、' + (f.key === 'insuredYears' ? '小数も使えます。' : '小数を使わずに入れてください。'); form.elements.namedItem(f.key).focus(); return false;
        }
        if (raw && ['monthlyPay', 'stdMonthly', 'monthlyPayForStd'].includes(f.key) && n > 2000000 && form.dataset.largeOk !== f.key + ':' + n) {
          // 年収を入れてしまった可能性。もう一度「次へ」を押せばそのまま進める
          const error = form.querySelector('#form-error');
          error.textContent = '入力欄に ' + n.toLocaleString('ja-JP') + '円 が入っています。年収ではありませんか？ 1か月分の金額を入れてください（年収の場合は、おおよそ12〜16で割った額です）。この金額で正しい場合は、もう一度「次へ」を押してください。';
          form.dataset.largeOk = f.key + ':' + n; form.elements.namedItem(f.key).focus(); return false;
        }
        answers[f.key] = raw ? n : null;
      } else { const raw = String(data.get(f.key) || '').trim(); answers[f.key] = raw || null; }
    }
    prune(); return true;
  }
  function field(f) {
    const box = el('fieldset', null, 'field'), legend = el('legend', labelOf(f)); box.append(legend);
    const value = valueOf(f.key);
    if (f.type === 'choice') {
      for (const [v, text] of f.options) {
        const label = el('label', null, 'choice'), input = document.createElement('input');
        input.type = 'radio'; input.name = f.key; input.value = v; input.checked = value === v;
        label.append(input, el('span', text)); box.append(label);
      }
    } else if (f.type === 'checkbox') {
      const label = el('label', null, 'choice'), input = document.createElement('input'); input.type = 'checkbox'; input.name = f.key; input.checked = !!value; label.append(input, el('span', 'はい、興味があります')); box.append(label);
    } else {
      const input = document.createElement('input'); input.name = f.key; input.id = 'input-' + f.key; input.autocomplete = 'off'; input.setAttribute('aria-label', labelOf(f));
      input.type = f.type === 'date' ? 'date' : 'text';
      if (f.type === 'number') { input.inputMode = f.key === 'insuredYears' ? 'decimal' : 'numeric'; input.maxLength = 20; input.placeholder = '例：' + example(f); }
      if (f.type === 'text') { input.maxLength = 80; input.placeholder = '例：〇〇市'; }
      if (f.type === 'date') { input.min = '1900-01-01'; input.max = '2199-12-31'; }
      input.value = value == null || value === 'unknown' ? '' : value;
      const row = el('div', null, 'input-row'); row.append(input); if (f.unit) row.append(el('span', f.unit)); box.append(row);
      if (f.type !== 'text') {
        const label = el('label', null, 'unknown-choice'), check = document.createElement('input'); check.type = 'checkbox'; check.name = f.key + '_unknown'; check.checked = value === 'unknown';
        input.disabled = check.checked;
        check.addEventListener('change', () => { input.disabled = check.checked; if (check.checked) input.value = ''; });
        label.append(check, el('span', f.type === 'date' ? '分からない・未定' : '分からない')); box.append(label);
      } else box.append(el('p', '分からなければ、空欄で大丈夫です。', 'hint'));
    }
    return box;
  }
  function renderStep(moveFocus) {
    const list = shown(), index = Math.max(0, list.findIndex(s => s.id === stepId)), step = list[index]; stepId = step.id;
    root.replaceChildren();
    const progress = el('div', null, 'progress-area'); progress.append(el('p', '質問 ' + (index + 1) + ' / ' + list.length + (index >= list.length - 3 ? '　あと少し！' : '') + '（回答に応じて質問数が変わります）', 'hint'));
    const bar = document.createElement('progress'); bar.max = list.length; bar.value = index + 1; bar.setAttribute('aria-label', '質問の進み具合'); progress.append(bar); root.append(progress);
    const form = document.createElement('form'); form.className = 'panel';
    const back = button('← 戻る', () => { if (collect(form, step)) { const current = shown(), i = current.findIndex(s => s.id === stepId); if (i > 0) stepId = current[i - 1].id; renderStep(true); } }, 'back'); back.disabled = index === 0; form.append(back);
    const title = el('h2'), icon = el('span', questionIcons[step.id], 'question-icon'); icon.setAttribute('aria-hidden', 'true');
    title.append(icon, document.createTextNode(typeof step.title === 'function' ? step.title(answers) : step.title)); form.append(title);
    if (step.note) form.append(el('p', typeof step.note === 'function' ? step.note(answers) : step.note, 'notice'));
    form.append(el('p', '分からない項目は、選ばずに進めても大丈夫です。入力欄も空欄でOKです。', 'hint'));
    if (Object.keys(gameAnswers).length) {
      if (step.id === 'employer') form.append(el('p', '🎮 ゲームで登録した内容を引き継ぎました。分かる欄には、先に数字や日付が入っています。', 'notice'));
      else if (visibleFields(step).some(f => f.key in gameAnswers)) form.append(el('p', '🎮 ゲームで登録した内容を入れてあります。ちがうときは直してください。', 'notice'));
    }
    visibleFields(step).forEach(f => form.append(field(f)));
    const details = el('details'); details.append(el('summary', 'これは何？ どこを見れば分かる？'), el('p', step.help)); form.append(details);
    const error = el('p', '', 'error'); error.id = 'form-error'; error.setAttribute('role', 'alert'); form.append(error);
    const next = el('button', index === list.length - 1 ? '結果を見る →' : '次へ →', 'primary'); next.type = 'submit'; form.append(next);
    form.addEventListener('submit', event => { event.preventDefault(); if (!collect(form, step)) return; const current = shown(), i = current.findIndex(s => s.id === stepId); if (i < current.length - 1) { stepId = current[i + 1].id; renderStep(true); } else renderResults(); });
    root.append(form); if (moveFocus) focusTitle();
  }
  const money = n => n.toLocaleString('ja-JP') + '円';
  function listBlock(parent, title, items) { if (!items.length) return; parent.append(el('h3', title)); const ul = el('ul'); items.forEach(text => ul.append(el('li', text))); parent.append(ul); }
  function paragraph(parent, title, text) { parent.append(el('h3', title), el('p', text)); }
  const benefitTone = id => ({ kihon:'blue', kourei:'blue', shitsugyoshaTaishoku:'purple', kunren:'coral', koukyouKunren:'coral', shoubyou:'teal', rousai:'gold' }[id] || 'gray');
  const benefitTitle = c => c.title.replace('基本手当', '基本手当（いわゆる失業手当）');
  function benefitHeading(c, tag = 'h2') {
    const heading = el(tag), icon = el('span', { kihon:'¥', kourei:'¥', shitsugyoshaTaishoku:'¥', kunren:'学', koukyouKunren:'学', shoubyou:'＋', rousai:'＋' }[c.id] || '…', 'item-icon');
    icon.setAttribute('aria-hidden', 'true'); heading.append(icon, document.createTextNode(benefitTitle(c))); return heading;
  }
  function amountView(c) {
    const box = el('div', null, 'amount'), a = c.amount;
    if (!a) { box.append(el('p', '金額はまだ出せません。「くわしい中身」にある確認事項を、窓口で聞いてみましょう。')); return box; }
    if (c.id === 'kihon') {
      box.append(el('p', '1日あたり ' + money(a.daily) + ' × ' + a.days + '日', 'amount-equation'), el('p', '＝ 総額 ' + money(a.total), 'headline-total'), el('h3', '4週間ごとの振込 ' + money(a.per28)));
      const blocks = el('ol', null, 'payout-blocks');
      const labels = [];
      for (let i = 0; i < Math.ceil(a.days / 28); i++) {
        const days = Math.min(28, a.days - i * 28), label = (i + 1) + '回分：' + days + '日分 ' + money(a.daily * days);
        const block = el('li', null, 'payout-block'); block.append(el('span', (i + 1) + '回分・' + days + '日分'), el('strong', money(a.daily * days))); blocks.append(block); labels.push(label);
      }
      blocks.setAttribute('aria-label', '全日数を28日ずつに分けた目安。' + labels.join('、')); box.append(blocks, el('p', '全日数を28日ずつに分けた図です。初回は少ない日数になるため、実際の振込回数や金額は変わります。', 'hint'));
    } else if (c.id === 'kunren') {
      box.append(el('p', a.monthly === 100000 ? '月10万円' : '月' + money(a.monthly), 'headline-total'));
      const blocks = el('div', null, 'payout-blocks');
      blocks.setAttribute('role', 'img'); blocks.setAttribute('aria-label', '訓練を受けている月ごとに' + money(a.monthly) + '。月数はまだ決まっていません。');
      const block = el('div', null, 'payout-block'); block.append(el('span', '訓練を受けている月ごと'), el('strong', money(a.monthly))); blocks.append(block); box.append(block);
    } else if (c.id === 'shoubyou') {
      box.append(el('p', '4週間で ' + money(a.per4Weeks), 'headline-total'), el('p', '1日 ' + money(a.daily) + ' × ' + a.daysPer4Weeks + '日分（' + a.insurerLabel + '）'));
    } else if (a.total != null) {
      box.append(el('p', (c.id === 'shitsugyoshaTaishoku' ? '総額の上限の目安 ' : '一時金の目安 ') + money(a.total), 'headline-total'));
    }
    box.append(el('p', c.status === 'no' ? '入力条件では対象外です。表示額は計算上の参考値で、支給見込みではありません。' : 'すべての要件・認定を満たした場合の目安です。支給を保証するものではありません。', 'hint'));
    return box;
  }
  function amountDetails(c) {
    const dl = el('dl', null, 'calculation-list'), a = c.amount;
    const row = (name, value) => dl.append(el('dt', name), el('dd', value));
    if (!a) return dl;
    if (c.id === 'kihon') { row('計算に使った賃金日額（1日分のお給料）', money(a.wageDaily)); row('年齢区分', a.groupLabel); }
    if (c.id === 'kourei') { row('1日分に相当する額', money(a.daily)); row('一時金の日数', a.days + '日分'); }
    if (c.id === 'shitsugyoshaTaishoku') {
      row('基本手当日額相当額（1日分の目安）', money(a.daily)); row('失業等給付相当額（' + a.days + '日分）', money(a.equivalentTotal)); row('退職手当額から計算した待期日数', a.waitingDays + '日'); row('差し引き後の支給日数', a.payDays + '日');
    }
    if (c.id === 'shoubyou') row('計算に使った標準報酬月額' + (a.estimated ? '（月給から当てはめた試算）' : ''), money(a.stdMonthly));
    return dl;
  }
  function paymentFlow(c) {
    const box = el('div', null, 'payment-flow'), timeline = el('ol', null, 'payment-timeline');
    box.append(el('h3', 'いつ、何をする？'));
    const add = (title, detail) => { const li = el('li'); li.append(el('strong', title)); if (detail) li.append(el('p', detail)); timeline.append(li); };
    if (c.id === 'kihon') {
      // Periods come only from engine wording; no UI date arithmetic or rule re-evaluation.
      const text = c.firstPayment.text;
      const arrival = text.match(/会社から離職票が届きます（[^）]+）/);
      const waiting = text.match(/待期\d+日/);
      const restriction = text.match(/給付制限\d+か月/);
      const cycle = text.match(/その後は[^。]+/);
      add('退職します');
      add('会社から離職票を受け取ります', arrival ? arrival[0] : '届く時期は、勤務先に確認してください。');
      add('ハローワークで手続きします', '求職の申込み（仕事を探す登録）をします。');
      if (waiting) add(waiting[0], '給付が始まる前の、待つ期間です。');
      if (restriction) add(restriction[0], c.reasons.find(r => r.startsWith('自己都合退職による給付制限は')));
      add('初回の認定と振込', c.firstPayment.date || c.firstPayment.text);
      if (cycle) add(cycle[0]);
    } else {
      c.firstPayment.text.split('→').forEach(part => add(part));
    }
    box.append(timeline);
    if (c.status === 'no') box.append(el('p', '対象となる場合の手続きの流れです。今回の入力条件では対象外です。', 'hint'));
    return box;
  }
  function amountComparison(cards) {
    const available = cards.filter(c => c.amount);
    if (available.length < 2) return null;
    const box = el('section', null, 'panel amount-comparison'); box.append(el('h2', '金額の目安を見くらべる'), el('p', '総額どうしを比べています。同時に受け取れるとは限りません。対象外の金額は、計算上の参考値です。', 'hint'));
    const totals = available.filter(c => c.amount.total != null), max = Math.max(1, ...totals.map(c => c.amount.total));
    for (const c of totals) {
      const row = el('div', null, 'comparison-row tone-' + benefitTone(c.id)); row.append(el('strong', benefitTitle(c)), el('p', '総額 ' + money(c.amount.total) + (c.status === 'no' ? '（対象外・参考値）' : '')));
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.setAttribute('viewBox', '0 0 600 28'); svg.setAttribute('preserveAspectRatio', 'none'); svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', benefitTitle(c) + '：総額 ' + money(c.amount.total)); svg.classList.add('comparison-bar');
      const rect = document.createElementNS(svg.namespaceURI, 'rect'); rect.setAttribute('width', c.amount.total / max * 600); rect.setAttribute('height', '28'); svg.append(rect); row.append(svg); box.append(row);
    }
    const recurring = available.filter(c => c.amount.total == null);
    if (recurring.length) {
      box.append(el('h3', '月ごと・4週間ごとの目安'), el('p', '期間が違うので、総額の棒グラフとは分けています。', 'hint'));
      recurring.forEach(c => box.append(el('p', benefitTitle(c) + '：' + (c.amount.monthly != null ? '月ごとに ' + money(c.amount.monthly) : '4週間で ' + money(c.amount.per4Weeks)) + (c.status === 'no' ? '（対象外・参考値）' : ''), 'recurring-amount tone-' + benefitTone(c.id))));
    }
    return box;
  }
  function deskGroup(c) {
    if (c.id === 'shoubyou') return ['health', '健康保険の加入先・共済組合', 'teal'];
    if (/人事|所属|部隊|省庁/.test(c.askWhere)) return ['personnel', '会社・所属庁', 'purple'];
    if (/労働基準監督署/.test(c.askWhere)) return ['labour', '労働基準監督署', 'gold'];
    return ['hellowork', 'ハローワーク', 'blue'];
  }
  function checklistView(cards) {
    const section = el('section', null, 'panel checklist'); section.append(el('h2', '退職前に誰に何を確認するか'), el('p', '退職後の方も、同じ窓口で確認できます。確認できたらチェックを入れてください。'));
    const groups = new Map();
    cards.forEach(c => { const [id, name, tone] = deskGroup(c); if (!groups.has(id)) groups.set(id, { name, tone, cards:[] }); groups.get(id).cards.push(c); });
    for (const group of groups.values()) {
      const desk = el('section', null, 'desk-card tone-' + group.tone); desk.append(el('h3', group.name));
      group.cards.forEach(c => { const label = el('label', null, 'check-item'), input = document.createElement('input'); input.type = 'checkbox'; const text = el('span'); text.append(el('strong', benefitTitle(c)), el('span', c.askLine)); label.append(input, text); desk.append(label); });
      section.append(desk);
    }
    return section;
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
    root.append(el('h2', 'あなたが使えるかもしれない制度'));
    const chips = el('div', null, 'summary-chips'); chips.setAttribute('aria-label', '判定ごとの件数');
    for (const [status, text] of [['likely', '✓ 対象の可能性あり'], ['check', '？ 追加確認が必要'], ['no', '− 入力条件では対象外']]) {
      const count = cards.filter(c => c.status === status).length; chips.append(el('span', text + ' ' + count + 'つ', 'badge ' + status));
    }
    root.append(chips);
    const badgeText = { likely: '✓ 対象の可能性あり', check: '？ 追加確認が必要', no: '− 入力条件では対象外' };
    if (cards.length) {
      const overview = el('nav', null, 'panel overview'); overview.setAttribute('aria-label', '判定の一覧');
      const ol = el('ul', null, 'overview-list');
      overview.append(el('h3', 'まず確認すること'), el('p', '「追加確認が必要」の制度は、下の「聞く先」に「確認すること」を聞けば判定できます。', 'hint'));
      cards.forEach(c => {
        const li = el('li', null, 'overview-item tone-' + benefitTone(c.id));
        li.append(el('span', badgeText[c.status], 'badge ' + c.status), benefitHeading(c, 'strong'));
        const dl = el('dl', null, 'overview-detail');
        const add = (k, v) => { if (v) dl.append(el('dt', k), el('dd', v)); };
        if (c.status === 'no') add('理由', c.reasons.find(r => /満たし|対象外|超えて|以上です/.test(r)) || c.reasons[0]);
        else {
          add(c.status === 'check' ? '聞く先' : '手続き先', c.askWhere);
          if (c.status === 'check' && c.checkPoints.length) { const ul = el('ul'); c.checkPoints.forEach(p => ul.append(el('li', p))); dl.append(el('dt', '確認すること')); const dd = el('dd'); dd.append(ul); dl.append(dd); }
          const amt = c.amount && (c.amount.total ?? c.amount.per4Weeks ?? c.amount.monthly);
          if (amt != null) add('金額の目安', c.id === 'shoubyou' ? '4週間で' + money(c.amount.per4Weeks) : c.id === 'kunren' ? '月' + money(c.amount.monthly) : '総額' + money(c.amount.total));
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
    const comparison = amountComparison(cards); if (comparison) root.append(comparison);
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
      const section = el('section', null, 'panel result-card tone-' + benefitTone(c.id)); section.id = 'result-' + c.id;
      const badges = { likely: '✓ 対象の可能性あり', check: '？ 追加確認が必要', no: '− 入力条件では対象外' };
      section.append(el('span', badges[c.status], 'badge ' + c.status), benefitHeading(c));
      if (c.id !== 'route') section.append(el('h3', '金額の目安'), amountView(c));
      paragraph(section, 'いつ・どこで', c.window);
      if (c.id !== 'route') { paragraph(section, '受け取れる期間', c.period); section.append(paymentFlow(c)); }
      section.append(el('h3', '窓口で聞く一文（聞く先：' + c.askWhere + '）')); const quote = el('blockquote', c.askLine); section.append(quote);
      const feedback = el('p', '', 'hint'); feedback.setAttribute('role', 'status'); section.append(button('質問文をコピー', () => copyText(c.askLine, feedback, quote), 'secondary copy-button'), feedback);
      const details = el('details', null, 'sources result-details'); details.append(el('summary', 'くわしい中身'));
      listBlock(details, '判定の理由', c.reasons);
      if (c.id !== 'route') { paragraph(details, '計算方法・確認する条件', c.method); details.append(amountDetails(c)); paragraph(details, '初回振込のくわしい見通し', (c.firstPayment.date ? c.firstPayment.date + '。' : '') + c.firstPayment.text); }
      listBlock(details, '窓口で確認すること', c.checkPoints);
      listBlock(details, '不足している情報', c.missing);
      details.append(el('h3', '出典・適用日')); const ul = el('ul');
      c.sources.forEach(s => { const li = el('li'), link = el('a', s.title); link.href = s.url; link.target = '_blank'; link.rel = 'noopener noreferrer'; li.append(link, el('p', '適用日・確認時点：' + s.applies, 'hint')); ul.append(li); }); details.append(ul, el('p', 'リンクを開くと、外部の公式サイトに移動します。回答内容は送信しません。', 'hint')); section.append(details); root.append(section);
    }
    if (cards.length) root.append(checklistView(cards));
    const actions = el('div', null, 'actions'); actions.append(button('回答を修正', () => { stepId = 'employer'; renderStep(true); }, 'primary'), button('印刷する', () => window.print(), 'secondary'), button('最初から', () => { answers = {}; gameAnswers = {}; stepId = 'employer'; renderStep(true); }, 'secondary')); root.append(actions); focusTitle();
  }
  let printDetails = [];
  window.addEventListener('beforeprint', () => {
    printDetails = Array.from(root.querySelectorAll('details')).filter(d => !d.open);
    printDetails.forEach(d => { d.open = true; });
  });
  window.addEventListener('afterprint', () => {
    printDetails.forEach(d => { d.open = false; }); printDetails = [];
  });
  window.Gate.open(root, () => renderStep(false));
})();
