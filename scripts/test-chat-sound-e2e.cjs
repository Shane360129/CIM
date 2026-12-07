// 聊天室提示音的瀏覽器驗收：設定 → 通知 →「提示音」可以選八種、點了會試聽並記住；來新訊息時響的是選的那一種；
// 音效開關關掉就不響；每一種聲音實際合成出來不是無聲、不會太大聲（破音）、不會太長。
// 需要 Playwright。用法：rm -rf .wrangler/state && npm run dev，另開終端機：node scripts/test-chat-sound-e2e.cjs
const { chromium } = require('playwright');
(async () => {
  const B = 'http://localhost:8787';
  const j = async (p, b, t, m) => (await fetch(B + p, { method: m || (b ? 'POST' : 'GET'), headers: { 'content-type': 'application/json', ...(t ? { authorization: 'Bearer ' + t } : {}) }, body: b ? JSON.stringify(b) : undefined })).json();
  for (let i = 0; i < 40; i++) { try { await j('/api/app-info'); break; } catch { await new Promise((r) => setTimeout(r, 1000)); } }
  const u = 'sd' + (Date.now() % 100000);
  const a = await j('/api/register', { username: u + 'a', password: 'pass123456', displayName: '小晴' });
  if (!a.token) { console.log('SCRIPT ERROR 註冊失敗（要用乾淨的資料庫）：' + JSON.stringify(a)); process.exit(1); }
  await j('/api/admin/settings', { inviteCode: 'inv-' + u }, a.token, 'PATCH');
  const b = await j('/api/register', { username: u + 'b', password: 'pass123456', displayName: '阿耕', inviteCode: 'inv-' + u });
  const dm = (await j('/api/conversations', { type: 'dm', userId: b.user.id }, a.token)).conversation;
  const br = await chromium.launch(); let fails = 0; const errs = [];
  const ok = (l, c, extra) => { if (!c) fails++; console.log((c ? 'PASS ' : 'FAIL ') + l + (!c && extra !== undefined ? '  →  ' + (typeof extra === 'string' ? extra : JSON.stringify(extra)) : '')); };
  const p = await (await br.newContext({ viewport: { width: 1100, height: 800 } })).newPage();
  p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error' && !/WebSocket|ERR_/.test(m.text())) errs.push(m.text()); });
  // 數一數合成了幾個音（每個音一個振盪器），記下頻率：不用真的聽也知道響的是哪一種
  await p.addInitScript(() => {
    window.__osc = [];
    const C = window.AudioContext || window.webkitAudioContext, make = C.prototype.createOscillator;
    C.prototype.createOscillator = function () { const o = make.call(this), set = o.frequency.setValueAtTime.bind(o.frequency); o.frequency.setValueAtTime = (v, t) => { window.__osc.push(Math.round(v)); return set(v, t); }; return o; };
  });
  await p.goto(B + '/'); await p.evaluate((t) => localStorage.setItem('cim_token', t), a.token);
  const open = async () => { await p.goto(B + '/'); await p.waitForSelector('.nav-btn[data-tab=settings]', { timeout: 15000 }); await p.waitForTimeout(800); await p.click('.nav-btn[data-tab=settings]'); await p.waitForTimeout(300); };
  const row = () => p.locator('#settings-body .set-item', { hasText: '提示音' });
  const osc = async () => { const v = await p.evaluate(() => window.__osc.splice(0)); return v; };
  await open();
  ok('設定的「通知」裡有「提示音」，預設是叮咚', (await row().count()) === 1 && /叮咚/.test(await row().innerText()), await row().allInnerTexts());
  await row().click(); await p.waitForSelector('.modal-tf', { timeout: 3000 }).catch(() => {});
  const names = await p.locator('.modal-tf .tf-name').allTextContents();
  ok('點開有八種可以選 → ' + names.join('、'), names.length === 8 && names[0] === '叮咚（預設）' && names.includes('鈴鐺') && names.includes('輕敲'), names);
  await osc();
  await p.click('.modal-tf [data-sound=bell]'); await p.waitForTimeout(200);
  let o = await osc();
  ok('點「鈴鐺」：馬上試聽（合成 3 個音）、打勾、設定頁那一列變成鈴鐺、記在這台裝置上', o.length === 3 && o[0] === 1319 && (await p.locator('.modal-tf [data-sound=bell]').getAttribute('aria-checked')) === 'true' && /鈴鐺/.test(await row().innerText()) && (await p.evaluate(() => localStorage.getItem('cim_sound_key'))) === 'bell', o);
  await p.click('.modal-tf [data-sound=bell]'); await p.waitForTimeout(200); o = await osc();
  ok('再點一次已經選的：再播一次', o.length === 3, o);
  await p.screenshot({ path: (process.argv[2] || '.') + '/chat-sound-picker.png' });
  await p.click('.modal-tf .btn-primary'); await p.waitForTimeout(200);
  ok('按「完成」關掉', (await p.locator('.modal-tf').count()) === 0);
  await open();
  ok('重新整理之後還是鈴鐺', /鈴鐺/.test(await row().innerText()));
  // 對方傳訊息來：響的是選的那一種
  await osc(); await j(`/api/conversations/${dm.id}/messages`, { type: 'text', content: '吃飽沒' }, b.token); await p.waitForTimeout(900); o = await osc();
  ok('對方傳訊息來：響的是鈴鐺', o.length === 3 && o[0] === 1319, o);
  // 關掉音效：不響；再打開：播選的那一種當作確認
  const sw = p.locator('#settings-body .set-item', { hasText: '新訊息音效' }).locator('.switch');
  await sw.click(); await p.waitForTimeout(150); await osc();
  await j(`/api/conversations/${dm.id}/messages`, { type: 'text', content: '在嗎' }, b.token); await p.waitForTimeout(900); o = await osc();
  ok('「新訊息音效」關掉：來訊息不響', o.length === 0, o);
  await row().click(); await p.waitForSelector('.modal-tf', { timeout: 3000 }).catch(() => {});
  ok('音效關著時打開選單：提醒要先打開才會響', /現在是關的/.test(await p.locator('.modal-tf').innerText()));
  await p.click('.modal-tf [data-sound=knock]'); await p.waitForTimeout(150); o = await osc();
  ok('音效關著也能試聽、選別的（輕敲，2 個音）', o.length === 2 && /輕敲/.test(await row().innerText()), o);
  await p.click('.modal-tf .btn-primary'); await sw.click(); await p.waitForTimeout(200); o = await osc();
  ok('再打開音效：播一次選的那一種', o.length === 2 && o[0] === 380, o);
  // 存的是不認得的名字（例如以後拿掉某一種）：回到叮咚，不會壞
  await p.evaluate(() => localStorage.setItem('cim_sound_key', 'nope')); await open(); await osc();
  await p.evaluate(() => ding()); o = await osc();
  ok('存的提示音不認得：用叮咚（跟原本一樣的兩個音 988、784）', /叮咚/.test(await row().innerText()) && o.join() === '988,784', o);
  // 每一種實際合成出來量一量：不是無聲、不會破音、不會太長
  const m = await p.evaluate(async () => {
    const out = [];
    for (const s of SOUNDS) {
      const sr = 44100, ctx = new OfflineAudioContext(1, sr * 2, sr), len = playSound(ctx, s.key, 0), d = (await ctx.startRendering()).getChannelData(0);
      let peak = 0, sum = 0, last = 0; for (let i = 0; i < d.length; i++) { const v = Math.abs(d[i]); if (v > peak) peak = v; sum += v * v; if (v > 0.002) last = i; }
      out.push({ key: s.key, name: s.name, len: +len.toFixed(2), peak: +peak.toFixed(3), heard: +(last / sr).toFixed(2) });
    }
    return out;
  });
  for (const s of m) ok(`${s.name}：長 ${s.len} 秒、最大音量 ${s.peak}（1 會破音）`, s.peak > 0.05 && s.peak < 0.6 && s.len <= 1 && s.heard > 0.03 && s.heard <= s.len + 0.06, s);
  ok('沒有程式錯誤', errs.length === 0, errs.slice(0, 5));
  console.log(fails ? `\n有 ${fails} 項沒過` : '\n全部通過');
  await br.close(); process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('SCRIPT ERROR ' + (e && e.stack || e)); process.exit(1); });
