#!/usr/bin/env node
// 我的行事曆（外部 iCal）的 API 測試：連結、網址檢查、網址不外流、聊天室開放與權限、離開聊天室、取消連結。
// 腳本自己開一個假的行事曆伺服器（模擬 LINE 行事曆 bot 的 exportIcal），不連任何外部網站。
// 用法：rm -rf .wrangler/state && npx wrangler dev --var EXT_CAL_TEST_PORT:8899
//       另開終端機：npm run test:extcal（要乾淨的資料庫；EXT_CAL_PORT 可改假伺服器的埠）
import http from 'node:http';

const B = process.env.BASE_URL || 'http://127.0.0.1:8787';
const PORT = Number(process.env.EXT_CAL_PORT || 8899);
const PASS = 'p-' + crypto.randomUUID();
const UID = 'U' + crypto.randomUUID().replace(/-/g, '').slice(0, 20); // 假的行事曆 uid／token：不能出現在任何回應裡
const TOKEN = crypto.randomUUID();
const SECRET_NOTE = '私人備註-' + crypto.randomUUID().slice(0, 8);

const pad = (n) => String(n).padStart(2, '0');
const twDay = (offset) => {
  const d = new Date(Date.now() + 8 * 3600e3 + offset * 86400e3);
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}`;
};
let titles = { soon: '牙醫回診', trip: '花蓮兩天' };
const ics = () => [
  'BEGIN:VCALENDAR', 'VERSION:2.0',
  'BEGIN:VEVENT', `SUMMARY:${titles.soon}`, `DESCRIPTION:${SECRET_NOTE}`,
  `DTSTART;TZID=Asia/Taipei:${twDay(1)}T143000`, `DTEND;TZID=Asia/Taipei:${twDay(1)}T153000`, 'END:VEVENT',
  'BEGIN:VEVENT', `SUMMARY:${titles.trip}`, `DTSTART;VALUE=DATE:${twDay(3)}`, `DTEND;VALUE=DATE:${twDay(5)}`, 'END:VEVENT',
  'BEGIN:VEVENT', 'SUMMARY:昨天的事', `DTSTART;VALUE=DATE:${twDay(-1)}`, 'END:VEVENT',
  'BEGIN:VEVENT', 'SUMMARY:半年後的事', `DTSTART;VALUE=DATE:${twDay(200)}`, 'END:VEVENT',
  'END:VCALENDAR',
].join('\r\n');

const hits = {};
const mock = http.createServer((req, res) => {
  const u = new URL(req.url, `http://127.0.0.1:${PORT}`);
  hits[u.pathname] = (hits[u.pathname] || 0) + 1;
  if (u.pathname === '/ok') {
    if (u.searchParams.get('uid') !== UID || u.searchParams.get('token') !== TOKEN) { res.writeHead(403); res.end('Invalid token'); return; }
    if (u.searchParams.has('start') || u.searchParams.has('days')) { res.writeHead(500); res.end('start/days 應該被拿掉'); return; }
    res.writeHead(200, { 'content-type': 'text/calendar; charset=utf-8' });
    res.end(ics());
  } else if (u.pathname === '/redirect') {
    res.writeHead(302, { location: `http://127.0.0.1:${PORT}/ok?uid=${UID}&token=${TOKEN}` });
    res.end();
  } else if (u.pathname === '/big') {
    res.writeHead(200, { 'content-type': 'text/calendar' });
    res.end('BEGIN:VCALENDAR\r\n' + 'X-PAD:' + 'x'.repeat(1_200_000) + '\r\nEND:VCALENDAR');
  } else if (u.pathname === '/html') {
    res.writeHead(200, { 'content-type': 'text/html' });
    res.end('<html>not a calendar</html>');
  } else { res.writeHead(404); res.end(); }
});
await new Promise((r) => mock.listen(PORT, '127.0.0.1', r));

