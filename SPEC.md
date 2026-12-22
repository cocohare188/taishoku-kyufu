# 実装仕様：「退職後、私が使える給付金は？」

静的Webアプリ（ビルド不要・外部通信なし・CDN不使用）。`index.html` をブラウザで直接開いても、`python3 -m http.server` でも動くこと。
主な利用者は「定年前に自分の意思で退職するか迷っているアラフィフ」。スマホ縦画面優先、文字は大きめ（本文17px以上）、タップ領域44px以上、ライト/ダーク両対応。

## ファイル構成
- `data/rules.js` … 制度データ（**作成済み・数値は変更しない**）。`window.RULES` / `module.exports`
- `js/engine.js` … 判定・計算の純関数。UMD（`window.Engine` / `module.exports`）。DOMに触れない
- `js/app.js` … 質問フローと結果描画
- `index.html`, `styles.css`
- `tests/engine.test.js` … 検算テスト（**作成済み**。`node --test tests/engine.test.js` が全件通ること。テストは変更しない）
- `README.md` … 起動方法、検算結果、制度データの更新場所

## 禁止事項
- 氏名・病名・保険証番号・住所などは質問しない。自治体名だけは任意の自由入力。
- 入力値を外部送信しない。localStorage/cookie にも保存しない（再読込で消えてよい。合言葉の確認済みの印だけは保存する）。
- **若年定年退職者給付金は扱わない**（質問にも結果にも出さない）。

## engine.js API（テストが前提とする関数）
- `calcWageDaily(monthlyPay)` → `Math.floor(monthlyPay*6/180)`
- `selectKihonVersion(rules, date)` → `effectiveFrom <= date` の最新版。dateが最古版より前なら最古版を返し、呼び出し側で「旧基準の可能性」注記
- `calcBasicDaily(rules, {age, wageDaily, date})` → `{daily, groupId, formulaText}`。65歳以上は `koureiUsesGroup`（30歳未満）の区分で計算し groupId は `'kourei'`。
  - w を `wageDailyMin`〜`wageDailyMax` にクランプ（下限未満→下限、上限超→ y=dailyMax）
  - w < r80Upper: 0.8w／r80Upper≤w≤taperUpper: 0.8w − k×((w−r80Upper)/(taperUpper−r80Upper))×w（`alt` があれば `alt.rate*w + taperUpper*alt.plusRateOfTaperUpper` と比べて低い方）／taperUpper<w≤wageDailyMax: lowRate×w／超: dailyMax
  - 1円未満切り捨て、最後に `dailyMin` 以上 `dailyMax` 以下に収める
  - 浮動小数点誤差に注意（例: 6307.12→6307 が確実に出るよう、`Math.floor(x + 1e-9)`）
- `benefitDays(rules, {age, years, reason, date})` → 所定給付日数
  - 年数区分 index: <1→0, <5→1, <10→2, <20→3, それ以上→4
  - reason: `'jiko'`(正当な理由のない自己都合), `'seitouJiko'`(正当な理由のある自己都合＝特定理由離職者), `'keiyaku'`(契約更新されず＝特定理由離職者・範囲1), `'kaisha'`(解雇・倒産・退職勧奨など＝特定受給資格者), `'teinen'`(定年), `'unknown'`
  - `kaisha` は tokutei 表。`keiyaku` は date ≤ `tokuteiRiyuuSpecialUntil` なら tokutei 表、それ以外は general。その他は general。`unknown` は general で計算し、結果に「離職理由で日数が増える可能性」注記
  - tokutei の年齢キー: <30 'u30', 30–34 '30_34', 35–44 '35_44', 45–59 '45_59', 60–64 '60_64'。null（30歳未満20年以上）は直前の値
- `kyufuSeigenMonths(rules, {date, reason, priorJikoCount, trainingRelease})` → reason==='jiko' のときだけ。trainingRelease==='yes'→0。priorJikoCount>=2→repeatMonths、それ以外→months（`from` で版選択、date不明なら最新版）。`priorJikoCount==='unknown'` は months を返し注記
- `calcShitsugyoshaTeate(rules, {daily, days, taishokuTeate})` → `{equivalentTotal: daily*days, waitingDays: floor(taishokuTeate/daily), payDays: max(0, days−waitingDays), total: daily*payDays}`
- `calcShoubyouDaily(rules, {insurer:'kenpo'|'kyosai', avgStandardMonthly})`
  - kenpo: a = avg/30 を10円単位に四捨五入（`Math.round(a/10)*10`）、daily = `Math.round(a*2/3)`、daysPer4Weeks=28
  - kyosai: daily = `Math.floor(avg/22*2/3)`、daysPer4Weeks=20（土日を除く）、`roundingNote` に要確認の旨
  - 戻り値 `{daily, daysPer4Weeks, per4Weeks: daily*daysPer4Weeks, formulaText}`
