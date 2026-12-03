/*
 * 制度データ（計算式・金額・適用日・出典）
 * ------------------------------------------------------------
 * 改正があったら、このファイルだけを更新します。
 *  - 基本手当の額が変わったら kihonTeate.versions の先頭に新しい版を追加する
 *    （effectiveFrom の新しい順に並べる。古い版は残しておく）
 *  - 給付日数・給付制限・訓練給付金などは該当ブロックの値と sources を更新する
 *  - 更新したら tests/engine.test.js の検算値を確認し、`node --test tests/` を実行する
 * 計算は端末内のみで行い、このデータも外部に送信しません。
 */
(function (root) {
  var RULES = {
    dataCheckedAt: '2026-11-28', // このデータを公式資料と照合した日

    // ── 雇用保険 基本手当・高年齢求職者給付金 ─────────────────
    kihonTeate: {
      versions: [
        {
          effectiveFrom: '2026-08-01',
          label: '令和8年8月1日以降',
          notice: '令和8年7月31日 厚生労働省告示第286号',
          wageDailyMin: 3203, // 賃金日額の下限（これ未満は下限で計算）
          // 年齢区分ごとの式。w=賃金日額、yは1円未満切り捨て
          // band1: w < r80Upper → 0.8w
          // band2: r80Upper ≤ w ≤ taperUpper → 0.8w − k × ((w − r80Upper)/(taperUpper − r80Upper)) × w
          //        （60〜64歳は altBase を使った 0.05w + taperUpper × 0.4 と比べて低い方）
          // band3: taperUpper < w ≤ wageDailyMax → lowRate × w
          // band4: w > wageDailyMax → dailyMax
          ageGroups: [
            { id: 'u30', label: '30歳未満', minAge: 0, maxAge: 29, r80Upper: 5480, taperUpper: 13490, k: 0.3, lowRate: 0.5, wageDailyMax: 14900, dailyMax: 7450 },
            { id: '30_44', label: '30歳以上45歳未満', minAge: 30, maxAge: 44, r80Upper: 5480, taperUpper: 13490, k: 0.3, lowRate: 0.5, wageDailyMax: 16540, dailyMax: 8270 },
            { id: '45_59', label: '45歳以上60歳未満', minAge: 45, maxAge: 59, r80Upper: 5480, taperUpper: 13490, k: 0.3, lowRate: 0.5, wageDailyMax: 18220, dailyMax: 9110 },
            { id: '60_64', label: '60歳以上65歳未満', minAge: 60, maxAge: 64, r80Upper: 5480, taperUpper: 12120, k: 0.35, lowRate: 0.45, wageDailyMax: 17400, dailyMax: 7830, alt: { rate: 0.05, plusRateOfTaperUpper: 0.4 } }
          ],
          // 65歳以上の高年齢求職者給付金は、30歳未満の上限額を使って日額を計算する
          koureiUsesGroup: 'u30',
          dailyMin: 2562,
          sources: [
            { title: '厚生労働省「雇用保険の基本手当日額の変更」（令和8年7月31日公表）', url: 'https://www.mhlw.go.jp/stf/newpage_74837.html', applies: '令和8年8月1日' },
            { title: 'ハローワーク「基本手当について」', url: 'https://www.hellowork.mhlw.go.jp/insurance/insurance_basicbenefit.html', applies: '令和8年8月1日現在' }
          ]
        }
      ],
      // 所定給付日数（被保険者であった期間の区分: <1, 1-5, 5-10, 10-20, 20+ 年）
      benefitDays: {
        general: [90, 90, 90, 120, 150], // 一般の離職者（正当な理由のない自己都合・定年など）全年齢
        tokutei: { // 特定受給資格者・一部の特定理由離職者
          u30: [90, 90, 120, 180, null],
          '30_34': [90, 120, 180, 210, 240],
          '35_44': [90, 150, 180, 240, 270],
          '45_59': [90, 180, 240, 270, 330],
          '60_64': [90, 150, 180, 210, 240]
        },
        koureiDays: { under1: 30, over1: 50 },
        tokuteiRiyuuSpecialUntil: '2027-03-31', // 特定理由離職者(範囲1)が特定受給資格者並みになる期限
        sources: [
          { title: 'ハローワーク「基本手当の所定給付日数」', url: 'https://www.hellowork.mhlw.go.jp/insurance/insurance_benefitdays.html', applies: '2026年11月確認' },
          { title: 'ハローワーク「特定受給資格者及び特定理由離職者の範囲の概要」', url: 'https://www.hellowork.mhlw.go.jp/insurance/insurance_range.html', applies: '2026年11月確認' }
        ]
      },
      eligibility: {
        general: { lookbackMonths: 24, requiredMonths: 12 },
        tokutei: { lookbackMonths: 12, requiredMonths: 6 },
        kourei: { lookbackMonths: 12, requiredMonths: 6 }
      },
      waitingDays: 7,
      ninteiCycleDays: 28,
      payoutAfterNinteiNote: '認定日から通常1週間程度で指定口座に振り込まれます（金融機関・時期により前後します）',
      receivePeriod: '原則、離職日の翌日から1年間（所定給付日数330日は1年＋30日）。病気などで30日以上働けない場合は最長3年延長できます。',
      // 正当な理由のない自己都合退職の給付制限（離職日で切り替え）
      kyufuSeigen: {
        rules: [
          { from: '2025-04-01', months: 1, repeatMonths: 3, repeatNote: '離職日から過去5年間に、正当な理由のない自己都合退職で2回以上受給資格決定を受けている場合は3か月' },
          { from: '1900-01-01', months: 2, repeatMonths: 3, repeatNote: '過去5年間に2回以上の正当な理由のない自己都合退職がある場合は3か月' }
        ],
        trainingRelease: '令和7年4月1日以降に始めた教育訓練（教育訓練給付の対象講座・公共職業訓練など）を離職前1年以内に受けた、または離職後に受けている場合は給付制限が解除されます（重責解雇を除く）。',
        sources: [
          { title: '厚生労働省「令和7年4月以降に教育訓練等を受ける場合、給付制限が解除され、基本手当を受給できます」', url: 'https://www.mhlw.go.jp/stf/seisakunitsuite/bunya/0000160564_00045.html', applies: '令和7年4月1日' }
        ]
      },
      // 公共職業訓練（受給資格者がハローワークの受講指示を受けた場合）
      technicalTraining: {
        jukouTeateDaily: 500, jukouTeateMax: 20000, tsuushoMax: 42500, kishukuMonthly: 10700,
        note: '受講指示を受けると、訓練終了まで基本手当が延長され、受講手当・通所手当が支給されます。'
      }
    },

    // ── 求職者支援制度 職業訓練受講給付金 ─────────────────
    kunrenKyufukin: {
      monthly: 100000, tsuushoMax: 42500, kishukuMonthly: 10700,
      selfIncomeMax: 80000, householdIncomeMax: 300000, assetsMax: 3000000,
      tsuushoOnlySelfIncomeMax: 120000, tsuushoOnlyHouseholdIncomeMax: 340000,
      attendance: '訓練実施日すべてに出席（やむを得ない理由の欠席が証明できる場合は8割以上）',
      otherReqs: [
        '現在住んでいるところ以外に土地・建物を所有していない',
        '世帯の中で同時にこの給付金を受けて訓練を受けている人がいない',
        '過去3年以内に不正受給がない',
        '過去6年以内に職業訓練受講給付金を受けていない'
      ],
      target: '雇用保険の受給資格がない方・受給が終わった方など（雇用保険の受給資格者は公共職業訓練と基本手当の延長を確認）',
      sources: [
        { title: '厚生労働省「求職者支援制度のご案内」', url: 'https://www.mhlw.go.jp/stf/seisakunitsuite/bunya/koyou_roudou/koyou/kyushokusha_shien/index.html', applies: '2026年11月確認' }
      ]
    },

    // ── 失業者の退職手当（国家公務員退職手当法第10条） ─────────
    shitsugyoshaTaishokuTeate: {
      minServiceMonths: 12, // 原則。特定受給資格者相当は6か月
      minServiceMonthsTokutei: 6,
      withinYear: '原則として退職日の翌日から1年以内に失業していること',
      waitingDaysRule: '待期日数＝退職時に支給された一般の退職手当等の額 ÷ 基本手当日額相当額（1日未満切り捨て）。所定給付日数相当から待期日数を差し引いた日数分が支給されます。',
      // 内閣人事局の計算例（検算用）
      officialExample: { wageDaily: 8182, age: 27, serviceYears: 1, taishokuTeate: 191505, daily: 5717, days: 57, total: 325869 },
      sources: [
        { title: '内閣人事局「失業者の退職手当の支給要件及び支給額算定基準」', url: 'https://www.cas.go.jp/jp/gaiyou/jimu/jinjikyoku/jinji_c7.html', applies: '令和8年8月1日以後の退職者' },
        { title: '内閣人事局「勤続期間が12月以上で国家公務員を退職し失業している方へ」', url: 'https://www.cas.go.jp/jp/gaiyou/jimu/jinjikyoku/jinji_c8.html', applies: '2026年11月確認' }
      ],
      localNote: '地方公務員は各自治体の退職手当条例（多くは国に準じた規定）によります。条例名・条文番号を人事課に確認してください。'
    },

    // ── 標準報酬月額の等級表（健康保険・共済の短期給付とも 5.8万〜139万円の50等級） ─────────
    // [標準報酬月額, この額未満の報酬月額]。最後の等級は上限なし。
    // 標準報酬月額が分からない人の試算用に、額面月給から等級を当てはめるときに使う
    hyoujunHoshu: {
      grades: [
        [58000, 63000], [68000, 73000], [78000, 83000], [88000, 93000], [98000, 101000], [104000, 107000], [110000, 114000], [118000, 122000],
        [126000, 130000], [134000, 138000], [142000, 146000], [150000, 155000], [160000, 165000], [170000, 175000], [180000, 185000], [190000, 195000],
        [200000, 210000], [220000, 230000], [240000, 250000], [260000, 270000], [280000, 290000], [300000, 310000], [320000, 330000], [340000, 350000],
        [360000, 370000], [380000, 395000], [410000, 425000], [440000, 455000], [470000, 485000], [500000, 515000], [530000, 545000], [560000, 575000],
        [590000, 605000], [620000, 635000], [650000, 665000], [680000, 695000], [710000, 730000], [750000, 770000], [790000, 810000], [830000, 855000],
        [880000, 905000], [930000, 955000], [980000, 1005000], [1030000, 1055000], [1090000, 1115000], [1150000, 1175000], [1210000, 1235000],
        [1270000, 1295000], [1330000, 1355000], [1390000, null]
      ],
      sources: [
        { title: '全国健康保険協会（協会けんぽ）「令和8年度保険料額表」（標準報酬月額の等級）', url: 'https://www.kyoukaikenpo.or.jp/about/business/insurance_rate/premium_prefectures/r08', applies: '令和8年度（2026年12月3日に等級表と照合）' }
      ]
    },

    // ── 傷病手当金 ─────────────────
    shoubyouTeate: {
      kenpo: {
        divisor: 30, rate: 2 / 3,
        rounding: '標準報酬月額の平均÷30は10円未満四捨五入、×2/3は1円未満四捨五入',
        payDays: 'calendar', // 土日祝も含め、働けなかった日すべて
        waiting: '連続3日間の待期（有給・土日祝を含む）の後、4日目から',
        period: '支給開始日から通算1年6か月',
        under12Compare: [
          { from: '2025-04-01', amount: 320000 },
          { from: '1900-01-01', amount: 300000 }
        ],
        continuation: [
          '資格喪失日の前日（退職日）までに継続して1年以上の被保険者期間（任意継続・共済・国保の期間を除く）',
          '退職日に傷病手当金を受けているか、受けられる状態（待期完成・労務不能）であること',
          'いったん働ける状態になると、その後また働けなくなっても支給されない（退職日に出勤すると継続給付の対象外とされる扱いが一般的なので、出勤予定は事前に確認）'
        ],
        sources: [
          { title: '全国健康保険協会（協会けんぽ）「病気やケガで会社を休んだとき（傷病手当金）」', url: 'https://www.kyoukaikenpo.or.jp/g3/sb3040/r139/', applies: '2026年11月確認（12か月未満の比較額は支給開始日が令和7年4月1日以降32万円）' }
        ]
      },
      kyosai: {
        divisor: 22, rate: 2 / 3,
        rounding: '端数処理は加入先の規程で確認（本アプリの試算は1円未満切り捨て）',
        payDays: 'weekdays', // 土日など勤務を要しない日は支給対象外
        waiting: '勤務できなくなった最初の連続3日間の後から',
        period: '通算1年6月（結核性の病気は3年）',
        continuation: [
          '組合員となった日から退職日の前日まで引き続き1年以上組合員であったこと',
          '退職時に傷病手当金を受けていること（再就職して他の健康保険等に加入すると支給停止）'
        ],
        bouei: {
          // 防衛省共済組合の自衛官等の特例
          jieikanToRange: '任期制・非任期制自衛官（指定職を除く）、防衛大学校・防衛医科大学校の学生、高等工科学校の生徒、自衛官候補生',
          special: '自衛官等が退職した日まで1年以上組合員であった場合は、資格喪失時に傷病手当金を受けていなくても支給できる（この場合、待期3日の経過は不要）',
          sources: [
            { title: '防衛省共済組合「傷病手当金」', url: 'https://www.boueikyosai.or.jp/site/center/9230.html', applies: '2026年11月19日更新' }
          ]
        },
        sources: [
          { title: '防衛省共済組合「傷病手当金」（共済の算定方法の例）', url: 'https://www.boueikyosai.or.jp/site/center/9230.html', applies: '2026年11月19日更新' },
          { title: '国家公務員共済組合連合会（KKR）', url: 'https://www.kkr.or.jp/', applies: '各組合の規程を確認' }
        ]
      }
    },

    // ── 労災・公務災害 ─────────────────
    rousai: {
      kyugyou: '休業4日目から、給付基礎日額の60％（休業補償等給付）＋20％（休業特別支給金）',
      koumuKyugyou: '休業補償（平均給与額の60％）＋休業援護金（20％）が基本',
      sources: [
        { title: '厚生労働省「労災補償」', url: 'https://www.mhlw.go.jp/stf/seisakunitsuite/bunya/koyou_roudou/roudoukijun/rousai/index.html', applies: '2026年11月確認' }
      ]
    }
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = RULES;
  else root.RULES = RULES;
})(typeof window !== 'undefined' ? window : globalThis);
