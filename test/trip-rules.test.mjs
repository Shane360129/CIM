// 旅遊行程規則引擎的自動測試：npm test（node --test，不需要安裝任何套件）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseDayHeader, parseTripText, planTrip, normalizePlan, splitTrips, analyzeTrips, keepFromPlan,
  planToRuleText, planToIcs, parseBudget, parsePeople, itemMapQuery, mapsSearchUrl, dayRouteUrl,
} from '../public/trip-rules.js';

const TEMPLATE = `旅程：京阪 5 日親子遊
出發：2026/12/20
天數：5
旅伴：爸媽、小孩
節奏：輕鬆
預算：每人 4 萬
住宿：難波○○飯店 12/20-12/22
住宿：京都四條△△旅館 12/22-12/24

Day 1
07:30 桃園機場起飛 #交通
11:00 抵達關西機場 #交通 // 搭南海電鐵到難波
晚上 道頓堀 @大阪

Day 3 京都
09:00-11:00 和服體驗 @京都 // 已預約

Day 5
18:20 關西機場起飛 #交通

想去：
- 環球影城
- 清水寺 @京都
- 伏見稻荷 @京都
- 嵐山 @京都
- 奈良公園 @奈良
- 大阪城 @大阪
想吃：燒肉、一蘭拉麵 @大阪、湯豆腐 @京都`;

const toMin = (t) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
const allItems = (plan) => plan.days.flatMap((d) => d.items.map((it) => ({ ...it, day: d.day, date: d.date })));
const find = (plan, title) => allItems(plan).find((it) => it.title.includes(title));

// 同一天的項目不能重疊
function assertNoOverlap(plan) {
  for (const d of plan.days) {
    const timed = d.items.filter((it) => it.time && it.end);
    for (let i = 1; i < timed.length; i++) {
      assert.ok(toMin(timed[i].time) >= toMin(timed[i - 1].end),
        `Day ${d.day}：「${timed[i - 1].title}」${timed[i - 1].time}-${timed[i - 1].end} 和「${timed[i].title}」${timed[i].time} 重疊`);
    }
  }
}

test('每一天的標題：各種寫法', () => {
  assert.deepEqual(parseDayHeader('Day 1'), { day: 1, rest: '' });
  assert.deepEqual(parseDayHeader('D3 京都'), { day: 3, rest: '京都' });
  assert.deepEqual(parseDayHeader('第二天：奈良'), { day: 2, rest: '奈良' });
  assert.deepEqual(parseDayHeader('第12天'), { day: 12, rest: '' });
  assert.deepEqual(parseDayHeader('2026/12/20 抵達'), { date: '2026-12-20', rest: '抵達' });
  assert.deepEqual(parseDayHeader('【2026年12月21日（一）】大阪'), { date: '2026-12-21', rest: '大阪' });
  assert.deepEqual(parseDayHeader('Day 1 2026/12/20 抵達・道頓堀'), { date: '2026-12-20', rest: '抵達・道頓堀', day: 1 });
  assert.equal(parseDayHeader('09:00 清水寺'), null);
  assert.equal(parseDayHeader('2026/2/30 不存在的日期'), null);
});

test('基本資料、住宿區間、清單', () => {
  const r = parseTripText(TEMPLATE);
  assert.equal(r.meta.title, '京阪 5 日親子遊');
  assert.equal(r.meta.start, '2026-12-20');
  assert.equal(r.meta.days, 5);
  assert.deepEqual(r.stays[0], { name: '難波○○飯店', from: '2026-12-20', to: '2026-12-22' });
  assert.equal(r.days.length, 3);
  assert.equal(r.days[1].title, '京都');
  assert.deepEqual(r.wishes.map((w) => w.title), ['環球影城', '清水寺', '伏見稻荷', '嵐山', '奈良公園', '大阪城', '燒肉', '一蘭拉麵', '湯豆腐']);
  assert.equal(r.wishes.find((w) => w.title === '一蘭拉麵').place, '大阪');
  assert.equal(r.wishes.find((w) => w.title === '燒肉').category, '餐食');
  assert.ok(r.wishes.find((w) => w.title === '環球影城').allDay);
});

