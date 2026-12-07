#!/usr/bin/env node
// 聊天室旅程的 API 測試：權限（成員看得到、能編輯；非成員看不到；刪除／移動只有建立者）、
// 多人同時編輯不互相蓋掉（行李、記帳三方合併；筆記、行程衝突 409）、移進／移出聊天室、系統訊息、
// 建立者離開聊天室、聊天室沒人時旅程變回個人旅程、個人旅程分享照舊、批次建立、備份。
// 用法：rm -rf .wrangler/state && npm run dev，另開終端機：npm run test:trips（要乾淨的資料庫）
const B = process.env.BASE_URL || 'http://127.0.0.1:8787';
const PASS = 'p-' + crypto.randomUUID(); // 測試帳號的密碼每次隨機產生
const j = async (path, body, token, method) => {
  const r = await fetch(B + path, {
    method: method || (body ? 'POST' : 'GET'),
    headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: r.status, data: await r.json().catch(() => ({})) };
};
let pass = 0;
let fail = 0;
const check = (label, ok, extra) => {
  if (ok) pass++; else fail++;
  console.log(`${ok ? '✅' : '❌'} ${label}${!ok && extra !== undefined ? '  →  ' + (typeof extra === 'string' ? extra : JSON.stringify(extra)) : ''}`);
};

const TEXT = `旅程：京都三日
出發：2026/12/20
天數：3

Day 1
10:00 清水寺 @京都 https://maps.app.goo.gl/AbCdEf123 // 早點去
14:00 錦市場 @京都

想去：
- 伏見稻荷 @京都`;

const info = await j('/api/app-info');
if (!info.data.firstRun) { console.log('SCRIPT ERROR 要用乾淨的資料庫（rm -rf .wrangler/state 後重開 npm run dev）'); process.exit(1); }
const u = 'ct' + (Date.now() % 100000);
const A = (await j('/api/register', { username: u + 'a', password: PASS, displayName: '小晴' })).data;
await j('/api/admin/settings', { inviteCode: 'inv-' + u }, A.token, 'PATCH');
const Bu = (await j('/api/register', { username: u + 'b', password: PASS, displayName: '阿耕', inviteCode: 'inv-' + u })).data;
const C = (await j('/api/register', { username: u + 'c', password: PASS, displayName: '路人', inviteCode: 'inv-' + u })).data;
const G = (await j('/api/conversations', { type: 'group', name: '京都小隊', memberIds: [Bu.user.id] }, A.token)).data.conversation;
check('準備：三個帳號、A 和 B 的群組', A.token && Bu.token && C.token && G && G.id, { A: !!A.token, G });

const sysMsgs = async (token) => ((await j(`/api/conversations/${G.id}/messages?limit=100`, null, token)).data.messages || [])
  .filter((m) => m.type === 'system');
const tripOf = async (token, id) => j(`/api/trips/${id}`, null, token);
const listIds = async (token) => ((await j('/api/trips', null, token)).data.trips || []).map((t) => t.id);

// ---------- 建立在聊天室、權限 ----------
let r = await j('/api/trips', { text: TEXT, conversationId: G.id }, A.token);
const T = r.data.trip;
check('A 在群組裡建立旅程：屬於這個聊天室、A 可以編輯也是建立者', r.status === 200 && T.conversationId === G.id && T.canEdit && T.isOwner && T.planRev === 0, r);
check('Google 地圖短網址：存在行程項目上', T.plan.days[0].items.some((it) => it.title === '清水寺' && it.mapUrl === 'https://maps.app.goo.gl/AbCdEf123'), T.plan.days[0].items);
let sys = await sysMsgs(Bu.token);
check('群組裡出現系統訊息，點了可以打開旅程（meta.trip）', sys.some((m) => m.content.includes('新增了旅程') && m.meta && m.meta.trip === T.id), sys);
check('B（成員）的旅程清單看得到', (await listIds(Bu.token)).includes(T.id));
r = await tripOf(Bu.token, T.id);
check('B 打開旅程：可以編輯、但不是建立者', r.status === 200 && r.data.trip.canEdit === true && r.data.trip.isOwner === false, r.data.trip && { canEdit: r.data.trip.canEdit, isOwner: r.data.trip.isOwner });
check('C（不是成員）看不到：清單沒有、直接打開 404', !(await listIds(C.token)).includes(T.id) && (await tripOf(C.token, T.id)).status === 404);
r = await j(`/api/trips/${T.id}`, { notes: '偷改' }, C.token, 'PATCH');
check('C 改不了（404）', r.status === 404, r);
r = await j('/api/trips', { text: TEXT, conversationId: G.id }, C.token);
check('C 不能在別人的群組建立旅程', r.status === 404 || r.status === 403, r);

// ---------- 行程同時修改：版本號 ----------
let cur = (await tripOf(Bu.token, T.id)).data.trip;
const planB = JSON.parse(JSON.stringify(cur.plan));
planB.days[0].title = '清水寺與錦市場';
r = await j(`/api/trips/${T.id}`, { plan: planB, planRev: cur.planRev }, Bu.token, 'PATCH');
check('B 改行程（帶目前的版本號）：成功、版本號 +1', r.status === 200 && r.data.trip.planRev === cur.planRev + 1 && r.data.trip.plan.days[0].title === '清水寺與錦市場', r.data.trip && r.data.trip.planRev);
const planA = JSON.parse(JSON.stringify(cur.plan));
planA.days[0].title = 'A 的舊版本';
r = await j(`/api/trips/${T.id}`, { plan: planA, planRev: cur.planRev }, A.token, 'PATCH');
check('A 拿舊版本改行程：409，說是阿耕剛改過，B 的修改沒被蓋掉', r.status === 409 && r.data.error.includes('阿耕')
  && (await tripOf(A.token, T.id)).data.trip.plan.days[0].title === '清水寺與錦市場', r);
r = await j(`/api/trips/${T.id}`, { title: '改名但版本舊', planRev: cur.planRev }, A.token, 'PATCH');
check('改名稱也檢查版本號', r.status === 409, r);
cur = (await tripOf(A.token, T.id)).data.trip;
r = await j(`/api/trips/${T.id}/replan`, { addText: '想吃：湯豆腐 @京都', planRev: cur.planRev - 1 }, A.token);
check('重新規劃也檢查版本號（舊的 → 409）', r.status === 409, r);
r = await j(`/api/trips/${T.id}/replan`, { addText: '想吃：湯豆腐 @京都', planRev: cur.planRev }, A.token);
check('重新規劃（版本號對）：成功、版本號 +1、清水寺的地圖連結還在', r.status === 200 && r.data.trip.planRev === cur.planRev + 1
  && r.data.trip.plan.days.flatMap((d) => d.items).some((it) => it.mapUrl), r.data.trip && r.data.trip.planRev);
r = await j(`/api/trips/${T.id}`, { title: '沒帶版本號的舊版畫面' }, A.token, 'PATCH');
check('舊版畫面沒帶版本號：照舊直接存（相容）', r.status === 200 && r.data.trip.title === '沒帶版本號的舊版畫面', r);
sys = (await sysMsgs(A.token)).filter((m) => m.content.includes('阿耕') && /更新了|重新規劃/.test(m.content));
const before = sys.length;
cur = (await tripOf(Bu.token, T.id)).data.trip;
await j(`/api/trips/${T.id}`, { plan: cur.plan, planRev: cur.planRev }, Bu.token, 'PATCH');
sys = (await sysMsgs(A.token)).filter((m) => m.content.includes('阿耕') && /更新了|重新規劃/.test(m.content));
check('同一個人 10 分鐘內連續改：聊天室只說一次「更新了行程」', before === 1 && sys.length === 1, { before, after: sys.length });

// ---------- 行李、記帳：三方合併 ----------
await j(`/api/trips/${T.id}`, { packing: { checked: { 護照: true }, extra: [] }, packingBase: { checked: {}, extra: [] } }, A.token, 'PATCH');
r = await j(`/api/trips/${T.id}`, { packing: { checked: { 充電器: true }, extra: ['雨傘'] }, packingBase: { checked: {}, extra: [] } }, Bu.token, 'PATCH');
check('兩個人同時勾行李（都從空的開始）：兩邊的勾選都留著', r.status === 200 && r.data.trip.packing.checked.護照 && r.data.trip.packing.checked.充電器
  && r.data.trip.packing.extra.includes('雨傘'), r.data.trip && r.data.trip.packing);
r = await j(`/api/trips/${T.id}`, { packing: { checked: {}, extra: [] }, packingBase: { checked: { 護照: true }, extra: [] } }, A.token, 'PATCH');
check('取消勾選也是只改自己動到的那一項', r.status === 200 && !r.data.trip.packing.checked.護照 && r.data.trip.packing.checked.充電器 && r.data.trip.packing.extra.includes('雨傘'), r.data.trip && r.data.trip.packing);
const e1 = { id: 'e1', title: '拉麵', amount: 1000, currency: 'JPY', cat: '餐飲', day: 1 };
const e2 = { id: 'e2', title: '巴士', amount: 230, currency: 'JPY', cat: '交通', day: 1 };
await j(`/api/trips/${T.id}`, { expenses: { items: [e1], rates: {}, people: 0 }, expensesBase: { items: [], rates: {}, people: 0 } }, A.token, 'PATCH');
r = await j(`/api/trips/${T.id}`, { expenses: { items: [e2], rates: {}, people: 2 }, expensesBase: { items: [], rates: {}, people: 0 } }, Bu.token, 'PATCH');
check('兩個人同時記帳：兩筆都在、B 改的人數也套用', r.status === 200 && r.data.trip.expenses.items.map((x) => x.id).join() === 'e1,e2' && r.data.trip.expenses.people === 2, r.data.trip && r.data.trip.expenses);

// ---------- 筆記：衝突 ----------
r = await j(`/api/trips/${T.id}`, { notes: '航班 BR178', notesBase: '' }, A.token, 'PATCH');
check('A 寫筆記', r.status === 200 && r.data.trip.notes === '航班 BR178', r);
r = await j(`/api/trips/${T.id}`, { notes: '訂房代號 X1', notesBase: '' }, Bu.token, 'PATCH');
check('B 從舊的筆記改：409（不會蓋掉 A 寫的）', r.status === 409 && (await tripOf(A.token, T.id)).data.trip.notes === '航班 BR178', r);
r = await j(`/api/trips/${T.id}`, { notes: '航班 BR178\n訂房代號 X1', notesBase: '', force: true }, Bu.token, 'PATCH');
check('B 確認要覆蓋（force）：成功', r.status === 200 && r.data.trip.notes.includes('X1'), r);

// ---------- 只有建立者能做的事 ----------
r = await j(`/api/trips/${T.id}`, null, Bu.token, 'DELETE');
check('B 不能刪除（403）', r.status === 403, r);
r = await j(`/api/trips/${T.id}`, { conversationId: null }, Bu.token, 'PATCH');
check('B 不能把旅程移出聊天室（403）', r.status === 403, r);
r = await j(`/api/trips/${T.id}`, { shared: true }, A.token, 'PATCH');
check('聊天室旅程不能另外「分享給大家」（400）', r.status === 400, r);

// ---------- 個人旅程移到聊天室、再移回來 ----------
const P = (await j('/api/trips', { text: '旅程：A 的私房行程\n天數：1\n\nDay 1\n10:00 嵐山 @京都' }, A.token)).data.trip;
check('A 的個人旅程：B 看不到', P && P.conversationId === null && !(await listIds(Bu.token)).includes(P.id) && (await tripOf(Bu.token, P.id)).status === 404);
r = await j(`/api/trips/${P.id}`, { conversationId: G.id }, A.token, 'PATCH');
sys = await sysMsgs(Bu.token);
check('A 把它放到群組：B 看得到、能編輯；群組有系統訊息', r.status === 200 && r.data.trip.conversationId === G.id
  && (await tripOf(Bu.token, P.id)).data.trip.canEdit === true && sys.some((m) => m.content.includes('放到這個聊天室') && m.meta && m.meta.trip === P.id), r);
r = await j(`/api/trips/${P.id}`, { conversationId: G.id + 999 }, A.token, 'PATCH');
check('不能放到自己不是成員的聊天室', r.status === 404 || r.status === 403, r);
r = await j(`/api/trips/${P.id}`, { conversationId: null }, A.token, 'PATCH');
check('A 移回個人旅程：B 又看不到了、群組說一聲', r.status === 200 && r.data.trip.conversationId === null && (await tripOf(Bu.token, P.id)).status === 404
  && (await sysMsgs(Bu.token)).some((m) => m.content.includes('移出了這個聊天室')), r);

// ---------- 個人旅程分享給大家：照舊唯讀 ----------
r = await j(`/api/trips/${P.id}`, { shared: true }, A.token, 'PATCH');
r = await tripOf(C.token, P.id);
check('個人旅程分享給大家：C 看得到但不能改', r.status === 200 && r.data.trip.canEdit === false && (await j(`/api/trips/${P.id}`, { notes: 'x' }, C.token, 'PATCH')).status === 403, r.data.trip && r.data.trip.canEdit);
r = await j(`/api/trips/${P.id}`, { conversationId: G.id }, A.token, 'PATCH');
check('分享中的旅程移到群組：自動取消「分享給大家」，C 看不到了', r.status === 200 && r.data.trip.shared === false && (await tripOf(C.token, P.id)).status === 404, r.data.trip && r.data.trip.shared);

// ---------- 批次建立在聊天室 ----------
r = await j('/api/trips/batch', { conversationId: G.id, trips: [{ text: '旅程：大阪一日\n天數：1\n\nDay 1\n10:00 大阪城 @大阪' }, { text: '旅程：奈良一日\n天數：1\n\nDay 1\n10:00 奈良公園 @奈良' }] }, Bu.token);
sys = await sysMsgs(A.token);
check('批次建立兩趟在群組：都屬於群組、只有一則系統訊息', r.status === 200 && r.data.trips.length === 2 && r.data.trips.every((t) => t.conversationId === G.id)
  && sys.filter((m) => m.content.includes('新增了 2 趟旅程')).length === 1, r);
const BT = r.data.trips[0];

// ---------- 建立者離開聊天室 ----------
r = await j(`/api/trips/${BT.id}`, null, A.token, 'DELETE');
check('B 還在群組：A 不能刪 B 建立的旅程', r.status === 403, r);
await j(`/api/conversations/${G.id}/leave`, {}, Bu.token);
r = await tripOf(A.token, BT.id);
check('B 離開群組後：A 變成可以管理 B 留下的旅程（isOwner）', r.status === 200 && r.data.trip.isOwner === true, r.data.trip && r.data.trip.isOwner);
check('B 離開後看不到群組的旅程了', (await tripOf(Bu.token, T.id)).status === 404);
r = await j(`/api/trips/${BT.id}`, null, A.token, 'DELETE');
check('A 刪掉 B 留下的旅程：成功，群組有系統訊息', r.status === 200 && (await sysMsgs(A.token)).some((m) => m.content.includes('刪除了旅程')), r);

// ---------- 備份 ----------
r = await j('/api/admin/export', null, A.token);
check('管理員備份：旅程帶著所屬聊天室', r.status === 200 && r.data.trips.some((t) => t.id === T.id && t.conversation_id === G.id), r.status);

// ---------- 聊天室沒人了：旅程變回建立者的個人旅程 ----------
await j(`/api/conversations/${G.id}/leave`, {}, A.token);
r = await tripOf(A.token, T.id);
check('最後一個人也離開：A 建立的旅程變回 A 的個人旅程（沒有被刪掉）', r.status === 200 && r.data.trip.conversationId === null && r.data.trip.canEdit, r.data.trip && r.data.trip.conversationId);

console.log(`\n結果：${pass} 通過，${fail} 失敗`);
process.exit(fail ? 1 : 0);
