// 例による確認：決まった答え方をして、結果が期待どおりになるかを調べます。
// 使い方: node tests/scenarios.js   （Playwright が入っている環境で）
const { chromium } = require('playwright');
const path = require('path');
const URL = 'file://' + path.resolve(process.argv[2] || path.join(__dirname, '..', 'index.html'));

// 何も指定しない質問は、ここに書いた「よいところ ◎」になる選択肢を選びます（選択肢の文の一部）
const GOOD = {
  meals: '3回', late: 'ほとんどない', veg: '毎食', snack: 'ほとんどしない', sweet: 'ほとんど飲まない',
  alcohol: '飲まない', eatout: 'ほとんどない', speed: '20分以上',
  ht_soup: '週に数回以下', ht_pickle: 'ほとんど食べない', ht_sauce: '小皿', ht_processed: 'ほとんど食べない',
  dl_fat: '週に1回以下', dl_fish: 'ほぼ毎日', dl_egg: '週に数回以下', sweets: 'ほとんど食べない',
  dm_staple: 'ふつう盛り', dm_order: '野菜やおかずから', dm_fruit: 'ほとんど食べない',
  ua_beer: 'ほとんど飲まない', ua_purine: 'ほとんど食べない', ua_water: '2リットル以上',
  ida_meat: 'ほぼ毎日', ida_veg: 'ほぼ毎日', ida_tea: 'ほとんど飲まない', ida_breakfast: 'ほとんど抜かない',
  alb_amount: '変わらない', alb_protein: '毎食', alb_weight: '変わらない',
};
const KIDNEY_NOTICE = '腎臓の病気があるため、食事の量は医師の指示に従ってください';
const CONSULT = '見直したいところは、医師・管理栄養士と相談しながら進めましょう';