test('行程項目：時間、地點、分類、備註、營業時間、公休、必去', () => {
  const r = parseTripText(`Day 1
09:00-11:30 和服體驗 @京都 #體驗 // 已預約
- 東京國立博物館 @上野 公休 週一 營業 09:30-17:00
- 美術館 // 營業 10:00-18:00，週三公休，要預約
- ★清水寺 @京都
- 金閣寺（必去）
- !伏見稻荷 #景點
- 官網連結 // https://example.com/a?b=1
- 夜市 營業 17:00-01:00`);
  const [kimono, museum, art, kiyomizu, kinkaku, fushimi, link, market] = r.days[0].items;
  assert.equal(kimono.time, '09:00');
  assert.equal(kimono.end, '11:30');
  assert.equal(kimono.place, '京都');
  assert.equal(kimono.category, '活動');
  assert.equal(kimono.note, '已預約');
  assert.deepEqual(museum.hours, { o: 570, c: 1020 });
  assert.deepEqual(museum.closed, { days: [1], dates: [] });
  assert.equal(museum.title, '東京國立博物館');
  assert.deepEqual(art.hours, { o: 600, c: 1080 });
  assert.deepEqual(art.closed.days, [3]);
  assert.equal(art.note, '要預約');
  assert.ok(kiyomizu.must && kinkaku.must && fushimi.must);
  assert.equal(kinkaku.title, '金閣寺');
  assert.equal(fushimi.title, '伏見稻荷');
  assert.equal(link.note, 'https://example.com/a?b=1');
  assert.deepEqual(market.hours, { o: 1020, c: 1500 }); // 過午夜
  assert.equal(market.hint, '19:00'); // 夜市自動排晚上
});

test('清單遇到空行就結束；空行後面還是「- 」開頭就算同一個清單', () => {
  const r = parseTripText(`Day 1
10:00 抵達 #交通

想去：
- 清水寺

- 金閣寺

下午 新宿逛街`);
  assert.deepEqual(r.wishes.map((w) => w.title), ['清水寺', '金閣寺']);
  assert.deepEqual(r.days[0].items.map((it) => it.title), ['抵達', '新宿逛街']);
});

test('清單裡寫了時間、又有前一天：當成那一天的行程', () => {
  const r = parseTripText('Day 2\n想去：\n- 清水寺\n18:00 晚餐 湯豆腐');
  assert.deepEqual(r.wishes.map((w) => w.title), ['清水寺']);
  assert.equal(r.days[0].items[0].time, '18:00');
});

test('必去清單、清單逗號拆分不會拆開公休日期', () => {
  const r = parseTripText('必去：清水寺、金閣寺\n想去：拉麵店 公休：12/31、1/1\n- 博物館 週一、週二公休');
  assert.deepEqual(r.wishes.map((w) => [w.title, !!w.must]), [['清水寺', true], ['金閣寺', true], ['拉麵店', false], ['博物館', false]]);
  assert.deepEqual(r.wishes[2].closed.dates, ['12-31', '01-01']);
  assert.deepEqual(r.wishes[3].closed.days, [1, 2]);
});