- `evaluate(rules, answers)` → 結果カード配列

### answers（app.js が組み立てる。未回答は null、分からないは 'unknown'）
```
employer: 'company'|'national'|'local'|'sdf'|'other'
timing: 'before'|'after'; retireDate: 'YYYY-MM-DD'|null; age: number|null
plan: 'job'|'treat'|'unknown'; wantsTraining: boolean
appointment: 'regular'(常勤)|'reappointed'(再任用)|'kikanGyomu'(期間業務職員など国の非常勤)|'kaikeiFull'|'kaikeiPart'|'otherNonRegular'|'unknown'
koyouHoken: 'yes'|'no'|'unknown'   ← 雇用保険の加入（給与明細の雇用保険料）
sdfType: 'jieikan'|'jimukan'|null; localGovName: string
reason, insuredYears(雇用保険の加入年数。公務員の退職手当ルートでは勤続年数), recent12in24, recent6in12: 'yes'|'no'|'unknown'
monthlyPay(離職前6か月の額面月給平均・残業代/手当込み・賞与除く), priorJikoCount: 0|1|2|'unknown', trainingRelease, taishokuTeateAmount, hwDate
selfIncome, householdIncome, assets, ownsOtherRealEstate, canAttend, prevKunren6y
injuryCause: 'work'|'commute'|'private'|'unknown'
healthInsurer: 'kyoukai'|'kumiai'|'bouei'|'kkr'(国家公務員共済)|'chikyosai'(地方公務員の共済)|'kokuho'|'unknown'
insured1yr, statusAtRetire: 'receiving'|'unableNotReceiving'|'working'|'unknown', workOnLastDay, stdMonthly, months12
```

### 結果カード
```
{ id, title, status: 'likely'|'check'|'no', reasons: string[], amount: object|null,
  method: string(計算方法の文章), period: string, firstPayment: {date: string|null, text},
  window: string(窓口), askLine: string(窓口で聞く一文), sources: [{title,url,applies}], missing: string[] }
```
id 一覧: `route`（公務員・自衛官のみ、どちらの制度を確認するかの案内。`target: 'kihon'|'shitsugyoshaTaishoku'|'unknown'`）, `kihon`, `kourei`, `shitsugyoshaTaishoku`, `kunren`, `koukyouKunren`, `shoubyou`, `rousai`, `jukyuEnchou`

### 判定ルール
**ルート判定（公務員・自衛官）**
- sdf かつ jieikan → 自衛官は雇用保険の適用外 → target 'shitsugyoshaTaishoku'（status likely）
- それ以外の公務員（national/local/sdf-jimukan）: koyouHoken==='yes' → 'kihon'。koyouHoken==='no' → 'shitsugyoshaTaishoku'。'unknown' → target 'unknown', status 'check'。
- 会計年度任用職員・期間業務職員などの非常勤で koyouHoken==='unknown' のとき、askLine は「私の任用形態（会計年度任用職員・フルタイム／パートタイム）では、退職後に雇用保険の基本手当と、退職手当条例による失業者の退職手当のどちらが適用されますか。雇用保険の被保険者期間（または退職手当の勤続期間）と、離職票または退職票のどちらが交付されるかも教えてください。」のように、雇用保険・退職手当・どちらの書類かを含む一文。local は条例名（`localGovName`があれば「〇〇市の退職手当条例」）も聞く
- route カードは reasons に「給与明細の『雇用保険』欄に控除額があれば基本手当側」などの確認方法を入れる

