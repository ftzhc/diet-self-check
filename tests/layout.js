// 見た目の確認：見出しとキャラクターの重なり、横のはみ出し、ボタンの折れ・高さを、画面の幅と文字の大きさを変えて測ります。
// 使い方: node tests/layout.js
const { chromium } = require('playwright');
const path = require('path');
const URL = 'file://' + path.resolve(path.join(__dirname, '..', 'index.html'));
const SCALES = [1, 1.25, 1.5];   // ブラウザの文字サイズ 16px・20px・24px にあたる

let ng = 0; const fails = [];
const check = (ok, msg) => { if (!ok) { ng++; if (fails.length < 40) fails.push(msg); } };

// ブラウザの文字サイズを大きくした状態をまねる（その幅での基本の文字サイズ × 倍率）
async function setScale(page, scale) {
  await page.evaluate((scale) => {
    const root = document.documentElement;
    root.style.fontSize = '';
    const base = parseFloat(getComputedStyle(root).fontSize);
    if (scale !== 1) root.style.fontSize = (base * scale) + 'px';
  }, scale);
}

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await page.addInitScript(() => { const st = window.setTimeout; window.setTimeout = (fn, ms, ...a) => st(fn, ms > 1000 ? ms : Math.min(ms || 0, 10), ...a); });
  await page.goto(URL);
  await page.click('[data-action="start"]'); await page.waitForTimeout(50);

  // 1) 病名を選ぶ画面：見出し・説明の文字と、キャラクターの画像が重ならないこと
  let minGap = 1e9, measured = 0;
  for (const scale of SCALES) {
    for (let w = 300; w <= 1100; w += 2) {
      await page.setViewportSize({ width: w, height: 900 });
      await setScale(page, scale);
      const r = await page.evaluate(() => {
        const img = document.querySelector('.chara-doctor');
        if (!img) return null;
        const ib = img.getBoundingClientRect();
        const rects = [];
        document.querySelectorAll('.cond-title, .cond-head .txt').forEach(el => {
          const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
          let n; while ((n = walker.nextNode())) {
            const range = document.createRange(); range.selectNodeContents(n);
            for (const c of range.getClientRects()) rects.push({ l: c.left, r: c.right, t: c.top, b: c.bottom });
          }
        });
        let overlap = 0, gap = 1e9;
        for (const c of rects) {
          const ox = Math.min(c.r, ib.right) - Math.max(c.l, ib.left);
          const oy = Math.min(c.b, ib.bottom) - Math.max(c.t, ib.top);
          if (ox > 0.5 && oy > 0.5) overlap = Math.max(overlap, ox * oy);
          if (oy > 0.5) gap = Math.min(gap, ib.left - c.r);   // 同じ高さにある文字と画像の、横のすき間
        }
        return { overlap, gap, sx: document.documentElement.scrollWidth - document.documentElement.clientWidth };
      });
      measured++;
      check(r && r.overlap === 0, `病名の画面 幅${w} 文字×${scale}: 見出しと画像が重なる`);
      check(r && r.sx <= 0, `病名の画面 幅${w} 文字×${scale}: 横にはみ出す（${r && r.sx}px）`);
      if (r && r.gap < minGap) minGap = r.gap;
    }
  }
  console.log(`病名の画面: ${measured} 通りを測定、文字と画像のいちばん狭いすき間 ${Math.round(minGap)}px`);

  // 2) 全部の画面：横のはみ出しがないこと、「もどる」が折れないこと、ボタンの高さ、文字のはみ出し
  const WIDTHS = [320, 360, 375, 390, 430, 604, 667, 744, 768, 820, 1024];
  let screens = 0;
  for (const scale of SCALES) {
    for (const w of WIDTHS) {
      await page.setViewportSize({ width: w, height: 800 });
      await page.goto(URL); await setScale(page, scale);
      const sx = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      check((await sx()) <= 0, `最初の画面 幅${w} 文字×${scale}: 横にはみ出す`);
      await page.click('[data-action="start"]'); await page.waitForTimeout(40); await setScale(page, scale);
      for (const id of ['ht', 'dl', 'dm', 'ua', 'ida', 'alb']) await page.click(`[data-action="toggle-cond"][data-id="${id}"]`);
      const back = await page.evaluate(() => { const b = document.querySelector('.btn.back'); const cs = getComputedStyle(b); return { h: b.getBoundingClientRect().height, one: parseFloat(cs.fontSize) * 1.6 + parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom) + 4 }; });
      check(back.h <= Math.max(64, back.one) + 1, `病名の画面 幅${w} 文字×${scale}: 「もどる」が2行に折れている（高さ ${Math.round(back.h)}px）`);
      await page.click('[data-action="to-body"]'); await page.waitForTimeout(40); await setScale(page, scale);
      const bodyScr = await page.evaluate(() => ({ sx: document.documentElement.scrollWidth - document.documentElement.clientWidth, minH: Math.min(...Array.from(document.querySelectorAll('.field input, .btn')).map(b => b.getBoundingClientRect().height)) }));
      check(bodyScr.sx <= 0 && bodyScr.minH >= 48, `体格の画面 幅${w} 文字×${scale}: はみ出し ${bodyScr.sx}px・高さ ${Math.round(bodyScr.minH)}px`);
      await page.fill('#bodyH', '150'); await page.fill('#bodyW', '85');
      // 年代を選ばずに「次へ」→ 案内の文が出た状態でも、はみ出さない
      await page.click('[data-action="to-questions"]'); await page.waitForTimeout(60);
      const msgScr = await page.evaluate(() => { const m = document.getElementById('bodyMsg'); return { has: !!m && m.textContent.length > 0, sx: document.documentElement.scrollWidth - document.documentElement.clientWidth }; });
      check(msgScr.has && msgScr.sx <= 0, `体格の画面（案内の文あり） 幅${w} 文字×${scale}: 文 ${msgScr.has}・はみ出し ${msgScr.sx}px`);
      await page.click('[data-action="pick-age"][data-id="70"]');
      await page.click('[data-action="to-questions"]'); await page.waitForTimeout(40);
      let guard = 0;
      while ((await page.textContent('#progressText')) !== '結果' && guard++ < 40) {
        await setScale(page, scale);
        const q = await page.evaluate(() => ({
          sx: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          minBtn: Math.min(...Array.from(document.querySelectorAll('.btn.option, .btn.back')).map(b => b.getBoundingClientRect().height)),
          text: document.getElementById('qtext').textContent.slice(0, 12),
          clipped: Array.from(document.querySelectorAll('.btn')).some(b => b.scrollWidth > b.clientWidth + 1),
        }));
        screens++;
        check(q.sx <= 0, `質問「${q.text}」幅${w} 文字×${scale}: 横にはみ出す`);
        check(q.minBtn >= 48, `質問「${q.text}」幅${w} 文字×${scale}: ボタンの高さ ${Math.round(q.minBtn)}px`);
        check(!q.clipped, `質問「${q.text}」幅${w} 文字×${scale}: ボタンの文字がはみ出す`);
        await page.locator('.btn.option').first().click(); await page.waitForTimeout(40);
      }
      await setScale(page, scale);
      const res = await page.evaluate(() => ({
        sx: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        clipped: Array.from(document.querySelectorAll('.btn, .chip, .first-card, .card')).some(e => e.scrollWidth > e.clientWidth + 1),
      }));
      check(res.sx <= 0, `結果の画面 幅${w} 文字×${scale}: 横にはみ出す`);
      check(!res.clipped, `結果の画面 幅${w} 文字×${scale}: 文字がはみ出す`);
      // 「最初からやり直す」の1回目を押したあとの表示も、はみ出さないこと
      await page.click('[data-action="reset"]'); await page.waitForTimeout(40);
      const armed = await page.evaluate(() => { const b = document.querySelector('[data-action="reset"]'); return { clipped: b.scrollWidth > b.clientWidth + 1, sx: document.documentElement.scrollWidth - document.documentElement.clientWidth }; });
      check(!armed.clipped && armed.sx <= 0, `結果の画面 幅${w} 文字×${scale}: 「もう一度押すと…」がはみ出す`);
    }
  }
  // 体格からの目安のいろいろな出方（エネルギー量の行あり・腎臓チェック・体重が少なめ）でも、結果の画面がはみ出さないこと
  let bodyShots = 0;
  for (const scale of [1, 1.5]) {
    for (const w of [300, 320, 390, 768, 1024]) {
      for (const c of [{ name: 'へらす目安', kidney: false, h: '150', kg: '85', age: '65' }, { name: '腎臓＋体重が少なめ', kidney: true, h: '150', kg: '40', age: '70' }, { name: '体重が少なめ', kidney: false, h: '150', kg: '40', age: '70' }]) {
        await page.setViewportSize({ width: w, height: 800 });
        await page.goto(URL); await setScale(page, scale);
        await page.click('[data-action="start"]'); await page.waitForTimeout(40);
        if (c.kidney) await page.click('[data-action="toggle-kidney"]');
        await page.click('[data-action="to-body"]'); await page.waitForTimeout(40);
        await page.fill('#bodyH', c.h); await page.fill('#bodyW', c.kg);
        await page.click(`[data-action="pick-age"][data-id="${c.age}"]`);
        await page.click('[data-action="to-questions"]'); await page.waitForTimeout(40);
        let g = 0;
        while ((await page.textContent('#progressText')) !== '結果' && g++ < 40) { await page.locator('.btn.option').first().click(); await page.waitForTimeout(40); }
        await setScale(page, scale);
        const r = await page.evaluate(() => ({
          card: !!document.querySelector('.body-card'),
          sx: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          clipped: Array.from(document.querySelectorAll('.first-card, .card, .top-note, .kidney-card')).some(e => e.scrollWidth > e.clientWidth + 1),
        }));
        check(r.card && r.sx <= 0 && !r.clipped, `結果の画面（${c.name}） 幅${w} 文字×${scale}: 目安 ${r.card}・はみ出し ${r.sx}px・文字のはみ出し ${r.clipped}`);
        bodyShots++;
      }
    }
  }
  console.log(`体格からの目安つきの結果の画面: ${bodyShots} 通りを測定`);
  console.log(`質問の画面: ${screens} 通りを測定`);
  fails.forEach(f => console.log('  NG ' + f));
  console.log(ng === 0 ? '見た目の確認: 合格' : `見た目の確認: 不合格（NG ${ng} 件）`);
  await browser.close();
  process.exit(ng === 0 ? 0 : 1);
})();