test('排程：範本排出合理的 5 天行程', () => {
  const { plan } = planTrip({ text: TEMPLATE });
  assert.equal(plan.days.length, 5);
  assert.deepEqual(plan.days.map((d) => d.date), ['2026-12-20', '2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24']);
  assert.equal(plan.title, '京阪 5 日親子遊');
  assertNoOverlap(plan);
  // 主題樂園獨占一天，而且排在中間的日子
  const usj = find(plan, '環球影城');
  assert.ok(usj.day > 1 && usj.day < 5);
  assert.equal(plan.days[usj.day - 1].items.filter((it) => it.category === '景點').length, 1);
  // 京都的景點和京都那天排在一起
  assert.equal(find(plan, '清水寺').day, 3);
  // 抵達日：落地 1.5 小時後才開始；回程日：起飛 3 小時前結束
  const day1 = plan.days[0].items.filter((it) => it.end);
  assert.ok(day1.every((it) => toMin(it.time) >= toMin('12:30')));
  const day5 = plan.days[4].items.filter((it) => it.end);
  assert.ok(day5.every((it) => toMin(it.end) <= toMin('15:20')));
  // 想吃的排進午晚餐
  assert.ok(find(plan, '燒肉').title.startsWith('午餐') || find(plan, '燒肉').title.startsWith('晚餐'));
  // 住宿依日期區間
  assert.deepEqual(plan.days.map((d) => d.stay), ['難波○○飯店', '難波○○飯店', '京都四條△△旅館', '京都四條△△旅館', '']);
  // 預算
  assert.deepEqual(plan.budgetInfo, { text: '每人 4 萬', amount: 40000, currency: 'TWD', perPerson: true });
  assert.equal(plan.currency, 'JPY');
  // 已預約的不再提醒預約
  assert.ok(!plan.suggestions.some((s) => s.includes('和服體驗') && s.includes('預約')));
});

test('排程：公休日不排、營業時間內排完', () => {
  const { plan } = planTrip({
    text: `出發：2026/12/21
天數：4
Day 1
10:00 抵達成田機場 #交通
必去：
- 淺草寺 @淺草 營業 06:00-17:00
- 東京國立博物館 @上野 公休 週一 營業 09:30-17:00
想去：
- 晴空塔
- teamLab 星球 @豐洲 公休：週四
- 築地場外市場 營業 05:00-14:00
- 明治神宮 @原宿
- 澀谷 Sky 營業 10:00-22:30
- !吉卜力美術館 公休 週二`,
  });
  assertNoOverlap(plan);
  const weekdayOf = (iso) => new Date(`${iso}T00:00:00Z`).getUTCDay();
  assert.notEqual(weekdayOf(find(plan, '東京國立博物館').date), 1);
  assert.notEqual(weekdayOf(find(plan, '吉卜力').date), 2);
  assert.notEqual(weekdayOf(find(plan, 'teamLab').date), 4);
  for (const it of allItems(plan).filter((x) => x.hours)) {
    const [o, c] = it.hours.split('-').map(toMin);
    assert.ok(toMin(it.time) >= o, `${it.title} 在開門前`);
    assert.ok(toMin(it.end) <= (c <= o ? c + 1440 : c), `${it.title} 超過關門時間`);
  }
  // 必去的都有排進去
  for (const t of ['淺草寺', '東京國立博物館', '吉卜力']) assert.ok(find(plan, t), `${t} 沒排進去`);
  assert.ok(find(plan, '吉卜力').must);
});

test('排程：每一天都公休的地方，會說明沒排的原因', () => {
  const { plan } = planTrip({ text: '出發：2026/12/21\n天數：1\n想去：\n- 某博物館 公休 週一' });
  assert.ok(!find(plan, '某博物館'));
  assert.ok(plan.suggestions.some((s) => s.includes('某博物館') && s.includes('公休')));
});

test('排程：排不下時，必去的優先', () => {
  const text = `天數：1
節奏：輕鬆
想去：
- 景點一 @A區
- 景點二 @B區
- 景點三 @C區
- 景點四 @D區
- !景點五 @E區`;
  const { plan } = planTrip({ text });
  assert.ok(find(plan, '景點五'), '必去的沒排進去');
  assert.ok(plan.suggestions.some((s) => s.includes('排不下')));
});

test('排程：跨區移動會加上移動時間，也可以自己寫「移動：」', () => {
  const base = `天數：1
Day 1
09:00-10:30 嵐山 @京都
- 奈良公園 @奈良`;
  const a = planTrip({ text: base }).plan;
  const nara = find(a, '奈良公園');
  assert.equal(nara.move, '京都→奈良 約 50 分鐘');
  assert.ok(toMin(nara.time) >= toMin('10:30') + 50);
  assert.ok(a.days[0].tips.some((t) => t.includes('跨區移動')));
  const b = planTrip({ text: `${base}\n移動：京都-奈良 90` }).plan;
  assert.equal(find(b, '奈良公園').move, '京都→奈良 約 90 分鐘');
  // 自訂區域
  const c = planTrip({ text: '區域：竹林區＝竹林、渡月橋\n移動：京都-竹林區 40\n天數：1\nDay 1\n09:00-10:00 清水寺\n- 渡月橋' }).plan;
  assert.equal(find(c, '渡月橋').move, '京都→竹林區 約 40 分鐘');
});