**基本手当（kihon）** … plan が job / unknown、またはwantsTraining、かつ age<65、かつ route が kihon（会社員は koyouHoken!=='no'）
- 資格: reason が kaisha/keiyaku/seitouJiko → recent6in12 を確認（'yes' or recent12in24 'yes' で可）。それ以外 → recent12in24。'no' → status 'no'。'unknown' → 'check'
- koyouHoken==='unknown' → 'check'
- monthlyPay と age があれば amount: `{wageDaily, daily, per28: daily*28, days, total: daily*days, groupLabel}`。なければ amount=null, missing に「離職前6か月の額面月給（残業代・手当込み、賞与除く）」「退職日時点の年齢」「雇用保険の加入年数」など足りないものを1項目ずつ
- 給付制限: months>0 なら reasons と firstPayment に明記。例外（教育訓練による解除、正当な理由のある自己都合）を method/reasons に記載
- firstPayment: hwDate なし → date:null, text「手続日（求職申込）から待期7日→（給付制限○か月）→初回認定日（ハローワークが指定、手続日から約4週間後〔給付制限がある場合は制限明け後〕）→認定日から通常1週間程度で振込。手続日が決まっていないため日付は出せません」。hwDate あり → 目安の範囲（例「〇月〇日ごろ以降（初回認定日はハローワークが指定するため確定ではありません）」）を date に。初回の支給対象は待期・制限明け後の日数のみであることも書く
- 窓口: 住所地を管轄するハローワーク。askLine 例「私の離職理由（自己都合）で給付制限はありますか。教育訓練で制限が解除される講座はどれですか」
- reasonが 'jiko' のとき「病気・介護・通勤困難など正当な理由があれば特定理由離職者になる可能性」も reasons に

**高年齢求職者給付金（kourei）** … age>=65、route kihon/会社員。資格 recent6in12。days = insuredYears>=1 ? 50 : 30。amount `{daily, days, total}`。一時金・認定1回である旨

**失業者の退職手当（shitsugyoshaTaishoku）** … route が shitsugyoshaTaishoku
- 勤続 insuredYears*12 < minServiceMonths（kaisha等は6）→ 'no'
- daily は基本手当と同じ式（rules の版、退職時年齢）。days は benefitDays（勤続年数を被保険者期間として）
- taishokuTeateAmount あり → calcShitsugyoshaTeate。payDays==0 → 'no'（「入力条件では、一般の退職手当が失業等給付相当額以上」）。>0 → national は 'likely'、local は 'check'（条例確認）
- amount: `{daily, days, equivalentTotal, waitingDays, payDays, total, cap: equivalentTotal − taishokuTeateAmount}`。**total/cap は「支給上限（目安）」として表示**。受給要件（1年以内の失業・求職の申込と失業の認定）と待期（ハローワークでの7日の待期・自己都合の給付制限相当の扱い）は reasons で別に「所属庁とハローワークで確認」
- 窓口: 退職時の所属庁の人事・給与（退職手当）担当で退職票を受け取り、ハローワークで求職申込と失業の認定。local は自治体の人事課。sdf は所属部隊等の人事（援護・退職手当）担当
- sources: rules.shitsugyoshaTaishokuTeate.sources（local は localNote を reasons に）

**職業訓練** … wantsTraining のとき
- kihon の資格が likely/check → `koukyouKunren` カード（公共職業訓練の受講指示：基本手当の延長、受講手当500円/日・上限2万円、通所手当上限42,500円）
- kihon の資格が 'no'、route=shitsugyoshaTaishoku、koyouHoken==='no'、または受給終了の場合 → `kunren`（職業訓練受講給付金）。selfIncome/householdIncome/assets/ownsOtherRealEstate/canAttend/prevKunren6y を rules の閾値で判定。全部満たす→likely、1つでも超える→'no'（どれが超えたか reasons）、未入力・unknown→'check'+missing。通所手当のみ特例（本人12万円・世帯34万円以下）も reasons に
- 公務員の退職手当ルートの人は、失業者の退職手当の受給資格がある場合も訓練受講の可否を所属庁・ハローワークで確認する旨