// conds: 選ぶ病名、kidney: 腎臓チェック、a: GOOD とちがう答え、top: 「まず1つ」にふくまれる文、
// has / not: 結果画面にふくまれる文・ふくまれない文、n: 質問の数
const PLAIN = '今回の質問では、見直したいところは見つかりませんでした。';   // 腎臓チェック・体重が少なめ・BMI 25 以上の人が全部◎のときの文
const scenarios = [
  { name: 'A 高血圧で汁物と漬物が多い', conds: ['ht'], a: { ht_soup: '1日2回以上', ht_pickle: 'ほぼ毎日' },
    top: '麺のスープは半分残しましょう。みそ汁は1日1杯までにして、具を多めにしましょう。', has: ['塩分の目標は1日6g未満'], n: 12 },
  { name: 'B 2型糖尿病で甘い飲み物が多い', conds: ['dm'], a: { sweet: 'ほぼ毎日' },
    top: '甘い飲み物は、無糖のお茶や水にかえましょう。まずは1日1本減らすことから。', n: 12 },
  { name: 'C 高尿酸血症＋腎臓', conds: ['ua'], kidney: true, a: { alcohol: 'ほぼ毎日、1杯くらい', ua_beer: 'ほぼ毎日', ua_purine: '週に1〜2回' },
    top: 'ビールは1日に350ml缶1本まで（女性はその半分くらい）にして、週に2日は飲まない日をつくりましょう。水分の量を決められている方は、ビールもその量に数えます。',
    has: [KIDNEY_NOTICE], not: ['1日2リットル', '野菜のおかずを小鉢', '中びん1本（500ml）まで、できれば'], n: 9 },
  { name: 'D 脂質異常症＋低アルブミン血症（卵の質問は出ない）', conds: ['dl', 'alb'], a: { alb_amount: 'かなり減った' },
    top: '3回の食事にくわえて、お菓子ではなく軽い食事を1〜2回たして', has: ['肝臓の病気・体の中の炎症'], not: ['卵は、どのくらい'], n: 14 },
  { name: 'E 脂質異常症（卵の質問が出る）', conds: ['dl'], a: { dl_egg: '1日に2個以上', sweets: 'ほぼ毎日' },
    top: '甘いものは、食べる日と量を決めて', has: ['悪玉（LDL）コレステロールが高いと言われた方は、卵は料理に使う分もふくめて1日1個まで'], n: 12 },
  { name: 'F 2型糖尿病で主食大盛り・間食・早食い（同点なら病名の質問を先に）', conds: ['dm'], a: { snack: '1日に2回以上', speed: '10分かからない', dm_staple: '大盛り' },
    top: '大盛り・おかわりは控えましょう' },
  { name: 'G 高血圧＋2型糖尿病で汁物が多く野菜が少ない（上乗せは合算しない）', conds: ['ht', 'dm'], a: { veg: 'ほとんど食べない', ht_soup: '1日2回以上' },
    top: '麺のスープは半分残しましょう' },
  { name: 'H 低アルブミン血症＋2型糖尿病（食事量を先に）', conds: ['dm', 'alb'], a: { snack: '1日に2回以上', sweet: 'ほぼ毎日', alb_amount: '少し減った' },
    top: 'お菓子ではなく軽い食事を1〜2回たして', has: ['どちらを優先するかは、医師・管理栄養士に確認してください'] },
  { name: 'I 鉄欠乏性貧血で赤身の肉が少ない', conds: ['ida'], a: { sweet: 'ほぼ毎日', ida_meat: 'ほとんど食べない' },
    top: '赤身の肉や魚、あさりなどを、1日1回はおかずに取り入れましょう' },
  { name: 'J 高血圧＋腎臓で汁物が多い', conds: ['ht'], kidney: true, a: { ht_soup: '1日2回以上' },
    top: 'みそ汁は1日1杯までにして、汁を少なめにしましょう', has: [KIDNEY_NOTICE], not: ['具を多め'] },
  { name: 'K 2型糖尿病＋腎臓で主食が大盛り', conds: ['dm'], kidney: true, a: { dm_staple: '大盛り', dm_order: 'ごはんや麺から' },
    top: '主食の量は、医師・管理栄養士から聞いている量を守りましょう', not: ['大盛り・おかわりは控えましょう', '生の果物'], n: 10 },
  { name: 'L 2型糖尿病で主食が少なめ', conds: ['dm'], a: { dm_staple: '少なめ' },
    top: '主食の量は、医師・管理栄養士と決めた量が目安です', not: ['大盛り・おかわりは控えましょう'] },
  { name: 'M 低アルブミン血症＋腎臓で食事量と体重が減った', conds: ['alb'], kidney: true, a: { alb_amount: 'かなり減った', alb_weight: '2〜3kg以上減った' },
    top: CONSULT, has: ['通院先の医師やスタッフに相談してください'], not: ['軽い食事を1〜2回たして', '手のひら1枚分'], n: 9 },
  { name: 'N 低アルブミン血症＋腎臓で、間食と甘い飲み物も多い（控える助言をくり上げない）', conds: ['alb'], kidney: true,
    a: { snack: '1日に2回以上', sweet: 'ほぼ毎日', alb_amount: 'かなり減った', alb_weight: '2〜3kg以上減った' }, top: CONSULT, has: [KIDNEY_NOTICE] },
  { name: 'O 高血圧＋腎臓で加工食品が毎日', conds: ['ht'], kidney: true, a: { ht_processed: 'ほぼ毎日' },
    top: '加工食品は毎日ではなく、週に2〜3回までを目安にしましょう。', not: ['生の肉や魚にかえて'] },
  { name: 'P 高血圧で漬物が週に数回', conds: ['ht'], a: { ht_pickle: '週に数回' },
    top: '漬物や梅干しは、回数は今のままで、1回の量を小皿に少しだけにしましょう', not: ['漬物や梅干しは1日1回'] },
  { name: 'Q 腎臓チェックだけで全部◎', conds: [], kidney: true, a: {},
    top: '今回の質問では、見直したいところは見つかりませんでした。', not: ['このまま続けましょう'], n: 7 },
  { name: 'R 高血圧＋腎臓でお酒が多い（水分の量の一文が出る）', conds: ['ht'], kidney: true, a: { alcohol: 'ほぼ毎日、2杯以上' },
    top: '水分の量を決められている方は、お酒もその量に数えます。' },
  { name: 'S 病名なしでお酒が多い（腎臓向けの文は出ない）', conds: [], a: { alcohol: 'ほぼ毎日、2杯以上' },
    top: 'お酒は1日1杯（ビールなら中びん1本）まで、女性はその半分までを目安に', not: ['お酒もその量に数えます'], n: 8 },
  { name: 'T 体格を入れる：ふつうの体格（目安が出る）', conds: [], body: { h: 170, w: 65, age: 'u65' }, a: { sweet: 'ほぼ毎日' },
    top: '甘い飲み物は、無糖のお茶や水にかえましょう', has: ['BMI（体格の指数）：22.5', '目標体重の目安：64 kg', '1,600〜1,900 kcal'], not: ['体重が少なめです', 'BMIが25以上', 'BMIが30以上'], n: 8 },
  { name: 'U 体格を入れる：体重が少なめ（控える助言を先頭に出さない）', conds: [], body: { h: 160, w: 45, age: 'u65' }, a: { snack: '1日に2回以上' },
    top: '体重が少なめなので、食事の見直しは、医師・管理栄養士と相談しながら進めましょう。', has: ['体重が少なめです（BMI 17.6）', '間食の回数が多くなっています'], n: 10 },
  { name: 'V 体格を入れる：体重が少なめで食事量も減った（食事量の助言が先頭）', conds: [], body: { h: 160, w: 45, age: 'u65' }, a: { snack: '1日に2回以上', alb_amount: 'かなり減った' },
    top: '3回の食事にくわえて、お菓子ではなく軽い食事を1〜2回たして', n: 10 },
  { name: 'W 体格を入れる：70歳以上で BMI 19.5（少なめの扱い）＋腎臓', conds: [], kidney: true, body: { h: 160, w: 50, age: '70' }, a: { alb_weight: '2〜3kg以上減った' },
    top: CONSULT, has: ['体重が少なめです（BMI 19.5）。食事が足りているか、通院先の医師・管理栄養士に相談しましょう。', 'BMI（体格の指数）：19.5', '腎臓の病気がある方は、体重やエネルギーの量の目安は医師の指示で決まるため、ここには出していません。'], not: ['軽い食事を1〜2回たして', '目標体重の目安', 'kcal', '必要な量を食べることが先'], n: 9 },
  { name: 'X 体格を入れる：BMI 30 以上（栄養指導の案内）', conds: ['dm'], body: { h: 160, w: 80, age: '65' }, a: { dm_staple: '大盛り' },
    top: '大盛り・おかわりは控えましょう', has: ['BMIが30以上の方は、管理栄養士による栄養指導を受けられる場合があります', '1,400〜1,600 kcal くらいまで（体重をへらすときの目安）'], not: ['体重が少なめです'], n: 12 },
  { name: 'Y 体格を入れる：BMI 25〜30（全部◎でも「このまま続けましょう」と出さない）', conds: [], body: { h: 160, w: 70, age: 'u65' }, a: {},
    top: PLAIN, has: ['BMIが25以上です', '1日のエネルギー量の目安：1,400 kcal くらいまで'], not: ['BMIが30以上', '今の食習慣をこのまま続けましょう', '見直したいところはありませんでした。このまま続けましょう'], n: 8 },
  // ここから下は、12月10日の点検で見つかった点の確認です
  { name: 'Z1 体格：BMI ちょうど 25（160cm・64kg）', conds: [], body: { h: 160, w: 64, age: 'u65' }, a: {},
    top: PLAIN, has: ['BMI（体格の指数）：25.0', 'BMIが25以上です', '1日のエネルギー量の目安：1,400 kcal くらいまで'], not: ['BMIが30以上', '体重が少なめです'], n: 8 },
  { name: 'Z2 体格：BMI ちょうど 30（160cm・76.8kg）', conds: [], body: { h: 160, w: 76.8, age: 'u65' }, a: {},
    top: PLAIN, has: ['BMI（体格の指数）：30.0', 'BMIが30以上の方は'], not: ['BMIが25以上です', '体重が少なめです'], n: 8 },
  { name: 'Z3 体格：70歳以上で BMI ちょうど 20（160cm・51.2kg。少なめの扱いにしない）', conds: [], body: { h: 160, w: 51.2, age: '70' }, a: {},
    top: '見直したいところは見つかりませんでした。今の食習慣をこのまま続けましょう。', has: ['BMI（体格の指数）：20.0', '目標体重の目安：56〜64 kg', '1,400〜1,900 kcal くらい'], not: ['体重が少なめです', 'BMIが25以上'], n: 8 },
  { name: 'Z4 体格：体重が少なめで全部◎（「このまま続けましょう」と出さない）', conds: [], body: { h: 160, w: 40, age: '70' }, a: {},
    top: PLAIN, has: ['体重が少なめです（BMI 15.6）', '必要な量を食べることが先になる場合があります', '思いがけない体重の減りはありません。'], not: ['今の食習慣をこのまま続けましょう', '見直したいところはありませんでした。このまま続けましょう'], n: 10 },
  { name: 'Z5 体格：BMI 35 で全部◎', conds: [], body: { h: 160, w: 90, age: 'u65' }, a: {},
    top: PLAIN, has: ['BMIが30以上の方は', '1日のエネルギー量の目安：1,400 kcal くらいまで（体重をへらすときの目安）'], not: ['今の食習慣をこのまま続けましょう', '見直したいところはありませんでした。このまま続けましょう'], n: 8 },
  { name: 'Z6 体格：BMI 25 以上＋腎臓（目標体重・エネルギー量を出さない）', conds: [], kidney: true, body: { h: 160, w: 70, age: 'u65' }, a: {},
    top: PLAIN, has: ['BMI（体格の指数）：27.3', 'BMIが25以上です', '腎臓の病気がある方は、体重やエネルギーの量の目安は医師の指示で決まるため、ここには出していません。'], not: ['目標体重の目安', 'kcal', '体重をへらすとき', '身長と年代から計算した'], n: 7 },
  { name: 'Z7 体格：低アルブミン血症＋BMI 25 以上（へらす目安を出さない）', conds: ['alb'], body: { h: 160, w: 70, age: '65' }, a: { alb_amount: 'かなり減った' },
    top: '3回の食事にくわえて、お菓子ではなく軽い食事を1〜2回たして', has: ['BMIが25以上です', '目標体重の目安：56〜64 kg', '血液のたんぱく質（アルブミン）も下がりやすくなります'], not: ['体重をへらすとき', 'kcal'] },
  { name: 'Z8 体格：低アルブミン血症＋ふつうの体格（エネルギー量の幅は出す）', conds: ['alb'], body: { h: 160, w: 55, age: '65' }, a: {},
    top: '見直したいところは見つかりませんでした。今の食習慣をこのまま続けましょう。', has: ['BMI（体格の指数）：21.5', '1,400〜1,900 kcal くらい（体をあまり動かさない方の場合）'], not: ['体重をへらすとき'] },
  { name: 'Z8b 体格：低アルブミン血症＋70歳以上で BMI 25〜30（ふつうの幅が出る）', conds: ['alb'], body: { h: 160, w: 70, age: '70' }, a: { alb_amount: 'かなり減った' },
    top: '3回の食事にくわえて、お菓子ではなく軽い食事を1〜2回たして', has: ['BMIが25以上です', '1,400〜1,900 kcal くらい（体をあまり動かさない方の場合）'], not: ['体重をへらすとき'] },
  { name: 'Z8c 体格：BMI 25 以上で、病名の▲が空（「このまま続けましょう」と出さない）', conds: ['ht'], body: { h: 160, w: 70, age: 'u65' }, a: { snack: '1日に2回以上' },
    top: '間食', has: ['今回の質問では、見直したいところはありませんでした。'], not: ['見直したいところはありませんでした。このまま続けましょう'] },
  { name: 'Z9 体格：70歳以上で BMI 25〜30（へらす目安ではなく、ふつうの幅）', conds: [], body: { h: 150, w: 57, age: '70' }, a: {},
    top: PLAIN, has: ['BMI（体格の指数）：25.3', 'BMIが25以上です', '1,250〜1,700 kcal くらい（体をあまり動かさない方の場合）'], not: ['体重をへらすとき', 'BMIが30以上'], n: 8 },
  { name: 'Z10 体格：70歳以上で BMI 30 以上（へらす目安を出す）', conds: [], body: { h: 150, w: 68, age: '70' }, a: {},
    top: PLAIN, has: ['BMI（体格の指数）：30.2', 'BMIが30以上の方は', '1,250〜1,400 kcal くらいまで（体重をへらすときの目安）'], not: ['BMIが25以上です'], n: 8 },
  { name: 'Z11 体格：65〜69歳で BMI 25〜30（へらす目安を出す）', conds: [], body: { h: 150, w: 57, age: '65' }, a: {},
    top: PLAIN, has: ['BMIが25以上です', '1,250〜1,400 kcal くらいまで（体重をへらすときの目安）'], n: 8 },
  { name: 'Z12 体格：体重が少なめ・病名は高血圧だけ（食事量の文が病名によらず読める）', conds: ['ht'], body: { h: 160, w: 45, age: 'u65' }, a: { alb_amount: 'かなり減った' },
    top: '3回の食事にくわえて、お菓子ではなく軽い食事を1〜2回たして', has: ['食事が減ると、体重や筋肉が減りやすく、血液のたんぱく質（アルブミン）も下がりやすくなります。'] },
];

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  // 待ち時間（選択肢を押したあとの 0.25 秒、続けて押すのを防ぐ 0.6 秒）を、確認のときだけ短くします
  await page.addInitScript(() => { const st = window.setTimeout; window.setTimeout = (fn, ms, ...a) => st(fn, ms > 1000 ? ms : Math.min(ms || 0, 20), ...a); });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('request', r => { if (!r.url().startsWith('file://') && !r.url().startsWith('data:')) errors.push('外部への通信 ' + r.url()); });
  const tap = async sel => { await page.click(sel); await page.waitForTimeout(70); };
  let ng = 0;
  const check = (ok, msg) => { console.log(`  ${ok ? 'OK' : 'NG'} ${msg}`); if (!ok) ng++; };

  for (const sc of scenarios) {
    console.log(sc.name);
    await page.goto(URL);
    await tap('[data-action="start"]');
    for (const c of sc.conds) await page.click(`[data-action="toggle-cond"][data-id="${c}"]`);
    if (sc.kidney) await page.click('[data-action="toggle-kidney"]');
    await tap('[data-action="to-body"]');
    if (sc.body) {   // 体格を入れる例
      await page.fill('#bodyH', String(sc.body.h)); await page.fill('#bodyW', String(sc.body.w));
      if (sc.body.age) await page.click(`[data-action="pick-age"][data-id="${sc.body.age}"]`);
    }
    await tap('[data-action="to-questions"]');
    let count = 0;
    while ((await page.textContent('#progressText')) !== '結果' && count < 40) {
      const pick = await page.evaluate(([GOOD, a]) => {
        const q = DATA.questions.find(x => x.text === document.getElementById('qtext').textContent);
        const want = a[q.id] !== undefined ? a[q.id] : GOOD[q.id];
        const hits = q.options.map((o, i) => (o.label.includes(want) ? i : -1)).filter(i => i >= 0);
        return { id: q.id, want, hits };
      }, [GOOD, sc.a]);
      if (pick.hits.length !== 1) { check(false, `質問 ${pick.id} の答え「${pick.want}」が1つに決まらない`); break; }
      await page.locator('.btn.option').nth(pick.hits[0]).click();
      await page.waitForTimeout(90);
      count++;
    }
    const top = await page.textContent('.first-card .big');
    const body = await page.textContent('#screen');
    check(top.includes(sc.top), `まず1つ：${top.slice(0, 46)}…`);
    for (const t of sc.has || []) check(body.includes(t), `ふくむ「${t.slice(0, 30)}」`);
    for (const t of sc.not || []) check(!body.includes(t), `ふくまない「${t.slice(0, 30)}」`);
    if (sc.n) check(count === sc.n, `質問の数 ${count}（正しくは ${sc.n}）`);
    const foot = await page.textContent('#footer');
    check(body.includes('この結果を受付や栄養指導のときにスタッフに見せてください') && foot.includes('このチェックは診断ではありません') && foot.includes('医師・管理栄養士確認：'), '下の決まりの表示');
  }

  // 体格のらんに、数字として読めない文字だけを入れたときは、空と同じにせず、案内を出す
  await page.goto(URL); await tap('[data-action="start"]'); await tap('[data-action="to-body"]');
  await page.focus('#bodyH'); await page.keyboard.type('-'); await page.focus('#bodyW'); await page.keyboard.type('-');
  await tap('[data-action="to-questions"]');
  check(!!(await page.$('#bodyH')) && (await page.textContent('#bodyMsg')).includes('数字で入れてください'), '体格：「-」だけでは進まず、案内が出る');
  // 身長・体重が空なら、年代だけ選んでいても、選んでいなくても進める
  await page.goto(URL); await tap('[data-action="start"]'); await tap('[data-action="to-body"]');
  await tap('[data-action="pick-age"][data-id="70"]'); await tap('[data-action="to-questions"]');
  check((await page.textContent('#progressText')).startsWith('1/8'), '体格：身長・体重が空なら、そのまま進める（8問）');

  // 体格のらんに、おかしな数字を入れると先に進まない。片方だけ空でも進まない
  await page.goto(URL); await tap('[data-action="start"]'); await tap('[data-action="to-body"]');
  await page.fill('#bodyH', '17'); await page.fill('#bodyW', '60'); await tap('[data-action="to-questions"]');
  check(!!(await page.$('#bodyH')) && (await page.textContent('#bodyMsg')).includes('数字で入れてください'), '体格：おかしな数字では進まず、案内が出る');
  await tap('[data-action="pick-age"][data-id="65"]');
  check((await page.textContent('#bodyMsg')).includes('数字で入れてください'), '体格：年代を選んでも、数字の案内は消えない');
  await page.waitForTimeout(600);   // 同じボタンを続けて押すと1回として扱われるので、少し待つ
  await tap('[data-action="pick-age"][data-id="65"]');   // 年代を外して、もとにもどす
  await page.fill('#bodyH', '165'); await page.fill('#bodyW', ''); await tap('[data-action="to-questions"]');
  check(!!(await page.$('#bodyH')), '体格：体重だけ空では進まない');
  await page.fill('#bodyW', '60'); await tap('[data-action="to-questions"]');
  check(!!(await page.$('#bodyH')) && (await page.textContent('#bodyMsg')).includes('年代も'), '体格：身長・体重を入れて年代を選ばないと進まず、案内が出る');
  await tap('[data-action="pick-age"][data-id="70"]');
  check((await page.textContent('#bodyMsg')) === '', '体格：年代を選ぶと、案内が消える');
  await tap('[data-action="to-questions"]');
  check((await page.textContent('#progressText')).startsWith('1/'), '体格：正しく入れると質問に進む');
  await tap('[data-action="back"]');
  check((await page.inputValue('#bodyH')) === '165' && (await page.inputValue('#bodyW')) === '60', '体格：もどると、入れた数字が残っている');
  await tap('[data-action="to-questions"]');
  while ((await page.textContent('#progressText')) !== '結果') { await page.locator('.btn.option').first().click(); await page.waitForTimeout(90); }

  // お酒の質問の補足（女性の数え方）
  const note = await page.evaluate(() => DATA.questions.find(q => q.id === 'alcohol').note);
  check(note.includes('女性は、この半分の量を「1杯」として数えてください'), 'お酒の補足に女性の数え方がある');

  // 「最初からやり直す」は、2回押してはじめて消える。保存領域には何も残らない
  await tap('[data-action="reset"]');
  check((await page.textContent('[data-action="reset"]')).includes('もう一度押すと、回答を消します') && !!(await page.$('.first-card')), 'やり直す1回目：確かめる表示になり、結果は残る');
  await tap('[data-action="reset"]');
  check(!!(await page.$('[data-action="start"]')), 'やり直す2回目：最初の画面にもどる');
  const stored = await page.evaluate(() => localStorage.length + sessionStorage.length + document.cookie.length);
  check(stored === 0, '保存領域に何も残っていない');

  console.log('エラー:', errors.length ? errors : 'なし');
  console.log(ng === 0 && errors.length === 0 ? `例による確認: 合格（${scenarios.length} 例）` : `例による確認: 不合格（NG ${ng} 件）`);
  await browser.close();
  process.exit(ng === 0 && errors.length === 0 ? 0 : 1);
})();