test('重新規劃：📌 固定的項目、刪掉的項目、改過的主題都會保留', () => {
  const first = planTrip({ text: TEMPLATE }).plan;
  const edited = JSON.parse(JSON.stringify(first));
  // 把清水寺移到 Day 4 並固定在 16:00；刪掉嵐山；改 Day 2 主題
  const kiyo = find(edited, '清水寺');
  edited.days[kiyo.day - 1].items = edited.days[kiyo.day - 1].items.filter((it) => !it.title.includes('清水寺'));
  edited.days[3].items.push({ time: '16:00', end: '17:30', title: '清水寺夜間參拜', place: '京都', note: '', category: '景點', locked: true, src: 'kiyomizu-src' });
  const arashi = find(edited, '嵐山');
  edited.days[arashi.day - 1].items = edited.days[arashi.day - 1].items.filter((it) => it.title !== '嵐山');
  edited.hidden = ['嵐山'];
  edited.days[1].title = '環球影城玩整天';
  edited.days[1].titleLocked = true;
  const plan = normalizePlan(edited);
  // 原本文字裡的「清水寺」要跟著固定項目的 src 被略過：把 src 換成文字裡的 src
  plan.days[3].items.find((it) => it.locked).src = '清水寺';

  const again = planTrip({ text: TEMPLATE, keep: keepFromPlan(plan) }).plan;
  const locked = allItems(again).filter((it) => it.locked);
  assert.equal(locked.length, 1);
  assert.equal(locked[0].day, 4);
  assert.equal(locked[0].time, '16:00');
  assert.ok(!allItems(again).some((it) => it.title === '清水寺'), '文字裡的清水寺應該被固定項目取代');
  assert.ok(!find(again, '嵐山'), '刪掉的嵐山不該回來');
  assert.equal(again.days[1].title, '環球影城玩整天');
  assert.ok(again.days[1].titleLocked);
  assert.deepEqual(again.hidden, ['嵐山']);
  assertNoOverlap(again);
});

test('排程：依住宿判斷順路，不把別區的景點塞進已經在另一區的日子', () => {
  const first = planTrip({ text: TEMPLATE }).plan;
  // 把道頓堀移到 Day 2 晚上並固定：Day 2 住大阪，京都的景點不該被排進來
  const edited = JSON.parse(JSON.stringify(first));
  const dotonbori = find(edited, '道頓堀');
  edited.days[dotonbori.day - 1].items = edited.days[dotonbori.day - 1].items.filter((it) => it.title !== '道頓堀');
  edited.days[1].items.push({ time: '19:00', end: '21:00', title: '道頓堀', place: '大阪', note: '', category: '景點', locked: true, src: '道頓堀' });
  const again = planTrip({ text: TEMPLATE, keep: keepFromPlan(normalizePlan(edited)) }).plan;
  assertNoOverlap(again);
  const day2 = again.days[1].items.filter((it) => it.category === '景點');
  assert.ok(day2.some((it) => it.title === '道頓堀'));
  assert.ok(day2.every((it) => !/京都/.test(it.place)), `Day 2 住大阪，卻排了京都的景點：${day2.map((it) => it.title).join('、')}`);
});

test('排程：沒有航班的短天數旅程，景點平均分到每一天', () => {
  const { plan } = planTrip({ text: '出發：2027/2/1\n天數：3\n想去：太魯閣、七星潭、東大門夜市' });
  assert.deepEqual(plan.days.map((d) => d.items.filter((it) => it.category === '景點').length), [1, 1, 1]);
});

