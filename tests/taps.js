// ボタンを続けて2回押したとき（実際の時間で）と、病名のチェック・やり直しボタン・キーボード操作の確認。
// 使い方: node tests/taps.js   （実際の待ち時間を使うので、数分かかります）
const { chromium } = require('playwright');
const path = require('path');
const URL = 'file://' + path.resolve(path.join(__dirname, '..', 'index.html'));
const SIZES = [[360, 640], [390, 664], [768, 1024], [1024, 768]];
const GAPS = [120, 350];   // 2回の間隔（ミリ秒）

let ng = 0;
const check = (ok, msg) => { if (!ok) { ng++; console.log('  NG ' + msg); } };

// 同じ場所を2回タップする（画面が切りかわっても、同じ座標を押す）。押す直前の画面の位置を返す
async function doubleTap(page, selector, gap) {
  const el = page.locator(selector).first();
  await el.scrollIntoViewIfNeeded();
  const b = await el.boundingBox();
  const x = b.x + b.width / 2, y = b.y + b.height / 2;
  const scrollBefore = await page.evaluate(() => Math.round(window.scrollY));
  await page.touchscreen.tap(x, y);
  await page.waitForTimeout(gap);
  await page.touchscreen.tap(x, y);
  await page.waitForTimeout(1100);   // 押しても反応しない時間が終わるまで待つ
  return scrollBefore;
}
const state = page => page.evaluate(() => ({
  progress: (document.querySelector('#progressText [aria-hidden]') || document.querySelector('#progressText')).textContent,
  toggles: Array.from(document.querySelectorAll('.btn.toggle.selected')).map(b => b.getAttribute('data-id') || 'kidney'),
  answered: !!document.querySelector('.btn.option.selected'),
  hasStart: !!document.querySelector('[data-action="start"]'),
  hasToggles: !!document.querySelector('[data-action="toggle-kidney"]'),
  hasResult: !!document.querySelector('.first-card'),
  resetText: document.querySelector('[data-action="reset"]') ? document.querySelector('[data-action="reset"]').textContent : '',
  scrollY: Math.round(window.scrollY),
  focus: document.activeElement ? (document.activeElement.getAttribute('data-action') || document.activeElement.className || document.activeElement.tagName) : '',
}));

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  let first = true;
  for (const [w, h] of SIZES) {
    for (const gap of GAPS) {
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: true });
      const page = await ctx.newPage();
      page.on('pageerror', e => errors.push(e.message));
      const tag = `[${w}x${h} 間隔${gap}ms]`;

      // 1) 「はじめる」を2回 → 病名の画面で、何も選ばれていない
      await page.goto(URL);
      await doubleTap(page, '[data-action="start"]', gap);
      let s = await state(page);
      check(s.hasToggles && s.toggles.length === 0, `${tag} はじめる2回: 病名が勝手に選ばれた ${JSON.stringify(s.toggles)}`);

      // 2) 腎臓のチェックを2回 → 腎臓だけにチェック、画面の位置が動かない
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      await page.waitForTimeout(100);
      const before = await doubleTap(page, '[data-action="toggle-kidney"]', gap);
      s = await state(page);
      check(JSON.stringify(s.toggles) === '["kidney"]', `${tag} 腎臓2回: チェックが ${JSON.stringify(s.toggles)}`);
      check(Math.abs(s.scrollY - before) <= 2, `${tag} 腎臓2回: 画面が動いた ${before}→${s.scrollY}`);

      // 3) 時間をあけてもう一度押すと消える。別の病名を続けて押すと、全部つく
      await page.locator('[data-action="toggle-kidney"]').tap(); await page.waitForTimeout(100);
      s = await state(page);
      check(s.toggles.length === 0, `${tag} 腎臓をもう一度: 消えない ${JSON.stringify(s.toggles)}`);
      await page.locator('[data-action="toggle-cond"][data-id="ida"]').tap(); await page.waitForTimeout(150);
      await page.locator('[data-action="toggle-cond"][data-id="alb"]').tap(); await page.waitForTimeout(150);
      await page.locator('[data-action="toggle-kidney"]').tap(); await page.waitForTimeout(700);
      s = await state(page);
      check(JSON.stringify(s.toggles) === '["ida","alb","kidney"]', `${tag} 続けて3つ: ${JSON.stringify(s.toggles)}`);

      // 4) 「次へ」を2回 → 1問目のまま、何も答えていない
      await doubleTap(page, '[data-action="to-body"]', gap);
      check(await page.evaluate(() => !!document.getElementById('bodyH')), `${tag} 次へ2回: 体格の画面で止まらない`);
      // 年代を2回 → 選ばれたまま（続けて押しても消えない）
      await doubleTap(page, '[data-action="pick-age"][data-id="70"]', gap);
      const age = await page.evaluate(() => Array.from(document.querySelectorAll('[data-action="pick-age"][aria-pressed="true"]')).map(b => b.getAttribute('data-id')));
      check(JSON.stringify(age) === '["70"]', `${tag} 年代2回: 選ばれている年代 ${JSON.stringify(age)}`);
      await doubleTap(page, '[data-action="to-questions"]', gap);
      s = await state(page);
      check(/^1\//.test(s.progress) && !s.answered, `${tag} 次へ2回: ${s.progress} 回答ずみ=${s.answered}`);
      const total = parseInt(s.progress.split('/')[1], 10);

      // 5) 選択肢を2回（300・500ms の間隔も）→ 1問だけ進む
      let expect = 1;
      for (const g of [gap, 300, 500]) {
        await doubleTap(page, '.btn.option >> nth=1', g);
        expect++;
        s = await state(page);
        check(s.progress === `${expect}/${total}`, `${tag} 選択肢2回(${g}ms): ${s.progress}（正しくは ${expect}/${total}）`);
      }

      // 6) 「もどる」「次へ」を2回 → 1問ずつ動く
      await doubleTap(page, '[data-action="back"]', gap);
      s = await state(page);
      check(s.progress === `${expect - 1}/${total}`, `${tag} もどる2回: ${s.progress}`);
      await doubleTap(page, '[data-action="next"]', gap);
      s = await state(page);
      check(s.progress === `${expect}/${total}`, `${tag} 次へ2回: ${s.progress}`);

      // 7) 最後まで答える → 結果の表示。「最初からやり直す」は、すばやく2回押しても消えない
      let guard = 0;
      while ((await state(page)).progress !== '結果' && guard++ < 40) {
        await page.locator('.btn.option').first().tap();
        await page.waitForTimeout(950);
      }
      const res = await page.evaluate(() => ({ kidney: !!document.querySelector('.kidney-card'), staff: !!document.querySelector('.staff-note'), first: !!document.querySelector('.first-card .big') }));
      check(res.kidney && res.staff && res.first, `${tag} 結果画面の表示が足りない ${JSON.stringify(res)}`);
      await doubleTap(page, '[data-action="reset"]', gap);
      s = await state(page);
      check(s.hasResult && s.resetText.includes('もう一度押すと、回答を消します'), `${tag} やり直すをすばやく2回: 結果が消えた、または確かめる表示にならない（${s.resetText}）`);
      if (first) {   // 8 秒たつと、元の表示にもどる（1回だけ確かめる）
        first = false;
        await page.waitForTimeout(7500);
        s = await state(page);
        check(s.hasResult && s.resetText.includes('最初からやり直す'), `${tag} 8秒後: 元の表示にもどらない（${s.resetText}）`);
        await page.locator('[data-action="reset"]').tap(); await page.waitForTimeout(800);
      }
      await page.locator('[data-action="reset"]').tap(); await page.waitForTimeout(800);
      s = await state(page);
      check(s.hasStart, `${tag} やり直すの2回目: 最初の画面にもどらない`);
      await page.locator('[data-action="start"]').tap(); await page.waitForTimeout(700);
      s = await state(page);
      check(s.hasToggles && s.toggles.length === 0, `${tag} やり直したあと、病名が残っている ${JSON.stringify(s.toggles)}`);
      await ctx.close();
    }
  }

  // キーボード：Tab と Enter / Space だけで進める。病名を選んでもフォーカスが残る
  const page = await browser.newPage({ viewport: { width: 820, height: 1180 } });
  await page.goto(URL);
  await page.keyboard.press('Tab'); await page.keyboard.press('Enter'); await page.waitForTimeout(700);
  await page.keyboard.press('Tab'); await page.keyboard.press('Space'); await page.waitForTimeout(100);
  let s = await state(page);
  check(JSON.stringify(s.toggles) === '["ht"]' && s.focus === 'toggle-cond', `キーボード: 病名を選んだあとのフォーカス ${s.focus} ${JSON.stringify(s.toggles)}`);
  for (let i = 0; i < 8; i++) await page.keyboard.press('Tab');   // 残りの病名5つ・腎臓・もどる を通って「次へ」
  s = await state(page);
  check(s.focus === 'to-body', `キーボード: 「次へ」に届かない（いま ${s.focus}）`);
  await page.keyboard.press('Enter'); await page.waitForTimeout(700);
  for (let i = 0; i < 7; i++) await page.keyboard.press('Tab');   // 身長・体重・年代3つ・もどる を通って「次へ」
  s = await state(page);
  check(s.focus === 'to-questions', `キーボード: 体格の画面の「次へ」に届かない（いま ${s.focus}）`);
  await page.keyboard.press('Enter'); await page.waitForTimeout(700);
  let guard = 0;
  while ((await state(page)).progress !== '結果' && guard++ < 40) {
    await page.keyboard.press('Tab'); await page.keyboard.press('Enter'); await page.waitForTimeout(950);
  }
  s = await state(page);
  check(s.progress === '結果', `キーボード: 最後まで進めない（${s.progress}）`);
  check(await page.evaluate(() => document.querySelector('.first-card') === document.activeElement), 'キーボード: 結果画面で「まず1つ」に位置が移っていない');

  console.log('エラー:', errors.length ? errors : 'なし');
  const ok = ng === 0 && errors.length === 0;
  console.log(ok ? '続けて押す操作の確認: 合格' : `続けて押す操作の確認: 不合格（NG ${ng} 件）`);
  await browser.close();
  process.exit(ok ? 0 : 1);
})();
