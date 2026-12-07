#!/usr/bin/env node
// API 煙霧測試：驗證帳號可見性（隱私）規則、聊天核心功能、待辦行事曆、家族牧場、管理員功能，以及速度與備份上限。
//
// 用法（需先在另一個終端機啟動本機伺服器）：
//   rm -rf .wrangler/state && npm run dev      # 乾淨資料庫，第一位註冊者自動成為管理員
//   npm run test:api                            # 預設打 http://127.0.0.1:8787
//
// 若資料庫已有資料，請提供既有管理員帳密：
//   TEST_ADMIN_USER=shane TEST_ADMIN_PASS=xxxxxx npm run test:api

const B = process.env.BASE_URL || 'http://127.0.0.1:8787';
const PASS = 'pass123456';
const suffix = Date.now().toString(36).slice(-5);
const u = (n) => `t${suffix}_${n}`;

const j = async (path, opts = {}, token) => {
  const r = await fetch(B + path, {
    method: opts.method || 'GET',
    headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  return { status: r.status, data: await r.json().catch(() => ({})) };
};
const reg = (username, displayName, inviteCode) =>
  j('/api/register', { method: 'POST', body: { username, password: PASS, displayName, inviteCode } });
const seen = async (tok) => (await j('/api/users', {}, tok)).data.users.map((x) => x.username);
const has = (arr, name) => arr.includes(name);

let pass = 0, fail = 0;
const check = (label, ok, extra = '') => {
  ok ? pass++ : fail++;
  console.log(`${ok ? '✅' : '❌'} ${label}${extra ? '  →  ' + extra : ''}`);
};

const info = (await j('/api/app-info')).data;
let A0, adminUser;
if (info.firstRun) {
  const r = await reg(u('admin'), '測試管理員');
  A0 = r.data.token; adminUser = r.data.user;
  check('第一位註冊者自動成為管理員', !!adminUser?.isAdmin);
} else {
  const user = process.env.TEST_ADMIN_USER, pw = process.env.TEST_ADMIN_PASS;
  if (!user || !pw) {
    console.error('資料庫已有資料。請用乾淨資料庫（rm -rf .wrangler/state）或提供 TEST_ADMIN_USER / TEST_ADMIN_PASS。');
    process.exit(2);
  }
  const r = await j('/api/login', { method: 'POST', body: { username: user, password: pw } });
  if (r.status !== 200 || !r.data.user?.isAdmin) { console.error('管理員登入失敗或不是管理員'); process.exit(2); }
  A0 = r.data.token; adminUser = r.data.user;
}
const INVITE = 'test-' + suffix;
check('管理員設定邀請碼', (await j('/api/admin/settings', { method: 'PATCH', body: { inviteCode: INVITE } }, A0)).status === 200);

const fa = await reg(u('a'), '朋友A', INVITE);
const fb = await reg(u('b'), '朋友B', INVITE);
const fc = await reg(u('c'), '朋友C', INVITE);
check('朋友用邀請碼註冊', fa.status === 200 && fb.status === 200 && fc.status === 200);
check('沒有邀請碼不能註冊', (await reg(u('x'), 'X')).status >= 400);
const [TA, TB, TC] = [fa.data.token, fb.data.token, fc.data.token];
const [IA, IB, IC] = [fa.data.user.id, fb.data.user.id, fc.data.user.id];

console.log('\n--- 帳號可見性 ---');
const adminSees = await seen(A0);
check('管理員看得到所有新成員', has(adminSees, u('a')) && has(adminSees, u('b')) && has(adminSees, u('c')));
const aSees = await seen(TA);
check('朋友A 只看到管理員與自己', has(aSees, adminUser.username) && has(aSees, u('a')) && !has(aSees, u('b')) && !has(aSees, u('c')), aSees.join(', '));
let r = await j('/api/conversations', { method: 'POST', body: { type: 'dm', userId: IB } }, TA);
check('朋友A 私訊朋友B 被擋（403）', r.status === 403);
r = await j('/api/conversations', { method: 'POST', body: { type: 'group', name: '偷偷建群', memberIds: [IB, IC] } }, TA);
check('朋友A 建群拉 B、C 被擋（403）', r.status === 403);
r = await j('/api/conversations', { method: 'POST', body: { type: 'dm', userId: adminUser.id } }, TA);
check('朋友A 可以私訊管理員', r.status === 200);

console.log('\n--- 管理員把 A、B 拉進同一群組 ---');
r = await j('/api/conversations', { method: 'POST', body: { type: 'group', name: '測試群', memberIds: [IA, IB] } }, A0);
check('管理員建群', r.status === 200);
const groupId = r.data.conversation?.id;
check('朋友A 現在看得到 B', has(await seen(TA), u('b')));
check('朋友B 現在看得到 A', has(await seen(TB), u('a')));
check('朋友C 仍看不到 A、B', !has(await seen(TC), u('a')) && !has(await seen(TC), u('b')));
r = await j(`/api/conversations/${groupId}/members`, { method: 'POST', body: { userIds: [IC] } }, TA);
check('朋友A 想拉看不到的 C 進群被擋（403）', r.status === 403);
r = await j(`/api/conversations/${groupId}/members`, { method: 'POST', body: { userIds: [IC] } }, A0);
check('管理員可以拉 C 進群', r.status === 200);
check('C 進群後看得到 A、B', has(await seen(TC), u('a')) && has(await seen(TC), u('b')));

console.log('\n--- 訊息與權限 ---');
r = await j(`/api/conversations/${groupId}/messages`, { method: 'POST', body: { type: 'text', content: '哈囉' } }, TA);
check('群組傳訊息', r.status === 200);
const dmAdminA = (await j('/api/conversations', {}, TA)).data.conversations.find((c) => c.type === 'dm');
r = await j(`/api/conversations/${dmAdminA.id}/messages`, {}, TB);
check('朋友B 讀不到 A 與管理員的私訊（404）', r.status === 404);
check('無效 token → 401', (await j('/api/users', {}, 'bogus')).status === 401);
check('一般成員存取管理員設定 → 403', (await j('/api/admin/settings', {}, TA)).status === 403);
check('錯誤密碼登入 → 401', (await j('/api/login', { method: 'POST', body: { username: u('a'), password: 'wrong' } })).status === 401);
check('正確密碼登入 → 200', (await j('/api/login', { method: 'POST', body: { username: u('a'), password: PASS } })).status === 200);
r = await j('/api/shopping', { method: 'POST', body: { text: '測試品項 ' + suffix } }, TC);
check('購物清單附上建立者名稱', r.data.item?.createdByName === '朋友C');
// ▼ 小遊戲（只有 CIM 有；搬到朋友的版本時整段拿掉）
console.log('\n--- 小遊戲（另一個頁面，一個聊天室可以開好幾桌） ---');
// 以前遊戲放在聊天訊息裡，測試看的是 message.game；現在一桌是 table.game，換成一樣的樣子就能沿用
const newGame = async (kind, tok, cid = groupId) => {
  const res = await j(`/api/games/${cid}`, { method: 'POST', body: { kind } }, tok);
  return { status: res.status, data: { ...res.data, message: res.data.table ? { id: res.data.table.id, game: res.data.table.game } : undefined } };
};
const act = async (tid, body, tok) => {
  const res = await j(`/api/games/${groupId}/${tid}`, { method: 'POST', body }, tok);
  return { status: res.status, data: { ...res.data, game: res.data.table?.game } };
};

r = await newGame('ooxx', TA);
const ooxxId = r.data.message?.id;
check('開一局圈圈叉叉，開局者自動入座', r.status === 200 && r.data.message?.game?.seats?.[0] === IA);
check('不支援的遊戲被擋', (await newGame('chess', TA)).status === 400);
check('非成員不能在別人的聊天室開遊戲', (await newGame('ooxx', TB, dmAdminA.id)).status === 404);
check('奇怪的遊戲名稱被擋', (await newGame('__proto__', TA)).status === 400 && (await newGame('constructor', TA)).status === 400);
check('沒入座不能下', (await act(ooxxId, { action: 'move', i: 0 }, TC)).status === 403);
check('對手加入座位', (await act(ooxxId, { action: 'join' }, TB)).data.game?.seats?.[1] === IB);
check('座位滿了不能再加入', (await act(ooxxId, { action: 'join' }, TC)).status === 400);
await act(ooxxId, { action: 'move', i: 0 }, TA);
check('還沒輪到不能下', (await act(ooxxId, { action: 'move', i: 1 }, TA)).status === 400);
check('已經有子的格子不能下', (await act(ooxxId, { action: 'move', i: 0 }, TB)).status === 400);
await act(ooxxId, { action: 'move', i: 3 }, TB);
await act(ooxxId, { action: 'move', i: 1 }, TA);
await act(ooxxId, { action: 'move', i: 4 }, TB);
r = await act(ooxxId, { action: 'move', i: 2 }, TA);
check('連成一線就判勝', r.data.game?.winner === 0 && r.data.game?.score?.[0] === 1 && r.data.game?.line?.length === 3);
check('分出勝負後不能再下', (await act(ooxxId, { action: 'move', i: 5 }, TB)).status === 400);
r = await act(ooxxId, { action: 'restart' }, TB);
check('再來一局：換先手、戰績留著', r.data.game?.turn === 1 && r.data.game?.round === 2 && r.data.game?.score?.[0] === 1);

r = await newGame('2048', TA);
const g2048 = r.data.message?.id;
check('開一局 2048（開局兩格、開局者先操作）',
  r.data.message?.game?.tiles?.filter(Boolean).length === 2 && r.data.message?.game?.holder === IA);
check('不是操作者不能動', (await act(g2048, { action: 'move', dir: 'left' }, TB)).status === 403);
check('別人操作中不能硬搶', (await act(g2048, { action: 'claim' }, TB)).status === 400);
check('方向不合法被擋', (await act(g2048, { action: 'move', dir: 'sideways' }, TA)).status === 400);
check('操作者可以換手', (await act(g2048, { action: 'release' }, TA)).status === 200);
check('換手後別人接得到', (await act(g2048, { action: 'claim' }, TB)).data.game?.holder === IB);
check('接手後可以操作', (await act(g2048, { action: 'move', dir: 'left' }, TB)).status === 200);
r = await j(`/api/games/${groupId}`, {}, TC);
check('打開小遊戲頁面看得到這個聊天室的每一桌（還有成員名字）',
  r.data.tables?.length === 2 && r.data.tables.every((t) => t.game && t.game.kind === t.kind) && r.data.members?.length === 4 && r.data.me === IC,
  JSON.stringify({ n: r.data.tables?.length, m: r.data.members?.length }));
check('最近動過的那一桌排在最前面', r.data.tables?.[0]?.id === g2048);
check('非成員看不到這個聊天室的小遊戲', (await j(`/api/games/${groupId}`, {}, 'bogus')).status === 401 && (await j(`/api/games/${dmAdminA.id}`, {}, TB)).status === 404);

// 四子棋：只指定直行，棋子自己落到底；連成四顆就贏
r = await newGame('connect4', TA);
const c4 = r.data.message?.id;
check('開一局四子棋（7×6 空盤）', r.data.message?.game?.board?.length === 42);
await act(c4, { action: 'join' }, TB);
const drop = (tok, col) => act(c4, { action: 'move', col }, tok);
check('沒有這一行會被擋', (await drop(TA, 9)).status === 400);
for (let k = 0; k < 3; k++) { await drop(TA, k); await drop(TB, 6); }
r = await drop(TA, 3);
check('底列連成四顆就贏', r.data.game?.winner === 0 && r.data.game?.line?.length === 4);

// 黑白棋：只能下在夾得到對手棋子的地方
r = await newGame('reversi', TA);
const rv = r.data.message?.id;
check('黑白棋開局中央四子＋四個合法點',
  r.data.message?.game?.counts?.join() === '2,2' && r.data.message?.game?.legal?.length === 4);
await act(rv, { action: 'join' }, TB);
check('夾不到的位置被擋', (await act(rv, { action: 'move', i: 0 }, TA)).status === 400);
r = await act(rv, { action: 'move', i: 19 }, TA);
check('夾住就翻面（黑 4 白 1）', r.data.game?.counts?.join() === '4,1' && r.data.game?.turn === 1);

// 記憶翻翻樂：蓋著的牌伺服器不會送牌面
r = await newGame('memory', TA);
const mem = r.data.message?.id;
check('記憶翻翻樂發 20 張、全部蓋著',
  r.data.message?.game?.cards?.length === 20 &&
  r.data.message.game.cards.every((c) => c === null));
await act(mem, { action: 'join' }, TB);
r = await act(mem, { action: 'move', i: 0 }, TA);
check('翻開的那張才看得到圖案',
  typeof r.data.game?.cards?.[0] === 'string' && r.data.game.cards[1] === null);
check('同一張不能翻兩次', (await act(mem, { action: 'move', i: 0 }, TA)).status === 400);

// 踩地雷：雷區不會外洩，第一下保證安全
r = await newGame('mine', TA);
const ms = r.data.message?.id;
check('踩地雷開局 81 格全蓋著、沒有雷區資料',
  r.data.message?.game?.view?.length === 81 &&
  r.data.message.game.view.every((v) => v === null) &&
  r.data.message.game.layout === undefined);
r = await act(ms, { action: 'move', i: 40 }, TA);
check('第一下一定不會爆炸', r.data.game?.over === false && r.data.game?.view?.[40] !== 'X');
check('傳給前端的狀態仍然不含雷區', r.data.game?.layout === undefined);
// 第一下會把一整片空白翻開，所以要挑一個「還蓋著」的格子來插旗
const stillCovered = r.data.game.view.findIndex((v) => v === null);
r = await act(ms, { action: 'move', i: stillCovered, flag: true }, TA);
check('可以插旗', r.data.game?.view?.[stillCovered] === 'F');
check('插旗會從剩餘雷數扣掉',
  r.data.game.view.filter((v) => v === 'F').length === 1);
check('不是操作者不能翻', (await act(ms, { action: 'move', i: 8 }, TB)).status === 403);

// 猜數字：大家都能猜，答案不會先送出去
r = await newGame('guess', TA);
const gs = r.data.message?.id;
check('猜數字開局不會洩漏答案', r.data.message?.game?.secret === null);
check('位數不對被擋', (await act(gs, { action: 'move', guess: '123' }, TB)).status === 400);
check('數字重複被擋', (await act(gs, { action: 'move', guess: '1123' }, TB)).status === 400);
r = await act(gs, { action: 'move', guess: '0123' }, TC);
const hint = r.data.game?.guesses?.[0];
check('任何成員都能猜，並算出 A／B',
  hint?.userId === IC && hint.a + hint.b <= 4 && r.data.game.secret === null);
// 用 A／B 回饋一路縮小候選，驗證猜中會公布答案（通常 6～8 次就中）
const ab = (secret, guess) => {
  let a = 0, b = 0;
  for (let i = 0; i < secret.length; i++) {
    if (guess[i] === secret[i]) a++;
    else if (secret.includes(guess[i])) b++;
  }
  return a + '/' + b;
};
let cands = [];
for (const p1 of '0123456789') for (const p2 of '0123456789') for (const p3 of '0123456789') for (const p4 of '0123456789') {
  const g4 = p1 + p2 + p3 + p4;
  if (new Set(g4).size === 4) cands.push(g4);
}
let solved = null;
let tries = 0;
let guess = cands[0];
while (!solved && tries < 30 && cands.length) { // 依序挑候選最壞情況約 11 次，留寬一點
  tries++;
  const res = await act(gs, { action: 'move', guess }, TA);
  if (res.data.game?.winner) { solved = res.data.game; break; }
  const last = res.data.game.guesses.at(-1);
  const want = last.a + '/' + last.b;
  cands = cands.filter((c) => ab(c, guess) === want);
  guess = cands[0];
}
check(`用 A／B 提示 ${tries} 次內猜中，並公布答案`, solved?.winner === IA && typeof solved?.secret === 'string');
check('猜中後不能再猜', (await act(gs, { action: 'move', guess: '9876' }, TB)).status === 400);
r = await act(gs, { action: 'restart' }, TB);
check('換一題會重新出題', r.data.game?.round === 2 && r.data.game?.guesses?.length === 0 && r.data.game?.secret === null);

console.log('\n--- 單人邏輯題與排行榜 ---');
// 數獨：大家解同一題，答案不會送到前端，完成時間上排行榜
r = await newGame('sudoku', TA);
const sk = r.data.message?.id;
const skGame = r.data.message?.game;
check('開一題數獨（9×9、挖 45 格）',
  skGame?.puzzle?.length === 81 && skGame.puzzle.filter((v) => !v).length === 45);
check('數獨答案不會送到前端', skGame?.solution === undefined && skGame?.board === null);
check('沒按開始不能填', (await act(sk, { action: 'move', i: 0, v: 1 }, TA)).status === 400);
r = await act(sk, { action: 'start' }, TA);
check('開始挑戰後拿到自己的盤面', r.data.game?.board?.length === 81 && r.data.game?.mine?.moves === 0);
const firstHole = r.data.game.puzzle.findIndex((v) => !v);
const firstGiven = r.data.game.puzzle.findIndex((v) => v);
check('題目原本就有的數字不能改',
  (await act(sk, { action: 'move', i: firstGiven, v: 5 }, TA)).status === 400);
check('只能填 1–9', (await act(sk, { action: 'move', i: firstHole, v: 10 }, TA)).status === 400);
r = await act(sk, { action: 'move', i: firstHole, v: 7 }, TA);
check('填得進去、會算步數', r.data.game?.board?.[firstHole] === 7 && r.data.game?.mine?.moves === 1);
// B 也開同一題，看到的是自己的空盤面
r = await act(sk, { action: 'start' }, TB);
check('每個人各自一盤（B 的盤面沒有 A 填的字）',
  r.data.game?.board?.[firstHole] === 0 && r.data.game?.mine?.moves === 0);
check('B 看到的排行榜還是空的', (r.data.game?.leaderboard || []).length === 0);

// 關燈：把伺服器給的盤面照著按回去，完成就上排行榜
r = await newGame('lights', TA);
const lg = r.data.message?.id;
r = await act(lg, { action: 'start' }, TA);
let cells = r.data.game.board.slice();
check('關燈開局不是全暗', cells.some((v) => v));
const toggle = (arr, i) => {
  const rr = Math.floor(i / 5), cc = i % 5;
  for (const [a, b] of [[rr, cc], [rr - 1, cc], [rr + 1, cc], [rr, cc - 1], [rr, cc + 1]])
    if (a >= 0 && a < 5 && b >= 0 && b < 5) arr[a * 5 + b] ^= 1;
};
// 逐列往下推，最後一列用查表解；這裡直接暴力試 32 種第一列按法
let lightsSol = null;
for (let mask = 0; mask < 32 && !lightsSol; mask++) {
  const sim = cells.slice();
  const press = [];
  for (let c = 0; c < 5; c++) if (mask & (1 << c)) { toggle(sim, c); press.push(c); }
  for (let rr = 1; rr < 5; rr++)
    for (let c = 0; c < 5; c++)
      if (sim[(rr - 1) * 5 + c]) { toggle(sim, rr * 5 + c); press.push(rr * 5 + c); }
  if (sim.every((v) => !v)) lightsSol = press;
}
check('關燈盤面一定有解', !!lightsSol);
let lgGame = null;
for (const i of lightsSol) lgGame = (await act(lg, { action: 'move', i }, TA)).data.game;
check('全部關掉就完成，並記下步數',
  lgGame?.mine?.doneAt > 0 && lgGame?.mine?.score === lightsSol.length);
check('完成後上排行榜',
  lgGame?.leaderboard?.[0]?.userId === IA && lgGame.leaderboard[0].score === lightsSol.length);
check('完成後不能再按', (await act(lg, { action: 'move', i: 0 }, TA)).status === 400);

// 推盤：把空格旁邊的數字推過去
r = await newGame('slide', TA);
const sp = r.data.message?.id;
r = await act(sp, { action: 'start' }, TA);
const tiles = r.data.game.board;
check('推盤發 16 格、含一個空格', tiles.length === 16 && tiles.includes(0));
const blank = tiles.indexOf(0);
const far = [...Array(16).keys()].find((i) => {
  const d = Math.abs(Math.floor(i / 4) - Math.floor(blank / 4)) + Math.abs((i % 4) - (blank % 4));
  return d > 1;
});
check('離空格太遠的推不動', (await act(sp, { action: 'move', i: far }, TA)).status === 400);
const near = [...Array(16).keys()].find((i) => {
  const d = Math.abs(Math.floor(i / 4) - Math.floor(blank / 4)) + Math.abs((i % 4) - (blank % 4));
  return d === 1;
});
r = await act(sp, { action: 'move', i: near }, TA);
check('空格旁邊的推得動', r.data.game?.board?.[near] === 0 && r.data.game?.mine?.moves === 1);

// 換一題：排行榜歸零
r = await act(lg, { action: 'restart' }, TB);
check('換一題後排行榜歸零、盤面換新',
  (r.data.game?.leaderboard || []).length === 0 && r.data.game?.round === 2 && r.data.game?.board === null);

// 收尾：關閉邀請碼
await j('/api/admin/settings', { method: 'PATCH', body: { inviteCode: '' } }, A0);

// 在聊天室邀請大家：聊天室出現一則系統訊息，同一桌 2 分鐘內不能再邀請
r = await act(ooxxId, { action: 'invite' }, TB);
const invited = ((await j(`/api/conversations/${groupId}/messages`, {}, TA)).data.messages || []).filter((m) => m.type === 'system' && m.content.includes('邀請大家一起玩圈圈叉叉'));
check('在聊天室邀請大家（系統訊息）', r.status === 200 && invited.length === 1, invited.map((m) => m.content).join(' / '));
check('剛邀請過不能馬上再邀請（429）', (await act(ooxxId, { action: 'invite' }, TA)).status === 429);
// 收起一桌：開桌的人才能收
check('不是開桌的人不能收起來（403）', (await j(`/api/games/${groupId}/${ooxxId}`, { method: 'DELETE' }, TB)).status === 403);
check('開桌的人可以收起來', (await j(`/api/games/${groupId}/${ooxxId}`, { method: 'DELETE' }, TA)).status === 200);
check('收起來之後就動不了了（404）', (await act(ooxxId, { action: 'restart' }, TA)).status === 404);
check('收起來之後列表裡沒有了', !((await j(`/api/games/${groupId}`, {}, TA)).data.tables || []).some((t) => t.id === ooxxId));
// 一個聊天室最多 30 桌：太舊的自動收起來
for (let k = 0; k < 30; k++) await newGame('lights', TC);
r = await j(`/api/games/${groupId}`, {}, TA);
check('一個聊天室最多留 30 桌（最舊的自動收起來）', r.data.tables?.length === 30 && !r.data.tables.some((t) => t.id === g2048), String(r.data.tables?.length));
// ▲ 小遊戲

console.log('\n--- 聊天核心功能 ---');
const postIn = (cid, body, tok) => j(`/api/conversations/${cid}/messages`, { method: 'POST', body }, tok);
const listIn = async (cid, tok) => (await j(`/api/conversations/${cid}/messages`, {}, tok)).data.messages || [];

r = await postIn(groupId, { type: 'text', content: '晚上回家吃飯嗎？' }, TA);
const askMsg = r.data.message;
check('傳文字訊息', r.status === 200 && askMsg?.content === '晚上回家吃飯嗎？');

r = await postIn(groupId, { type: 'text', content: '會！', replyTo: askMsg.id }, TB);
check('回覆會帶著被引用訊息的摘要', r.data.message?.meta?.reply?.text === '晚上回家吃飯嗎？');

r = await j(`/api/messages/${askMsg.id}/react`, { method: 'POST', body: { emoji: '👍' } }, TB);
check('表情回應', r.status === 200 && r.data.reactions?.some((x) => x.emoji === '👍' && x.users.includes(IB)));

r = await j(`/api/conversations/${groupId}/read`, { method: 'POST', body: { lastMessageId: askMsg.id } }, TC);
const readInfo = await j(`/api/conversations/${groupId}/messages`, {}, TA);
check('已讀進度有記錄', readInfo.data.members?.some((x) => x.userId === IC && x.lastReadId >= askMsg.id));

r = await postIn(groupId, { type: 'poll', content: '', poll: { q: '週末去哪？', options: ['爬山', '看電影'] } }, TA);
const pollMsg = r.data.message;
check('發起投票', r.status === 200 && pollMsg?.type === 'poll');
r = await j(`/api/messages/${pollMsg.id}/vote`, { method: 'POST', body: { opt: 1 } }, TB);
check('投票', r.status === 200 && r.data.votes?.some((v) => v.userId === IB && v.opt === 1));
check('投不存在的選項被擋', (await j(`/api/messages/${pollMsg.id}/vote`, { method: 'POST', body: { opt: 9 } }, TB)).status === 400);

r = await j(`/api/conversations/${groupId}/pin`, { method: 'POST', body: { messageId: askMsg.id } }, TA);
check('設定公告', r.status === 200);
check('公告出現在聊天室資訊裡',
  (await j(`/api/conversations/${groupId}/messages`, {}, TB)).data.pinned?.id === askMsg.id);

r = await postIn(groupId, { type: 'text', content: '打錯字了' }, TA);
const oops = r.data.message;
check('收回自己的訊息', (await j(`/api/messages/${oops.id}/unsend`, { method: 'POST' }, TA)).status === 200);
check('收回後內容清空', (await listIn(groupId, TB)).find((x) => x.id === oops.id)?.deleted === true);

r = await j('/api/search?q=' + encodeURIComponent('回家吃飯'), {}, TB);
check('搜尋得到群組裡的訊息', (r.data.results || []).some((x) => x.id === askMsg.id));

// 1×1 的 PNG
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
r = await postIn(groupId, { type: 'image', content: PNG }, TA);
const imgMsg = r.data.message;
check('傳照片後訊息只帶網址、不夾帶圖片內容', imgMsg?.content === '' && String(imgMsg?.meta?.media).startsWith('/api/media/'));
const fetched = await fetch(B + imgMsg.meta.media);
check('照片網址拿得到圖', fetched.status === 200 && fetched.headers.get('content-type') === 'image/png');
const convList = (await j('/api/conversations', {}, TB)).data.conversations || [];
check('聊天室清單的最後一則不夾帶圖片內容', convList.find((c) => c.id === groupId)?.lastMessage?.content === '');

const AUDIO = 'data:audio/webm;base64,' + Buffer.from('fake-audio').toString('base64');
r = await postIn(groupId, { type: 'audio', content: AUDIO, duration: 3 }, TA);
check('傳語音訊息', r.status === 200 && r.data.message?.meta?.duration === 3);

check('已移除的小遊戲訊息類型會被拒絕', (await postIn(groupId, { type: 'game', content: '', game: { kind: 'ooxx' } }, TA)).status === 400);

console.log('\n--- 貼圖、待辦、行事曆 ---');
r = await j('/api/stickers', { method: 'POST', body: { image: PNG } }, TA);
const stk = r.data.sticker;
check('新增自訂貼圖', r.status === 200 && !!stk?.id);
check('別人不能刪我的貼圖', (await j(`/api/stickers/${stk.id}`, { method: 'DELETE' }, TB)).status === 403);
check('自己可以刪自己的貼圖', (await j(`/api/stickers/${stk.id}`, { method: 'DELETE' }, TA)).status === 200);

r = await j('/api/shopping', { method: 'POST', body: { text: '買牛奶' } }, TA);
const item = r.data.item;
r = await j(`/api/shopping/${item.id}`, { method: 'PATCH', body: { done: true } }, TB);
check('待辦打勾並記下是誰完成的', r.data.item?.done === true && r.data.item?.doneByName === '朋友B');
check('刪除待辦', (await j(`/api/shopping/${item.id}`, { method: 'DELETE' }, TA)).status === 200);

const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
r = await j('/api/events', { method: 'POST', body: { title: '阿嬤生日', date: tomorrow, time: '18:00', remindAt: Date.now() + 86400000 } }, TA);
const ev = r.data.event;
check('新增行事曆', r.status === 200 && ev?.title === '阿嬤生日' && ev?.reminded === false);
check('行事曆所有人都看得到', ((await j('/api/events', {}, TB)).data.events || []).some((x) => x.id === ev.id));
check('日期格式錯誤被擋', (await j('/api/events', { method: 'POST', body: { title: 'x', date: '明天', remindAt: Date.now() } }, TA)).status === 400);
check('刪除行事曆', (await j(`/api/events/${ev.id}`, { method: 'DELETE' }, TA)).status === 200);

const medianMs = async (fn, reps = 7) => {
  const t = [];
  for (let k = 0; k < reps; k++) { const s0 = performance.now(); await fn(); t.push(performance.now() - s0); }
  return t.sort((x, y) => x - y)[Math.floor(reps / 2)];
};

console.log('\n--- 家族牧場 ---');
const farmGet = (cid, tok) => j(`/api/farm/${cid}`, {}, tok);
// 測試群的牧場錢包：成就獎金、村民謝禮的錢也要算進去（money 下面會再加上開墾的 500 元）
let money = 0;
// 收成可能有星級（crop:小白菜@2），算數量時把普通的、有星級的加起來
const baseQty = (items, base) => Object.entries(items || {}).reduce((n, [k, v]) => n + (k.split('@')[0] === base ? v : 0), 0);
const farmDo = async (cid, body, tok) => {
  const r = await j(`/api/farm/${cid}`, { method: 'POST', body }, tok);
  if (cid === groupId && r.status === 200) {
    for (const a of r.data.newAchievements || []) money += a.reward;
    for (const rw of r.data.gained?.rewards || []) money += rw.money || 0;
  }
  return r;
};
r = await farmGet(groupId, TA);
const fs0 = r.data;
check('第一次打開就開墾牧場（500 元、9 包小白菜種子、體力 60）',
  r.status === 200 && fs0.farm?.money === 500 && fs0.items?.['seed:bokchoy'] === 9 && fs0.energy?.now === 60 && fs0.energy?.max === 60);
check('地圖 30×20', fs0.map?.length === 20 && fs0.map.every((row) => row.length === 30));
check('有季節、今天和明天的天氣、換季時間',
  ['spring', 'summer', 'autumn', 'winter'].includes(fs0.season) && ['sun', 'cloud', 'rain'].includes(fs0.weather?.today)
  && ['sun', 'cloud', 'rain'].includes(fs0.weather?.tomorrow) && fs0.seasonEndsAt > Date.now(), `${fs0.season} ${JSON.stringify(fs0.weather)}`);
// 測試要在一年四季都能跑：從伺服器給的作物表挑「這一季有賣」和「這一季沒賣」的
const cropIds = Object.keys(fs0.crops || {});
const inSeasonNow = (id) => fs0.crops[id].seasons.includes(fs0.season);
const buyable = cropIds.filter((id) => id !== 'bokchoy' && inSeasonNow(id) && !fs0.crops[id].regrow)
  .sort((a, b) => fs0.crops[a].seed - fs0.crops[b].seed)[0];
const offSeason = cropIds.find((id) => !inSeasonNow(id));
const regrowCrop = cropIds.filter((id) => inSeasonNow(id) && fs0.crops[id].regrow).sort((a, b) => fs0.crops[a].hours - fs0.crops[b].hours)[0];
check('這一季有別的種子可以買、也有不是這一季的、也有會再長的', !!buyable && !!offSeason && !!regrowCrop, `${buyable} / ${offSeason} / ${regrowCrop}`);
await farmGet(groupId, TB);
const farmSys = (await listIn(groupId, TA)).filter((m) => m.type === 'system' && m.content.includes('開墾了家族牧場'));
check('聊天室出現「開墾了家族牧場」，而且只出現一次', farmSys.length === 1, farmSys.map((m) => m.content).join(' / '));
const fields = [];
fs0.map.forEach((row, y) => [...row].forEach((c, x) => { if (c === 'F') fields.push({ x, y }); }));
const [f1, f2] = fields;
r = await farmDo(groupId, { action: 'till', ...f1 }, TA);
check('翻土花 2 點體力', r.status === 200 && r.data.energy === 58 && r.data.tile?.tilled === true);
check('同一塊不能再翻一次', (await farmDo(groupId, { action: 'till', ...f1 }, TA)).status === 400);
check('田地外面不能翻土', (await farmDo(groupId, { action: 'till', x: 5, y: 5 }, TA)).status === 400);
check('座標亂填被擋', (await farmDo(groupId, { action: 'till', x: 'a', y: 1.5 }, TA)).status === 400);
check('沒翻土不能播種', (await farmDo(groupId, { action: 'plant', crop: 'bokchoy', ...f2 }, TA)).status === 400);
check('沒有的種子不能種', (await farmDo(groupId, { action: 'plant', crop: buyable, ...f1 }, TA)).status === 400);
r = await farmDo(groupId, { action: 'plant', crop: offSeason, ...f1 }, TA);
check('不是這一季的作物不能種', r.status === 400 && /才能種/.test(r.data.error || ''), r.data.error);
r = await farmDo(groupId, { action: 'plant', crop: 'bokchoy', ...f1 }, TA);
check('播種用掉一包種子', r.status === 200 && r.data.items['seed:bokchoy'] === 8 && r.data.tile?.crop === 'bokchoy' && r.data.tile.stage === 0);
check('已經種了的地不能再種', (await farmDo(groupId, { action: 'plant', crop: 'bokchoy', ...f1 }, TA)).status === 400);
r = await farmDo(groupId, { action: 'water', ...f1 }, TA);
check('澆水後土是濕的（約 24 小時）', r.status === 200 && r.data.tile.wetUntil > Date.now());
check('還沒成熟不能收成', (await farmDo(groupId, { action: 'harvest', ...f1 }, TA)).status === 400);
r = await farmGet(groupId, TB);
check('朋友B 看到同一塊田（全家共用）', r.data.tiles?.some((t) => t.x === f1.x && t.y === f1.y && t.crop === 'bokchoy'));
check('體力是每人各自的（朋友B 還是 60）', r.data.energy?.now === 60);
const price1 = fs0.crops[buyable].seed;
r = await farmDo(groupId, { action: 'buy', item: 'seed:' + buyable, qty: 1 }, TB);
check(`買 1 包${fs0.crops[buyable].name}種子 500 → ${500 - price1}（錢全家共用）`,
  r.status === 200 && r.data.money === 500 - price1 && r.data.items['seed:' + buyable] === 1);
money += 500 - price1;
r = await farmDo(groupId, { action: 'buy', item: 'seed:' + offSeason, qty: 1 }, TB);
check('這一季沒賣的種子買不到', r.status === 400 && /才有賣/.test(r.data.error || ''), r.data.error);
check('錢不夠不能買', (await farmDo(groupId, { action: 'buy', item: 'seed:' + buyable, qty: 99 }, TB)).status === 400);
check('商店不賣作物', (await farmDo(groupId, { action: 'buy', item: 'crop:' + buyable, qty: 1 }, TB)).status === 400);
check('數量亂填被擋', (await farmDo(groupId, { action: 'buy', item: 'seed:' + buyable, qty: -1 }, TB)).status === 400
  && (await farmDo(groupId, { action: 'buy', item: 'seed:' + buyable, qty: 1.5 }, TB)).status === 400);
check('沒這種東西被擋', (await farmDo(groupId, { action: 'buy', item: 'seed:durian', qty: 1 }, TB)).status === 400);
check('倉庫沒作物不能出貨', (await farmDo(groupId, { action: 'ship', item: 'crop:bokchoy', qty: 1 }, TB)).status === 400);
check('不認識的動作被擋', (await farmDo(groupId, { action: 'steal' }, TB)).status === 400);
// 朋友B 不在「管理員 ↔ 朋友A」的私訊裡
check('不是成員看不到牧場（404）', (await farmGet(dmAdminA.id, TB)).status === 404);
check('不是成員不能動牧場（404）', (await farmDo(dmAdminA.id, { action: 'till', ...f2 }, TB)).status === 404);
let tills = 0;
for (const f of fields.slice(1, 31)) if ((await farmDo(groupId, { action: 'till', ...f }, TB)).status === 200) tills++;
r = await farmDo(groupId, { action: 'till', ...fields[31] }, TB);
check('體力 60 剛好翻 30 塊，第 31 塊說體力用完', tills === 30 && r.status === 400 && /體力/.test(r.data.error || ''), `${tills} 塊；${r.data.error}`);

// 肥料、灑水器、稻草人（第十九期）：不花錢的部分
check('攤位有三種肥料，雜貨店有灑水器、稻草人；田裡還沒擺東西、今天沒有烏鴉', Object.keys(fs0.ferts || {}).length === 3 && !!fs0.gearKinds?.sprinkler
  && !!fs0.gearKinds?.scarecrow && fs0.gear?.length === 0 && Array.isArray(fs0.crows) && fs0.quality?.[3]?.mult === 2);
check('沒有這種肥料買不到', (await farmDo(groupId, { action: 'buy', item: 'fert:magic', qty: 1 }, TA)).status === 400
  && (await farmDo(groupId, { action: 'buy', item: 'fert:__proto__', qty: 1 }, TA)).status === 400);
check('施肥：沒有肥料、亂填的肥料、沒翻的土都被擋', /沒有普通肥料/.test((await farmDo(groupId, { action: 'fertilize', fert: 'basic', ...fields[2] }, TA)).data.error || '')
  && (await farmDo(groupId, { action: 'fertilize', fert: '__proto__', ...fields[2] }, TA)).status === 400
  && (await farmDo(groupId, { action: 'fertilize', fert: 'basic', ...fields[60] }, TA)).status === 400
  && (await farmDo(groupId, { action: 'fertilize', fert: 'basic', x: 5, y: 5 }, TA)).status === 400);
if (!fs0.items['ore:copper']) check('灑水器要銅礦，沒有就買不到', /銅礦 0\/3/.test((await farmDo(groupId, { action: 'buy_gear', kind: 'sprinkler' }, TA)).data.error || ''));
check('灑水器：沒有這種東西、倉庫沒有、這裡沒擺東西都被擋', (await farmDo(groupId, { action: 'buy_gear', kind: 'robot' }, TA)).status === 400
  && (await farmDo(groupId, { action: 'buy_gear', kind: 'constructor' }, TA)).status === 400
  && (await farmDo(groupId, { action: 'place_gear', kind: 'sprinkler', ...fields[2] }, TA)).status === 400
  && (await farmDo(groupId, { action: 'pickup_gear', ...fields[2] }, TA)).status === 400);

// 梯田：水田、茶園（第二十期）
const paddy = (() => { for (let y = 0; y < (fs0.terrace || []).length; y++) { const x = fs0.terrace[y].indexOf('r'); if (x >= 0) return { x, y }; } return null; })();
check('有梯田（茶園、水田），從後山走下去；稻子的種子叫秧苗', fs0.terrace?.length === 20 && !!paddy && fs0.crops?.rice?.paddy === true && fs0.crops.rice.seedName === '秧苗'
  && fs0.exits?.hill?.some((e) => e.to === 'terrace') && fs0.exits?.terrace?.some((e) => e.to === 'hill'));
check('水田不用翻土、不用澆水，也不能種別的', /不用翻土/.test((await farmDo(groupId, { action: 'till', ...paddy }, TA)).data.error || '')
  && /不用澆/.test((await farmDo(groupId, { action: 'water', ...paddy }, TA)).data.error || '')
  && /只能種稻子/.test((await farmDo(groupId, { action: 'plant', crop: 'bokchoy', ...paddy }, TA)).data.error || ''));
check('秧苗不能插在牧場的田', /水田/.test((await farmDo(groupId, { action: 'plant', crop: 'rice', ...fields[2] }, TA)).data.error || ''));
const teaList = fs0.forage?.terrace || [];
const teaItem = fs0.season === 'summer' ? 'forage:tea_summer' : 'forage:tea_leaf';
check(`茶園今天每棵茶樹都能採（${teaList.length} 棵，${teaItem}）`, teaList.length === 16 && teaList.every((f) => f.item === teaItem));
if (fs0.weather.today !== 'typhoon') {
  r = await farmDo(groupId, { action: 'forage', area: 'terrace', x: teaList[0].x, y: teaList[0].y }, TA);
  check('採了一把茶：進倉庫，那棵今天不能再採', r.status === 200 && r.data.items[teaItem] === 1 && r.data.forage.terrace.length === 15
    && (await farmDo(groupId, { action: 'forage', area: 'terrace', x: teaList[0].x, y: teaList[0].y }, TA)).status === 400);
}

// 家庭留言板（第二十一期）
check('牧場有家庭留言板（還沒有留言）和 8 種表情', Array.isArray(fs0.notes) && fs0.notes.length === 0 && fs0.emotes?.length === 8 && fs0.map[2][8] === 'n');
check('留言：空白的、亂填的不行', (await farmDo(groupId, { action: 'note_add', text: '   ' }, TA)).status === 400 && (await farmDo(groupId, { action: 'note_add' }, TA)).status === 400);
r = await farmDo(groupId, { action: 'note_add', text: '  晚上回家\n吃飯喔  ' }, TA);
const note1 = r.data.notes?.[0];
check('朋友A 貼了一張留言（去掉多的空白），寫著是誰留的', r.status === 200 && r.data.notes.length === 1 && note1.text === '晚上回家 吃飯喔' && note1.name === '朋友A');
check('聊天室說朋友A 在留言板寫了什麼', (await listIn(groupId, TB)).some((m) => m.type === 'system' && m.content.includes('朋友A 在牧場的留言板寫了：「晚上回家 吃飯喔」')));
check('朋友B 打開牧場看得到這張留言', (await farmGet(groupId, TB)).data.notes?.[0]?.text === '晚上回家 吃飯喔');
r = await farmDo(groupId, { action: 'note_add', text: '長'.repeat(200) }, TB);
check('太長的留言只留前 60 個字', r.status === 200 && r.data.notes[0].text === '長'.repeat(60));
check('別人的留言不能拿掉、亂填的編號被擋', (await farmDo(groupId, { action: 'note_del', id: note1.id }, TB)).status === 403
  && (await farmDo(groupId, { action: 'note_del', id: 'x' }, TB)).status === 400 && (await farmDo(groupId, { action: 'note_del', id: 999999 }, TB)).status === 400);
r = await farmDo(groupId, { action: 'note_del', id: note1.id }, TA);
check('自己的留言可以拿掉', r.status === 200 && r.data.notes.length === 1 && r.data.notes[0].name === '朋友B');
for (let i = 0; i < 20; i++) r = await farmDo(groupId, { action: 'note_add', text: `第 ${i + 1} 張` }, TB);
check('留言板最多留 20 張，最舊的拿掉', r.data.notes.length === 20 && r.data.notes[0].text === '第 20 張' && r.data.notes.at(-1).text === '第 1 張');
check('不是成員不能留言（404）', (await farmDo(dmAdminA.id, { action: 'note_add', text: '嗨' }, TB)).status === 404);

// 騎馬與放牧（第二十二期）：不花錢的部分
check('還沒有馬、還沒放牧；可以騎馬的地方', fs0.horse === null && fs0.graze?.out === false && fs0.horseInfo?.price === 3000 && fs0.rideAreas?.includes('hill') && !fs0.rideAreas.includes('home'));
check('沒放牧不能趕回來、沒有馬不能騎也不能摸', /都在小屋/.test((await farmDo(groupId, { action: 'graze_in' }, TA)).data.error || '')
  && /還沒有馬/.test((await farmDo(groupId, { action: 'ride', area: 'farm' }, TA)).data.error || '')
  && (await farmDo(groupId, { action: 'horse_pet' }, TA)).status === 400 && (await farmDo(groupId, { action: 'dismount' }, TA)).status === 400);
check('買馬要取名字', /取個名字/.test((await farmDo(groupId, { action: 'buy_horse', name: '  ' }, TA)).data.error || ''));

// 動物：在動物小屋買、取名字、每天摸摸和餵飯，過幾個小時收雞蛋
check('一開始沒有動物，有雞和牛可以買', fs0.animals?.length === 0 && !!fs0.animalKinds?.chicken && !!fs0.animalKinds?.cow);
check('買動物要取名字', (await farmDo(groupId, { action: 'buy_animal', kind: 'chicken', name: '  ' }, TA)).status === 400);
check('名字太長不行', (await farmDo(groupId, { action: 'buy_animal', kind: 'chicken', name: '一二三四五六七八九' }, TA)).status === 400);
check('沒有這種動物', (await farmDo(groupId, { action: 'buy_animal', kind: 'dragon', name: '小龍' }, TA)).status === 400);
r = await farmDo(groupId, { action: 'buy_animal', kind: 'chicken', name: '小花' }, TA);
money -= fs0.animalKinds.chicken.price;
const hen = r.data.animals?.[0];
check(`買一隻雞取名「小花」，錢 → ${money}`, r.status === 200 && r.data.money === money && hen?.name === '小花' && hen.kind === 'chicken');
check('聊天室說誰帶了雞回來、叫什麼名字',
  (await listIn(groupId, TA)).some((m) => m.type === 'system' && m.content.includes('帶了一隻雞回牧場，取名「小花」')));
check('朋友B 也看到小花', ((await farmGet(groupId, TB)).data.animals || []).some((a) => a.name === '小花'));
r = await farmDo(groupId, { action: 'feed', animalId: hen.id }, TA);
check('沒有飼料不能餵', r.status === 400 && /飼料/.test(r.data.error || ''), r.data.error);
r = await farmDo(groupId, { action: 'buy', item: 'feed', qty: 2 }, TA);
money -= 2 * fs0.feedPrice;
check(`買 2 包飼料，錢 → ${money}`, r.status === 200 && r.data.items.feed === 2 && r.data.money === money);
r = await farmDo(groupId, { action: 'pet', animalId: hen.id }, TA);
check('摸摸小花，牠更喜歡你了', r.status === 200 && r.data.animals[0].love === 1 && r.data.animals[0].pettedToday);
check('一天只能摸一次', (await farmDo(groupId, { action: 'pet', animalId: hen.id }, TA)).status === 400);
check('還沒餵就沒有雞蛋可以收', (await farmDo(groupId, { action: 'collect', animalId: hen.id }, TA)).status === 400);
const eBefore = (await farmGet(groupId, TA)).data.energy.now;
r = await farmDo(groupId, { action: 'feed', animalId: hen.id }, TA);
check('餵飯：用掉一包飼料、1 點體力，雞蛋幾小時後好',
  r.status === 200 && r.data.items.feed === 1 && r.data.energy === eBefore - 1 && r.data.animals[0].fedToday && r.data.animals[0].readyAt > Date.now() - 5000);
check('一天只能餵一次', (await farmDo(groupId, { action: 'feed', animalId: hen.id }, TA)).status === 400);
check('全部餵：大家都吃飽了會說', /吃飽/.test((await farmDo(groupId, { action: 'feed_all' }, TA)).data.error || ''));
check('雞蛋還沒好不能收', (await farmDo(groupId, { action: 'collect', animalId: hen.id }, TA)).status === 400);
check('全部收：現在沒有可以收的', (await farmDo(groupId, { action: 'collect_all' }, TA)).status === 400);
check('動物編號亂填被擋', (await farmDo(groupId, { action: 'pet', animalId: 'abc' }, TA)).status === 400
  && (await farmDo(groupId, { action: 'pet', animalId: 999999 }, TA)).status === 400);
// 朋友A 也在「管理員 ↔ 朋友A」的私訊裡，那邊是另一座牧場：不能拿這邊的小花去那邊摸
await farmGet(dmAdminA.id, TA);
check('不能隔著別座牧場碰這隻雞', (await farmDo(dmAdminA.id, { action: 'pet', animalId: hen.id }, TA)).status === 400);
check('不是成員不能碰小花（404）', (await farmDo(dmAdminA.id, { action: 'feed', animalId: hen.id }, TB)).status === 404);
check('攤位不賣雞蛋', (await farmDo(groupId, { action: 'buy', item: 'prod:egg', qty: 1 }, TA)).status === 400);
check('出貨箱不收飼料', (await farmDo(groupId, { action: 'ship', item: 'feed', qty: 1 }, TA)).status === 400);
check('沒有雞蛋不能出貨', (await farmDo(groupId, { action: 'ship', item: 'prod:egg', qty: 1 }, TA)).status === 400);

// 小鎮：村民、聊天、送禮、委託、小吃店、工具店
check('有小鎮地圖和 6 位村民（不會洩漏村民喜歡什麼）',
  fs0.town?.length === 20 && Object.keys(fs0.villagers || {}).length === 6 && !('likes' in fs0.villagers.ama) && !('loves' in fs0.villagers.ama));
check('有今天的委託、工具一開始是一般的', !!fs0.request?.item && fs0.request.qty > 0 && fs0.tools?.hoe === 1 && fs0.tools?.can === 1);
if (fs0.villagersOut) {
  r = await farmDo(groupId, { action: 'talk', villager: 'ama' }, TA);
  check('跟王阿嬤聊天，感情 +1', r.status === 200 && r.data.town.friends.ama.points === 1 && r.data.town.friends.ama.talkedToday);
  r = await farmDo(groupId, { action: 'talk', villager: 'ama' }, TB);
  check('同一天家人再聊，不會再加（全家一天算一次）', r.status === 200 && r.data.town.friends.ama.points === 1);
  check('種子不能當禮物', (await farmDo(groupId, { action: 'gift', villager: 'ama', item: 'seed:bokchoy' }, TA)).status === 400);
  check('沒有的東西不能送', (await farmDo(groupId, { action: 'gift', villager: 'ama', item: 'crop:pineapple' }, TA)).status === 400);
} else {
  r = await farmDo(groupId, { action: 'talk', villager: 'ama' }, TA);
  check('半夜村民在睡覺，聊不到', r.status === 400 && /睡覺/.test(r.data.error || ''), r.data.error);
}
check('沒有這位村民', (await farmDo(groupId, { action: 'talk', villager: 'nobody' }, TA)).status === 400
  && (await farmDo(groupId, { action: 'talk', villager: '__proto__' }, TA)).status === 400);
check('東西不夠不能交委託', (await farmDo(groupId, { action: 'request_fill' }, TA)).status === 400);
check('沒有這道菜', (await farmDo(groupId, { action: 'eat', food: 'steak' }, TA)).status === 400
  && (await farmDo(groupId, { action: 'eat', food: 'constructor' }, TA)).status === 400);
r = await farmDo(groupId, { action: 'eat', food: 'egg' }, TA);
money -= fs0.foods.egg.price;
check(`吃茶葉蛋：體力 +10（最多到滿）、錢 → ${money}`, r.status === 200 && r.data.energy <= 60 && r.data.money === money);
check('錢不夠買不起大鋤頭', /錢不夠/.test((await farmDo(groupId, { action: 'upgrade_tool', tool: 'hoe' }, TA)).data.error || ''));
check('沒有這種工具', (await farmDo(groupId, { action: 'upgrade_tool', tool: 'tractor' }, TA)).status === 400);
r = await farmDo(groupId, { action: 'water', ...f1, area: true }, TA);
check('還沒升級不能一次澆 3×3', r.status === 400 && /升級/.test(r.data.error || ''), r.data.error);
// 鐵匠鋪（第二十三期）
check('鐵匠鋪：工具都還沒打、師傅沒在打東西；有銅銀金的資料', JSON.stringify(fs0.tools?.tiers) === '{"hoe":0,"can":0,"sickle":0}'
  && fs0.tools.smith === null && fs0.smithTiers?.length === 4 && fs0.smithTools?.sickle?.name === '鐮刀' && fs0.tools.hoe === 1);
check('打工具：沒這種工具、還沒換大鋤頭、沒有銅礦都被擋', (await farmDo(groupId, { action: 'smith', tool: '__proto__' }, TA)).status === 400
  && /雜貨店/.test((await farmDo(groupId, { action: 'smith', tool: 'hoe' }, TA)).data.error || '')
  && /錢不夠|銅礦不夠/.test((await farmDo(groupId, { action: 'smith', tool: 'sickle' }, TA)).data.error || ''));
r = await farmDo(groupId, { action: 'harvest', ...f1, area: true }, TA);
check('還沒有鐮刀不能一次收成一片', r.status === 400 && /鐵匠鋪/.test(r.data.error || ''), r.data.error);
// 巨大作物、冬天的雪、流星雨（第二十六期）
check('巨大作物、雪、流星雨的資料', Array.isArray(fs0.giants) && Object.keys(fs0.giantKinds || {}).length === 3 && typeof fs0.snow?.day === 'boolean'
  && fs0.snow.spot?.area === 'hill' && typeof fs0.meteor?.active === 'boolean' && Object.keys(fs0.wishes || {}).length === 4);
if (!fs0.snow.day) check('沒下雪不能堆雪人', /沒有下雪/.test((await farmDo(groupId, { action: 'snowman' }, TA)).data.error || ''));
if (!fs0.meteor.active) check('沒有流星雨不能許願', /沒有流星雨/.test((await farmDo(groupId, { action: 'wish', wish: 'health' }, TA)).data.error || ''));
// 信箱（第二十五期）
{
  const mA = (await farmGet(groupId, TA)).data;
  const wel = (mA.mail?.list || []).find((m) => m.from === 'zhi' && m.item === 'seed:bokchoy');
  check('信箱：郵差志明的見面禮（5 包小白菜種子），還沒讀', !!wel && wel.qty === 5 && !wel.read && !wel.claimed && mA.mail.unread >= 1 && mA.mailInfo?.textMax === 80);
  const seeds0 = mA.items['seed:bokchoy'] || 0;
  r = await farmDo(groupId, { action: 'mail_open', id: wel.id }, TA);
  check(`打開見面禮：小白菜種子 ${seeds0} → ${seeds0 + 5}`, r.status === 200 && r.data.items['seed:bokchoy'] === seeds0 + 5 && r.data.gained.item === 'seed:bokchoy'
    && r.data.mail.list.find((m) => m.id === wel.id).read, r.data.error);
  r = await farmDo(groupId, { action: 'mail_open', id: wel.id }, TB);
  check('朋友B 打開同一封：已經收下了，不會再拿一次', r.status === 200 && !r.data.gained.item && r.data.items['seed:bokchoy'] === seeds0 + 5 && r.data.mail.list.find((m) => m.id === wel.id).claimed);
  check('寄信：給自己、給不在聊天室的人、沒寫字、附的不是菜、倉庫沒有的菜都被擋',
    (await farmDo(groupId, { action: 'mail_send', to: IA, text: '嗨' }, TA)).status === 400
    && (await farmDo(groupId, { action: 'mail_send', to: 999999, text: '嗨' }, TA)).status === 400
    && /寫幾句話/.test((await farmDo(groupId, { action: 'mail_send', to: IB, text: '  \u200b ' }, TA)).data.error || '')
    && /只能附上一道菜/.test((await farmDo(groupId, { action: 'mail_send', to: IB, text: '嗨', item: 'ore:gold' }, TA)).data.error || '')
    && /倉庫裡沒有/.test((await farmDo(groupId, { action: 'mail_send', to: IB, text: '嗨', item: 'dish:pudding' }, TA)).data.error || ''));
  r = await farmDo(groupId, { action: 'mail_send', to: IB, text: '今天的田我澆過了，晚上早點睡' }, TA);
  check('寄一封信給朋友B，聊天室說一聲（不說內容）', r.status === 200 && (await listIn(groupId, TA)).some((m) => m.type === 'system' && m.content.includes('寄了一封信給 朋友B') && !m.content.includes('早點睡')), r.data.error);
  const mB = (await farmGet(groupId, TB)).data.mail;
  const toB = mB.list.find((m) => m.fromUser === IA && m.body.includes('早點睡'));
  check('朋友B 的信箱有這封信、還沒讀；朋友A、朋友C 看不到', !!toB && !toB.read && toB.toUser === IB
    && !(await farmGet(groupId, TA)).data.mail.list.some((m) => m.id === toB.id) && !(await farmGet(groupId, TC)).data.mail.list.some((m) => m.id === toB.id));
  check('別人的信打不開', (await farmDo(groupId, { action: 'mail_open', id: toB.id }, TC)).status === 404 && (await farmDo(groupId, { action: 'mail_open', id: 'x' }, TC)).status === 404);
  r = await farmDo(groupId, { action: 'mail_open', id: toB.id }, TB);
  check('朋友B 讀了信', r.status === 200 && r.data.mail.list.find((m) => m.id === toB.id).read);
  for (let i = 2; i <= 5; i++) await farmDo(groupId, { action: 'mail_send', to: IC, text: `第 ${i} 封` }, TA);
  check('一個人一天最多寄 5 封', /今天已經寄了 5 封/.test((await farmDo(groupId, { action: 'mail_send', to: IC, text: '第 6 封' }, TA)).data.error || ''));
  check('寄了 5 封：達成成就「魚雁往返」', (await farmGet(groupId, TA)).data.achievements?.mail5 !== undefined);
}
// 捕蟲（第二十四期）
check('捕蟲：每張地圖這一批的蟲、20 種昆蟲、還沒有捕蟲網', ['farm', 'hill', 'town', 'beach', 'terrace'].every((a) => Array.isArray(fs0.bugs?.areas?.[a]))
  && Object.keys(fs0.bugKinds || {}).length === 20 && fs0.net === false && fs0.netInfo?.price === 500 && fs0.bugs.until > Date.now());
check('沒有捕蟲網不能抓；亂填的地方、蟲被擋', /雜貨店/.test((await farmDo(groupId, { action: 'catch', area: 'farm', idx: 0 }, TA)).data.error || '')
  && (await farmDo(groupId, { action: 'catch', area: '__proto__', idx: 0 }, TA)).status === 400);

// 後山：釣魚、挖礦、圖鑑
check('有後山地圖、出口、今天的 20 顆石頭、魚和礦石的資料', fs0.hill?.length === 20 && fs0.exits?.farm?.length === 2
  && fs0.rocks?.length === 20 && Array.isArray(fs0.dex) && !!fs0.fish?.eel && !!fs0.ores?.gold);
check('小鎮沒有水可以釣', (await farmDo(groupId, { action: 'fish', area: 'town', x: 14, y: 9, hooked: true }, TA)).status === 400);
check('不是水的地方不能釣', (await farmDo(groupId, { action: 'fish', area: 'farm', x: 5, y: 5, hooked: true }, TA)).status === 400);
check('地圖亂填被擋', (await farmDo(groupId, { action: 'fish', area: '__proto__', x: 24, y: 3, hooked: true }, TA)).status === 400);
let eF = (await farmGet(groupId, TA)).data.energy.now;
r = await farmDo(groupId, { action: 'fish', area: 'farm', x: 24, y: 3, hooked: false }, TA);
check('沒拉到：魚跑掉，體力照扣 2', r.status === 200 && r.data.gained?.missed === true && r.data.energy === eF - 2);
r = await farmDo(groupId, { action: 'fish', area: 'farm', x: 24, y: 3, hooked: true }, TA);
const fishItem = r.data.gained?.item;
check(`在牧場池塘釣到 ${fishItem}，進倉庫、進圖鑑`, r.status === 200 && /^fish:/.test(fishItem || '') && r.data.items[fishItem] === 1
  && r.data.dex.includes(fishItem) && r.data.gained.first === true);
if (fishItem && fishItem !== 'fish:junk')
  check('聊天室說第一次釣到什麼', (await listIn(groupId, TA)).some((m) => m.type === 'system' && m.content.includes('第一次釣到了')));
const rk0 = fs0.rocks[0];
r = await farmDo(groupId, { action: 'mine', x: rk0.x, y: rk0.y }, TA);
check(`挖石頭得到 ore:${rk0.type}，剩 19 顆`, r.status === 200 && r.data.gained.item === `ore:${rk0.type}` && r.data.rocks.length === 19
  && !r.data.rocks.some((x) => x.x === rk0.x && x.y === rk0.y));
check('同一顆不能挖兩次', (await farmDo(groupId, { action: 'mine', x: rk0.x, y: rk0.y }, TA)).status === 400);
check('沒石頭的地方挖不到', (await farmDo(groupId, { action: 'mine', x: 1, y: 1 }, TA)).status === 400);
check('朋友B 看到的石頭也少了一顆（全家同一座採石場）', (await farmGet(groupId, TB)).data.rocks.length === 19);
r = await farmDo(groupId, { action: 'ship', item: fishItem, qty: 1 }, TA);
money += fs0.fish[fishItem.slice(5)].sell;
check(`魚可以出貨（+${fs0.fish[fishItem.slice(5)].sell} 元）`, r.status === 200 && r.data.money === money);
check('沒有的礦石不能出貨', (await farmDo(groupId, { action: 'ship', item: 'ore:amethyst', qty: 1 }, TA)).status === 400);
if (fs0.villagersOut) {
  r = await farmDo(groupId, { action: 'gift', villager: 'fu', item: `ore:${rk0.type}` }, TA);
  check('礦石也能送人', r.status === 200 && ['love', 'like', 'neutral', 'dislike'].includes(r.data.gained.reaction));
}

// 料理
// 村民的故事、成就、週報
check('有村民的故事、53 個成就、這一週的紀錄', Object.keys(fs0.stories || {}).length === 6 && fs0.achievementList?.length === 53
  && JSON.stringify(fs0.achievements) === '{}' && /^\d{4}-\d{2}-\d{2}$/.test(fs0.thisWeek?.week || ''));
check('有 47 道菜的食譜', Object.values(fs0.dishes || {}).filter((d) => d.need).length === 47 && !!fs0.ingredientGroups?.egg);
check('沒有這道菜', (await farmDo(groupId, { action: 'cook', dish: 'steak' }, TA)).status === 400
  && (await farmDo(groupId, { action: 'cook', dish: 'constructor' }, TA)).status === 400);
r = await farmDo(groupId, { action: 'cook', dish: 'pumpkin_soup' }, TA);
check('材料不夠煮不了', r.status === 400 && /材料不夠/.test(r.data.error || ''), r.data.error);
check('沒有的菜不能吃', (await farmDo(groupId, { action: 'eat_dish', dish: 'pudding' }, TA)).status === 400);
r = await j(`/api/farm/${groupId}/dishes`, {}, TA);
check('今天吃什麼：還沒煮過菜，清單是空的', r.status === 200 && Array.isArray(r.data.dishes) && r.data.dishes.length === 0);
check('不是成員看不到別人家煮過什麼（404）', (await j(`/api/farm/${dmAdminA.id}/dishes`, {}, TB)).status === 404);
const dmAB = (await j('/api/conversations', { method: 'POST', body: { type: 'dm', userId: IB } }, A0)).data.conversation;
r = await j(`/api/farm/${dmAB.id}/dishes`, {}, A0);
check('沒開過牧場的聊天室：清單是空的，也不會因此開墾牧場',
  r.status === 200 && r.data.dishes.length === 0 && !(await listIn(dmAB.id, A0)).some((m) => m.content.includes('開墾')));

// 節日與行事曆（本機測試時用 FARM_FESTIVAL 假裝今天是某個節日）
check('有 9 個節日的資料、下一個節日', Object.keys(fs0.festivals || {}).length === 9 && !!fs0.nextFestival?.date && fs0.nextFestival.date > fs0.day);
check('節慶食物不能自己煮', /節慶/.test((await farmDo(groupId, { action: 'cook', dish: 'mooncake' }, TA)).data.error || ''));
if (fs0.festival) {
  const F = fs0.festivals[fs0.festival];
  check(`今天是${F.name}：聊天室說一聲（只說一次）`, (await listIn(groupId, TA)).filter((m) => m.type === 'system' && m.content.includes(`今天是${F.name}`)).length === 1);
  check('還沒領節慶禮物', fs0.festivalClaimed === false);
  r = await farmDo(groupId, { action: 'festival_claim' }, TB);
  money += F.gift.money || 0;
  check(`朋友B 領${F.name}的禮物`, r.status === 200 && r.data.money === money && r.data.town.festivalClaimed === true
    && (!F.gift.item || r.data.items[F.gift.item] >= F.gift.qty));
  check('聊天室說誰領了禮物', (await listIn(groupId, TA)).some((m) => m.type === 'system' && m.content.includes(`領了${F.name}的禮物`)));
  check('一座牧場一個節日只能領一份', /領過了/.test((await farmDo(groupId, { action: 'festival_claim' }, TA)).data.error || ''));
  check('朋友A 打開也看到已經領了', (await farmGet(groupId, TA)).data.festivalClaimed === true);
} else {
  check('不是節日不能領禮物', /不是節日/.test((await farmDo(groupId, { action: 'festival_claim' }, TA)).data.error || ''));
}
// 節慶活動（中秋烤肉、元宵燈謎…；分數由前端小遊戲送來，伺服器夾在合理範圍）
if (fs0.activity) {
  const A = fs0.activity;
  check(`今天有節慶活動「${A.name}」，還沒玩`, A.played === false && !!A.kind);
  r = await farmDo(groupId, { action: 'festival_play', score: 4, answers: [0, 0, 0] }, TB);
  money += r.data.gained?.money || 0;
  check(`朋友B 參加${A.name}，拿到獎勵`, r.status === 200 && r.data.money === money && r.data.gained.activity === A.kind
    && (!r.data.gained.item || r.data.items[r.data.gained.item] >= r.data.gained.qty), JSON.stringify(r.data.gained || r.data.error));
  if (A.kind === 'bbq') check('烤好 4 串：200 元＋4 串烤肉串', r.data.gained.money === 200 && r.data.gained.item === 'dish:bbq' && r.data.gained.qty === 4);
  check('聊天室說誰參加了活動', (await listIn(groupId, TA)).some((m) => m.type === 'system' && m.content.includes(`參加${A.name}`)));
  check('一個人一個節日只能玩一次', /玩過/.test((await farmDo(groupId, { action: 'festival_play', score: 4 }, TB)).data.error || ''));
  r = await farmDo(groupId, { action: 'festival_play', score: 999 }, TA);
  money += r.data.gained?.money || 0;
  check('朋友A 也能玩一次，分數太大會被夾住', r.status === 200 && r.data.money === money && (A.kind !== 'bbq' || r.data.gained.score === 6));
  check('朋友A 打開看到自己玩過了', (await farmGet(groupId, TA)).data.activity.played === true);
} else {
  check('今天沒有節慶活動', /沒有節慶活動/.test((await farmDo(groupId, { action: 'festival_play', score: 3 }, TA)).data.error || ''));
}
// 行事曆上今天有人生日 → 美玲姐送蛋糕（一天一次）
const cake0 = (await farmGet(groupId, TA)).data.items['dish:cake'] || 0;
r = await j('/api/events', { method: 'POST', body: { title: '爸爸生日', date: fs0.day, remindAt: Date.now() + 3600000 } }, TA);
const bdayEv = r.data.event;
const fBday = (await farmGet(groupId, TB)).data;
check('行事曆上今天有人生日：牧場知道、送來一個生日蛋糕', fBday.birthdays?.includes('爸爸生日') && fBday.todayEvents.includes('爸爸生日') && fBday.items['dish:cake'] === cake0 + 1);
check('聊天室說小鎮幫忙慶生', (await listIn(groupId, TA)).some((m) => m.type === 'system' && m.content.includes('爸爸生日') && m.content.includes('生日蛋糕')));
check('再打開不會再送一個', (await farmGet(groupId, TA)).data.items['dish:cake'] === cake0 + 1);
await j(`/api/events/${bdayEv.id}`, { method: 'DELETE' }, TA);
// 把接下來一年的節日加到行事曆
r = await farmDo(groupId, { action: 'festival_calendar' }, TA);
const addedFest = r.data.gained?.added;
check(`把接下來一年的節日加到行事曆（加了 ${addedFest} 個）`, r.status === 200 && addedFest >= 9 && addedFest <= 10);
const nf = fs0.nextFestival, nfF = fs0.festivals[nf.id];
const evs = (await j('/api/events', {}, TB)).data.events || [];
check(`行事曆有「${nfF.emoji} ${nfF.name}」${nf.date}`, evs.some((e) => e.title === `${nfF.emoji} ${nfF.name}` && e.date === nf.date && e.note === '家族牧場加的節慶'));
check('再按一次不會重複加', (await farmDo(groupId, { action: 'festival_calendar' }, TB)).data.gained?.added === 0);
for (const e of evs.filter((x) => x.note === '家族牧場加的節慶')) await j(`/api/events/${e.id}`, { method: 'DELETE' }, TA);

// 加工機、溫室、房子擴建
check('一開始：沒有加工機、溫室還沒蓋、房子原本的樣子（體力上限 60）、有溫室的地圖',
  JSON.stringify(fs0.machines) === '{}' && fs0.ghBuilt === false && fs0.houseLevel === 1 && fs0.energyMax === 60
  && fs0.greenhouse?.length === 10 && Object.keys(fs0.machineKinds || {}).length === 7 && Object.keys(fs0.builds || {}).length === 3);
check('溫室還沒蓋，不能在溫室的田翻土', /溫室還沒蓋好/.test((await farmDo(groupId, { action: 'till', x: 2, y: 2, map: 'gh' }, TA)).data.error || ''));
check('說在牧場卻點溫室的座標：不能耕作', /不能耕作/.test((await farmDo(groupId, { action: 'till', x: 2, y: 2, map: 'farm' }, TA)).data.error || ''));
check('還沒買加工機不能放東西', /還沒有/.test((await farmDo(groupId, { action: 'machine_put', machine: 'mayo', item: 'prod:egg', qty: 1 }, TA)).data.error || ''));
check('沒有這種加工機、沒有這種建築', (await farmDo(groupId, { action: 'buy_machine', machine: 'oven' }, TA)).status === 400
  && (await farmDo(groupId, { action: 'build', what: '__proto__' }, TA)).status === 400
  && (await farmDo(groupId, { action: 'machine_take', machine: 'constructor' }, TA)).status === 400);
check('要先擴建大臥室才能蓋二樓', /要先擴建/.test((await farmDo(groupId, { action: 'build', what: 'house3' }, TA)).data.error || ''));
r = await farmDo(groupId, { action: 'build', what: 'greenhouse' }, TA);
check('材料或錢不夠蓋不了溫室', r.status === 400 && /材料不夠|錢不夠/.test(r.data.error || ''), r.data.error);
if (!fs0.items['ore:copper']) check('材料不夠會說缺什麼', /銅礦 0\/3/.test((await farmDo(groupId, { action: 'buy_machine', machine: 'mayo' }, TA)).data.error || ''));

// 更多動物、寵物、改名
check('四種動物（雞、鴨、牛、羊）、兩種寵物、鴨子的池塘', Object.keys(fs0.animalKinds || {}).join() === 'chicken,duck,cow,sheep'
  && Object.keys(fs0.petKinds || {}).join() === 'dog,cat' && JSON.stringify(fs0.pets) === '{}' && !!fs0.pond);
check('領養要取名字、沒有這種寵物', (await farmDo(groupId, { action: 'adopt_pet', pet: 'dog', name: ' ' }, TA)).status === 400
  && (await farmDo(groupId, { action: 'adopt_pet', pet: 'hamster', name: '小倉' }, TA)).status === 400
  && (await farmDo(groupId, { action: 'adopt_pet', pet: '__proto__', name: '小倉' }, TA)).status === 400);
r = await farmDo(groupId, { action: 'adopt_pet', pet: 'dog', name: '小黑' }, TA);
check('領養一隻小狗「小黑」（免費）', r.status === 200 && r.data.pets.dog?.name === '小黑' && r.data.pets.dog.love === 0 && r.data.money === money);
check('聊天室說領養了小狗', (await listIn(groupId, TA)).some((m) => m.type === 'system' && m.content.includes('領養了一隻小狗，取名「小黑」')));
check('一種只能養一隻', /已經有/.test((await farmDo(groupId, { action: 'adopt_pet', pet: 'dog', name: '小白' }, TB)).data.error || ''));
check('還沒領養的小貓摸不到', /還沒有/.test((await farmDo(groupId, { action: 'pat', pet: 'cat' }, TA)).data.error || ''));
const itemsBeforePat = (await farmGet(groupId, TB)).data.items;
r = await farmDo(groupId, { action: 'pat', pet: 'dog' }, TB);
const find = r.data.gained?.find;
check(`朋友B 摸小黑：愛心 +1、跟著朋友B${find ? `、叼回來 ${find.item} ×${find.qty}` : '（今天沒叼東西）'}`, r.status === 200 && r.data.gained.first === true
  && r.data.pets.dog.love === 1 && r.data.pets.dog.pettedToday && r.data.pets.dog.follow === IB
  && (!find || (r.data.items[find.item] || 0) === (itemsBeforePat[find.item] || 0) + find.qty));
r = await farmDo(groupId, { action: 'pat', pet: 'dog' }, TA);
check('同一天再摸：愛心不會再加、也不會再叼東西，但改跟著朋友A', r.status === 200 && r.data.gained.first === false && r.data.gained.find === null
  && r.data.pets.dog.love === 1 && r.data.pets.dog.follow === IA);
check('朋友B 打開也看到小黑跟著朋友A', (await farmGet(groupId, TB)).data.pets.dog.follow === IA);
r = await farmDo(groupId, { action: 'rename_animal', animalId: hen.id, name: '花花' }, TB);
check('幫小花改名叫花花', r.status === 200 && r.data.animals.find((a) => a.id === hen.id).name === '花花');
check('改名也要 1～8 個字', (await farmDo(groupId, { action: 'rename_animal', animalId: hen.id, name: '' }, TB)).status === 400);
r = await farmDo(groupId, { action: 'rename_animal', animalId: hen.id, name: '小花' }, TB);
check('再改回小花', r.status === 200 && r.data.animals.find((a) => a.id === hen.id).name === '小花');
check('別人家的動物不能改名（找不到）', (await farmDo(dmAdminA.id, { action: 'rename_animal', animalId: hen.id, name: '偷改' }, TA)).status === 400);

const wk = (await farmGet(groupId, TB)).data.thisWeek;
check(`這一週的紀錄：大家做了 ${wk.actions} 件事，最勤勞的是${wk.top?.name}`, wk.actions >= 20 && ['朋友A', '朋友B'].includes(wk.top?.name));
r = await farmGet(groupId, TA);
check('領養寵物達成成就「毛小孩」（全家看得到是誰、什麼時候）', !!r.data.achievements.pet?.at && r.data.achievements.pet.by === '朋友A'
  && (await listIn(groupId, TA)).some((m) => m.type === 'system' && m.content.includes('達成成就「毛小孩」')));
check('同一個成就只會達成一次', (await listIn(groupId, TA)).filter((m) => m.content.includes('達成成就「毛小孩」')).length === 1);

// 果樹、蜂箱
check('有 10 個種果樹的位置、3 個放蜂箱的位置、5 種果樹', fs0.treeSpots?.length === 10 && fs0.hiveSpots?.length === 3
  && Object.keys(fs0.treeKinds || {}).length === 5 && JSON.stringify(fs0.trees) === '[]' && JSON.stringify(fs0.hives) === '[]');
check('沒有樹苗不能種、位置亂填被擋', /沒有芭樂樹苗/.test((await farmDo(groupId, { action: 'plant_tree', spot: 0, tree: 'guava' }, TA)).data.error || '')
  && (await farmDo(groupId, { action: 'plant_tree', spot: 99, tree: 'guava' }, TA)).status === 400
  && (await farmDo(groupId, { action: 'plant_tree', spot: 0, tree: '__proto__' }, TA)).status === 400);
check('空的位置不能摘、沒有蜂箱不能收', /沒有果樹/.test((await farmDo(groupId, { action: 'pick', spot: 0 }, TA)).data.error || '')
  && /沒有蜂箱/.test((await farmDo(groupId, { action: 'collect_honey', spot: 0 }, TA)).data.error || ''));
check('樹苗不能出貨、不能送人（賣不了錢）', (await farmDo(groupId, { action: 'ship', item: 'sapling:guava', qty: 1 }, TA)).status === 400);

// 夜市與比賽
check('牧場狀態有夜市（4 個攤位、這週 3 樣限定）、動物選美、豐收比賽', Object.keys(fs0.market?.stalls || {}).length === 4 && fs0.market.specials.length === 3
  && fs0.beauty?.entry === null && fs0.beauty.rivals.length === 3 && typeof fs0.harvestContest?.count === 'number');
if (!fs0.market.open) {
  r = await farmDo(groupId, { action: 'market', stall: 'snack', food: 'tea' }, TA);
  check('夜市沒開（星期六晚上 5 點才開）：不能逛', r.status === 400 && /星期六/.test(r.data.error || ''));
} else {
  check('（夜市開著）攤位、小吃、商品亂填被擋', (await farmDo(groupId, { action: 'market', stall: '__proto__' }, TA)).status === 400
    && (await farmDo(groupId, { action: 'market', stall: 'snack', food: 'constructor' }, TA)).status === 400
    && (await farmDo(groupId, { action: 'market', stall: 'special', item: 'ore:gold' }, TA)).status === 400);
  r = await farmDo(groupId, { action: 'market', stall: 'goldfish', score: 99 }, TA);
  money -= 100;
  check('（夜市開著）撈金魚：分數亂送也最多 3 隻，付 100 元', r.status === 200 && r.data.gained.score === 3 && r.data.items['fish:goldfish'] >= 3 && r.data.money === money
    && r.data.market.played.includes('goldfish'));
  check('（夜市開著）撈 3 隻達成成就「撈金魚高手」', (r.data.newAchievements || []).some((a) => a.id === 'goldfish3'));
  check('（夜市開著）同一個人一晚只能撈一次', /今晚已經玩過/.test((await farmDo(groupId, { action: 'market', stall: 'goldfish', score: 1 }, TA)).data.error || ''));
  r = await farmDo(groupId, { action: 'market', stall: 'goldfish', score: 0 }, TB);
  money -= 100;
  check('（夜市開著）別人可以再撈一次（沒撈到也要付錢）', r.status === 200 && r.data.gained.score === 0 && r.data.money === money);
  r = await farmDo(groupId, { action: 'market', stall: 'ring', score: '5' }, TA);
  money -= 100;
  check('（夜市開著）套圈圈：分數不是整數算 0 個，拿到糖果', r.status === 200 && r.data.gained.score === 0 && r.data.gained.item === 'dish:candy' && r.data.money === money);
  const sp = fs0.market.specials[0];
  r = await farmDo(groupId, { action: 'market', stall: 'special', item: sp.item }, TA);
  if (r.status === 200) money -= sp.price;
  check('（夜市開著）買夜市限定（錢夠才買得到）', r.status === 200 ? r.data.money === money : /錢不夠/.test(r.data.error || ''));
  check('（夜市開著）聊天室說撈金魚、套圈圈', (await listIn(groupId, TA)).some((m) => m.content.includes('在夜市撈金魚'))
    && (await listIn(groupId, TA)).some((m) => m.content.includes('在夜市套圈圈')));
}
// 後山洞窟
check('牧場狀態有洞窟（還沒進去過）', fs0.cave?.best === 0 && fs0.cave.floors === 20 && JSON.stringify(fs0.cave.stops) === '[1,5,10,15,20]');
check('洞窟：亂填樓層被擋、還沒到過的礦車站不能去、沒挖到梯子不能往下', (await farmDo(groupId, { action: 'cave_go', floor: 0 }, TA)).status === 400
  && (await farmDo(groupId, { action: 'cave_go', floor: '__proto__' }, TA)).status === 400 && (await farmDo(groupId, { action: 'cave_go', floor: 21 }, TA)).status === 400
  && /第 4 層/.test((await farmDo(groupId, { action: 'cave_go', floor: 5 }, TA)).data.error || '')
  && /第 1 層/.test((await farmDo(groupId, { action: 'cave_go', floor: 2 }, TA)).data.error || ''));
if (fs0.weather.today !== 'typhoon') {
  r = await farmDo(groupId, { action: 'cave_go', floor: 1 }, TA);
  const cv = r.data.cave;
  check('下到洞窟第 1 層：16×12 的地圖、14 顆石頭、梯子還沒出現', r.status === 200 && cv.floor === 1 && cv.map.length === 12 && cv.rocks.length === 14 && cv.ladder === null
    && r.data.caveBest === 1);
  check('洞窟：沒有石頭的地方不能挖', (await farmDo(groupId, { action: 'cave_mine', floor: 1, x: 1, y: 1 }, TA)).status === 400);
  // 一顆一顆挖，挖到梯子為止（體力用完就換朋友B）
  let ladder = null, dug = 0, tok = TA;
  for (const rk of cv.rocks) {
    let m = await farmDo(groupId, { action: 'cave_mine', floor: 1, x: rk.x, y: rk.y }, tok);
    if (m.status === 400 && /體力/.test(m.data.error || '')) { tok = TB; m = await farmDo(groupId, { action: 'cave_mine', floor: 1, x: rk.x, y: rk.y }, tok); }
    if (m.status !== 200) break;
    dug++;
    if (m.data.gained.ladder) { ladder = m.data.cave.ladder; break; }
  }
  check(`洞窟：挖到第 ${dug} 顆找到往下的梯子，地圖上出現 v`, !!ladder && r.data.cave && (await farmDo(groupId, { action: 'cave_go', floor: 1 }, TA)).data.cave.map[ladder.y][ladder.x] === 'v');
  check('洞窟：挖過的石頭不能再挖', (await farmDo(groupId, { action: 'cave_mine', floor: 1, x: cv.rocks[0].x, y: cv.rocks[0].y }, TA)).status === 400);
  r = await farmDo(groupId, { action: 'cave_go', floor: 2 }, TB);
  check('找到梯子以後，全家今天都可以下到第 2 層', r.status === 200 && r.data.cave.floor === 2 && r.data.caveBest === 2);
  check('第 3 層還要再找梯子', (await farmDo(groupId, { action: 'cave_go', floor: 3 }, TA)).status === 400);
  check('洞窟：第 1 層沒有寶箱就不能開（有的話可以開一次）', await (async () => {
    const c1 = (await farmDo(groupId, { action: 'cave_go', floor: 1 }, TA)).data.cave;
    if (!c1.chest) return /沒有寶箱/.test((await farmDo(groupId, { action: 'cave_chest', floor: 1 }, TA)).data.error || '');
    const o = await farmDo(groupId, { action: 'cave_chest', floor: 1 }, TA);
    if (o.status !== 200) return false;
    money += o.data.gained.chest.money || 0;
    return o.data.cave.chest.opened && /打開過/.test((await farmDo(groupId, { action: 'cave_chest', floor: 1 }, TB)).data.error || '');
  })());
}
// 海邊
check('牧場狀態有海邊、潮汐、今天撿得到的東西', fs0.beach?.length === 20 && Array.isArray(fs0.tide?.windows) && fs0.tide.windows.length >= 3
  && (fs0.forage?.beach || []).length === 14 && Object.keys(fs0.forageKinds || {}).length === 20);
if (fs0.weather.today !== 'typhoon') {
  // 前面挖礦用了不少體力：誰還有體力就誰釣
  const fishAt = async (body) => {
    let x = await farmDo(groupId, body, TB);
    if (/體力/.test(x.data.error || '')) x = await farmDo(groupId, body, TA);
    return x;
  };
  r = await fishAt({ action: 'fish', area: 'beach', x: 22, y: 0, hooked: true });
  const caught = r.data.gained?.item || '';
  check(`在海邊釣魚：釣到海裡的東西（${caught}）`, r.status === 200 && fs0.fish[caught.slice(5)]?.where.includes('sea'), r.data.error);
  check('海邊的沙灘不能釣魚', (await farmDo(groupId, { action: 'fish', area: 'beach', x: 12, y: 9, hooked: true }, TB)).status === 400);
  r = await fishAt({ action: 'fish', area: 'beach', x: 19, y: 9, hooked: false });
  check(fs0.tide.low ? '退潮時潮間帶是沙地，不能釣魚' : '漲潮時潮間帶是淺海，可以釣魚', fs0.tide.low ? r.status === 400 : r.status === 200, r.data.error);
  const sand = fs0.forage.beach.find((f) => !f.tidal), tidal = fs0.forage.beach.find((f) => f.tidal);
  r = await farmDo(groupId, { action: 'forage', area: 'beach', x: sand.x, y: sand.y }, TA);
  check(`在沙灘撿到${sand.item}，第一次進圖鑑`, r.status === 200 && r.data.items[sand.item] >= 1 && r.data.gained.first && r.data.dex.includes(sand.item)
    && r.data.forage.beach.length === 13);
  check('聊天室說第一次撿到', (await listIn(groupId, TA)).some((m) => m.type === 'system' && m.content.includes('第一次撿到了')));
  check('撿過的地方不能再撿、沒東西的地方、亂填的地方不行', (await farmDo(groupId, { action: 'forage', area: 'beach', x: sand.x, y: sand.y }, TB)).status === 400
    && (await farmDo(groupId, { action: 'forage', area: 'beach', x: 1, y: 1 }, TB)).status === 400
    && (await farmDo(groupId, { action: 'forage', area: '__proto__', x: sand.x, y: sand.y }, TB)).status === 400
    && (await farmDo(groupId, { action: 'forage', area: 'beach', x: 'a', y: null }, TB)).status === 400);
  r = await farmDo(groupId, { action: 'forage', area: 'beach', x: tidal.x, y: tidal.y }, TB);
  check(fs0.tide.low ? `退潮了：潮間帶撿到${tidal.item}` : '漲潮時潮間帶的東西撿不到', fs0.tide.low ? r.status === 200 && r.data.items[tidal.item] >= 1 : /漲潮/.test(r.data.error || ''));
}
// 小鎮修復計畫
check('牧場狀態有小鎮修復計畫（四個地方都還沒修好）', Object.keys(fs0.projects?.list || {}).length === 4 && JSON.stringify(fs0.projects.done) === '{}'
  && fs0.projects.prayed === false && fs0.town[2][2] === 'U' && fs0.beach[6][6] === 'D');
check('修復計畫：亂填清單、清單上沒有的東西被擋', (await farmDo(groupId, { action: 'donate', bundle: '__proto__', item: 'crop:bokchoy' }, TA)).status === 400
  && (await farmDo(groupId, { action: 'donate', bundle: 'ores', item: 'crop:bokchoy' }, TA)).status === 400
  && (await farmDo(groupId, { action: 'donate', bundle: 'ores', item: 'constructor' }, TA)).status === 400);
check('修復計畫：倉庫沒有就不能交', /倉庫裡沒有/.test((await farmDo(groupId, { action: 'donate', bundle: 'fruits', item: 'fruit:mango' }, TA)).data.error || ''));
check('還沒修好：不能拜拜、不能泡溫泉', /還沒修好/.test((await farmDo(groupId, { action: 'pray' }, TA)).data.error || '')
  && /還沒修好/.test((await farmDo(groupId, { action: 'onsen' }, TA)).data.error || ''));
// 裝飾與家具
check('牧場狀態有屋子裡的地圖、20 種裝飾家具、還沒擺任何東西', fs0.home?.length === 8 && Object.keys(fs0.decoKinds || {}).length === 20 && JSON.stringify(fs0.decos) === '[]');
check('裝飾：亂買、一次買太多被擋', (await farmDo(groupId, { action: 'buy_deco', kind: '__proto__' }, TA)).status === 400
  && (await farmDo(groupId, { action: 'buy_deco', kind: 'bench', qty: 99 }, TA)).status === 400);
check('裝飾：倉庫沒有不能擺', /倉庫裡沒有/.test((await farmDo(groupId, { action: 'place_deco', kind: 'bench', area: 'farm', x: 12, y: 5 }, TA)).data.error || ''));
r = await farmDo(groupId, { action: 'buy_deco', kind: 'bench' }, TA);
if (r.status === 200) {
  money -= fs0.decoKinds.bench.price;
  check(`裝飾：買一張長椅 ${fs0.decoKinds.bench.price} 元`, r.data.items['deco:bench'] === 1 && r.data.money === money);
  check('裝飾：長椅不能擺在屋子裡、不能擺在田裡', /草地/.test((await farmDo(groupId, { action: 'place_deco', kind: 'bench', area: 'home', x: 3, y: 3 }, TA)).data.error || '')
    && (await farmDo(groupId, { action: 'place_deco', kind: 'bench', area: 'farm', x: 4, y: 9 }, TA)).status === 400);
  r = await farmDo(groupId, { action: 'place_deco', kind: 'bench', area: 'farm', x: 12, y: 5 }, TB);
  const dk = r.data.decos?.[0];
  check('裝飾：朋友B 把長椅擺在牧場的草地上', r.status === 200 && dk?.kind === 'bench' && dk.x === 12 && dk.y === 5 && !r.data.items['deco:bench']);
  check('裝飾：朋友A 打開牧場也看到', (await farmGet(groupId, TA)).data.decos.some((d) => d.id === dk.id));
  r = await farmDo(groupId, { action: 'pickup_deco', id: dk.id }, TA);
  check('裝飾：收起來放回倉庫', r.status === 200 && r.data.items['deco:bench'] === 1 && r.data.decos.length === 0);
  check('裝飾：收過的不能再收、亂填的不行', (await farmDo(groupId, { action: 'pickup_deco', id: dk.id }, TA)).status === 400
    && (await farmDo(groupId, { action: 'pickup_deco', id: '1 OR 1=1' }, TA)).status === 400);
} else check('裝飾：錢不夠就買不到', /錢不夠/.test(r.data.error || ''));
// 野外採集：後山、小鎮的草地上
check('今天後山有 8 個、小鎮有 4 個這一季的東西可以撿', (fs0.forage?.hill || []).length === 8 && (fs0.forage?.town || []).length === 4
  && [...fs0.forage.hill, ...fs0.forage.town].every((f) => fs0.forageKinds[f.item.slice(7)]?.seasons.includes(fs0.season)));
if (fs0.weather.today !== 'typhoon') {
  const hf = fs0.forage.hill[0];
  r = await farmDo(groupId, { action: 'forage', area: 'hill', x: hf.x, y: hf.y }, TB);
  check(`在後山撿到${hf.item}`, r.status === 200 && r.data.items[hf.item] >= 1 && r.data.forage.hill.length === 7 && r.data.dex.includes(hf.item));
}
const tf = fs0.forage.town[0];
r = await farmDo(groupId, { action: 'forage', area: 'town', x: tf.x, y: tf.y }, TB);
check(`在小鎮撿到${tf.item}`, r.status === 200 && r.data.items[tf.item] >= 1 && r.data.forage.town.length === 3);
check('別的地方（牧場、洞窟）沒有東西可以撿', (await farmDo(groupId, { action: 'forage', area: 'farm', x: 12, y: 5 }, TB)).status === 400
  && (await farmDo(groupId, { action: 'forage', area: 'cave', x: 3, y: 3 }, TB)).status === 400);
check('動物選美：亂填動物被擋、別的牧場的動物不行', (await farmDo(groupId, { action: 'beauty_enter', animalId: '__proto__' }, TA)).status === 400
  && (await farmDo(groupId, { action: 'beauty_enter', animalId: 99999 }, TA)).status === 400);
r = await farmDo(groupId, { action: 'beauty_enter', animalId: hen.id }, TA);
check('動物選美：幫小花報名這一週', r.status === 200 && r.data.beauty.entry?.name === '小花' && r.data.beauty.entry.animalId === hen.id);
r = await farmDo(groupId, { action: 'beauty_enter', animalId: hen.id }, TB);
check('動物選美：再報名一次只是換人（一週只有一個名額）', r.status === 200 && r.data.beauty.entry.name === '小花');
check('聊天室說小花報名了選美', (await listIn(groupId, TA)).filter((m) => m.content.includes('幫小花報名了這週的動物選美')).length === 2);
check('朋友B 打開牧場也看到小花報名了', (await farmGet(groupId, TB)).data.beauty.entry?.name === '小花');

const farmMs = await medianMs(() => farmGet(groupId, TA));
check(`打開牧場在 150ms 內（實測 ${farmMs.toFixed(0)}ms）`, farmMs < 150);
if (fs0.scale >= 3600) {
  // 本機加速模式（FARM_TIME_SCALE）才跑：小白菜 3 小時 → 3 秒
  await new Promise((ok) => setTimeout(ok, 3500));
  r = await farmDo(groupId, { action: 'harvest', ...f1 }, TA);
  const got1 = r.data.gained?.item || '';
  check(`（加速模式）熟了可以收成，收進倉庫（${got1}）`, r.status === 200 && baseQty(r.data.items, 'crop:bokchoy') === 1 && got1.split('@')[0] === 'crop:bokchoy'
    && typeof r.data.gained.quality === 'number' && r.data.tile.fert === null);
  check('（加速模式）第一次收成達成成就，全家拿到 100 元', (r.data.newAchievements || []).some((a) => a.id === 'harvest1' && a.reward === 100));
  r = await farmDo(groupId, { action: 'ship', item: got1, qty: 1 }, TB);
  const p1 = Math.round(45 * (fs0.quality[got1.split('@')[1]]?.mult || 1));
  money += p1;
  check(`（加速模式）出貨${got1.includes('@') ? '有星級的' : ''}小白菜 +${p1} 元 → ${money}`, r.status === 200 && r.data.money === money);
  await new Promise((ok) => setTimeout(ok, 800)); // 雞 4 小時＝4 秒，從餵飯到這裡大約 3.5 秒多
  r = await farmDo(groupId, { action: 'collect_all' }, TA);
  check('（加速模式）雞 4 小時後下蛋，全部收', r.status === 200 && r.data.items['prod:egg'] === 1 && r.data.gained.count === 1);
  r = await farmDo(groupId, { action: 'ship', item: 'prod:egg', qty: 1 }, TA);
  money += 50;
  check(`（加速模式）雞蛋出貨 +50 元 → ${money}`, r.status === 200 && r.data.money === money);
  if (fs0.villagersOut) {
    // 種兩顆小白菜：一顆送王阿嬤，一顆交委託（本機測試時用 FARM_REQUEST 指定委託）
    const [g1, g2] = [fields[40], fields[41]];
    for (const g of [g1, g2]) {
      await farmDo(groupId, { action: 'till', ...g }, TA);
      await farmDo(groupId, { action: 'plant', crop: 'bokchoy', ...g }, TA);
      await farmDo(groupId, { action: 'water', ...g }, TA);
    }
    await new Promise((ok) => setTimeout(ok, 3300));
    for (const g of [g1, g2]) await farmDo(groupId, { action: 'harvest', ...g }, TA);
    const bok = Object.keys((await farmGet(groupId, TA)).data.items).find((k) => k.split('@')[0] === 'crop:bokchoy');
    const bokQ = Number(bok.split('@')[1] || 0);
    r = await farmDo(groupId, { action: 'gift', villager: 'ama', item: bok }, TA);
    check(`（加速模式）送王阿嬤小白菜：她喜歡，感情 +${5 + bokQ}（有星級多加星數）`, r.status === 200 && r.data.gained.reaction === 'like' && r.data.town.friends.ama.points === 6 + bokQ);
    check('（加速模式）一天只能送一次', (await farmDo(groupId, { action: 'gift', villager: 'ama', item: bok }, TA)).status === 400);
    // 村民的故事（本機測試用 FARM_START_FRIEND=lin:50：跟林老師一開始就有 5 顆愛心）
    if ((fs0.friends?.lin?.points || 0) >= 50) {
      r = await farmDo(groupId, { action: 'talk', villager: 'lin' }, TA);
      check('（加速模式）跟林老師聊天：說第一段故事「第一次上台」', r.status === 200 && r.data.gained.story?.chapter === 0
        && r.data.gained.story.title === '第一次上台' && r.data.gained.story.lines.length === 4 && r.data.town.friends.lin.storyLevel === 1);
      r = await farmDo(groupId, { action: 'talk', villager: 'lin' }, TB);
      check('（加速模式）再聊：5 顆愛心的第二段「畢業紀念冊」', r.status === 200 && r.data.gained.story?.chapter === 1 && r.data.town.friends.lin.storyLevel === 2);
      r = await farmDo(groupId, { action: 'talk', villager: 'lin' }, TA);
      check('（加速模式）第三段要 8 顆愛心，現在還不會說', r.status === 200 && r.data.gained.story === null);
      check('（加速模式）聊天室說聽了林老師的故事', (await listIn(groupId, TA)).filter((m) => m.type === 'system' && m.content.includes('聽林老師說了')).length === 2);
    }
    // 再種兩顆小白菜煮炒青菜
    for (const g of [fields[42], fields[43]]) {
      await farmDo(groupId, { action: 'till', ...g }, TA);
      await farmDo(groupId, { action: 'plant', crop: 'bokchoy', ...g }, TA);
      await farmDo(groupId, { action: 'water', ...g }, TA);
    }
    await new Promise((ok) => setTimeout(ok, 3300));
    for (const g of [fields[42], fields[43]]) await farmDo(groupId, { action: 'harvest', ...g }, TA);
    const bokBefore = baseQty((await farmGet(groupId, TA)).data.items, 'crop:bokchoy');
    r = await farmDo(groupId, { action: 'cook', dish: 'stirfry' }, TA);
    check('（加速模式）兩顆小白菜煮成炒青菜，第一次煮進圖鑑', r.status === 200 && r.data.items['dish:stirfry'] === 1
      && baseQty(r.data.items, 'crop:bokchoy') === bokBefore - 2 && r.data.gained.first && r.data.dex.includes('dish:stirfry'));
    check('（加速模式）聊天室：第一次做了炒青菜，問晚餐要不要吃', (await listIn(groupId, TA)).some((m) => m.type === 'system' && m.content.includes('第一次做了炒青菜')));
    r = await j(`/api/farm/${groupId}/dishes`, {}, TB);
    check('（加速模式）今天吃什麼看得到家族牧場煮過炒青菜', r.status === 200 && r.data.dishes.some((d) => d.name === '炒青菜' && d.by === '朋友A'));
    const eD = (await farmGet(groupId, TA)).data.energy.now;
    r = await farmDo(groupId, { action: 'eat_dish', dish: 'stirfry' }, TA);
    check(`（加速模式）吃炒青菜體力 +12（${eD} → 最多 60）`, r.status === 200 && r.data.energy === Math.min(60, eD + 12) && !r.data.items['dish:stirfry']);
    const q = (await farmGet(groupId, TA)).data.request;
    if (q.item === 'crop:bokchoy' && q.qty === 1) {
      r = await farmDo(groupId, { action: 'request_fill' }, TA);
      money += q.reward;
      check(`（加速模式）交委託：拿到 ${q.reward} 元、感情 +10、今天完成`,
        r.status === 200 && r.data.money === money && r.data.town.request.done && r.data.town.friends[q.villager].points >= 10);
      check('（加速模式）委託一天只能交一次', (await farmDo(groupId, { action: 'request_fill' }, TA)).status === 400);
      check('（加速模式）聊天室說誰完成了誰的委託', (await listIn(groupId, TA)).some((m) => m.type === 'system' && m.content.includes('完成了') && m.content.includes('的委託')));
    }
  }
  // 會再長的作物：收完還在田裡，再等一下又能收
  const rc = fs0.crops[regrowCrop];
  r = await farmDo(groupId, { action: 'buy', item: 'seed:' + regrowCrop, qty: 1 }, TA);
  money -= rc.seed;
  await farmDo(groupId, { action: 'plant', crop: regrowCrop, ...f1 }, TA);
  await farmDo(groupId, { action: 'water', ...f1 }, TA);
  await new Promise((ok) => setTimeout(ok, rc.hours * 1000 + 600));
  r = await farmDo(groupId, { action: 'harvest', ...f1 }, TA);
  check(`（加速模式）${rc.name}收成後還留在田裡，回到「長大中」`, r.status === 200 && r.data.tile?.crop === regrowCrop && r.data.tile.stage === 2);
  check(`（加速模式）${rc.name}剛收完不能馬上再收`, (await farmDo(groupId, { action: 'harvest', ...f1 }, TA)).status === 400);
  await new Promise((ok) => setTimeout(ok, rc.regrow * 1000 + 600));
  r = await farmDo(groupId, { action: 'harvest', ...f1 }, TA);
  check(`（加速模式）再等 ${rc.regrow} 小時又能收，倉庫有 2 個`, r.status === 200 && baseQty(r.data.items, 'crop:' + regrowCrop) === 2);
  if ((fs0.items['ore:gold'] || 0) >= 100) {
    // 本機測試用 FARM_START_ITEMS 先放了礦石和大顆雞蛋：先賣金礦湊錢
    r = await farmDo(groupId, { action: 'ship', item: 'ore:gold', qty: 95 }, TA);
    money += 95 * fs0.ores.gold.sell;
    check(`（加速模式）賣 95 個金礦湊錢 → ${money}`, r.status === 200 && r.data.money === money, `實際 ${r.data.money}`);
    // 騎馬（第二十二期）
    r = await farmDo(groupId, { action: 'buy_horse', name: '小黑' }, TA);
    money -= fs0.horseInfo.price;
    check(`（加速模式）買一匹馬「小黑」→ ${money}`, r.status === 200 && r.data.horse?.name === '小黑' && r.data.horse.love === 0 && r.data.money === money);
    check('（加速模式）只能有一匹馬', /已經有一匹馬/.test((await farmDo(groupId, { action: 'buy_horse', name: '小白' }, TA)).data.error || ''));
    r = await farmDo(groupId, { action: 'horse_pet' }, TB);
    check('（加速模式）摸摸小黑：愛心 +1，一天一次', r.status === 200 && r.data.horse.love === 1 && r.data.horse.pettedToday
      && (await farmDo(groupId, { action: 'horse_pet' }, TA)).status === 400);
    check('（加速模式）屋子裡、溫室裡不能騎', (await farmDo(groupId, { action: 'ride', area: 'home' }, TA)).status === 400
      && (await farmDo(groupId, { action: 'ride', area: 'gh' }, TA)).status === 400);
    r = await farmDo(groupId, { action: 'ride', area: 'farm' }, TA);
    check('（加速模式）騎上去（沒開著牧場畫面的人不算在騎）', r.status === 200 && r.data.horse.rider === null);
    check('（加速模式）聊天室說買了一匹馬', (await listIn(groupId, TA)).some((m) => m.type === 'system' && m.content.includes('買了一匹馬，取名叫「小黑」')));
    // 放牧（第二十二期，本機測試用 FARM_GRAZE=open 不管幾點都能放；下雨天不能放）
    if (['sun', 'cloud'].includes((await farmGet(groupId, TA)).data.weather.today)) {
      const before = (await farmGet(groupId, TA)).data.animals.filter((a) => a.kind !== 'duck');
      r = await farmDo(groupId, { action: 'graze_out' }, TA);
      check(`（加速模式）放牧：${before.length} 隻雞、牛、羊到後山吃草，愛心都有變多`, r.status === 200 && r.data.graze.out && r.data.gained.grazed === before.length
        && before.every((b) => (r.data.animals.find((a) => a.id === b.id) || {}).love > b.love));
      check('（加速模式）已經在吃草了不能再放', /已經在後山/.test((await farmDo(groupId, { action: 'graze_out' }, TB)).data.error || ''));
      check('（加速模式）聊天室說動物去後山吃草了', (await listIn(groupId, TA)).some((m) => m.type === 'system' && m.content.includes('放到後山的草地上吃草了')));
      r = await farmDo(groupId, { action: 'graze_in' }, TB);
      check('（加速模式）趕回小屋；今天不能再放一次', r.status === 200 && !r.data.graze.out && /今天已經放牧過/.test((await farmDo(groupId, { action: 'graze_out' }, TA)).data.error || ''));
    }
    // 流星雨（第二十六期，本機測試用 FARM_METEOR=on 今晚一定有流星雨）
    {
      check('（加速模式）亂填的願望被擋', (await farmDo(groupId, { action: 'wish', wish: '__proto__' }, TA)).status === 400);
      r = await farmDo(groupId, { action: 'wish', wish: 'wealth' }, TA);
      money += fs0.wishMoney; // 成就獎金 farmDo 已經算進去了
      check(`（加速模式）許願「發大財」：錢包 +${fs0.wishMoney}（還有成就獎金）→ ${money}`, r.status === 200 && r.data.money === money && r.data.meteor?.wished === 'wealth', r.data.error || `實際 ${r.data.money}，成就 ${JSON.stringify(r.data.newAchievements)}`);
      check('（加速模式）一晚只能許一次', /已經許過願/.test((await farmDo(groupId, { action: 'wish', wish: 'health' }, TA)).data.error || ''));
      r = await farmDo(groupId, { action: 'wish', wish: 'health' }, TB);
      check('（加速模式）朋友B 許願「身體健康」：體力補滿', r.status === 200 && r.data.energy === r.data.energyMax, r.data.error);
      check('（加速模式）聊天室說誰許了什麼願', (await listIn(groupId, TA)).filter((m) => m.type === 'system' && m.content.includes('對著流星許願')).length === 2);
    }
    // 信箱（第二十五期）：寄一道菜給家人（本機測試用 FARM_START_ITEMS 放了 2 份烤玉米）；感情好的村民每週寫信
    {
      // 聊天室訊息很多，最早那則「林老師寫的信」可能不在最新的一頁，這裡只看信箱
      const mA = (await farmGet(groupId, TA)).data.mail;
      check('（加速模式）跟林老師感情好：這週林老師寫信來', mA.list.some((m) => m.from === 'lin' && fs0.villagers?.lin && m.title));
      const eB0 = (await farmGet(groupId, TB)).data.energy.now;
      r = await farmDo(groupId, { action: 'mail_send', to: IB, text: '今天辛苦了，烤玉米給你吃', item: 'dish:corn_grill' }, TC);
      check('（加速模式）寄一份烤玉米給朋友B：倉庫少一份，聊天室說附上了烤玉米', r.status === 200 && r.data.items['dish:corn_grill'] === 1
        && (await listIn(groupId, TA)).some((m) => m.type === 'system' && m.content.includes('還附上了烤玉米')), r.data.error);
      const letter = (await farmGet(groupId, TB)).data.mail.list.find((m) => m.item === 'dish:corn_grill');
      r = await farmDo(groupId, { action: 'mail_open', id: letter.id }, TB);
      const ate = r.data.gained?.ate;
      check(`（加速模式）朋友B 打開信：${ate ? `吃掉烤玉米，體力 +${r.data.gained?.energy}` : '體力是滿的，烤玉米放進倉庫'}`, r.status === 200
        && (ate ? r.data.energy === Math.min(r.data.energyMax, eB0 + fs0.dishes.corn_grill.energy) && r.data.items['dish:corn_grill'] === 1 : r.data.items['dish:corn_grill'] === 2), r.data.error);
      check('（加速模式）再打開一次不會再吃一次', (await farmDo(groupId, { action: 'mail_open', id: letter.id }, TB)).data.gained?.item === undefined);
    }
    // 捕蟲（第二十四期）：買捕蟲網，抓一隻這一批的蟲（颱風、寒流天沒有蟲就跳過）
    {
      r = await farmDo(groupId, { action: 'buy_net' }, TA);
      money -= 500;
      check(`（加速模式）買捕蟲網 → ${money}`, r.status === 200 && r.data.net === true && r.data.money === money, r.data.error);
      check('（加速模式）全家一支，不能再買', /已經有捕蟲網/.test((await farmDo(groupId, { action: 'buy_net' }, TB)).data.error || ''));
      check('（加速模式）不存在的蟲抓不到', /飛走了/.test((await farmDo(groupId, { action: 'catch', area: 'hill', idx: 99 }, TA)).data.error || ''));
      const bs = (await farmGet(groupId, TA)).data.bugs;
      const area = Object.keys(bs.areas).find((a) => bs.areas[a].length);
      if (area) {
        const b = bs.areas[area][0], e0 = (await farmGet(groupId, TA)).data.energy.now;
        r = await farmDo(groupId, { action: 'catch', area, idx: b.idx }, TA);
        const ok = r.status === 200 && (r.data.gained?.item === `bug:${b.kind}` ? r.data.items[`bug:${b.kind}`] >= 1 : r.data.gained?.escaped === true);
        check(`（加速模式）在${area}揮網抓${b.kind}：${r.data.gained?.escaped ? '飛走了' : '抓到了'}，用掉 1 點體力，那一隻不見了`, ok && r.data.energy === e0 - 1
          && !r.data.bugs.areas[area].some((x) => x.idx === b.idx), r.data.error || JSON.stringify(r.data.gained));
        check('（加速模式）同一隻不能再抓', /飛走了/.test((await farmDo(groupId, { action: 'catch', area, idx: b.idx }, TB)).data.error || ''));
        check('（加速模式）家人也看到那一隻不見了', !(await farmGet(groupId, TB)).data.bugs.areas[area].some((x) => x.idx === b.idx));
        if (r.data.gained?.first) check('（加速模式）聊天室說第一次抓到', (await listIn(groupId, TA)).some((m) => m.type === 'system' && m.content.includes('第一次抓到了')));
      } else console.log('（今天的天氣沒有蟲，跳過抓蟲）');
    }
    // 鐵匠鋪（第二十三期，本機測試用 FARM_SMITH=now 交給師傅馬上就打好）
    {
      const cu0 = (await farmGet(groupId, TA)).data.items['ore:copper'] || 0;
      r = await farmDo(groupId, { action: 'smith', tool: 'sickle' }, TA);
      money -= fs0.smithTiers[1].price;
      check(`（加速模式）打一把銅鐮刀：1,500 元和 5 個銅礦（${cu0} → ${cu0 - 5}）→ ${money}`, r.status === 200 && r.data.gained?.ready === true && r.data.gained.tier === 1
        && r.data.town?.tools?.tiers?.sickle === 1 && r.data.town.tools.smith === null && r.data.money === money && (r.data.items['ore:copper'] || 0) === cu0 - 5, r.data.error);
      const sys = (await listIn(groupId, TA)).filter((m) => m.type === 'system');
      check('（加速模式）聊天室說交給師傅、打好了', sys.some((m) => m.content.includes('交給阿鐵師傅，要打成銅鐮刀')) && sys.some((m) => m.content.includes('阿鐵師傅把銅鐮刀打好了')));
      // 銅鐮刀一次收成 3×3：種 3 顆小白菜，點中間那顆
      const row3 = [fields[66], fields[67], fields[68]];
      r = await farmDo(groupId, { action: 'buy', item: 'seed:bokchoy', qty: 3 }, TA);
      money -= fs0.crops.bokchoy.seed * 3;
      for (const g of row3) {
        await farmDo(groupId, { action: 'till', ...g }, TA);
        await farmDo(groupId, { action: 'plant', crop: 'bokchoy', ...g }, TA);
        await farmDo(groupId, { action: 'water', ...g }, TA);
      }
      await new Promise((ok) => setTimeout(ok, 3300));
      const before = (await farmGet(groupId, TA)).data;
      const ripe = before.tiles.filter((t) => row3.some((g) => g.x === t.x && g.y === t.y) && t.crop === 'bokchoy').length;
      const bok0 = baseQty(before.items, 'crop:bokchoy');
      r = await farmDo(groupId, { action: 'harvest', ...row3[1], area: true }, TA);
      check(`（加速模式）銅鐮刀一次收成 ${ripe} 顆小白菜`, r.status === 200 && ripe >= 2 && r.data.gained?.qty === ripe && r.data.tiles?.length === ripe
        && baseQty(r.data.items, 'crop:bokchoy') === bok0 + ripe && r.data.tiles.every((t) => !t.crop), r.data.error || JSON.stringify(r.data.gained));
      check('（加速模式）附近沒有熟的就不收', /沒有熟了的/.test((await farmDo(groupId, { action: 'harvest', ...row3[1], area: true }, TA)).data.error || ''));
      check('（加速模式）不是田不能收', (await farmDo(groupId, { action: 'harvest', x: 5, y: 5, area: true }, TA)).status === 400);
    }
    // 肥料（第十九期）
    r = await farmDo(groupId, { action: 'buy', item: 'fert:speed', qty: 2 }, TA);
    money -= 2 * fs0.ferts.speed.price;
    check(`（加速模式）買 2 包速效肥料 → ${money}`, r.status === 200 && r.data.items['fert:speed'] === 2 && r.data.money === money);
    r = await farmDo(groupId, { action: 'fertilize', fert: 'speed', ...fields[3] }, TA);
    check('（加速模式）施速效肥料：田上記著肥料、長得快 1.25 倍', r.status === 200 && r.data.tile.fert === 'speed' && r.data.tile.rate === 1.25 && r.data.items['fert:speed'] === 1);
    check('（加速模式）同一格不能再施', /已經施了速效肥料/.test((await farmDo(groupId, { action: 'fertilize', fert: 'speed', ...fields[3] }, TA)).data.error || ''));
    r = await farmGet(groupId, TB);
    check('（加速模式）家人也看到施了肥料', r.data.tiles.some((t) => t.x === fields[3].x && t.y === fields[3].y && t.fert === 'speed' && t.rate === 1.25));
    // 灑水器、稻草人（第十九期）：擺在翻好、還沒種東西的田中間
    r = await farmDo(groupId, { action: 'buy_gear', kind: 'sprinkler' }, TA);
    money -= fs0.gearKinds.sprinkler.price;
    check(`（加速模式）用錢和銅礦買灑水器 → ${money}`, r.status === 200 && r.data.items['gear:sprinkler'] === 1 && r.data.money === money);
    const spot = fields[5];
    check('（加速模式）灑水器要擺在田裡、空的格子', (await farmDo(groupId, { action: 'place_gear', kind: 'sprinkler', x: 5, y: 5 }, TA)).status === 400
      && /種了東西/.test((await farmDo(groupId, { action: 'place_gear', kind: 'sprinkler', ...f1 }, TA)).data.error || ''));
    r = await farmDo(groupId, { action: 'place_gear', kind: 'sprinkler', ...spot, map: 'farm' }, TA);
    const far = Date.now() + 7 * 86400000;
    check('（加速模式）擺好灑水器：上下左右 3 格翻好的田馬上變濕、而且一直是濕的', r.status === 200 && r.data.gear.length === 1 && r.data.tiles.length === 3
      && r.data.tiles.every((t) => Math.abs(t.x - spot.x) + Math.abs(t.y - spot.y) === 1 && t.wetUntil > far) && !r.data.items['gear:sprinkler']);
    check('（加速模式）擺了灑水器的那格不能澆水、播種、施肥', /灑水器/.test((await farmDo(groupId, { action: 'water', ...spot }, TA)).data.error || '')
      && /灑水器/.test((await farmDo(groupId, { action: 'plant', crop: 'bokchoy', ...spot }, TA)).data.error || '')
      && /灑水器/.test((await farmDo(groupId, { action: 'fertilize', fert: 'speed', ...spot }, TA)).data.error || ''));
    r = await farmGet(groupId, TB);
    check('（加速模式）家人也看到灑水器，旁邊的田一直是濕的', r.data.gear.some((g) => g.x === spot.x && g.y === spot.y && g.kind === 'sprinkler')
      && r.data.tiles.filter((t) => Math.abs(t.x - spot.x) + Math.abs(t.y - spot.y) === 1).every((t) => t.wetUntil > far));
    r = await farmDo(groupId, { action: 'pickup_gear', ...spot }, TB);
    check('（加速模式）收起灑水器：回到倉庫，被澆過的田今天還是濕的、但不會一直濕', r.status === 200 && r.data.items['gear:sprinkler'] === 1 && r.data.gear.length === 0
      && r.data.tiles.length === 3 && r.data.tiles.every((t) => t.wetUntil > Date.now() && t.wetUntil < far));
    r = await farmDo(groupId, { action: 'buy_gear', kind: 'scarecrow' }, TA);
    money -= fs0.gearKinds.scarecrow.price;
    r = await farmDo(groupId, { action: 'place_gear', kind: 'scarecrow', ...fields[7] }, TA);
    check(`（加速模式）買稻草人擺在田裡 → ${money}`, r.status === 200 && r.data.money === money && r.data.gear.some((g) => g.kind === 'scarecrow' && g.x === fields[7].x));
    check('（加速模式）同一格不能再擺', /已經擺了/.test((await farmDo(groupId, { action: 'place_gear', kind: 'sprinkler', ...fields[7] }, TA)).data.error || ''));
    r = await farmGet(groupId, TA);
    let it = r.data.items;
    r = await farmDo(groupId, { action: 'buy_machine', machine: 'mayo' }, TA);
    money -= fs0.machineKinds.mayo.price;
    check('（加速模式）買美乃滋機：扣錢、扣 3 個銅礦、放在牧場', r.status === 200 && r.data.money === money
      && r.data.items['ore:copper'] === it['ore:copper'] - 3 && r.data.machines.mayo?.input === null);
    check('（加速模式）聊天室說買了美乃滋機', (await listIn(groupId, TA)).some((m) => m.type === 'system' && m.content.includes('買了美乃滋機')));
    check('（加速模式）同一種只能買一台', /已經有/.test((await farmDo(groupId, { action: 'buy_machine', machine: 'mayo' }, TA)).data.error || ''));
    check('（加速模式）美乃滋機不能放番茄、一次最多 5 個', /不能放/.test((await farmDo(groupId, { action: 'machine_put', machine: 'mayo', item: 'crop:tomato', qty: 1 }, TA)).data.error || '')
      && (await farmDo(groupId, { action: 'machine_put', machine: 'mayo', item: 'prod:egg_l', qty: 6 }, TA)).status === 400);
    r = await farmDo(groupId, { action: 'machine_put', machine: 'mayo', item: 'prod:egg_l', qty: 3 }, TB);
    check('（加速模式）朋友B 放 3 個大顆雞蛋進去', r.status === 200 && r.data.machines.mayo.input === 'prod:egg_l' && r.data.machines.mayo.qty === 3
      && r.data.machines.mayo.output === 'good:mayo_l' && r.data.items['prod:egg_l'] === 2);
    check('（加速模式）還在做不能拿、也不能再放', /還在做/.test((await farmDo(groupId, { action: 'machine_take', machine: 'mayo' }, TA)).data.error || '')
      && /正在做/.test((await farmDo(groupId, { action: 'machine_put', machine: 'mayo', item: 'prod:egg_l', qty: 1 }, TA)).data.error || ''));
    check('（加速模式）朋友A 打開也看到美乃滋機在做', (await farmGet(groupId, TA)).data.machines.mayo?.qty === 3);
    await new Promise((ok) => setTimeout(ok, fs0.machineKinds.mayo.hours * 1000 + 600));
    r = await farmDo(groupId, { action: 'machine_take', machine: 'mayo' }, TA);
    check('（加速模式）3 小時後拿出高級美乃滋 ×3，第一次做進圖鑑', r.status === 200 && r.data.items['good:mayo_l'] === 3 && r.data.gained.qty === 3
      && r.data.gained.first === true && r.data.dex.includes('good:mayo_l') && r.data.machines.mayo.input === null);
    check('（加速模式）聊天室說第一次做出了高級美乃滋', (await listIn(groupId, TA)).some((m) => m.type === 'system' && m.content.includes('第一次做出了高級美乃滋')));
    r = await farmDo(groupId, { action: 'ship', item: 'good:mayo_l', qty: 3 }, TA);
    money += 3 * fs0.goods.mayo_l.sell;
    check(`（加速模式）加工品可以出貨（3 × ${fs0.goods.mayo_l.sell}）`, r.status === 200 && r.data.money === money);
    // 溫室
    it = r.data.items;
    r = await farmDo(groupId, { action: 'build', what: 'greenhouse' }, TA);
    money -= fs0.builds.greenhouse.price;
    check('（加速模式）蓋溫室：扣錢和礦石', r.status === 200 && r.data.build?.ghBuilt === true && r.data.money === money
      && Object.entries(fs0.builds.greenhouse.need).every(([i, q]) => (r.data.items[i] || 0) === it[i] - q));
    check('（加速模式）溫室只能蓋一次', /已經蓋好/.test((await farmDo(groupId, { action: 'build', what: 'greenhouse' }, TA)).data.error || ''));
    check('（加速模式）聊天室說蓋好了溫室、朋友B 也看到', (await listIn(groupId, TA)).some((m) => m.type === 'system' && m.content.includes('蓋好了溫室'))
      && (await farmGet(groupId, TB)).data.ghBuilt === true);
    const off = cropIds.filter((id) => !inSeasonNow(id)).sort((a, b) => fs0.crops[a].hours - fs0.crops[b].hours)[0];
    r = await farmDo(groupId, { action: 'buy', item: 'seed:' + off, qty: 1 }, TA);
    money -= fs0.crops[off].seed;
    check(`（加速模式）蓋了溫室，別季的${fs0.crops[off].name}種子也買得到`, r.status === 200 && r.data.money === money);
    const out = fields[44];
    await farmDo(groupId, { action: 'till', ...out, map: 'farm' }, TA);
    check('（加速模式）別季的作物還是不能種在外面', /溫室/.test((await farmDo(groupId, { action: 'plant', crop: off, ...out, map: 'farm' }, TA)).data.error || ''));
    r = await farmDo(groupId, { action: 'till', x: 2, y: 2, map: 'gh' }, TA);
    check('（加速模式）溫室的田剛翻好是乾的（下雨也淋不到）', r.status === 200 && r.data.tile.tilled && r.data.tile.wetUntil === 0);
    r = await farmDo(groupId, { action: 'plant', crop: off, x: 2, y: 2, map: 'gh' }, TA);
    check(`（加速模式）溫室裡可以種別季的${fs0.crops[off].name}`, r.status === 200 && r.data.tile.crop === off);
    await farmDo(groupId, { action: 'water', x: 2, y: 2, map: 'gh' }, TA);
    await new Promise((ok) => setTimeout(ok, fs0.crops[off].hours * 1000 + 600));
    r = await farmDo(groupId, { action: 'harvest', x: 2, y: 2, map: 'gh' }, TB);
    check(`（加速模式）${fs0.crops[off].hours} 小時後在溫室收成`, r.status === 200 && baseQty(r.data.items, 'crop:' + off) >= 1);
    check('（加速模式）溫室的田大家都看得到（存在同一個牧場）', (await farmGet(groupId, TA)).data.tiles.some((t) => t.x === 2 && t.y === 2 && t.tilled));
    // 房子擴建
    const eB = (await farmGet(groupId, TB)).data.energy.now;
    const eA = (await farmGet(groupId, TA)).data.energy.now;
    r = await farmDo(groupId, { action: 'build', what: 'house2' }, TA);
    money -= fs0.builds.house2.price;
    check('（加速模式）擴建大臥室：體力上限 80、今天的體力也 +20', r.status === 200 && r.data.build.houseLevel === 2 && r.data.energyMax === 80
      && r.data.energy === eA + 20 && r.data.money === money);
    r = await farmGet(groupId, TB);
    check('（加速模式）朋友B 的體力也多了 20', r.data.energy.now === eB + 20 && r.data.energy.max === 80 && r.data.houseLevel === 2);
    r = await farmDo(groupId, { action: 'build', what: 'house3' }, TB);
    money -= fs0.builds.house3.price;
    check('（加速模式）擴建二樓：體力上限 100', r.status === 200 && r.data.build.houseLevel === 3 && r.data.energyMax === 100 && r.data.money === money);
    check('（加速模式）已經擴建過的不能再蓋', /已經擴建/.test((await farmDo(groupId, { action: 'build', what: 'house2' }, TA)).data.error || ''));
    check('（加速模式）聊天室說擴建了房子', (await listIn(groupId, TA)).filter((m) => m.type === 'system' && m.content.includes('把房子擴建成')).length === 2);
    // 果樹、蜂箱（本機測試用 FARM_FAST_TREES=2：果樹 2 小時長大、再結果，蜂箱 2 小時有蜜）
    if (fs0.trees && (await farmGet(groupId, TA)).data.trees !== undefined) {
      r = await farmDo(groupId, { action: 'buy_sapling', tree: 'guava', qty: 1 }, TA);
      money -= fs0.treeKinds.guava.price;
      check('（加速模式）買一棵芭樂樹苗', r.status === 200 && r.data.items['sapling:guava'] === 1 && r.data.money === money);
      r = await farmDo(groupId, { action: 'buy_sapling', tree: 'longan', qty: 1 }, TA);
      money -= fs0.treeKinds.longan.price;
      await farmDo(groupId, { action: 'plant_tree', spot: 0, tree: 'guava' }, TA);
      r = await farmDo(groupId, { action: 'plant_tree', spot: 1, tree: 'longan' }, TB);
      check('（加速模式）種下芭樂樹和龍眼樹，樹苗用掉了', r.status === 200 && r.data.trees.length === 2 && !r.data.items['sapling:guava'] && !r.data.items['sapling:longan']);
      check('（加速模式）同一個位置不能種兩棵、還沒長大不能摘', /已經種了/.test((await farmDo(groupId, { action: 'plant_tree', spot: 0, tree: 'guava' }, TA)).data.error || '')
        && /還沒長大/.test((await farmDo(groupId, { action: 'pick', spot: 0 }, TA)).data.error || ''));
      r = await farmDo(groupId, { action: 'buy_hive' }, TA);
      money -= fs0.hive.price;
      check('（加速模式）買一個蜂箱，放在第一個空位', r.status === 200 && r.data.hives.length === 1 && r.data.hives[0].spot === 0 && r.data.money === money);
      await new Promise((ok) => setTimeout(ok, 2600));
      r = await farmDo(groupId, { action: 'pick', spot: 0 }, TB);
      check('（加速模式）芭樂樹長大了，摘到 2 個芭樂，第一次進圖鑑', r.status === 200 && r.data.items['fruit:guava'] === 2 && r.data.gained.first === true && r.data.dex.includes('fruit:guava'));
      check('（加速模式）聊天室說摘到第一批芭樂', (await listIn(groupId, TA)).some((m) => m.type === 'system' && m.content.includes('摘到了第一批芭樂')));
      check('（加速模式）剛摘過不能馬上再摘', /摘過了/.test((await farmDo(groupId, { action: 'pick', spot: 0 }, TA)).data.error || ''));
      if (fs0.season !== 'winter') {
        r = await farmDo(groupId, { action: 'collect_honey', spot: 0 }, TA);
        check('（加速模式）龍眼樹長大了，蜂箱收到龍眼蜜', r.status === 200 && r.data.items['prod:honey_l'] === 1 && r.data.gained.item === 'prod:honey_l');
        check('（加速模式）剛收完要再等', /還沒好/.test((await farmDo(groupId, { action: 'collect_honey', spot: 0 }, TA)).data.error || ''));
      }
      r = await farmDo(groupId, { action: 'remove_tree', spot: 1 }, TA);
      check('（加速模式）可以把樹移走', r.status === 200 && r.data.trees.length === 1);
    }
    // 小鎮修復計畫：找一樣倉庫裡有、清單上也有的東西交出去
    {
      const st = (await farmGet(groupId, TA)).data;
      const pick = Object.values(st.projects.list).flatMap((P) => Object.entries(P.bundles))
        .flatMap(([bid, B]) => Object.entries(B.need).map(([k, q]) => ({ bid, k, q }))).find((x) => x.k.includes(':') && baseQty(st.items, x.k) > 0);
      if (pick) {
        const before = baseQty(st.items, pick.k), want = Math.min(before, pick.q); // 有星級的也算（交的時候一起交）
        r = await farmDo(groupId, { action: 'donate', bundle: pick.bid, item: pick.k }, TA);
        check(`（加速模式）修復計畫：交了 ${want} 個 ${pick.k}（只交需要的數量）`, r.status === 200 && r.data.gained.donated === want
          && r.data.projects.given[pick.bid][pick.k] === want && baseQty(r.data.items, pick.k) === before - want);
        if (want === pick.q) check('（加速模式）交齊的那一項不能再交', /交齊/.test((await farmDo(groupId, { action: 'donate', bundle: pick.bid, item: pick.k }, TB)).data.error || ''));
        check('（加速模式）朋友B 打開牧場也看到交了', (await farmGet(groupId, TB)).data.projects.given[pick.bid][pick.k] === want);
      }
    }
    // 動物寶寶（本機測試用 FARM_START_LOVE=duck:20：買來的鴨子就是滿愛心）
    r = await farmDo(groupId, { action: 'buy_animal', kind: 'duck', name: '阿呱' }, TA);
    money -= fs0.animalKinds.duck.price;
    const duck = r.data.animals?.find((a) => a.name === '阿呱');
    check('（加速模式）買一隻鴨子', r.status === 200 && duck?.kind === 'duck' && r.data.money === money);
    if (duck && duck.love >= 20) {
      await farmDo(groupId, { action: 'buy', item: 'feed', qty: 5 }, TA);
      money -= 5 * fs0.feedPrice;
      await farmDo(groupId, { action: 'feed', animalId: duck.id }, TA);
      await new Promise((ok) => setTimeout(ok, fs0.animalKinds.duck.hours * 1000 + 600));
      r = await farmDo(groupId, { action: 'collect', animalId: duck.id }, TA);
      const baby = r.data.animals?.find((a) => a.name === '阿呱寶寶');
      check('（加速模式）滿愛心的鴨子收到雙黃鴨蛋，還生了一隻小鴨寶寶', r.status === 200 && r.data.gained.item === 'prod:duck_egg_l'
        && r.data.gained.baby?.name === '阿呱寶寶' && baby?.kind === 'duck' && baby.babyUntil > Date.now() && baby.love === 0);
      check('（加速模式）聊天室說生了小鴨', (await listIn(groupId, TA)).some((m) => m.type === 'system' && m.content.includes('生了一隻小鴨「阿呱寶寶」')));
      r = await farmDo(groupId, { action: 'feed', animalId: baby.id }, TB);
      const b2 = r.data.animals?.find((a) => a.id === baby.id);
      check('（加速模式）寶寶吃飯會長愛心，但還沒有產品', r.status === 200 && b2.love === 1 && b2.fedToday && b2.readyAt === 0);
      check('（加速模式）寶寶不能參加動物選美', /寶寶還太小/.test((await farmDo(groupId, { action: 'beauty_enter', animalId: baby.id }, TA)).data.error || ''));
      check('（加速模式）鴨子今天吃過了，不能再餵（一天一次）', /吃過了/.test((await farmDo(groupId, { action: 'feed', animalId: duck.id }, TA)).data.error || ''));
    }
  }
}

console.log('\n--- 管理員 ---');
r = await j(`/api/admin/users/${IC}/reset-password`, { method: 'POST' }, A0);
const temp = r.data.tempPassword;
check('管理員幫成員重設密碼', r.status === 200 && typeof temp === 'string' && temp.length >= 6);
check('舊密碼不能用了', (await j('/api/login', { method: 'POST', body: { username: u('c'), password: PASS } })).status === 401);
check('臨時密碼可以登入', (await j('/api/login', { method: 'POST', body: { username: u('c'), password: temp } })).status === 200);
r = await j('/api/admin/export', {}, A0);
check('管理員可以下載備份', r.status === 200 && Array.isArray(r.data.users) && r.data.messageCount > 0);
check('備份包含牧場的動物', (r.data.farmAnimals || []).some((a) => a.name === '小花'));
check('備份包含跟村民的感情', Array.isArray(r.data.farmFriends));
check('備份包含圖鑑', (r.data.farmDex || []).length >= 2);
check('備份包含加工機', Array.isArray(r.data.farmMachines));
check('備份包含果樹和蜂箱', Array.isArray(r.data.farmTrees) && Array.isArray(r.data.farmHives));
check('備份包含動物選美', (r.data.farmBeauty || []).some((b) => b.animal_name === '小花'));
check('備份包含洞窟到過第幾層', Array.isArray(r.data.farmCave));
check('備份包含小鎮修復計畫', Array.isArray(r.data.farmBundles) && Array.isArray(r.data.farmProjects));
check('備份包含裝飾', Array.isArray(r.data.farmDecos));
check('備份包含成就和累計', (r.data.farmAchievements || []).some((a) => a.id === 'pet') && Array.isArray(r.data.farmStats));

console.log('\n--- 速度與備份上限（防止效能退步）---');
// 這段會放 30 張約 450KB 的照片進去，量「打開聊天室」與「取照片」的時間，並檢查備份每頁大小有上限。
// 門檻抓得很寬（正常值的十倍左右），只抓「慢了好幾倍」這種退步，不會因為電腦慢一點就失敗。
// 例：曾經因為列訊息時把每張照片整張解碼，打開這個聊天室從 21ms 變成 1289ms。
const SPEED_PHOTO = 'data:image/jpeg;base64,' + Buffer.alloc(460000, 7).toString('base64');
const speedConv = (await j('/api/conversations', { method: 'POST', body: { type: 'group', name: '速度測試', memberIds: [IA, IB] } }, A0)).data.conversation.id;
for (let k = 0; k < 30; k++)
  await j(`/api/conversations/${speedConv}/messages`, { method: 'POST', body: { type: 'image', content: SPEED_PHOTO } }, A0);
let speedList;
const openMs = await medianMs(async () => { speedList = await j(`/api/conversations/${speedConv}/messages`, {}, A0); });
check(`打開 30 張照片的聊天室在 300ms 內（實測 ${openMs.toFixed(0)}ms）`, openMs < 300);
const speedMedia = speedList.data.messages.find((m) => m.type === 'image')?.meta?.media;
const photoMs = await medianMs(() => fetch(B + speedMedia).then((res) => res.arrayBuffer()));
check(`取一張照片在 50ms 內（實測 ${photoMs.toFixed(0)}ms）`, photoMs < 50);
// 備份：每頁內容要有上限（伺服器記憶體 128MB；一次全拿的話照片一多就會失敗）
const exMeta = (await j('/api/admin/export', {}, A0)).data;
let exAfter = 0, exTotal = 0, exMaxPage = 0;
for (;;) {
  const res = await fetch(`${B}/api/admin/export?after=${exAfter}`, { headers: { authorization: 'Bearer ' + A0 } });
  const text = await res.text();
  const page = JSON.parse(text);
  exTotal += page.messages.length;
  exMaxPage = Math.max(exMaxPage, text.length);
  if (page.next == null) break;
  exAfter = page.next;
}
check(`備份分頁拿完全部訊息（${exTotal} / ${exMeta.messageCount}）`, exTotal === exMeta.messageCount);
check(`備份每頁不超過 10.5MB（最大一頁 ${(exMaxPage / 1048576).toFixed(1)}MB）`, exMaxPage <= 10.5 * 1048576);

console.log(`\n結果：${pass} 通過，${fail} 失敗`);
process.exit(fail ? 1 : 0);