test('一次匯入多趟：用「==== 下一趟 ====」隔開', () => {
  const parts = splitTrips('旅程：A\nDay 1\n- 清水寺\n==== 下一趟 ====\n旅程：B\n\n--- 下一趟 ---\n旅程：C');
  assert.equal(parts.length, 3);
  assert.deepEqual(parts.map((p) => p.startLine), [1, 5, 8]);
  assert.equal(planTrip({ text: parts[1].text }).plan.title, 'B');
  const a = analyzeTrips('旅程：A\n==== 下一趟 ====\n旅程：B\n出發：下週');
  assert.equal(a.length, 2);
  assert.deepEqual(a[1].parsed.lines.map((l) => [l.line, l.level]), [[3, 'ok'], [4, 'warn']]);
});

test('逐行檢查：看不懂的地方會標出來', () => {
  const { lines } = parseTripText('天數：五十\nDay 1\n- 清水寺 #逛逛\n- 25:00 夜遊\n// 註解\n我們這次要去京都玩三天', { trace: true });
  const byLine = Object.fromEntries(lines.map((l) => [l.line, l]));
  assert.equal(byLine[1].level, 'warn');
  assert.equal(byLine[2].kind, 'day');
  assert.equal(byLine[3].level, 'warn');
  assert.match(byLine[3].info, /不認得的分類/);
  assert.match(byLine[4].info, /看不懂/);
  assert.equal(byLine[5].kind, 'skip');
  assert.equal(byLine[6].kind, 'sentence');
});

test('匯出規則文字，再匯入會排出一樣的行程', () => {
  for (const text of [TEMPLATE, '出發：2026/12/21\n天數：2\n想去：\n- 淺草寺 @淺草 營業 06:00-17:00\n- !東京國立博物館 @上野 公休 週一\n- 晴空塔 // 預約 10:00']) {
    const first = planTrip({ text }).plan;
    const ruleText = planToRuleText(first);
    const second = planTrip({ text: ruleText }).plan;
    const shape = (p) => p.days.map((d) => [d.date, d.title, d.stay, d.items.map((it) => [it.time, it.end, it.title, it.place, it.category, !!it.must, it.hours || '', it.closed || '', it.note])]);
    assert.deepEqual(shape(second), shape(first));
    assert.equal(second.title, first.title);
  }
});

