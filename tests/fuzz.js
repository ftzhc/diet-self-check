// 総当たりの照合：病名 64 通り × 腎臓チェックの有無について、答えを変えながら実際に画面を操作し、
// 画面の結果（DOM）と、DATA のルールから「別に」計算した正解を比べます。
// 使い方: node tests/fuzz.js [1組あたりのランダム回数（省略すると 12）]
const { chromium } = require('playwright');
const path = require('path');
const URL = 'file://' + path.resolve(path.join(__dirname, '..', 'index.html'));
const PER_COMBO = parseInt(process.argv[2] || '12', 10);
const CONSULT = '見直したいところは、医師・管理栄養士と相談しながら進めましょう。';

// ---- 正解の計算（index.html のプログラムとは別に、DATA の先頭のコメントにあるルールから書いたもの） ----
function oracle(DATA, conds, kidney, answers) {
  const condOrder = DATA.conditions.map(c => c.id).filter(id => conds.includes(id));
  const forOf = q => (q.for === 'common' ? ['common'] : [].concat(q.for));
  const active = DATA.questions.filter(q => {
    if (kidney && q.kidney === 'skip') return false;
    if (q.hideIf && q.hideIf.some(id => conds.includes(id))) return false;
    const f = forOf(q);
    return f.includes('common') || f.some(id => conds.includes(id));
  });
  const sections = [{ id: 'common', good: [], review: [] }].concat(condOrder.map(id => ({ id, good: [], review: [] })));
  const cands = [];
  let topHeld = false;
  active.forEach((q, idx) => {
    const opt = q.options[answers[q.id]];
    const f = forOf(q);
    const sec = sections.find(x => x.id === (f.includes('common') ? 'common' : condOrder.find(id => f.includes(id))));
    if (opt.level === 'good') { sec.good.push({ text: q.good, answer: opt.label, tip: null, doctor: false }); return; }
    const doctor = kidney && !!q.kidneyTip;
    const tip = doctor ? q.kidneyTip : ((opt.level === 'mid' && q.midTip) ? q.midTip : q.tip);
    sec.review.push({ text: (opt.level === 'mid' && q.mid) ? q.mid : q.review, answer: opt.label, tip, doctor });
    if (q.top && doctor && !q.kidneyFirst) topHeld = true;
    let boost = 0;
    if (q.boost) for (const id of conds) boost = Math.max(boost, q.boost[id] || 0);
    const score = ((q.priority || 1) + boost) * (opt.level === 'review' ? 2 : 1);
    if ((!doctor || q.kidneyFirst) && tip) cands.push({ idx, tip, score, top: !!q.top, specific: !f.includes('common'), id: q.id });
  });
  cands.sort((a, b) => (b.top - a.top) || (b.score - a.score) || (b.specific - a.specific) || (a.idx - b.idx));
  if (topHeld) cands.length = 0;
  const reviewCount = sections.reduce((n, x) => n + x.review.length, 0);
  let top;
  if (cands.length) top = cands[0].tip;
  else if (reviewCount > 0) top = CONSULT;
  else if (kidney) top = '今回の質問では、見直したいところは見つかりませんでした。';
  else top = '見直したいところは見つかりませんでした。今の食習慣をこのまま続けましょう。';
  return { asked: active.map(q => q.id), sections, top, topId: cands.length ? cands[0].id : null };
}

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  page.on('request', r => { if (!r.url().startsWith('file://') && !r.url().startsWith('data:')) errors.push('外部への通信 ' + r.url()); });
  // 短い待ち時間（1 秒以下）だけを 0 にして、速く回します
  await page.addInitScript(() => { const st = window.setTimeout; window.setTimeout = (fn, ms, ...a) => st(fn, ms > 1000 ? ms : 0, ...a); });
  await page.goto(URL);
  const DATA = await page.evaluate(() => DATA);
  const condIds = DATA.conditions.map(c => c.id);

  // ---- 画面を操作して結果を読む（ページの中で実行） ----
  const runBatch = batch => page.evaluate(async (batch) => {
    const tick = () => new Promise(r => setTimeout(r, 0));
    const $ = s => document.querySelector(s);
    const out = [];
    for (const sc of batch) {
      if ($('[data-action="reset"]')) {   // 「最初からやり直す」は2回押す
        $('[data-action="reset"]').click(); await tick(); await tick();
        $('[data-action="reset"]').click(); await tick(); await tick();
      }
      $('[data-action="start"]').click(); await tick(); await tick();
      for (const c of sc.conds) { $(`[data-action="toggle-cond"][data-id="${c}"]`).click(); await tick(); }
      if (sc.kidney) { $('[data-action="toggle-kidney"]').click(); await tick(); }
      $('[data-action="to-body"]').click(); await tick(); await tick();   // 体格は入れずに進む
      $('[data-action="to-questions"]').click(); await tick(); await tick();
      const asked = [], answers = {}, progress = [];
      let guard = 0;
      while ($('#progressText').textContent !== '結果' && guard++ < 60) {
        const q = DATA.questions.find(x => x.text === $('#qtext').textContent);
        asked.push(q.id); progress.push(($('#progressText [aria-hidden]') || $('#progressText')).textContent);
        let idx;
        if (sc.mode === 'best') idx = q.options.findIndex(o => o.level === 'good');
        else if (sc.mode === 'worst') idx = q.options.findIndex(o => o.level === 'review');
        else if (sc.mode === 'mid') { idx = q.options.findIndex(o => o.level === 'mid'); if (idx < 0) idx = q.options.findIndex(o => o.level === 'review'); }
        else { sc.seed = (sc.seed * 1664525 + 1013904223) >>> 0; idx = sc.seed % q.options.length; }
        answers[q.id] = idx;
        document.querySelectorAll('.btn.option')[idx].click();
        await tick(); await tick(); await tick();
      }
      const items = ul => ul ? Array.from(ul.querySelectorAll('li')).map(li => ({
        mark: li.querySelector('.mark').textContent,
        text: li.querySelector('.main-text').textContent,
        answer: li.querySelector('.answer').textContent.replace(/^回答：/, ''),
        tip: li.querySelector('.tip') ? li.querySelector('.tip').textContent.replace(/^ひと工夫：/, '') : null,
        doctor: !!li.querySelector('.tip.doctor'),
      })) : [];
      const sections = []; let cur = null;
      Array.from($('#screen').children).forEach(el => {
        if (el.classList.contains('section-title')) { cur = { title: el.textContent, note: null, good: [], review: [] }; sections.push(cur); }
        else if (cur && el.classList.contains('section-note')) cur.note = el.textContent;
        else if (cur && el.classList.contains('good-card')) cur.good = items(el.querySelector('ul'));
        else if (cur && el.classList.contains('warn-card')) cur.review = items(el.querySelector('ul'));
      });
      out.push({
        conds: sc.conds, kidney: sc.kidney, mode: sc.mode, asked, answers, progress, sections,
        top: $('.first-card .big') ? $('.first-card .big').textContent : null,
        kidneyCard: $('.kidney-card') ? $('.kidney-card').textContent : null,
        topNotes: Array.from(document.querySelectorAll('.top-note')).map(e => e.textContent),
        chips: Array.from(document.querySelectorAll('.chip')).map(e => e.textContent),
        bodyText: $('#screen').textContent, staff: $('.staff-note') ? $('.staff-note').textContent : null,
        footer: $('#footer').textContent,
        storage: localStorage.length + sessionStorage.length + document.cookie.length,
      });
    }
    return out;
  }, batch);

  // ---- シナリオ：病名 64 通り × 腎臓 2 通り × （全部◎・全部▲・全部軽め＋ランダム） ----
  const scenarios = [];
  let seed = 12345;
  for (let mask = 0; mask < (1 << condIds.length); mask++) {
    const conds = condIds.filter((_, i) => mask & (1 << i));
    for (const kidney of [false, true]) {
      for (const mode of ['best', 'worst', 'mid']) scenarios.push({ conds, kidney, mode, seed: 0 });
      for (let k = 0; k < PER_COMBO; k++) { seed = (seed * 1103515245 + 12345) >>> 0; scenarios.push({ conds, kidney, mode: 'rand', seed }); }
    }
  }

  const fails = []; let n = 0;
  const stats = { 病名の質問: 0, 共通の質問: 0, 相談または見直しなし: 0 };
  const fail = (r, msg) => fails.push(`[${r.conds.join('+') || 'なし'}${r.kidney ? '+腎臓' : ''} ${r.mode}] ${msg}`);
  const titleOf = id => id === 'common' ? '食事の基本（みなさん共通）' : DATA.conditions.find(c => c.id === id).name;
  const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  // 腎臓チェックのときに、結果のどこにも出てはいけない言葉（「増やす」方向に読めるもの）
  const KIDNEY_NG = ['具を多め', 'たんぱく質が足りな', 'たんぱく質のあるもの', '1日2リットル', '小鉢1つ分た', '手のひら1枚分', 'これまでどおりで大丈夫',
    '1品そえ', 'おかずに取り入れ', '野菜の小鉢やサラダ', '生の肉や魚にかえて', 'このまま続けましょう', '乳製品も、おかずにたして', '軽い食事を1〜2回たして'];

  for (let i = 0; i < scenarios.length; i += 150) {
    for (const r of await runBatch(scenarios.slice(i, i + 150))) {
      n++;
      const o = oracle(DATA, r.conds, r.kidney, r.answers);
      const level = id => DATA.questions.find(x => x.id === id).options[r.answers[id]].level;
      // 1) 出た質問・順番・進み具合
      if (!eq(r.asked, o.asked)) fail(r, `質問の順番がちがう: ${r.asked.join(',')} / 正解 ${o.asked.join(',')}`);
      r.progress.forEach((p, k) => { if (p !== `${k + 1}/${o.asked.length}`) fail(r, `進み具合 ${p} が ${k + 1}/${o.asked.length} でない`); });
      // 2) まず1つ
      if (r.top !== o.top) fail(r, `まず1つがちがう: 「${r.top}」/ 正解「${o.top}」(${o.topId})`);
      // 3) 病名ごとの ◎ ▲ と注意書き
      if (r.sections.length !== o.sections.length) fail(r, `区分の数 ${r.sections.length} / 正解 ${o.sections.length}`);
      o.sections.forEach((os, k) => {
        const rs = r.sections[k]; if (!rs) return;
        if (rs.title !== titleOf(os.id)) fail(r, `区分名 ${rs.title} / 正解 ${titleOf(os.id)}`);
        const strip = list => list.map(x => ({ text: x.text, answer: x.answer, tip: x.tip, doctor: x.doctor }));
        if (!eq(strip(rs.good), os.good)) fail(r, `${rs.title} の◎がちがう`);
        if (!eq(strip(rs.review), os.review)) fail(r, `${rs.title} の▲がちがう`);
        if (rs.good.some(x => x.mark !== '◎') || rs.review.some(x => x.mark !== '▲')) fail(r, `${rs.title} の印がちがう`);
        const cond = DATA.conditions.find(c => c.id === os.id);
        if (rs.note !== ((cond && cond.resultNote) || null)) fail(r, `${rs.title} の注意書きがちがう`);
      });
      // 4) 腎臓のルール（プログラムの仕組みによらない安全確認）。文まるごとの一致で調べる
      const shownTips = [r.top].concat(r.sections.flatMap(x => x.review.map(y => y.tip))).filter(Boolean);
      if (r.kidney) {
        if (r.kidneyCard !== DATA.kidney.notice) fail(r, '腎臓のお知らせが出ていない');
        for (const q of DATA.questions) {
          if (q.kidney === 'skip') {
            if (r.asked.includes(q.id)) fail(r, `腎臓チェックなのに ${q.id} を質問した`);
            for (const t of [q.text, q.good, q.mid, q.review, q.tip]) if (t && r.bodyText.includes(t)) fail(r, `腎臓チェックなのに ${q.id} の文が出ている`);
          }
          if (q.kidneyTip && q.tip !== q.kidneyTip && shownTips.includes(q.tip)) fail(r, `腎臓チェックなのに ${q.id} のふつうのひと工夫が出ている`);
          if (q.kidneyTip && q.midTip && shownTips.includes(q.midTip)) fail(r, `腎臓チェックなのに ${q.id} の midTip が出ている`);
          if (q.kidneyTip && !q.kidneyFirst && r.top === q.kidneyTip) fail(r, `kidneyFirst のない腎臓向けの文が「まず1つ」に選ばれている (${q.id})`);
        }
        const body = r.bodyText.replace(DATA.kidney.notice, '');
        for (const w of KIDNEY_NG) if (body.includes(w)) fail(r, `腎臓チェックなのに「${w}」が出ている`);
        // 低アルブミン血症＋腎臓：食事量・体重が▲なら、必ず「相談しながら」の文
        if (r.conds.includes('alb') && ['alb_amount', 'alb_weight'].some(id => level(id) !== 'good') && r.top !== CONSULT) fail(r, '低アルブミン＋腎臓で食事量・体重が▲なのに、まず1つが「相談しながら」でない');
      } else {
        if (r.kidneyCard) fail(r, '腎臓チェックなしなのにお知らせが出ている');
        for (const q of DATA.questions) if (q.kidneyTip && q.kidneyTip !== q.tip && shownTips.includes(q.kidneyTip)) fail(r, `腎臓チェックなしなのに ${q.id} の腎臓向けの文が出ている`);
        // 低アルブミン血症：食事量・体重が▲なら、必ずそれが「まず1つ」
        if (r.conds.includes('alb')) {
          const bad = ['alb_amount', 'alb_weight'].filter(id => level(id) !== 'good');
          if (bad.length && !bad.map(id => DATA.questions.find(x => x.id === id).tip).includes(r.top)) fail(r, '低アルブミンの食事量・体重が▲なのに、まず1つが別の項目');
        }
      }
      // 5) 出さない質問、上の注意書き、病名の表示
      for (const q of DATA.questions) if (q.hideIf && q.hideIf.some(id => r.conds.includes(id)) && r.asked.includes(q.id)) fail(r, `hideIf の質問 ${q.id} が出ている`);
      if (!eq(r.topNotes, DATA.conditions.filter(c => r.conds.includes(c.id) && c.topNote).map(c => c.topNote))) fail(r, '上の注意書きがちがう');
      const wantChips = (r.conds.length ? DATA.conditions.filter(c => r.conds.includes(c.id)).map(c => c.name) : ['病名の選択なし']).concat(r.kidney ? [DATA.kidney.label] : []);
      if (!eq(r.chips, wantChips)) fail(r, `病名の表示がちがう: ${r.chips.join(',')}`);
      // 6) 決まりの表示、保存なし、点数やランクの表現なし
      if (r.staff !== DATA.meta.staffNote) fail(r, 'スタッフに見せてくださいの文がない');
      for (const t of ['このチェックは診断ではありません', '最終更新日：' + DATA.meta.lastUpdated, '医師・管理栄養士確認：' + DATA.meta.reviewed]) if (!r.footer.includes(t)) fail(r, `下の表示がない: ${t}`);
      if (r.storage !== 0) fail(r, '保存領域に何か書かれている');
      if (/\d+\s*点|ランク|評価[A-E]|不合格|ダメ|悪い/.test(r.bodyText)) fail(r, '点数・ランクなどの表現がある');
      if (o.topId == null) stats['相談または見直しなし']++;
      else if (DATA.questions.find(q => q.id === o.topId).for === 'common') stats['共通の質問']++; else stats['病名の質問']++;
    }
  }
  console.log(`実行 ${n} 件 / 不一致 ${fails.length} 件`);
  console.log('まず1つの内訳:', JSON.stringify(stats));
  fails.slice(0, 40).forEach(f => console.log('  NG ' + f));
  console.log('エラー:', errors.length ? errors.slice(0, 5) : 'なし');
  const ok = fails.length === 0 && errors.length === 0;
  console.log(ok ? '総当たりの照合: 合格' : '総当たりの照合: 不合格');
  await browser.close();
  process.exit(ok ? 0 : 1);
})();