const j = async (path, body, token, method) => {
  const r = await fetch(B + path, {
    method: method || (body ? 'POST' : 'GET'),
    headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await r.text();
  let data = {};
  try { data = JSON.parse(text); } catch {}
  return { status: r.status, data, text };
};
let pass = 0;
let fail = 0;
const check = (label, ok, extra) => {
  if (ok) pass++; else fail++;
  console.log(`${ok ? '✅' : '❌'} ${label}${!ok && extra !== undefined ? '  →  ' + (typeof extra === 'string' ? extra : JSON.stringify(extra)).slice(0, 400) : ''}`);
};
const leaks = (r) => r.text.includes(UID) || r.text.includes(TOKEN);
const url = (path = '/ok', q = `uid=${UID}&token=${TOKEN}`) => `http://127.0.0.1:${PORT}${path}?${q}`;

try {
  const info = await j('/api/app-info');
  if (!info.data.firstRun) { console.log('SCRIPT ERROR 要用乾淨的資料庫'); process.exit(1); }
  const u = 'ec' + (Date.now() % 100000);
  const A = (await j('/api/register', { username: u + 'a', password: PASS, displayName: '小晴' })).data;
  await j('/api/admin/settings', { inviteCode: 'inv-' + u }, A.token, 'PATCH');
  const Bu = (await j('/api/register', { username: u + 'b', password: PASS, displayName: '阿耕', inviteCode: 'inv-' + u })).data;
  const C = (await j('/api/register', { username: u + 'c', password: PASS, displayName: '路人', inviteCode: 'inv-' + u })).data;
  const G = (await j('/api/conversations', { type: 'group', name: '家族群', memberIds: [Bu.user.id, C.user.id] }, A.token)).data.conversation;
  const G2 = (await j('/api/conversations', { type: 'group', name: '只有阿耕', memberIds: [Bu.user.id] }, A.token)).data.conversation;
  const memo = (await j('/api/conversations', { type: 'dm', userId: A.user.id }, A.token)).data.conversation;
  await j(`/api/conversations/${G.id}/leave`, {}, C.token); // C 離開家族群：之後要看不到
  check('準備：A、B、C 三個帳號，家族群（A、B）、只有阿耕（A、B）、A 的記事本', A.token && Bu.token && G && G2 && memo);

  // ---------- 連結：網址檢查 ----------
  let r = await j('/api/ext-calendar', null, A.token);
  check('還沒連結：linked=false', r.status === 200 && r.data.linked === false, r.data);
  for (const [label, bad] of [
    ['別的網站', 'https://evil.example.com/exportIcal?uid=a&token=b'],
    ['http（不是 https）', 'http://x.cloudfunctions.net/exportIcal?uid=a'],
    ['內網 IP', 'https://127.0.0.1/x'],
    ['本機但不是測試埠', `http://127.0.0.1:${PORT + 1}/ok`],
    ['空白', ''],
  ]) {
    r = await j('/api/ext-calendar', { url: bad }, A.token, 'PUT');
    check(`拒絕網址：${label} → 400`, r.status === 400, r);
  }
  r = await j('/api/ext-calendar', { url: url('/ok', `uid=${UID}&token=wrong`) }, A.token, 'PUT');
  check('token 不對：400，提示到 LINE 重新匯出，而且沒有存起來', r.status === 400 && r.data.error.includes('匯出')
    && (await j('/api/ext-calendar', null, A.token)).data.linked === false, r);
  const okBefore = hits['/ok'] || 0;
  for (const [label, path, code] of [['轉址（不跟）', '/redirect', 502], ['超過 1MB', '/big', 400], ['不是 .ics', '/html', 400]]) {
    r = await j('/api/ext-calendar', { url: url(path) }, A.token, 'PUT');
    check(`拒絕：${label} → ${code}`, r.status === code, r);
  }
  check('轉址沒有被跟過去（轉址的目標 /ok 沒有多被讀）', (hits['/ok'] || 0) === okBefore && hits['/redirect'] === 1, hits);

  r = await j('/api/ext-calendar', { url: url('/ok', `uid=${UID}&token=${TOKEN}&start=2026-05-01&days=31`) }, A.token, 'PUT');
  check('連結成功：讀到 4 筆（start／days 已拿掉）', r.status === 200 && r.data.linked && r.data.count === 4, r);
  check('回給本人的網址是遮蔽版：沒有 uid 和 token', r.status === 200 && !leaks(r) && r.data.url.includes(`127.0.0.1:${PORT}/ok`), r.data);
  r = await j('/api/ext-calendar', null, A.token);
  check('重新打開設定：一樣是遮蔽版', !leaks(r) && r.data.linked, r.data);

  // ---------- 自己在聊天室看得到；別人看不到 ----------
  r = await j(`/api/conversations/${G.id}/ext-calendar`, null, A.token);
  const mine = r.data.calendars && r.data.calendars.find((c) => c.mine);
  check('A 在家族群：看得到自己的 2 筆（昨天和 90 天後的不顯示），還沒開放', r.status === 200 && mine && mine.events.length === 2
    && mine.sharedHere === false && mine.events[0].title === titles.soon, r.data);
  check('A 自己看得到說明', mine && mine.events[0].description === SECRET_NOTE, mine && mine.events[0]);
  check('跨天的全天行程：結束日正確（DTEND 減一天）', mine && mine.events[1].allDay && mine.events[1].endDate > mine.events[1].startDate, mine && mine.events[1]);
  r = await j(`/api/conversations/${memo.id}/ext-calendar`, null, A.token);
  check('A 的記事本也看得到自己的行程', r.status === 200 && r.data.calendars.length === 1, r.data);
  r = await j(`/api/conversations/${G.id}/ext-calendar`, null, Bu.token);
  check('B（沒開放前）：家族群裡看不到 A 的行程', r.status === 200 && r.data.calendars.length === 0 && !r.text.includes(titles.soon), r.data);
  r = await j(`/api/conversations/${G.id}/ext-calendar`, null, C.token);
  check('C（已經不是成員）：打不開家族群的行事曆', r.status === 403 || r.status === 404, r.status);
  r = await j(`/api/conversations/${G.id}/ext-calendar`, { on: true }, Bu.token, 'PUT');
  check('B 沒連結行事曆：不能開放（400）', r.status === 400, r);
  r = await j(`/api/conversations/${G.id}/ext-calendar`, { on: true }, C.token, 'PUT');
  check('C 不是成員：不能對家族群開放', r.status === 403 || r.status === 404, r.status);

  // ---------- 開放給家族群 ----------
  r = await j(`/api/conversations/${G.id}/ext-calendar`, { on: true }, A.token, 'PUT');
  check('A 開放給家族群', r.status === 200 && r.data.shares.includes(G.id) && !leaks(r), r.data);
  const msgs = (await j(`/api/conversations/${G.id}/messages?limit=50`, null, Bu.token)).data.messages || [];
  check('家族群出現系統訊息「開放了自己的行事曆」', msgs.some((m) => m.type === 'system' && m.content.includes('開放了自己的行事曆')), msgs.map((m) => m.content));
  r = await j(`/api/conversations/${G.id}/ext-calendar`, null, Bu.token);
  const shared = r.data.calendars && r.data.calendars.find((c) => c.ownerId === A.user.id);
  check('B 在家族群看得到 A 的行程（標題和時間）', shared && !shared.mine && shared.events.length === 2 && shared.events[0].startTime === '14:30', r.data);
  check('B 看不到說明、錯誤訊息、開放設定，回應裡也沒有網址', shared && !('description' in shared.events[0]) && !('error' in shared)
    && !('sharedHere' in shared) && !r.text.includes(SECRET_NOTE) && !leaks(r), shared);
  r = await j(`/api/conversations/${G2.id}/ext-calendar`, null, Bu.token);
  check('B 在「只有阿耕」群（沒開放）：看不到', r.status === 200 && r.data.calendars.length === 0, r.data);
  r = await j('/api/ext-calendar', null, Bu.token);
  check('B 的設定：自己沒連結（看不到 A 的）', r.data.linked === false && !leaks(r), r.data);
  r = await j('/api/admin/export', null, A.token);
  check('管理員備份：沒有網址、也沒有行程說明', r.status === 200 && !leaks(r) && !r.text.includes(SECRET_NOTE));

  // ---------- 同步 ----------
  const before = hits['/ok'];
  r = await j('/api/ext-calendar/refresh', null, A.token, 'POST');
  check('剛讀過又按同步：20 秒內不重讀（不會一直打 LINE bot）', r.status === 200 && hits['/ok'] === before, { before, now: hits['/ok'] });
  r = await j('/api/ext-calendar', { url: url() }, A.token, 'PUT');
  check('剛讀過又重新連結：429 請稍後', r.status === 429, r);

  // ---------- 取消開放、離開聊天室 ----------
  r = await j(`/api/conversations/${G.id}/ext-calendar`, { on: false }, A.token, 'PUT');
  check('A 取消開放', r.status === 200 && !r.data.shares.includes(G.id), r.data);
  r = await j(`/api/conversations/${G.id}/ext-calendar`, null, Bu.token);
  check('取消後 B 看不到', r.data.calendars.length === 0, r.data);
  await j(`/api/conversations/${G2.id}/ext-calendar`, { on: true }, A.token, 'PUT');
  check('A 開放給「只有阿耕」群，B 看得到', (await j(`/api/conversations/${G2.id}/ext-calendar`, null, Bu.token)).data.calendars.length === 1);
  await j(`/api/conversations/${G2.id}/leave`, {}, A.token);
  r = await j(`/api/conversations/${G2.id}/ext-calendar`, null, Bu.token);
  check('A 離開那個群：B 就看不到了', r.status === 200 && r.data.calendars.length === 0, r.data);
  r = await j('/api/ext-calendar', null, A.token);
  check('A 的設定裡也不再列出那個群', !r.data.shares.includes(G2.id), r.data);

  // ---------- 取消連結 ----------
  await j(`/api/conversations/${G.id}/ext-calendar`, { on: true }, A.token, 'PUT');
  r = await j('/api/ext-calendar', null, A.token, 'DELETE');
  check('取消連結：linked=false', r.status === 200 && r.data.linked === false, r.data);
  r = await j(`/api/conversations/${G.id}/ext-calendar`, null, Bu.token);
  check('取消連結後：開放一起取消，B 看不到', r.data.calendars.length === 0, r.data);
  r = await j(`/api/conversations/${G.id}/ext-calendar`, null, A.token);
  check('A 自己也看不到了（linked=false）', r.data.linked === false && r.data.calendars.length === 0, r.data);
  r = await j('/api/ext-calendar/refresh', null, A.token, 'POST');
  check('沒連結時按同步：404', r.status === 404, r.status);
  r = await j('/api/ext-calendar', null, null);
  check('沒登入：401', r.status === 401, r.status);
} catch (e) {
  fail++;
  console.log('❌ 腳本中斷：' + (e.stack || e.message));
} finally {
  mock.close();
}
console.log(`\n結果：${pass} 通過，${fail} 失敗`);
process.exit(fail ? 1 : 0);