test('行事曆檔（.ics）格式', () => {
  const { plan } = planTrip({ text: TEMPLATE });
  const ics = planToIcs(plan, { uid: 'trip-7', now: '2026-12-06T00:00:00Z' });
  assert.ok(ics.startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0\r\n'));
  assert.ok(ics.endsWith('END:VCALENDAR\r\n'));
  assert.ok(!/[^\r]\n/.test(ics), '換行必須是 CRLF');
  for (const line of ics.split('\r\n')) assert.ok(Buffer.byteLength(line, 'utf8') <= 75, `超過 75 bytes：${line}`);
  const events = ics.match(/BEGIN:VEVENT/g).length;
  const timed = allItems(plan).filter((it) => it.time).length;
  assert.equal(events, plan.days.length + timed);
  assert.match(ics, /DTSTART;VALUE=DATE:20261220/);
  assert.match(ics, /DTSTART:20261220T073000/);
  assert.match(ics, /UID:trip-7-d1@chat/);
  assert.match(ics, /DTSTAMP:20261206T000000Z/);
  const ics2 = planToIcs({ title: 'a,b;c', days: [{ day: 1, date: '2026-01-01', title: 'x', stay: '', items: [{ time: '10:00', end: '', title: '逗號,分號;反斜線\\', place: '', note: '第一行\n第二行', category: '景點' }] }] });
  assert.match(ics2, /X-WR-CALNAME:a\\,b\\;c/);
  assert.match(ics2, /SUMMARY:逗號\\,分號\\;反斜線\\\\/);
  assert.match(ics2, /DESCRIPTION:第一行\\n第二行/);
  assert.match(ics2, /DTEND:20260101T110000/);
});

test('預算與人數', () => {
  assert.deepEqual(parseBudget('每人 4 萬'), { amount: 40000, currency: 'TWD', perPerson: true });
  assert.deepEqual(parseBudget('總共 15 萬日圓'), { amount: 150000, currency: 'JPY', perPerson: false });
  assert.deepEqual(parseBudget('一人三萬'), { amount: 30000, currency: 'TWD', perPerson: true });
  assert.deepEqual(parseBudget('NT$ 85,000'), { amount: 85000, currency: 'TWD', perPerson: false });
  assert.equal(parseBudget('看情況'), null);
  assert.equal(parsePeople('爸媽、小孩（共 4 人）'), 4);
  assert.equal(parsePeople('一家四口'), 4);
  assert.equal(parsePeople('2大1小'), 3);
  assert.equal(parsePeople('爸媽'), 0);
  assert.equal(planTrip({ text: '人數：6\n想去：清水寺' }).plan.people, 6);
});

test('地圖連結', () => {
  assert.equal(itemMapQuery({ title: '清水寺', place: '京都', category: '景點' }), '清水寺 京都');
  assert.equal(itemMapQuery({ title: '午餐：一蘭拉麵', place: '大阪', category: '餐食' }), '一蘭拉麵 大阪');
  assert.equal(itemMapQuery({ title: '午餐', place: '', category: '餐食' }), '');
  assert.equal(itemMapQuery({ title: '11:00 抵達關西機場', place: '', category: '交通' }).includes('關西機場'), true);
  assert.equal(itemMapQuery({ title: '搭新幹線', place: '', category: '交通' }), '');
  assert.equal(mapsSearchUrl('清水寺 京都'), 'https://www.google.com/maps/search/?api=1&query=%E6%B8%85%E6%B0%B4%E5%AF%BA%20%E4%BA%AC%E9%83%BD');
  const url = dayRouteUrl({ items: [{ title: '清水寺', place: '京都', category: '景點' }, { title: '午餐', place: '', category: '餐食' }, { title: '伏見稻荷', place: '', category: '景點' }] });
  assert.equal(url, `https://www.google.com/maps/dir/${encodeURIComponent('清水寺 京都')}/${encodeURIComponent('伏見稻荷')}`);
  assert.equal(dayRouteUrl({ items: [{ title: '午餐', place: '', category: '餐食' }] }), '');
});

test('手動修改的內容會被整理與限制長度', () => {
  const p = normalizePlan({
    title: 'x'.repeat(100),
    days: [{ title: '', items: [{ time: '9:5', title: '' }, { time: '25:00', end: '26:00', title: 'A', category: '亂寫', hours: 'abc', closed: '週一', must: 1, locked: 'yes' }] }],
    budgetInfo: { text: '每人 4 萬', amount: -5, currency: 'XXX' },
    people: 1000,
    hidden: ['a', 7, ''],
  });
  assert.equal([...p.title].length, 60);
  assert.equal(p.days[0].title, '第 1 天');
  assert.equal(p.days[0].items.length, 1);
  const it = p.days[0].items[0];
  assert.equal(it.time, '');
  assert.equal(it.end, '');
  assert.equal(it.category, '景點');
  assert.equal(it.hours, undefined);
  assert.equal(it.closed, '週一');
  assert.equal(it.must, true);
  assert.equal(it.locked, true);
  assert.deepEqual(p.budgetInfo, { text: '每人 4 萬', amount: 0, currency: 'TWD', perPerson: false });
  assert.equal(p.people, 0);
  assert.deepEqual(p.hidden, ['a', '7']);
});

test('沒有天數也沒有日期：依想去清單估算天數', () => {
  const { plan } = planTrip({ text: '想去：清水寺、伏見稻荷、嵐山、金閣寺、銀閣寺、二条城、奈良公園、東大寺、大阪城、道頓堀' });
  assert.ok(plan.days.length >= 2 && plan.days.length <= 4, `天數 ${plan.days.length}`);
  assert.ok(plan.suggestions[0].includes('還沒有出發日期'));
  assertNoOverlap(plan);
});