**療養（plan === 'treat' または 'unknown'）**
- injuryCause 'work'|'commute' → `rousai` カード。company: 「労災保険（休業（補償）等給付）」窓口=労働基準監督署。national/sdf: title に「公務災害」、窓口=所属省庁（部隊）の災害補償担当。local: 「公務災害（地方公務員災害補償基金）」窓口=人事課→基金支部。status 'check'。'unknown' のときも rousai を 'check' で出す
- injuryCause 'private'|'unknown' かつ healthInsurer が kokuho 以外 → `shoubyou`
  - insurer 種別: kyoukai/kumiai → kenpo、bouei/kkr/chikyosai → kyosai、unknown → 'check'+missing「加入先」
  - insured1yr 'no' → 'no'（自衛官等の特例も「1年以上」が条件）
  - statusAtRetire 'receiving' → 'likely'（kenpo は workOnLastDay==='yes' なら 'check' で注意喚起）／'unableNotReceiving' → kenpo 'likely'（受けられる状態）、kyosai 'check'
  - 'working' → **bouei かつ sdfType==='jieikan' なら 'check'**（rules.shoubyouTeate.kyosai.bouei.special を reasons に。「退職時に受給していない」だけで対象外にしない）。それ以外 'no'
  - 'unknown' → 'check'
  - kumiai は「健保組合ごとに付加給付がある場合あり」、chikyosai/kkr は「加入先の公式資料で端数処理・支給対象日を確認」
  - stdMonthly あり → amount `{daily, daysPer4Weeks, per4Weeks, insurerLabel}`。months12==='no' のとき kenpo は under12Compare（支給開始日で選択）との低い方である旨を reasons、kyosai も同様に確認
  - period: rules の period。firstPayment: date null、「申請書（医師の意見欄つき）を提出→審査後に振込。退職後は1か月ごと等の請求単位で申請」程度、断定しない
  - askLine 例（kenpo）「退職後も傷病手当金を継続して受けるには、退職日までにどの書類と状態が必要ですか。退職日に出勤（あいさつ等）すると対象外になりますか」。bouei 自衛官は「自衛官等の特例（退職日まで1年以上組合員で、退職時に受給していなくても支給できる扱い）は私の場合に当てはまりますか」
- plan === 'treat' → `jukyuEnchou` カード：基本手当（または失業者の退職手当）の受給期間延長（30日以上働けないとき、最長3年延長）。傷病手当金を受けている間は基本手当は受けられないこと

## 質問フロー（app.js）
1画面1問（関連する小項目はまとめてよい）。上部に進捗バー、「戻る」ボタン。各質問に「分からない」選択肢と、折りたたみの「確認方法」（例：雇用保険→給与明細の「雇用保険」控除欄／雇用保険被保険者証／人事に確認、加入先→保険証や資格確認書に書かれた保険者名、標準報酬月額→給与明細の健康保険料から逆算または人事に確認、ねんきん定期便ではない旨 等）。

1. 勤務先・身分（一般企業／国家公務員／地方公務員／自衛官／その他・不明）。自衛官を選んだら「自衛官／防衛省の事務官等」
2. 退職前か後か、退職日（予定日・未定可）、その日時点の年齢
3. これから：すぐに仕事を探せる／病気やけがで療養する／まだ分からない ＋「職業訓練に興味がある」チェック
4. 公務員・自衛官(事務官等)：任用形態、雇用保険の加入（給与明細）。地方は自治体名（任意）。自衛官は雇用保険の質問を出さない（適用外と説明）
   会社員・その他：雇用保険の加入
5. 求職ルート（plan job/unknown または訓練希望）：離職理由（自分の都合／病気・介護など正当な理由のある自己都合／契約更新されず／解雇・倒産・退職勧奨／定年／分からない）、離職前2年に12か月以上加入（または1年に6か月以上）、加入年数（公務員の退職手当ルートは勤続年数）、額面月給、（jikoなら）過去5年の自己都合受給回数と教育訓練、（退職手当ルートなら）退職手当の見込額（不明可）、ハローワーク手続予定日（任意）
6. 訓練希望：本人月収、世帯月収、世帯金融資産、他の土地建物、全日出席できるか、6年以内の受給
7. 療養ルート（plan treat/unknown）：原因（仕事中／通勤中／仕事と無関係／分からない）、健康保険・共済の加入先（雇用保険とは別に聞く）、退職日まで継続1年以上加入、退職時点の状態、退職日に出勤予定、標準報酬月額、12か月以上
→ 結果

必要な項目だけを出す（条件に合わない質問はスキップ）。数値入力は `inputmode="numeric"`、カンマ入り表示可。

## 結果画面
- 冒頭に「入力内容のまとめ」と注意書き（試算であり支給を保証しない、最終判断は窓口）、`rules.dataCheckedAt` とデータ版の適用日
- 公務員は route カードを最上部に（「あなたが確認するのは：雇用保険の基本手当／失業者の退職手当／人事への確認が必要」）
- 各カード: ステータスバッジ（対象の可能性あり=緑／追加確認が必要=黄／入力条件では対象外=灰。色だけでなく文字とアイコン）、判定理由、金額（基本手当は「1日分」「28日すべて認定された場合の例」「全日数（○日）受給した場合の総額」を**別々の行**で）、計算方法、支給期間、初回振込の見通し、窓口、「窓口で聞く一文」（コピーボタン）、不足情報リスト、出典（リンク・適用日）
- 「退職前に誰に何を確認するか」チェックリスト（各カードの window+askLine を集約）
- 「最初から」「回答を修正」ボタン、印刷用CSS
