// 旅遊行程規劃 —— 純規則引擎（不呼叫任何 AI／外部 API）。
// 同一份程式給三個地方用：伺服器（src/chatserver.js）、瀏覽器（app.js：即時預覽、匯出）、測試（test/）。
//
// 流程：文字 →【輸入規則】parseTripText：基本資料、每一天、想去／必去／想吃清單、住宿、區域與移動時間
//            →【排程規則】planTrip：分配想去的地方、估算停留與移動時間、避開公休與營業時間外、補上午晚餐
//            →【建議規則】依目的地、季節、旅伴、行程內容產生提醒與行李清單
// 另外：splitTrips（一次匯入多趟）、planToRuleText（匯出成可以再匯入的規則文字）、planToIcs（行事曆檔）、
//      地圖連結、預算與人數解析。完整的輸入格式見 README「旅遊行程輸入規則」。

export const MAX_TRIP_TEXT = 30000;
export const MAX_DAYS = 30;
export const MAX_BATCH = 20;

const MOVE_MIN = 30;   // 同一區域內，兩個項目之間抓的移動時間（分鐘）
const MEAL_COST = 100; // 一餐（含移動）大約占用的時間
const PARK_MIN = 400;  // 主題樂園至少要有這麼多空檔
const SLACK = 15;      // 估算時容許的誤差

export const CATEGORIES = ['景點', '餐食', '交通', '住宿', '購物', '活動', '休息', '其他'];

// #分類 標籤可以用的別名
const CATEGORY_ALIASES = {
  景點: '景點', 玩: '景點', 逛: '景點', 參觀: '景點',
  餐食: '餐食', 吃: '餐食', 餐: '餐食', 美食: '餐食', 餐廳: '餐食',
  交通: '交通', 車: '交通', 飛機: '交通', 移動: '交通',
  住宿: '住宿', 住: '住宿', 飯店: '住宿',
  購物: '購物', 買: '購物', 逛街: '購物',
  活動: '活動', 體驗: '活動', 表演: '活動',
  休息: '休息', 自由: '休息',
  其他: '其他',
};

// 記帳用的幣別；rate 是「1 單位約等於多少新台幣」的參考值，畫面上可以自己改
export const CURRENCIES = {
  TWD: { label: '新台幣', symbol: 'NT$', rate: 1 },
  JPY: { label: '日圓', symbol: '¥', rate: 0.21 },
  KRW: { label: '韓元', symbol: '₩', rate: 0.023 },
  USD: { label: '美元', symbol: 'US$', rate: 32 },
  EUR: { label: '歐元', symbol: '€', rate: 35 },
  THB: { label: '泰銖', symbol: '฿', rate: 0.95 },
  HKD: { label: '港幣', symbol: 'HK$', rate: 4.1 },
  CNY: { label: '人民幣', symbol: 'CN¥', rate: 4.4 },
  SGD: { label: '新加坡幣', symbol: 'S$', rate: 24 },
  MYR: { label: '馬幣', symbol: 'RM', rate: 7.3 },
  VND: { label: '越南盾', symbol: '₫', rate: 0.0013 },
  GBP: { label: '英鎊', symbol: '£', rate: 42 },
  AUD: { label: '澳幣', symbol: 'A$', rate: 21 },
};

// ---------- 小工具：時間與日期 ----------

const pad2 = (n) => String(n).padStart(2, '0');
const toMin = (t) => { const [h, m] = String(t).split(':').map(Number); return h * 60 + (m || 0); };
const fromMin = (min) => { const m = Math.max(0, Math.min(23 * 60 + 59, Math.round(min / 5) * 5)); return `${pad2(Math.floor(m / 60))}:${pad2(m % 60)}`; };
const hhmm = (m) => (m >= 1440 && m % 1440 === 0 ? '24:00' : `${pad2(Math.floor((m % 1440) / 60))}:${pad2(m % 60)}`);
const round5 = (n) => Math.round(n / 5) * 5;
const isTime = (t) => /^\d{2}:\d{2}$/.test(String(t || ''));
const WD = ['日', '一', '二', '三', '四', '五', '六'];

function addDays(isoDate, n) {
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}
function diffDays(a, b) {
  const t = (iso) => { const [y, m, d] = iso.split('-').map(Number); return Date.UTC(y, m - 1, d); };
  return Math.round((t(b) - t(a)) / 86400000);
}
const weekday = (iso) => { const [y, m, d] = iso.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)).getUTCDay(); };
const fmtMD = (iso) => `${+iso.slice(5, 7)}/${+iso.slice(8, 10)}（${WD[weekday(iso)]}）`;

// 「12/20」沒寫年份：用今年；如果已經過了一個月以上，當成明年
function makeIso(month, day, year) {
  if (month < 1 || month > 12 || day < 1 || day > 31) return '';
  if (!year) {
    const now = new Date();
    year = now.getFullYear();
    const iso = `${year}-${pad2(month)}-${pad2(day)}`;
    if (diffDays(iso, now.toISOString().slice(0, 10)) > 31) year++;
  }
  const iso = `${year}-${pad2(month)}-${pad2(day)}`;
  return addDays(iso, 0) === iso ? iso : ''; // 2/30 這種不存在的日期
}

// 解析一個日期字串：2026-12-20、2026/12/20、12/20、12月20日
function parseDate(s) {
  const m = String(s).match(/(?:(\d{4})\s*[\/.\-年]\s*)?(\d{1,2})\s*[\/.\-月]\s*(\d{1,2})/);
  return m ? makeIso(+m[2], +m[3], m[1] ? +m[1] : 0) : '';
}

const CN_NUM = { 一: 1, 二: 2, 兩: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 };
function cnToInt(s) {
  if (/^\d+$/.test(s)) return +s;
  if (s.length === 1) return CN_NUM[s] || 0;
  if (s.startsWith('十')) return 10 + (CN_NUM[s[1]] || 0);
  if (s.endsWith('十')) return (CN_NUM[s[0]] || 0) * 10;
  if (s.length === 3 && s[1] === '十') return (CN_NUM[s[0]] || 0) * 10 + (CN_NUM[s[2]] || 0);
  return 0;
}

const oneLine = (s) => String(s == null ? '' : s).replace(/\s*\r?\n\s*/g, ' / ').trim();

// 比對「是不是同一個地方」用的正規化標題（重新規劃時，用來保留手動修改、略過刪掉的項目）
const GENERIC_TITLE_RE = /^(早餐|午餐|中餐|晚餐|宵夜|下午茶|自由活動|休息|午休|回飯店|回旅館|回民宿)$/;
export function normTitle(s) {
  return String(s || '').trim().replace(/^(早餐|午餐|中餐|晚餐|宵夜|下午茶)\s*[:：]\s*/, '')
    .replace(/[\s　・·,，、。.!！?？()（）「」『』【】[\]\-–—~～:：'"]/g, '').toLowerCase().slice(0, 120);
}
const srcOf = (title) => (GENERIC_TITLE_RE.test(String(title || '').trim()) ? '' : normTitle(title));

// ---------- 輸入規則 1：每一天的標題 ----------
// 支援：Day 1、D1、第一天、第1天、12/20、2026-12-20、12月20日（六）
// 前後可以加 #、【】、[]、== 裝飾；標題後面的文字會變成當天主題。

const stripDecor = (line) => line.replace(/^[#\s【[=＝]+/, '').replace(/[】\]=＝\s]+$/, '').trim();

export function parseDayHeader(raw) {
  const line = stripDecor(raw);
  const withDate = (day, rest) => {
    const inner = parseDayHeader(rest);
    return inner && inner.date ? { ...inner, day } : { day, rest: rest.trim() };
  };
  let m = line.match(/^(?:day|d)\s*0?(\d{1,2})(?![\d:：])[\s:：.、\-–)）】\]]*(.*)$/i);
  if (m) return withDate(+m[1], m[2]);
  m = line.match(/^第\s*([一二兩三四五六七八九十\d]{1,3})\s*[天日][\s:：.、\-–)）】\]]*(.*)$/);
  if (m) return withDate(cnToInt(m[1]), m[2]);
  m = line.match(/^(?:(\d{4})\s*[\/.\-年]\s*)?(\d{1,2})\s*[\/.\-月]\s*(\d{1,2})(?=$|[\s日(（:：、\-–~])日?(?:\s*[(（][^)）]*[)）])?[\s:：.、\-–】\]]*(.*)$/);
  if (m) {
    const date = makeIso(+m[2], +m[3], m[1] ? +m[1] : 0);
    if (date) return { date, rest: m[4].trim() };
  }
  return null;
}

// ---------- 輸入規則 2：基本資料（「欄位：內容」）----------

const META_RULES = [
  ['title', /^(?:旅程名稱|行程名稱|旅程|行程|名稱|標題|主題|title)\s*[:：]\s*(.+)$/i],
  ['start', /^(?:出發日期|出發日|出發|開始|start)\s*[:：]\s*(.+)$/i],
  ['days', /^(?:天數|共幾天|days)\s*[:：]\s*(.+)$/i],
  ['destination', /^(?:目的地|地區|去哪|destination)\s*[:：]\s*(.+)$/i],
  ['companions', /^(?:旅伴|同行|成員|同行者)\s*[:：]\s*(.+)$/],
  ['people', /^(?:人數|幾個人|people)\s*[:：]\s*(.+)$/i],
  ['pace', /^(?:節奏|步調|偏好|風格|pace)\s*[:：]\s*(.+)$/i],
  ['budget', /^(?:預算|budget)\s*[:：]\s*(.+)$/i],
  ['stay', /^(?:住宿|飯店|酒店|旅館|民宿|入住|住)\s*[:：]\s*(.+)$/],
  ['area', /^(?:區域|area)\s*[:：]\s*(.+)$/i],
  ['move', /^(?:移動時間|移動|交通時間|move)\s*[:：]\s*(.+)$/i],
];
// 清單：整行就是標題（底下一行一個），或「想去：A、B、C」
const LIST_RULES = [
  ['wish', true, /^(?:必去|必玩|一定要去)(?:的地方|的景點|清單|名單)?\s*(?:[:：]\s*(.*))?$/],
  ['wish', false, /^(?:想去|想玩|口袋名單|待排|待排景點|景點清單|候補)(?:的地方|的景點|清單|名單)?\s*(?:[:：]\s*(.*))?$/],
  ['eat', true, /^(?:必吃)(?:的|清單|名單)?\s*(?:[:：]\s*(.*))?$/],
  ['eat', false, /^(?:想吃|美食清單|美食|餐廳清單)(?:的|清單|名單)?\s*(?:[:：]\s*(.*))?$/],
];
const STAY_RANGE_RE = /[\s（(]*(\d{1,2}\s*[\/.月]\s*\d{1,2})日?\s*[-~～到至]\s*(\d{1,2}\s*[\/.月]\s*\d{1,2})日?[)）]?\s*$/;
const TRIP_SEP_RE = /^[\s=＝\-－~～#*_]*(?:下一趟|下一個旅程|下一段旅程|下一個行程|next\s*trip)[\s=＝\-－~～#*_]*$/i;
const BULLET_RE = /^(?:[\-*•·・●○◆▶►>✓✔☐☑!！★⭐]|\d+[.、)）]\s)/;

// ---------- 輸入規則 3：每一行行程 ----------
// [時間] 要做的事 [@地點] [#分類] [營業 09:00-17:00] [公休 週一] [// 備註]
//   時間：09:00、9:00-11:30、或「早上／中午／下午／傍晚／晚上」
//   必去：開頭加 ! 或 ★，或在後面寫（必去）
//   全天：寫「全天」或是主題樂園，會占掉一整天

const TIME_WORDS = [
  [/^(清晨|一早)\s*/, '07:00', true],
  [/^早餐/, '08:00', false],
  [/^(早上|上午)\s*/, '09:00', true],
  [/^中午\s*/, '12:00', true],
  [/^(午餐|中餐)/, '12:00', false],
  [/^下午\s*/, '14:00', true],
  [/^(傍晚|黃昏)\s*/, '17:00', true],
  [/^晚餐/, '18:00', false],
  [/^(晚上|晚間)\s*/, '19:00', true],
  [/^(深夜|宵夜)/, '21:00', false],
];
const THEME_PARK_RE = /環球影城|迪士尼|disney|universal|usj|樂園|遊樂園|海洋公園|六福村|麗寶|劍湖山|樂天世界|愛寶|樂高樂園|legoland/i;
const HOURS_RE = /(?:營業時間|營業|開放時間|開放|開館時間|開館|open)\s*[:：]?\s*(\d{1,2})(?:[:：](\d{2}))?\s*[-~～–到至]\s*(\d{1,2})(?:[:：](\d{2}))?/i;
const WD_TOKEN = '(?:[每逢]?(?:週|周|星期|禮拜)?[一二三四五六日天]+|\\d{1,2}\\s*[\\/月]\\s*\\d{1,2}[日號]?)';
const CLOSED_RE = new RegExp(`(?:公休日?|休館日?|定休日?|店休日?|休園日?|closed)\\s*[:：]?\\s*(${WD_TOKEN}(?:\\s*[、,，\\/／和及與]\\s*${WD_TOKEN})*)(?![\\u4e00-\\u9fff])`, 'i');
const CLOSED_PRE_RE = /(?:每|逢)?((?:週|周|星期|禮拜)[一二三四五六日天]+(?:\s*[、,，/／和及與]\s*(?:週|周|星期|禮拜)?[一二三四五六日天]+)*)\s*(?:公休|休館|休園|定休|店休|休息)/;
const NO_CLOSED_RE = /(?:公休|休館|定休)日?\s*[:：]?\s*(?:無|不定休?|全年無休)|全年無休/;
const MUST_RE = /(?:^|\s)[!！★⭐](?=\S)|\s*[★⭐]\s*$|[(（]\s*必去\s*[)）]|[#＃]\s*必去/g;

// ---------- Google 地圖連結 ----------
// 行程項目後面貼上 Google 地圖的分享連結：📍 會直接開到那個地點。
// 完整網址（…/maps/place/名稱/@緯度,經度…）還能讀出地名與座標；短網址（maps.app.goo.gl）只能當連結用。
// 只接受 https 的 Google 地圖網域（網址會變成畫面上的連結，不能讓 javascript: 之類的混進來）。
const GOOGLE_TLD = '(?:com|[a-z]{2}|com?\\.[a-z]{2})'; // google.com、google.de、google.com.tw、google.co.jp
const MAPS_HOST = `(?:(?:www\\.)?google\\.${GOOGLE_TLD}\\/maps|maps\\.google\\.${GOOGLE_TLD}\\/|maps\\.app\\.goo\\.gl\\/|goo\\.gl\\/maps\\/)`;
const MAPS_URL_RE = new RegExp(`https?:\\/\\/${MAPS_HOST}[^\\s<>"'（）「」『』，。、]*`, 'gi');
const MAPS_OK_RE = new RegExp(`^https:\\/\\/${MAPS_HOST}`, 'i');

export function cleanMapsUrl(u) {
  const s = String(u || '').trim().replace(/^http:/i, 'https:').replace(/[.,;:!?)\]}]+$/, '');
  return s.length <= 600 && MAPS_OK_RE.test(s) && !/[\s<>"']/.test(s) ? s : '';
}

// 座標「緯度,經度」：範圍不對或格式不對就當成沒有
export function cleanLL(v) {
  const m = String(v || '').match(/^\s*(-?\d{1,2}(?:\.\d{1,10})?)\s*,\s*(-?\d{1,3}(?:\.\d{1,10})?)\s*$/);
  if (!m) return '';
  const lat = +m[1];
  const lng = +m[2];
  return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? `${+lat.toFixed(6)},${+lng.toFixed(6)}` : '';
}

// 從完整網址讀出地名與座標（讀不出來就是空字串）；畫面上「修改項目」貼連結時也用它自動帶入名稱
export function mapsLinkInfo(url) {
  const u = cleanMapsUrl(url);
  return u ? mapsInfo(u) : { name: '', ll: '' };
}
function mapsInfo(url) {
  let name = '';
  let ll = '';
  try {
    const u = new URL(url);
    const pm = u.pathname.match(/\/maps\/place\/([^/@]+)/);
    if (pm) name = decodeURIComponent(pm[1].replace(/\+/g, ' ')).trim();
    const q = u.searchParams.get('q') || u.searchParams.get('query') || u.searchParams.get('destination') || '';
    const d = url.match(/!3d(-?\d{1,2}\.\d+)!4d(-?\d{1,3}\.\d+)/) || url.match(/@(-?\d{1,2}\.\d+),(-?\d{1,3}\.\d+)/)
      || q.match(/^(-?\d{1,2}\.\d+),\s*(-?\d{1,3}\.\d+)$/);
    if (d) ll = cleanLL(`${d[1]},${d[2]}`);
    if (!name && q && !/^-?\d/.test(q)) name = q.trim();
  } catch { /* 網址格式怪怪的：當成只有連結 */ }
  return { name: [...name].slice(0, 120).join(''), ll };
}

export function guessCategory(text) {
  if (/(機場|航班|飛機|班機|起飛|抵達|降落|新幹線|高鐵|火車|電車|地鐵|捷運|巴士|客運|公車|租車|取車|還車|計程車|船|渡輪|flight|train|bus)/i.test(text)) return '交通';
  if (/(飯店|酒店|旅館|民宿|入住|check.?in|退房|check.?out|hotel|airbnb)/i.test(text)) return '住宿';
  if (/(早餐|午餐|晚餐|早午餐|宵夜|餐廳|拉麵|燒肉|壽司|咖啡|甜點|小吃|夜市美食|火鍋|烤肉|牛排|居酒屋|lunch|dinner|breakfast|cafe)/i.test(text)) return '餐食';
  if (/(購物|逛街|商場|百貨|outlet|藥妝|伴手禮|市場|mall|商店街)/i.test(text)) return '購物';
  if (/(休息|自由活動|午休|睡|放空)/.test(text)) return '休息';
  if (/(體驗|課程|表演|門票|預約|tour|和服|浴衣|手作|DIY|潛水|浮潛|滑雪|騎)/i.test(text)) return '活動';
  return '景點';
}

// 營業時間：{ o, c }（分鐘；過午夜的 c 會大於 1440）
function parseHoursLabel(s) {
  const m = String(s || '').match(/^(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const o = +m[1] * 60 + +m[2];
  let c = +m[3] * 60 + +m[4];
  if (c <= o) c += 1440;
  return o < 1440 && c <= 2880 ? { o, c } : null;
}
const hoursLabel = (h) => `${hhmm(h.o)}-${hhmm(h.c)}`;

// 公休：{ days: [星期幾], dates: ['12-31'] }
const WD_CH = { 日: 0, 天: 0, 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6 };
function parseClosedValue(v) {
  const days = new Set();
  const dates = [];
  const s = String(v || '');
  for (const m of s.matchAll(/(\d{1,2})\s*[\/月]\s*(\d{1,2})/g)) {
    if (+m[1] >= 1 && +m[1] <= 12 && +m[2] >= 1 && +m[2] <= 31) dates.push(`${pad2(m[1])}-${pad2(m[2])}`);
  }
  for (const m of s.replace(/(\d{1,2})\s*[\/月]\s*(\d{1,2})[日號]?/g, ' ').matchAll(/[一二三四五六日天]/g)) days.add(WD_CH[m[0]]);
  return days.size || dates.length ? { days: [...days].sort(), dates: [...new Set(dates)] } : null;
}
const closedLabel = (c) => [...c.days.map((d) => `週${WD[d]}`), ...c.dates.map((d) => `${+d.slice(0, 2)}/${+d.slice(3)}`)].join('、');
const isClosedOn = (c, iso) => !!c && !!iso && (c.days.includes(weekday(iso)) || c.dates.includes(iso.slice(5)));

function parseItemLine(line, defaultCategory) {
  const warnings = [];
  let s = String(line).replace(/^[\s\-*•·・●○◆▶►>✓✔☐☑]+/, '').replace(/^\d+[.、)）]\s+/, '').trim();

  // Google 地圖連結（一行取第一個；先拿掉，才不會混進名稱或地點）
  let mapUrl = '';
  s = s.replace(MAPS_URL_RE, (u) => { if (!mapUrl) mapUrl = cleanMapsUrl(u); return ' '; }).replace(/\s{2,}/g, ' ').trim();
  const mapInfo = mapUrl ? mapsInfo(mapUrl) : { name: '', ll: '' };

  // 備註：「// 」或「備註：」後面（網址裡的 :// 不算）
  let note = '';
  const noteRe = /\/\/|備註\s*[:：]/g;
  for (let m; (m = noteRe.exec(s));) {
    if (m[0] === '//' && m.index > 0 && s[m.index - 1] === ':') continue;
    note = s.slice(m.index + m[0].length).trim();
    s = s.slice(0, m.index).trim();
    break;
  }

  // 營業時間、公休（寫在行內或備註裡都可以）
  let hours = null;
  let closed = null;
  const take = (str) => {
    const hm = str.match(HOURS_RE);
    if (hm) {
      const oh = +hm[1]; const om = +(hm[2] || 0); const ch = +hm[3]; const cm = +(hm[4] || 0);
      if (oh <= 24 && ch <= 24 && om < 60 && cm < 60) {
        const o = oh * 60 + om;
        let c = ch * 60 + cm;
        if (c <= o) c += 1440;
        hours = { o, c };
        str = `${str.slice(0, hm.index)} ${str.slice(hm.index + hm[0].length)}`;
      } else warnings.push(`營業時間「${hm[0].trim()}」看不懂，請寫成「營業 09:00-17:00」`);
    }
    const none = str.match(NO_CLOSED_RE);
    if (none) return str.replace(none[0], ' ');
    const cm2 = str.match(CLOSED_RE) || str.match(CLOSED_PRE_RE);
    if (cm2) {
      const v = parseClosedValue(cm2[1]);
      if (v) closed = closed ? { days: [...new Set([...closed.days, ...v.days])].sort(), dates: [...new Set([...closed.dates, ...v.dates])] } : v;
      str = str.replace(cm2[0], ' ');
    }
    return str;
  };
  s = take(s);
  if (note) {
    note = take(note).replace(/\s{2,}/g, ' ').replace(/([,，、;；])\s*(?=[,，、;；])/g, '')
      .replace(/^[\s,，、;；]+|[\s,，、;；]+$/g, '');
  }

  // 必去
  let must = false;
  s = s.replace(MUST_RE, () => { must = true; return ' '; }).trim();

  // 時間
  let time = '';
  let end = '';
  let hint = '';
  const tm = s.match(/(?:^|\s)(\d{1,2})[:：](\d{2})(?:\s*[-~～到至]\s*(\d{1,2})[:：](\d{2}))?(?=\s|$|[^\d])/);
  if (tm && +tm[1] < 24 && +tm[2] < 60) {
    time = `${pad2(tm[1])}:${tm[2]}`;
    if (tm[3] && +tm[3] < 24 && +tm[4] < 60) {
      end = `${pad2(tm[3])}:${tm[4]}`;
      if (toMin(end) <= toMin(time)) { warnings.push(`結束時間 ${end} 比開始時間早，已忽略`); end = ''; }
    }
    s = `${s.slice(0, tm.index)} ${s.slice(tm.index + tm[0].length)}`.replace(/^[\s\-~～至到:：,，]+/, '').trim();
  } else {
    const bad = s.match(/(?:^|\s)(\d{1,2})[:：](\d{2})/);
    if (bad) warnings.push(`時間「${bad[0].trim()}」看不懂（小時 0–23、分鐘 0–59）`);
  }

  // 地點、分類
  let place = '';
  const pm = s.match(/[@＠]\s*([^#＃@＠]*?)\s*(?=[#＃]|$)/);
  if (pm) {
    place = pm[1].trim();
    if (!place) warnings.push('「@」後面沒有寫地點');
    s = s.replace(pm[0], ' ').trim();
  }
  let category = '';
  const cm = s.match(/[#＃]\s*(\S+)/);
  if (cm) {
    category = CATEGORY_ALIASES[cm[1]] || '';
    if (!category) warnings.push(`不認得的分類「#${cm[1]}」，改用自動判斷（可用：${CATEGORIES.join('、')}）`);
    s = s.replace(cm[0], ' ').trim();
  }

  if (!time) {
    for (const [re, t, strip] of TIME_WORDS) {
      const mm = s.match(re);
      if (mm) { hint = t; if (strip && s.length > mm[0].length) s = s.slice(mm[0].length).trim(); break; }
    }
  }
  const allDay = /全天|一整天|整天/.test(s) || (THEME_PARK_RE.test(s + place) && !end);
  if (!time && !hint && /夜市|夜景|居酒屋|酒吧|燈會|夜遊/.test(s + place)) hint = '19:00'; // 晚上才好玩的地方
  s = s.replace(/\s{2,}/g, ' ').replace(/[，,。；;\s]+$/, '').trim();
  if (!s) s = place || mapInfo.name;
  if (!s && mapUrl) warnings.push('地圖短網址讀不出地點名稱，請在網址前面寫上名稱（例：清水寺 https://maps.app.goo.gl/…）');
  if ([...s].length > 60) warnings.push('這行很長，可能是一段說明文字；說明請寫在「//」後面');
  if (!category) category = defaultCategory || guessCategory(`${s} ${place}`);
  return { time, end, hint, title: s, place, note, category, allDay, must, hours, closed, mapUrl, ll: mapInfo.ll, src: srcOf(s), warnings };
}

// 把「A、B、C」拆成多個項目；「週一、週二公休」「12/31、1/1」這種日期不拆
const WD_END_RE = /(?:(?:週|周|星期|禮拜)[一二三四五六日天]+|(?:^|[:：\s])[一二三四五六日天]|\d{1,2}\s*[/月]\s*\d{1,2}[日號]?)$/;
const WD_START_RE = /^(?:(?:週|周|星期|禮拜)[一二三四五六日天]|[一二三四五六日天](?=$|[、,，;；/\s]|公休|休)|\d{1,2}\s*[/月]\s*\d{1,2})/;
function splitList(text) {
  const s = String(text || '');
  const parts = [];
  let buf = '';
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if ('、,，;；/'.includes(ch)) {
      const next = s.slice(i + 1).trim();
      const keep = (ch === '/' && /\d$/.test(buf) && /^\d/.test(s.slice(i + 1)))
        || (WD_END_RE.test(buf.trim()) && WD_START_RE.test(next));
      if (!keep) { parts.push(buf); buf = ''; continue; }
    }
    buf += ch;
  }
  parts.push(buf);
  return parts.map((x) => x.trim()).filter(Boolean);
}

// 依規則估計停留時間（分鐘）
function durationOf(it) {
  if (it.time && it.end) return Math.max(15, toMin(it.end) - toMin(it.time));
  if (it.allDay) return 540;
  const t = `${it.title} ${it.place}`;
  if (/博物館|美術館|水族館|動物園|科學館|展覽/.test(t)) return 150;
  if (/夜市|溫泉|泡湯|spa/i.test(t)) return 120;
  if (/寺|神社|宮|廟|城|公園|老街|教堂|步道|瀑布|海灘|沙灘/.test(t)) return 90;
  return { 餐食: /早餐/.test(t) ? 45 : 70, 購物: 120, 活動: 120, 休息: 60, 交通: 60, 住宿: 30, 其他: 60 }[it.category] || 90;
}

const isSight = (it) => !['餐食', '交通', '住宿', '休息'].includes(it.category);
const isMeal = (it) => it.category === '餐食';

function describeItem(it) {
  const parts = [];
  if (it.time) parts.push(it.end ? `${it.time}–${it.end}` : it.time);
  else if (it.allDay) parts.push('全天');
  else if (it.hint) parts.push(`約 ${it.hint}`);
  parts.push(it.title);
  if (it.place) parts.push(`@${it.place}`);
  parts.push(`〔${it.category}〕`);
  if (it.must) parts.push('⭐必去');
  if (it.hours) parts.push(`🕘營業 ${hoursLabel(it.hours).replace('-', '–')}`);
  if (it.closed) parts.push(`🚫${closedLabel(it.closed)}公休`);
  if (it.mapUrl) parts.push(it.ll ? '📍地圖連結（含座標）' : '📍地圖連結');
  return parts.join(' ');
}

// ---------- 預算、人數 ----------

const CURRENCY_WORDS = [
  ['JPY', /日[圓圆幣币元]|円|jpy/i],
  ['KRW', /韓[圓元幣]|₩|krw/i],
  ['USD', /美[金元]|us\$|usd/i],
  ['EUR', /歐元|€|eur/i],
  ['THB', /泰[銖幣]|฿|thb/i],
  ['HKD', /港[幣元]|hk\$|hkd/i],
  ['CNY', /人民幣|rmb|cny/i],
  ['SGD', /新加坡幣|新幣|s\$|sgd/i],
  ['MYR', /馬幣|令吉|myr/i],
  ['VND', /越南盾|₫|vnd/i],
  ['GBP', /英鎊|£|gbp/i],
  ['AUD', /澳幣|a\$|aud/i],
  ['TWD', /台幣|臺幣|nt\$|ntd|twd|元|塊/i],
];

// 「每人 4 萬」→ { amount: 40000, currency: 'TWD', perPerson: true }
export function parseBudget(text) {
  const s = String(text || '');
  let m = s.match(/(\d[\d,]*(?:\.\d+)?|[一二兩三四五六七八九十]+)\s*(萬|万|千|k)/i);
  let n = 0;
  if (m) {
    n = /\d/.test(m[1]) ? parseFloat(m[1].replace(/,/g, '')) : cnToInt(m[1]);
    n *= /萬|万/.test(m[2]) ? 10000 : 1000;
  } else if ((m = s.match(/\d[\d,]*(?:\.\d+)?/))) {
    n = parseFloat(m[0].replace(/,/g, ''));
  }
  if (!(n > 0)) return null;
  let currency = 'TWD';
  for (const [c, re] of CURRENCY_WORDS) if (re.test(s)) { currency = c; break; }
  const perPerson = /每人|每個人|每位|一人|人均|\/\s*人|per\s*person/i.test(s);
  return { amount: Math.round(n), currency, perPerson };
}

// 「4 人」「一家四口」「2大1小」→ 人數
export function parsePeople(text) {
  const s = String(text || '');
  let m = s.match(/(\d)\s*大\s*(\d)\s*小/);
  if (m) return +m[1] + +m[2];
  m = s.match(/(\d{1,2}|[一二兩三四五六七八九十]{1,3})\s*(?:個|位)?\s*(?:人|口|大人)/);
  if (!m) return /^\s*\d{1,2}\s*$/.test(s) ? +s.trim() : 0;
  const n = /\d/.test(m[1]) ? +m[1] : cnToInt(m[1]);
  return n > 0 && n <= 99 ? n : 0;
}

// ---------- 區域與移動時間 ----------
// 同一個區域裡的地方會盡量排在同一天；跨區域時，依下面的表（或自己寫的「移動：」）抓移動時間。

const AREA_DATA = `
大阪：道頓堀、心齋橋、心斎橋、難波、梅田、天王寺、新世界、通天閣、黑門市場、USJ、大阪城、海遊館、天保山、阿倍野
京都：清水寺、祇園、伏見稻荷、伏見、嵐山、金閣寺、銀閣寺、二条城、二條城、錦市場、河原町、哲學之道、八坂神社、花見小路、三十三間堂、東福寺、南禪寺、貴船、鞍馬、平安神宮
奈良：東大寺、春日大社、若草山
宇治：平等院
神戶：神戸、三宮、北野異人館、元町、有馬溫泉、六甲山
關西機場：關西國際機場、關西空港、KIX
東京：東京都、淺草、浅草、新宿、澀谷、渋谷、銀座、上野、池袋、秋葉原、台場、晴空塔、原宿、表參道、築地、豐洲、六本木、東京鐵塔、吉祥寺、下北澤、中目黑
橫濱：横浜、中華街、港未來、紅磚倉庫
鎌倉：江之島、江ノ島
箱根：蘆之湖
河口湖：富士山
成田機場：成田空港
羽田機場：羽田空港
日光
輕井澤
札幌：狸小路、大通公園、薄野、白色戀人
小樽：小樽運河
新千歲機場：新千歳空港
富良野
旭川
登別
福岡：博多、天神、中洲
太宰府
由布院：湯布院
那霸：國際通、首里城
美麗海：美麗海水族館、美ら海
首爾：明洞、弘大、東大門、景福宮、北村、江南、梨泰院、南山塔、聖水洞
仁川機場
金浦機場
水原
台北：臺北、西門町、信義區、台北101、士林夜市、大稻埕、北投、中正紀念堂、華山文創、饒河夜市、寧夏夜市
九份：金瓜石
淡水：漁人碼頭
基隆：廟口夜市
宜蘭：羅東
礁溪
桃園機場
野柳
台中：臺中
日月潭
台南：臺南
高雄
墾丁
花蓮
太魯閣
`;
const TRAVEL_DATA = `
大阪-京都 50、大阪-奈良 50、京都-奈良 50、大阪-神戶 40、京都-神戶 70、京都-宇治 30、奈良-宇治 40、大阪-宇治 60
大阪-關西機場 60、京都-關西機場 90、神戶-關西機場 80、奈良-關西機場 90
東京-橫濱 40、東京-鎌倉 70、橫濱-鎌倉 30、東京-箱根 100、東京-河口湖 120、箱根-河口湖 90
東京-成田機場 70、東京-羽田機場 40、橫濱-羽田機場 30、東京-日光 120、東京-輕井澤 80
札幌-小樽 45、札幌-新千歲機場 45、小樽-新千歲機場 80、札幌-富良野 120、札幌-旭川 90、札幌-登別 90
福岡-太宰府 40、福岡-由布院 130、那霸-美麗海 120
首爾-仁川機場 60、首爾-金浦機場 40、首爾-水原 60
台北-九份 70、台北-淡水 50、台北-基隆 45、九份-基隆 40、台北-宜蘭 70、台北-礁溪 60、宜蘭-礁溪 20
台北-桃園機場 50、台北-野柳 60、基隆-野柳 30、台中-日月潭 90、台南-高雄 50、高雄-墾丁 120、花蓮-太魯閣 50
`;

const BUILTIN_ALIASES = [];
for (const row of AREA_DATA.trim().split('\n')) {
  const [area, rest = ''] = row.split('：');
  BUILTIN_ALIASES.push([area, area]);
  for (const a of rest.split('、').filter(Boolean)) BUILTIN_ALIASES.push([a, area]);
}
const BUILTIN_TRAVEL = new Map();
for (const part of TRAVEL_DATA.split(/[、\n]/).map((x) => x.trim()).filter(Boolean)) {
  const m = part.match(/^(.+?)-(.+?)\s+(\d+)$/);
  if (m) { BUILTIN_TRAVEL.set(`${m[1]}|${m[2]}`, +m[3]); BUILTIN_TRAVEL.set(`${m[2]}|${m[1]}`, +m[3]); }
}

function makeAreaResolver(userAreas = [], userMoves = []) {
  const byLen = (a, b) => b[0].length - a[0].length;
  const aliases = [...[...userAreas].sort(byLen), ...[...BUILTIN_ALIASES].sort(byLen)]
    .map(([alias, area]) => [alias.toLowerCase(), area, alias]);
  const moves = new Map();
  for (const [a, b, min] of userMoves) { moves.set(`${a}|${b}`, min); moves.set(`${b}|${a}`, min); }
  const cache = new Map();
  const match = (t) => {
    const s = String(t || '').toLowerCase();
    if (!s) return null;
    if (cache.has(s)) return cache.get(s);
    let hit = null;
    for (const [alias, area, raw] of aliases) if (s.includes(alias)) { hit = [area, raw]; break; }
    cache.set(s, hit);
    return hit;
  };
  const of = (it) => match(it.place) || match(it.title) || ['', ''];
  return {
    areaOf: (it) => of(it)[0],   // 城市層級（算移動時間用）
    aliasOf: (it) => of(it)[1],  // 實際對到的地名（淺草、上野…）
    known: (a, b) => moves.has(`${a}|${b}`) || BUILTIN_TRAVEL.has(`${a}|${b}`),
    travel: (a, b) => (!a || !b || a === b ? 0 : moves.get(`${a}|${b}`) || BUILTIN_TRAVEL.get(`${a}|${b}`) || 60),
  };
}

// ---------- 解析整份文字 ----------

function matchMeta(plain) {
  for (const [key, re] of META_RULES) {
    const m = plain.match(re);
    // 「住宿：飯店 03/02-03/04 // 飯店名稱待確認」：先拿掉 // 備註（網址的 https:// 前面沒有空白，不受影響）
    if (m) return { key, value: m[1].replace(/(?:^|\s)\/\/.*$/, '').trim() };
  }
  return null;
}

// opts.trace = true 時，另外回傳每一行被解讀成什麼（給「逐行檢查」用）
export function parseTripText(text, opts = {}) {
  const meta = {};
  const days = []; // { day?, date?, title, items, stay }
  const wishes = [];
  const stays = []; // { name, from, to }
  const areas = []; // [別名, 區域]
  const moves = []; // [區域A, 區域B, 分鐘]
  const lines = opts.trace ? [] : null;
  const log = (line, kind, info, level) => { if (lines) lines.push({ line, kind, info, level: level || 'ok' }); };
  const seen = new Map(); // src → 第幾行
  let current = null;
  let list = null; // { kind: 'wish' | 'eat', must, count }
  let afterBlank = false;

  const dayLabel = (d) => (d.day ? `Day ${d.day}` : d.date ? fmtMD(d.date) : '這一天');
  const listLabel = (l) => (l.kind === 'eat' ? (l.must ? '必吃' : '想吃') : l.must ? '必去' : '想去');
  const itemLog = (n, it, where, extra = []) => {
    const warns = [...it.warnings, ...extra.filter((x) => x.level === 'warn').map((x) => x.text)];
    const infos = extra.filter((x) => x.level !== 'warn').map((x) => x.text);
    log(n, 'item', [`${where}：${describeItem(it)}`, ...warns, ...infos].join('｜'), warns.length ? 'warn' : infos.length ? 'info' : 'ok');
  };
  const dupNote = (it, n, isWish) => {
    if (!it.src) return [];
    const prev = seen.get(it.src);
    if (!prev) { seen.set(it.src, { n, isWish }); return []; }
    if (isWish) return [{ level: 'warn', text: `和第 ${prev.n} 行重複，只會排一次` }];
    return [{ level: 'info', text: `第 ${prev.n} 行也有同一個地方` }];
  };
  const addListItems = (rest, n, l) => {
    const parts = splitList(rest);
    const shown = [];
    for (const part of parts) {
      const it = parseItemLine(part, l.kind === 'eat' ? '餐食' : '');
      if (!it.title) continue;
      if (l.must) it.must = true;
      if (dupNote(it, n, true).length) continue;
      it.__line = n;
      wishes.push(it);
      shown.push(it.title);
      l.count++;
    }
    return shown;
  };

  String(text || '').split(/\r?\n/).forEach((raw, idx) => {
    const n = idx + 1;
    // 從 AI 對話複製來的文字：**粗體** 的星號拿掉
    const line = raw.replace(/\*\*([^*\n]+)\*\*/g, '$1').trim();
    if (!line) { if (list && list.count) afterBlank = true; return; }
    if (/^(?:```|~~~)/.test(line)) { log(n, 'skip', 'Markdown 程式碼框（略過）', 'info'); return; }
    if (TRIP_SEP_RE.test(line)) { log(n, 'skip', '「下一趟」分隔線：前後會建立成兩趟旅程', 'info'); return; }
    if (/^[=\-_*~]{3,}$/.test(line)) { log(n, 'skip', '分隔線（略過）', 'info'); return; }
    if (/^\/\//.test(line)) { log(n, 'skip', '註解（略過）', 'info'); return; }
    const plain = stripDecor(line);
    // 清單遇到空行就結束（空行後面接的如果還是「- 」開頭的項目，就當成同一個清單）
    if (afterBlank) { afterBlank = false; if (list && !BULLET_RE.test(line)) list = null; }

    // 想去／必去／想吃 清單
    for (const [kind, must, re] of LIST_RULES) {
      const m = plain.match(re);
      if (!m) continue;
      list = { kind, must, count: 0 };
      const shown = m[1] ? addListItems(m[1], n, list) : [];
      const label = listLabel(list);
      log(n, 'list', shown.length
        ? `${label}清單：${shown.join('、')}（共 ${shown.length} 個${kind === 'eat' ? '，會排進午餐、晚餐' : '，會自動分配到有空的日子'}）`
        : `${label}清單開始：底下一行寫一個，遇到空行就結束${must ? '；⭐ 必去的會最優先排入' : ''}`);
      return;
    }

    // 基本資料
    const mt = matchMeta(plain);
    if (mt && handleMeta(mt, n)) return;

    // 某一天的標題
    const h = parseDayHeader(line);
    if (h) {
      current = { day: h.day || 0, date: h.date || '', title: h.rest || '', items: [], stay: '' };
      days.push(current);
      list = null;
      const warn = h.day > MAX_DAYS ? `｜超過 ${MAX_DAYS} 天，會接在前一天後面` : '';
      log(n, 'day', `${dayLabel(current)}${current.date && current.day ? ` ${fmtMD(current.date)}` : ''}${current.title ? `：主題「${current.title}」` : ''}${warn}`, warn ? 'warn' : 'ok');
      return;
    }

    // 敘述句（「我們要去台南玩兩天」）：不當成行程項目，只抓天數
    if (/^(我|我們|這次|今年|明年|預計|打算|規劃|計畫|計劃)/.test(plain) && [...plain].length >= 6) {
      const dm = plain.match(/([\d一二兩三四五六七八九十]{1,3})\s*[天日]/);
      if (dm && !meta.days) { meta.days = cnToInt(dm[1]); log(n, 'sentence', `敘述句：讀到天數 ${meta.days} 天，其他內容略過`, 'info'); }
      else log(n, 'sentence', '敘述句（略過）。要排進行程，請改成一行一件事', 'info');
      return;
    }

    // Markdown 大標題（# 京阪 5 日遊）當作旅程名稱
    if (/^#\s/.test(line) && !meta.title && !days.length) { meta.title = plain; log(n, 'meta', `旅程名稱：${plain}`); return; }

    if (list) {
      const kindCat = list.kind === 'eat' ? '餐食' : '';
      if (/[、，,;；]/.test(line) && !/[@＠#＃]|\/\/|\d[:：]\d/.test(line) && splitList(line).length > 1) {
        const shown = addListItems(line, n, list);
        log(n, 'wish', `${listLabel(list)}：${shown.join('、') || '（重複，略過）'}`);
        return;
      }
      const it = parseItemLine(line, kindCat);
      if (!it.title) { log(n, 'skip', it.warnings[0] || '看不懂這一行（沒有內容）', 'warn'); return; }
      if (it.time && current) {
        // 清單裡寫了時間：當成那一天的行程
        list = null;
        it.__n = n;
        current.items.push(it);
        itemLog(n, it, `${dayLabel(current)} 行程`, [{ level: 'info', text: '有寫時間，排進這一天（不放進清單）' }, ...dupNote(it, n, false)]);
        return;
      }
      if (list.must) it.must = true;
      const dup = dupNote(it, n, true);
      if (!dup.length) { it.__line = n; wishes.push(it); list.count++; }
      itemLog(n, it, listLabel(list), [...dup, ...(it.time ? [{ level: 'info', text: '清單裡的時間只當參考，還是會自動安排' }] : [])]);
    } else if (current) {
      const it = parseItemLine(line, '');
      if (!it.title) { log(n, 'skip', it.warnings[0] || '看不懂這一行（沒有內容）', 'warn'); return; }
      it.__n = n;
      current.items.push(it);
      itemLog(n, it, `${dayLabel(current)} 行程`, dupNote(it, n, false));
    } else {
      const it = parseItemLine(line, '');
      if (!it.title) { log(n, 'skip', it.warnings[0] || '看不懂這一行（沒有內容）', 'warn'); return; }
      const dup = dupNote(it, n, true);
      if (!dup.length) { it.__line = n; wishes.push(it); }
      itemLog(n, it, '想去', [...dup, { level: 'info', text: '前面還沒有任何一天，當成想去清單（要排在某天，請先寫 Day 1）' }]);
    }
  });

  function handleMeta({ key, value: v }, n) {
    if (key === 'stay') {
      const r = v.match(STAY_RANGE_RE);
      const name = r ? v.slice(0, r.index).trim() : v;
      if (r) {
        const from = parseDate(r[1]);
        const to = parseDate(r[2]);
        stays.push({ name, from, to });
        const nights = from && to ? diffDays(from, to) : 0;
        log(n, 'meta', `住宿：${name}（${from ? fmtMD(from) : r[1]} 入住${nights > 0 ? `，${nights} 晚` : ''}）`, from && to && nights > 0 ? 'ok' : 'warn');
      } else if (current && !list) { current.stay = name; log(n, 'meta', `${dayLabel(current)} 晚上住：${name}`); }
      else { meta.stay = name; log(n, 'meta', `住宿（每一晚都住這裡）：${name}`); }
      return true;
    }
    if (key === 'start') {
      const d = parseDate(v);
      if (d) { meta.start = d; log(n, 'meta', `出發日：${d.replace(/-/g, '/')}（週${WD[weekday(d)]}）`); }
      else log(n, 'meta', `出發日「${v}」看不懂，請寫成 2026/12/20`, 'warn');
      return true;
    }
    if (key === 'days') {
      const m = v.match(/[\d一二兩三四五六七八九十]{1,3}/);
      const d = m ? cnToInt(m[0]) : 0;
      if (d >= 1 && d <= MAX_DAYS) { meta.days = d; log(n, 'meta', `天數：${d} 天`); }
      else log(n, 'meta', `天數「${v}」看不懂（1–${MAX_DAYS} 天）`, 'warn');
      return true;
    }
    if (key === 'people') {
      const p = parsePeople(v);
      if (p) { meta.people = p; log(n, 'meta', `人數：${p} 人（記帳時會算每人平均）`); }
      else log(n, 'meta', `人數「${v}」看不懂，請寫數字，例如「人數：4」`, 'warn');
      return true;
    }
    if (key === 'budget') {
      meta.budget = v;
      const b = parseBudget(v);
      log(n, 'meta', b ? `預算：${b.perPerson ? '每人 ' : '總共 '}${b.amount.toLocaleString('en-US')} ${b.currency}` : `預算：${v}（看不出金額，記帳時無法比對）`, b ? 'ok' : 'info');
      return true;
    }
    if (key === 'area') {
      const m = v.match(/^(.+?)\s*[=＝]\s*(.+)$/);
      if (!m) return false;
      const area = m[1].trim();
      const list2 = m[2].split(/[、,，/／\s]+/).map((x) => x.trim()).filter(Boolean);
      areas.push([area, area], ...list2.map((a) => [a, area]));
      log(n, 'meta', `區域：${area} 包含 ${list2.join('、')}（排在同一天）`);
      return true;
    }
    if (key === 'move') {
      const m = v.match(/^(.+?)\s*(?:↔|<->|->|→|－|-|–|~|～|到|至|與|和)\s*(.+?)\s*(\d+(?:\.\d+)?)\s*(分鐘|分|min|小時|hr|h)?\s*$/i);
      if (!m) return false;
      const min = Math.round(/小時|hr|h/i.test(m[4] || '') ? +m[3] * 60 : +m[3]);
      if (!(min > 0 && min <= 600)) return false;
      moves.push([m[1].trim(), m[2].trim(), min]);
      log(n, 'meta', `移動時間：${m[1].trim()} ↔ ${m[2].trim()} 約 ${min} 分鐘`);
      return true;
    }
    if (key === 'pace') {
      meta.pace = v;
      const p = /緊湊|充實|多跑|特種兵|行程滿/.test(v) ? '緊湊' : /輕鬆|悠閒|慢|不趕|休閒|放鬆/.test(v) ? '輕鬆' : '一般';
      log(n, 'meta', `節奏：${v}（依「${p}」排程）`);
      return true;
    }
    meta[key] = v;
    const label = { title: '旅程名稱', destination: '目的地', companions: '旅伴' }[key] || key;
    let extra = '';
    if (key === 'companions') {
      if (SENIOR_RE.test(v)) extra += '；有長輩，行程會排鬆一點';
      if (KID_RE.test(v)) extra += '；有小孩，行程會排鬆一點';
    }
    log(n, 'meta', `${label}：${v}${extra}`);
    return true;
  }

  // 同一天寫了確切時間的項目時間重疊：在後面那一行提醒
  for (const day of days) {
    for (const [x, y] of timeClashes(day.items)) {
      if (!lines || !y.__n) continue;
      const entry = [...lines].reverse().find((l) => l.line === y.__n);
      if (!entry) continue;
      entry.info += `｜和第 ${x.__n} 行「${x.title}」（${clockLabel(x)}）時間重疊，請確認`;
      entry.level = 'warn';
    }
    for (const it of day.items) delete it.__n;
  }

  // 清單裡的項目如果已經寫在某一天（名稱不完全一樣也算，例：「秀林寺」和「秀林寺參拜…」），就不再排一次
  const kept = [];
  for (const w of wishes) {
    if (!w.title) continue;
    const hit = coveredByDay(w, days);
    if (!hit) { kept.push(w); continue; }
    if (lines) {
      const note = `已經在 ${dayLabel(hit.day)}（${hit.item.title}），不會再排一次`;
      const entry = [...lines].reverse().find((l) => l.line === w.__line);
      if (entry) {
        entry.info += `｜「${w.title}」${note}`;
        if (entry.level === 'ok') entry.level = 'info';
      }
    }
  }
  for (const w of kept) delete w.__line;

  return { meta, days, wishes: kept, stays, areas, moves, lines };
}

// 寫了確切時間的項目兩兩比對，回傳時間重疊的 [前, 後]：
//   兩個都是時段（09:00-11:00）→ 有交集就算；只有時間點的（07:30 起飛）→ 落在別人的時段裡面才算（剛好在頭尾不算）；
//   兩個都只有時間點 → 不算（例：起飛、抵達）
export function timeClashes(items) {
  const list = items.filter((it) => it && it.time);
  const out = [];
  for (let a = 0; a < list.length; a++) {
    for (let b = a + 1; b < list.length; b++) {
      const s1 = toMin(list[a].time); const e1 = list[a].end ? toMin(list[a].end) : null;
      const s2 = toMin(list[b].time); const e2 = list[b].end ? toMin(list[b].end) : null;
      let clash = false;
      if (e1 !== null && e2 !== null) clash = s1 < e2 && s2 < e1;
      else if (e1 !== null) clash = s2 > s1 && s2 < e1;
      else if (e2 !== null) clash = s1 > s2 && s1 < e2;
      if (clash) out.push([list[a], list[b]]);
    }
  }
  return out;
}
const clockLabel = (it) => (it.end ? `${it.time}-${it.end}` : it.time);

// 清單項目 w 是不是已經寫在某一天：名稱（用「、」拆開的每一段；開頭的地名也試著拿掉）
// 出現在那天某個項目的名稱或備註裡，或那個項目的名稱整個出現在這一段裡。回傳 { day, item } 或 null。
function coveredByDay(w, days) {
  const place = normTitle(w.place || '');
  const segs = [];
  for (const part of splitList(w.title)) {
    const seg = normTitle(part);
    if ([...seg].length >= 2) segs.push(seg);
    if (place && seg.startsWith(place)) {
      const rest = seg.slice(place.length);
      if ([...rest].length >= 3) segs.push(rest);
    }
  }
  if (!segs.length) return null;
  for (const day of days) {
    for (const item of day.items) {
      const title = normTitle(item.title);
      const note = normTitle(item.note || '');
      // 反過來（項目名稱整個出現在清單裡）只看非交通項目：「仙台站」這種交通站名不能把「唐吉訶德仙台站西口店」算進去
      const whole = item.category !== '交通' && [...title].length >= 3;
      if (segs.some((s) => title.includes(s) || (note && note.includes(s)) || (whole && s.includes(title))))
        return { day, item };
    }
  }
  return null;
}

// ---------- 一次匯入多趟 ----------
// 用「==== 下一趟 ====」這種單獨一行把多趟旅程隔開。回傳 [{ text, startLine }]

export function splitTrips(text) {
  const out = [];
  let buf = [];
  let start = 1;
  String(text || '').split(/\r?\n/).forEach((line, i) => {
    if (TRIP_SEP_RE.test(line.trim())) { out.push({ text: buf.join('\n'), startLine: start }); buf = []; start = i + 2; }
    else buf.push(line);
  });
  out.push({ text: buf.join('\n'), startLine: start });
  return out.filter((p) => p.text.trim());
}

// 即時預覽用：拆成各趟，並逐行解讀
export function analyzeTrips(text) {
  return splitTrips(text).map(({ text: t, startLine }) => {
    const parsed = parseTripText(t, { trace: true });
    for (const l of parsed.lines) l.line += startLine - 1;
    return { text: t, startLine, parsed };
  });
}

// ---------- 規則資料：目的地、季節 ----------

const DESTINATIONS = [
  {
    name: '日本', intl: true, currency: 'JPY',
    re: /日本|東京|大阪|京都|奈良|神戶|北海道|札幌|函館|小樽|沖繩|那霸|福岡|名古屋|箱根|富士|橫濱|鎌倉|廣島|金澤|仙台|japan|tokyo|osaka|kyoto/i,
    tips: [
      '日本電壓 100V、插頭和台灣一樣，一般電器不需要轉接頭。',
      '搭車、超商付款可以用交通 IC 卡（Suica、ICOCA 等），手機也能綁定。',
      '入境前先填好 Visit Japan Web，通關比較快。',
      '購物滿額可以退稅，結帳時記得出示護照。',
    ],
    packing: ['交通 IC 卡', '零錢包（日本常用硬幣）'],
  },
  {
    name: '韓國', intl: true, currency: 'KRW',
    re: /韓國|首爾|釜山|濟州|大邱|仁川|慶州|korea|seoul|busan/i,
    tips: [
      '韓國電壓 220V、圓形雙孔插座，記得帶轉接頭。',
      '交通可以用 T-money 卡；地圖建議用 Naver Map 或 KakaoMap（Google 地圖的導航功能較不完整）。',
    ],
    packing: ['萬國轉接頭', 'T-money 交通卡'],
  },
  {
    name: '泰國', intl: true, currency: 'THB',
    re: /泰國|曼谷|清邁|普吉|芭達雅|華欣|thailand|bangkok/i,
    tips: ['參觀寺廟要穿過膝、遮肩的衣物。', '天氣炎熱，注意補水與防曬；路邊飲料的冰塊視自己腸胃斟酌。'],
    packing: ['防蚊液', '遮肩薄外套／長褲（進寺廟用）', '萬國轉接頭'],
  },
  {
    name: '港澳', intl: true, currency: 'HKD',
    re: /香港|澳門|hong\s?kong|macau/i,
    tips: ['香港插座是英式三孔，記得帶轉接頭；交通可用八達通。'],
    packing: ['萬國轉接頭', '八達通卡'],
  },
  {
    name: '新加坡／東南亞', intl: true, currency: '',
    re: /新加坡|吉隆坡|馬來西亞|越南|河內|胡志明|峴港|峇里島|印尼|菲律賓|宿霧|長灘島|singapore|bali/i,
    tips: ['東南亞天氣濕熱，室內冷氣很強，帶件薄外套；注意防蚊與飲水衛生。'],
    packing: ['萬國轉接頭', '防蚊液', '薄外套'],
  },
  {
    name: '歐美澳', intl: true, currency: '',
    re: /歐洲|法國|巴黎|英國|倫敦|德國|義大利|羅馬|瑞士|西班牙|荷蘭|捷克|奧地利|美國|紐約|洛杉磯|舊金山|夏威夷|加拿大|溫哥華|澳洲|雪梨|墨爾本|紐西蘭/,
    tips: ['長途飛行注意時差，抵達第一天行程排輕鬆一點，幫助調整作息。', '熱門景點常有扒手，貴重物品貼身收好。'],
    packing: ['萬國轉接頭', '頸枕（長途飛行）'],
  },
  {
    name: '台灣', intl: false, currency: 'TWD',
    re: /台北|臺北|新北|基隆|九份|淡水|新竹|苗栗|台中|臺中|彰化|南投|日月潭|清境|雲林|嘉義|阿里山|台南|臺南|高雄|屏東|墾丁|宜蘭|礁溪|花蓮|太魯閣|台東|臺東|澎湖|金門|馬祖|綠島|蘭嶼|小琉球/,
    tips: ['熱門景點、民宿在連假容易客滿，盡早預訂。', '大眾運輸可以用悠遊卡／一卡通。'],
    packing: ['悠遊卡／一卡通'],
  },
];
const SUB_CURRENCY = [[/新加坡|singapore/i, 'SGD'], [/吉隆坡|馬來西亞/, 'MYR'], [/越南|河內|胡志明|峴港/, 'VND'], [/澳門|macau/i, 'HKD'],
  [/英國|倫敦/, 'GBP'], [/美國|紐約|洛杉磯|舊金山|夏威夷/, 'USD'], [/澳洲|雪梨|墨爾本/, 'AUD'], [/法國|巴黎|德國|義大利|羅馬|西班牙|荷蘭|奧地利/, 'EUR']];

function detectDestination(meta, allText) {
  const src = `${meta.destination || ''}\n${allText}`;
  // 國外優先（文字裡常出現「桃園機場」出發，不能因此判成國內旅遊）
  let best = null;
  for (const d of DESTINATIONS) {
    if (!d.re.test(src)) continue;
    if (!best || (d.intl && !best.intl)) best = d;
    if (best.intl) break;
  }
  if (!best) return null;
  // 列出文字中出現的城市（依出現順序，最多 3 個）當目的地名稱
  const words = [...src.matchAll(new RegExp(best.re.source, 'gi'))].map((m) => m[0])
    .filter((w, i, a) => a.indexOf(w) === i).slice(0, 3);
  let currency = best.currency;
  if (!currency) { const sc = SUB_CURRENCY.find(([re]) => re.test(src)); currency = sc ? sc[1] : 'TWD'; }
  return { dest: best, word: words.join('・'), currency };
}

function seasonRules(month, destName) {
  const tips = []; const packing = [];
  if ([12, 1, 2].includes(month)) {
    tips.push('冬季出遊：洋蔥式穿搭，帶保暖外套與暖暖包。');
    if (destName === '日本' || destName === '韓國') tips.push('冬天日落早（約 16:30–17:00），戶外景點盡量排在白天。');
    packing.push('保暖外套', '手套／圍巾', '暖暖包', '護唇膏與乳液');
  } else if ([3, 4, 5].includes(month)) {
    tips.push('春天早晚溫差大，帶件薄外套；賞花季住宿與景點人潮多，盡早預訂。');
    packing.push('薄外套');
  } else if ([6, 7, 8].includes(month)) {
    tips.push('夏天炎熱，戶外行程盡量避開正午，隨時補充水分。');
    packing.push('防曬乳', '帽子／太陽眼鏡', '水壺');
  } else {
    tips.push('秋天氣候舒適，賞楓季熱門景點人多，盡量早點出門。');
    packing.push('薄外套');
  }
  if ([5, 6].includes(month) && ['日本', '台灣', '韓國'].includes(destName)) tips.push('5–6 月是梅雨季，記得帶雨具。');
  if ([7, 8, 9].includes(month)) tips.push('7–9 月是颱風季，出發前留意天氣與航班異動，可以考慮投保旅遊不便險。');
  return { tips, packing };
}

const SENIOR_RE = /長輩|爸媽|父母|阿公|阿嬤|爺爺|奶奶|外公|外婆|老人|年長|銀髮/;
const KID_RE = /小孩|孩子|兒童|小朋友|嬰兒|寶寶|親子|幼兒|孫/;
const BOOKING_RE = /預約|訂位|米其林|環球影城|迪士尼|teamlab|門票|懷石|kaiseki|晚餐秀|入場券|劇場|音樂會|演唱會/i;
const LUNCH_RE = /午餐|中餐|lunch/i;
const DINNER_RE = /晚餐|dinner/i;

// ---------- 重新規劃時要保留的修改 ----------
// keepFromPlan(舊行程) → { days: [{ index, title, items }], hidden: [...] }
//   items：📌 固定的項目（手動新增、修改、移動過的）；title：手動改過的當天主題；hidden：手動刪掉的項目

export function keepFromPlan(plan) {
  if (!plan || !Array.isArray(plan.days)) return null;
  const days = plan.days.map((d, index) => ({
    index,
    title: d.titleLocked ? String(d.title || '') : '',
    items: (Array.isArray(d.items) ? d.items : []).filter((it) => it && it.locked),
  })).filter((d) => d.title || d.items.length);
  const hidden = Array.isArray(plan.hidden) ? plan.hidden.filter((s) => typeof s === 'string' && s) : [];
  return days.length || hidden.length ? { days, hidden } : null;
}

function fromPlanItem(it) {
  if (!it || typeof it !== 'object' || !it.title) return null;
  const title = String(it.title).slice(0, 120);
  const place = String(it.place || '').slice(0, 120);
  const time = isTime(it.time) ? it.time : '';
  const end = time && isTime(it.end) && toMin(it.end) > toMin(time) ? it.end : '';
  return {
    time, end, hint: '', title, place, note: String(it.note || '').slice(0, 400),
    category: CATEGORIES.includes(it.category) ? it.category : guessCategory(title),
    allDay: THEME_PARK_RE.test(title + place) || /全天|一整天|整天/.test(title),
    must: !!it.must, locked: true,
    hours: parseHoursLabel(it.hours), closed: it.closed ? parseClosedValue(String(it.closed)) : null,
    mapUrl: cleanMapsUrl(it.mapUrl), ll: cleanLL(it.ll), by: Number.isInteger(it.by) && it.by > 0 ? it.by : 0,
    src: typeof it.src === 'string' ? it.src.slice(0, 120) : srcOf(title),
    warnings: [],
  };
}

function normalizeKeep(keep) {
  const out = { days: [], hidden: [] };
  if (!keep || typeof keep !== 'object') return out;
  if (Array.isArray(keep.hidden)) out.hidden = keep.hidden.map((s) => String(s || '').slice(0, 120)).filter(Boolean).slice(0, 300);
  for (const d of Array.isArray(keep.days) ? keep.days.slice(0, MAX_DAYS) : []) {
    if (!d || typeof d !== 'object' || !Number.isInteger(d.index) || d.index < 0 || d.index >= MAX_DAYS) continue;
    const items = (Array.isArray(d.items) ? d.items : []).slice(0, 40).map(fromPlanItem).filter(Boolean);
    const title = typeof d.title === 'string' ? d.title.trim().slice(0, 80) : '';
    if (items.length || title) out.days.push({ index: d.index, title, items });
  }
  return out;
}

// ---------- 排程規則 ----------

export function planTrip(input = {}) {
  const parsed = parseTripText(input.text);
  const { meta } = parsed;
  const keep = normalizeKeep(input.keep);
  const allText = `${input.text || ''}\n${input.prefs || ''}`;
  const styleText = `${input.prefs || ''} ${meta.pace || ''} ${meta.companions || ''}`;
  const { areaOf, aliasOf, travel, known } = makeAreaResolver(parsed.areas, parsed.moves);
  const gapBetween = (a, b) => (a && b && a !== b ? Math.max(MOVE_MIN, travel(a, b)) : MOVE_MIN);
  const placeKey = (w) => (w.place || '').replace(/\s/g, '');

  // 0. 保留的修改：📌 固定的項目、手動刪掉的項目，都不要從文字再排一次；清單裡和某天重複的也略過
  const hidden = new Set(keep.hidden);
  const lockedSrc = new Set(keep.days.flatMap((d) => d.items.map((it) => it.src)).filter(Boolean));
  const dropped = (it) => !!it.src && (hidden.has(it.src) || lockedSrc.has(it.src));
  for (const d of parsed.days) d.items = d.items.filter((it) => !dropped(it));
  const daySrc = new Set(parsed.days.flatMap((d) => d.items.map((it) => it.src)).filter(Boolean));
  const wishSeen = new Set();
  const wishes = parsed.wishes.filter((w) => {
    if (dropped(w)) return false;
    if (!w.src) return true;
    if (daySrc.has(w.src) || wishSeen.has(w.src)) return false;
    wishSeen.add(w.src);
    return true;
  });

  // 1. 出發日：表單 > 文字「出發：」> 第一個寫了日期的天
  const firstDated = parsed.days.find((d) => d.date);
  let startDate = input.startDate || meta.start || '';
  if (!startDate && firstDated) startDate = firstDated.day ? addDays(firstDated.date, -(firstDated.day - 1)) : firstDated.date;

  // 2. 每個「天」對應到第幾天
  const slots = new Map();
  let prev = -1;
  for (const d of parsed.days) {
    let idx = -1;
    if (d.date && startDate) idx = diffDays(startDate, d.date);
    else if (d.day) idx = d.day - 1;
    if (idx < 0 || idx >= MAX_DAYS) idx = prev + 1;
    if (idx >= MAX_DAYS) continue;
    prev = idx;
    const slot = slots.get(idx) || { title: '', items: [], stay: '' };
    slot.title = slot.title || d.title;
    slot.items.push(...d.items);
    slot.stay = slot.stay || d.stay;
    slots.set(idx, slot);
  }

  // 3. 節奏：決定每天幾點出門、幾點回飯店，以及景點停留時間的倍率
  const pace = /緊湊|充實|多跑|特種兵|行程滿/.test(styleText) ? 'tight' : /輕鬆|悠閒|慢|不趕|休閒|放鬆/.test(styleText) ? 'relaxed' : 'normal';
  const seniors = SENIOR_RE.test(styleText);
  const kids = KID_RE.test(styleText);
  const gentle = seniors || kids;
  const factor = { tight: 0.75, normal: 1, relaxed: 1.2 }[pace] * (gentle ? 1.15 : 1);
  const paceLabel = { tight: '緊湊', normal: '一般', relaxed: '輕鬆' }[pace];
  const dayStart0 = toMin({ tight: '08:30', normal: '09:00', relaxed: '09:30' }[pace]) + (gentle ? 30 : 0);
  const dayEnd0 = toMin({ tight: '21:30', normal: '21:00', relaxed: '20:30' }[pace]) - (gentle ? 30 : 0);
  const dur = (it) => {
    let d = durationOf(it);
    if (!(it.time && it.end) && !it.allDay && isSight(it)) d = round5(d * factor);
    if (it.hours && !(it.time && it.end)) d = Math.min(d, Math.max(30, it.hours.c - it.hours.o));
    return d;
  };

  // 親近度：同一個城市的排在同一天；整趟大多在同一個城市（例如只玩東京）時，改看更細的地名（淺草、上野…）
  const areaCount = new Map();
  for (const it of [...wishes, ...[...slots.values()].flatMap((x) => x.items)]) {
    const a = it.category === '交通' ? '' : areaOf(it);
    if (a) areaCount.set(a, (areaCount.get(a) || 0) + 1);
  }
  const totalA = [...areaCount.values()].reduce((x, y) => x + y, 0);
  const dominant = [...areaCount.entries()].find(([, c]) => totalA >= 4 && c / totalA >= 0.6);
  const baseArea = dominant ? dominant[0] : '';
  const affinity = (it) => {
    const a = areaOf(it);
    if (a && a !== baseArea) return `A:${a}`;
    const al = aliasOf(it);
    if (al && al !== a) return `P:${al}`;
    const k = placeKey(it);
    return k && k !== a ? `P:${k}` : '';
  };

  // 4. 總天數
  const sightWishes = wishes.filter((w) => !isMeal(w));
  let dayCount = Math.max(input.days || 0, meta.days || 0, slots.size ? Math.max(...slots.keys()) + 1 : 0);
  // 住宿的退房日可以把天數往後延；但自己寫了「天數：」（或表單填了天數）就以天數為準，只提醒
  const daysGiven = input.days || meta.days || 0;
  const stayOver = [];
  if (startDate) {
    for (const s of parsed.stays) {
      if (!s.to) continue;
      const need = diffDays(startDate, s.to) + 1;
      if (!daysGiven) dayCount = Math.max(dayCount, need);
      else if (need > dayCount) stayOver.push(s);
    }
  }
  if (!dayCount) {
    const perDay = dayEnd0 - dayStart0 - 2 * MEAL_COST;
    const parkDays = sightWishes.filter((w) => w.allDay).length;
    const need = sightWishes.filter((w) => !w.allDay).reduce((sum, w) => sum + dur(w) + MOVE_MIN, 0);
    dayCount = Math.max(1, parkDays + Math.ceil(need / perDay));
  }
  dayCount = Math.min(MAX_DAYS, dayCount);

  // 5. 建立每天的時間窗（抵達、離開會縮短可用時間），算出還有多少空檔
  const keepByIndex = new Map(keep.days.map((k) => [k.index, k]));
  // 住宿：當天寫的 > 有日期區間的 > 整趟共用的；最後一天不住
  const stayOf = (i, slot, date) => {
    if (i === dayCount - 1 && dayCount > 1) return slot.stay || '';
    let name = slot.stay;
    if (!name && date) {
      const r = parsed.stays.find((x) => x.from && x.to && date >= x.from && date < x.to);
      if (r) name = r.name;
    }
    return name || meta.stay || '';
  };
  const days = Array.from({ length: dayCount }, (_, i) => {
    const slot = slots.get(i) || { title: '', items: [], stay: '' };
    const kd = keepByIndex.get(i);
    const items = [...slot.items, ...(kd ? kd.items : [])];
    const date = startDate ? addDays(startDate, i) : '';
    let start = dayStart0;
    let end = dayEnd0;
    let arrival = false; let departure = false;
    for (const it of items) {
      if (it.category !== '交通' || !it.time) continue;
      const t = toMin(it.time);
      if (/抵達|到達|降落|入境|arrive/i.test(it.title)) { arrival = true; start = Math.max(start, t + 90); }
      else if (i === dayCount - 1 && dayCount > 1 && /起飛|搭機|返台|回台|回程|班機|航班|飛|depart/i.test(it.title)) {
        departure = true; end = Math.min(end, t - (/起飛|搭機|班機|航班|飛/.test(it.title) ? 180 : 30));
      } else if (i === 0 && /起飛|搭機|出發/.test(it.title)) { arrival = true; start = Math.max(start, t + 240); }
    }
    const busy = items.filter((it) => it.time).reduce((sum, it) => {
      const s = toMin(it.time); const e = s + dur(it);
      const overlap = Math.max(0, Math.min(e, end) - Math.max(s, start));
      return sum + overlap + (overlap && it.category !== '交通' ? MOVE_MIN : 0);
    }, 0);
    const parkDay = items.some((it) => it.allDay);
    // 這天已經有午餐／晚餐了嗎：寫了確切時間或時段字（中午、晚上…）的餐都算
    const hasMeal = (lo, hi, re) => items.some((it) => {
      if (!isMeal(it)) return false;
      const t = it.time || it.hint;
      return (t && toMin(t) >= lo && toMin(t) < hi) || re.test(it.title);
    });
    const needLunch = !parkDay && start <= toMin('13:00') && end >= toMin('13:30') && !hasMeal(toMin('11:00'), toMin('14:30'), LUNCH_RE);
    const needDinner = end >= toMin('19:00') && start <= toMin('19:30') && !hasMeal(toMin('17:00'), toMin('21:30'), DINNER_RE);
    const flexCost = items.filter((it) => !it.time && !it.allDay).reduce((sum, it) => sum + dur(it) + MOVE_MIN, 0);
    const free = parkDay ? 0 : end - start - busy - flexCost - (needLunch ? MEAL_COST : 0) - (needDinner ? MEAL_COST : 0);
    const title = (kd && kd.title) || slot.title;
    const real = items.filter((it) => it.category !== '交通');
    const titleIt = { title, place: '' };
    return {
      index: i, date, title, titleLocked: !!(kd && kd.title), stay: stayOf(i, slot, date), items, start, end, arrival, departure, free, parkDay,
      areas: new Set([...real.map(areaOf), areaOf(titleIt)].filter(Boolean)),
      keys: new Set([...real.map(affinity), affinity(titleIt)].filter(Boolean)),
      assigned: [], meals: [], needLunch, needDinner,
    };
  });

  // 6. 把「想去」分配到各天
  // 每天的「基地」：當晚住的地方（最後一天看前一晚住哪），用來判斷去哪一區比較順路
  days.forEach((d, i) => {
    const stay = d.stay || (i > 0 ? days[i - 1].stay : '');
    const a = stay ? areaOf({ title: stay, place: '' }) : '';
    d.base = a ? [a] : [];
  });
  const unplaced = [];
  const unplacedMust = [];
  const closedOut = []; // 旅行的每一天都公休
  const middleBonus = (d) => (dayCount > 2 && (d.index === 0 || d.index === dayCount - 1) ? -1 : 0);
  const openOn = (it, d) => !isClosedOn(it.closed, d.date);
  const fitsHours = (it, d) => !it.hours || Math.max(d.start, it.hours.o) + Math.min(dur(it), it.hours.c - it.hours.o) <= Math.min(d.end + 30, it.hours.c);
  const crossExtra = (d, area) => {
    const ref = new Set([...d.areas, ...d.base]);
    if (!area || !ref.size || ref.has(area)) return 0;
    return Math.max(0, Math.min(...[...ref].map((a) => travel(a, area))) - MOVE_MIN);
  };
  // 順位：同一個地點／區域 > 不用多跑跨區 > 空檔多（第一天、最後一天當作少 1 小時，中間的日子稍微優先）
  const rankDays = (w, list) => {
    const area = areaOf(w);
    const score = (d) => d.free + middleBonus(d) * 60;
    return list.sort((a, b) => (hasKey(b, w) - hasKey(a, w)) || (crossExtra(a, area) - crossExtra(b, area))
      || (score(b) - score(a)) || (a.index - b.index));
  };
  const costOn = (w, d) => dur(w) + MOVE_MIN + crossExtra(d, areaOf(w));
  const hasKey = (d, w) => {
    const k = affinity(w);
    if (k && d.keys.has(k)) return 1;
    const pk = placeKey(w);
    return pk && d.title.includes(pk) ? 1 : 0;
  };
  const assign = (w, d) => {
    d.free -= costOn(w, d);
    d.assigned.push(w);
    const a = areaOf(w);
    if (a) d.areas.add(a);
    const k = affinity(w);
    if (k) d.keys.add(k);
  };
  const byMust = (a, b) => (b.must ? 1 : 0) - (a.must ? 1 : 0);
  const notPlaced = (w) => {
    if (w.closed && startDate && days.every((d) => !openOn(w, d))) closedOut.push(w);
    else (w.must ? unplacedMust : unplaced).push(w);
  };
  const candidates = (w, except) => rankDays(w, days.filter((d) => d !== except && !d.parkDay && openOn(w, d) && fitsHours(w, d) && d.free >= costOn(w, d) - SLACK));
  const tryPlace = (w) => {
    const c = candidates(w);
    if (!c.length) return false;
    assign(w, c[0]);
    return true;
  };

  //  6a. 全天（主題樂園）：找一個完全空的中間日
  for (const w of sightWishes.filter((x) => x.allDay).sort(byMust)) {
    const free = days.filter((d) => !d.parkDay && !d.assigned.length && d.free >= PARK_MIN && openOn(w, d))
      .sort((a, b) => middleBonus(b) - middleBonus(a) || b.free - a.free || a.index - b.index);
    if (free.length) { const d = free[0]; d.assigned.push(w); d.parkDay = true; d.free = 0; }
    else notPlaced(w);
  }
  //  6b. 其他景點：同一個區域（或同一個 @地點）盡量排在同一天；有必去的那一組先排
  const groups = new Map();
  sightWishes.filter((x) => !x.allDay).forEach((w, i) => {
    const key = affinity(w) || `__${i}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(w);
  });
  const ordered = [...groups.values()].map((g) => [...g].sort(byMust))
    .sort((a, b) => (b.some((w) => w.must) - a.some((w) => w.must)) || (b.length - a.length));
  for (const g of ordered) for (const w of g) if (!tryPlace(w)) notPlaced(w);
  //  6c. 必去的還排不進去：把同一天「非必去」的項目讓出來
  for (const w of [...unplacedMust]) {
    if (w.allDay) {
      const d = days.filter((x) => !x.parkDay && !x.items.some((it) => !it.time && isSight(it)) && x.assigned.every((a) => !a.must) && openOn(w, x))
        .sort((a, b) => middleBonus(b) - middleBonus(a) || a.assigned.length - b.assigned.length)[0];
      if (!d || d.free + d.assigned.reduce((s, x) => s + dur(x) + MOVE_MIN, 0) < PARK_MIN) continue;
      unplaced.push(...d.assigned.splice(0));
      d.assigned.push(w); d.parkDay = true; d.free = 0;
      unplacedMust.splice(unplacedMust.indexOf(w), 1);
      continue;
    }
    const cands = rankDays(w, days.filter((d) => !d.parkDay && openOn(w, d) && fitsHours(w, d))
      .filter((d) => d.free + d.assigned.filter((x) => !x.must).reduce((s, x) => s + dur(x) + MOVE_MIN, 0) >= costOn(w, d) - SLACK));
    if (!cands.length) continue;
    const d = cands[0];
    while (d.free < costOn(w, d) - SLACK) {
      let k = d.assigned.length - 1;
      while (k >= 0 && d.assigned[k].must) k--;
      if (k < 0) break;
      const [x] = d.assigned.splice(k, 1);
      d.free += dur(x) + MOVE_MIN;
      unplaced.push(x);
    }
    assign(w, d);
    unplacedMust.splice(unplacedMust.indexOf(w), 1);
  }
  //  被讓出來的，再找找看別天有沒有空
  for (const w of unplaced.splice(0)) if (!tryPlace(w)) unplaced.push(w);

  //  6d. 想吃：排進午餐、晚餐時段（同區域優先、必吃優先）
  const active = (d) => d.parkDay || d.assigned.length > 0 || d.items.some((it) => !isMeal(it) && (isSight(it) || !it.time));
  const unplacedEats = [];
  for (const w of wishes.filter(isMeal).sort(byMust)) {
    const cands = days.filter((d) => active(d) && d.meals.length < (d.needLunch && !d.parkDay ? 1 : 0) + (d.needDinner ? 1 : 0) && openOn(w, d))
      .sort((a, b) => (hasKey(b, w) - hasKey(a, w)) || (a.meals.length - b.meals.length) || (a.index - b.index));
    if (cands.length) cands[0].meals.push(w); else unplacedEats.push(w);
  }

  // 7. 每一天排時間（排完如果有想去的項目來不及或超過營業時間，試著換到別天再排一次）
  const scheduleDay = (d) => {
    for (const it of [...d.items, ...d.assigned, ...d.meals]) { delete it.__late; delete it.__closedLate; }
    const tips = [];
    const occupied = []; // { it, s, e, area, auto }
    const add = (o) => { occupied.push(o); occupied.sort((a, b) => a.s - b.s); };
    for (const it of d.items.filter((x) => x.time)) {
      const s = toMin(it.time);
      add({ it, s, e: it.end ? Math.max(s + 15, toMin(it.end)) : s + dur(it), area: areaOf(it), auto: false });
    }
    // 依區域排順序：先排和這天其他行程同一區的
    const explicit = d.items.filter((x) => !x.time);
    const lastArea = [...d.items].reverse().map(areaOf).find(Boolean) || '';
    const byArea = new Map();
    for (const w of d.assigned) { const a = affinity(w) || areaOf(w); if (!byArea.has(a)) byArea.set(a, []); byArea.get(a).push(w); }
    const lastKey = [...d.items].reverse().map(affinity).find(Boolean) || '';
    const areaKeys = [...byArea.keys()].sort((a, b) => ((b === lastKey || b === lastArea) - (a === lastKey || a === lastArea)));
    const flexAll = [...explicit, ...areaKeys.flatMap((k) => byArea.get(k))];

    // 這天自己寫的、有「早上／中午／下午…」的項目：照寫的順序排，不受節奏的出門時間限制。
    // 相鄰、時段一樣的算一組（「早上」「上午」都是 09:00，同一組）；可用時間從這個時段開始
    // （前面有項目就接在它後面），到下一組的時段或下一個寫了確切時間的項目為止。
    // 放不下就按比例縮短（最短 15 分鐘、中間不留移動時間），不會一路往後推到半夜。
    const written = new Set();
    {
      const seq = d.items.filter((x) => !x.allDay && (x.time || x.hint));
      let cursor = 0;
      for (let k = 0; k < seq.length;) {
        const first = seq[k];
        if (first.time) {
          const s = toMin(first.time);
          cursor = Math.max(cursor, first.end ? Math.max(s + 15, toMin(first.end)) : s + dur(first));
          k++;
          continue;
        }
        const h = toMin(first.hint);
        let j = k;
        while (j < seq.length && !seq[j].time && toMin(seq[j].hint) === h) j++;
        const group = seq.slice(k, j);
        k = j;
        const start = Math.max(h, cursor);
        const next = seq[j];
        let limit = next ? (next.time ? toMin(next.time) : toMin(next.hint)) : (h >= toMin('17:00') ? Math.max(d.end, toMin('22:00')) : d.end);
        if (limit <= start) limit = start;
        const want = group.map((x) => dur(x));
        const total = want.reduce((a, b) => a + b, 0);
        const room = limit - start;
        let gap = 0;
        let lens = want;
        if (total + (group.length - 1) * 10 <= room) gap = 10;
        else if (total > room) {
          lens = want.map((m) => Math.max(15, round5(m * room / total)));
          // 取整到 5 分鐘後加總可能超過一點：從最長的那件扣回來（每件最短 15 分鐘）
          let over = lens.reduce((a, b) => a + b, 0) - room;
          while (over > 0) {
            const big = lens.indexOf(Math.max(...lens));
            if (lens[big] <= 15) break;
            lens[big] -= 5;
            over -= 5;
          }
        }
        let s = start;
        for (let q = 0; q < group.length; q++) {
          const it = group[q];
          const e = s + lens[q];
          if (it.hours && e > it.hours.c + 10) it.__closedLate = true;
          add({ it, s, e, area: areaOf(it), auto: true });
          written.add(it);
          cursor = e;
          s = e + gap;
        }
      }
    }

    // 其他有「早上／下午／晚上」的項目（清單排進來的）：先固定在那個時段（避開已有時間的項目）
    for (const it of flexAll.filter((x) => x.hint && !x.allDay && !written.has(x))) {
      const dd = dur(it);
      const area = areaOf(it);
      let s = Math.max(toMin(it.hint), d.start, it.hours ? it.hours.o : 0);
      for (const f of occupied) if (s < f.e && s + dd > f.s) s = f.e + gapBetween(f.area, area);
      // 自己寫了「晚上」的項目，晚一點結束沒關係（到 22:00）
      const limit = toMin(it.hint) >= toMin('17:00') ? Math.max(d.end, toMin('22:00')) : d.end;
      if (s + dd > limit + 30) it.__late = true;
      if (it.hours && s + dd > it.hours.c + 10) it.__closedLate = true;
      add({ it, s, e: s + dd, area, auto: true });
    }
    const queue = flexAll.filter((x) => !x.hint || x.allDay);

    const covers = (a, b) => occupied.some((o) => o.s <= toMin(a) && o.e >= toMin(b));
    // 寫了確切時間或時段字（中午、晚上…）的餐都算
    const hasMealAt = (lo, hi, re) => d.items.some((it) => {
      if (!isMeal(it)) return false;
      const t = it.time || it.hint;
      return (t && toMin(t) >= toMin(lo) && toMin(t) < toMin(hi)) || re.test(it.title);
    });
    // 一整天都沒有安排（或只有交通）就不硬塞午晚餐，留給「這天還沒有安排」的提醒
    const nothing = !active(d);
    const allDayHere = d.parkDay || flexAll.some((it) => it.allDay);
    let lunchDone = nothing || allDayHere || hasMealAt('11:00', '14:30', LUNCH_RE) || covers('12:00', '13:00');
    let dinnerDone = nothing || hasMealAt('17:00', '21:30', DINNER_RE) || covers('18:30', '19:30');
    const mealQueue = [...d.meals];
    let lastEnd = null;
    let lastArea2 = '';
    const minStartFor = (area) => (lastEnd === null ? d.start : lastEnd + gapBetween(lastArea2, area));
    const prevOf = (s) => { let best = null; for (const o of occupied) if (o.e <= s && (!best || o.e > best.e)) best = o; return best; };

    // 找出這個項目最早可以開始的時間（不寫入）
    const findSlot = (it, earliest = 0) => {
      const area = areaOf(it);
      const dd = dur(it);
      const floor = minStartFor(area);
      let s = Math.max(floor, earliest, it.hours ? it.hours.o : 0);
      for (let k = 0; k < 8; k++) {
        let moved = false;
        const p = prevOf(s);
        if (p && s < p.e + gapBetween(p.area, area)) { s = p.e + gapBetween(p.area, area); moved = true; }
        for (const f of occupied) {
          if (!(s < f.e && s + dd > f.s)) continue;
          // 撞到已固定的項目：放得進前面的空檔就往前挪（最多提早 1 小時），否則排到它後面
          const before = f.s - dd - gapBetween(area, f.area);
          const pb = prevOf(before);
          if (before >= floor && before >= earliest - 60 && (!it.hours || before >= it.hours.o)
            && (!pb || before >= pb.e + gapBetween(pb.area, area))) s = before;
          else s = f.e + gapBetween(f.area, area);
          moved = true;
          break;
        }
        if (!moved) break;
      }
      return { s, e: s + dd, area };
    };
    const place = (it, earliest = 0) => {
      const { s, e, area } = findSlot(it, earliest);
      if (it.hours && e > it.hours.c + 10) it.__closedLate = true;
      add({ it, s, e, area, auto: true });
      lastEnd = lastEnd === null ? e : Math.max(lastEnd, e);
      lastArea2 = area || lastArea2;
      return e;
    };
    const mealItem = (label) => {
      const w = mealQueue.shift();
      if (w) return { ...w, title: w.title.includes(label) ? w.title : `${label}：${w.title}` };
      return { time: '', end: '', title: label, place: '', note: '附近找吃的，或從想吃清單挑一間', category: '餐食', src: '' };
    };
    // 下一個要排的：快關門的先去、還沒開門的晚點去
    const pickNext = () => {
      if (queue.length <= 1) return queue.shift();
      const first = queue[0];
      const est = Math.max(minStartFor(areaOf(first)), first.hours ? first.hours.o : 0);
      let pick = null;
      for (const x of queue.slice(1)) {
        if (!x.hours) continue;
        const later = Math.max(est + dur(first) + MOVE_MIN, x.hours.o);
        const now = Math.max(minStartFor(areaOf(x)), x.hours.o);
        if (later + dur(x) > x.hours.c && now + dur(x) <= x.hours.c && (!pick || x.hours.c < pick.hours.c)) pick = x;
      }
      if (!pick && first.hours && first.hours.o > minStartFor(areaOf(first)) + 60) {
        pick = queue.find((x) => x !== first && (!x.hours || x.hours.o <= minStartFor(areaOf(x)) + 30)) || null;
      }
      pick = pick || first;
      queue.splice(queue.indexOf(pick), 1);
      return pick;
    };

    while (queue.length) {
      const it = pickNext();
      const est = findSlot(it, it.hint ? toMin(it.hint) : 0).s;
      const dd = it.allDay ? 0 : dur(it);
      if (!lunchDone && d.start <= toMin('13:00') && (est >= toMin('11:30') || (est >= toMin('11:00') && est + dd > toMin('13:30')))) {
        place(mealItem('午餐'), toMin('11:30')); lunchDone = true;
      }
      if (!dinnerDone && d.end >= toMin('19:00') && (est >= toMin('17:30') || (est >= toMin('17:00') && est + dd > toMin('19:30')))) {
        place(mealItem('晚餐'), toMin('17:30')); dinnerDone = true;
      }
      const e = place(it, it.hint ? toMin(it.hint) : 0);
      if (e > d.end + 30) it.__late = true;
    }
    if (!lunchDone && d.start <= toMin('13:00') && d.end >= toMin('13:30')) place(mealItem('午餐'), toMin('12:00'));
    if (!dinnerDone && d.end >= toMin('19:00') && d.start <= toMin('19:30')) place(mealItem('晚餐'), toMin('18:00'));

    const items = occupied.map(({ it, s, e, auto }) => {
      const out = {
        time: auto ? fromMin(s) : it.time,
        end: auto ? fromMin(e) : (it.end || ''),
        title: it.title, place: it.place || '', note: it.note || '', category: it.category,
      };
      if (it.must) out.must = true;
      if (it.locked) out.locked = true;
      if (it.hours) out.hours = hoursLabel(it.hours);
      if (it.closed) out.closed = closedLabel(it.closed);
      if (it.mapUrl) out.mapUrl = it.mapUrl;
      if (it.ll) out.ll = it.ll;
      if (it.by) out.by = it.by;
      if (it.src) out.src = it.src;
      return out;
    });

    // 跨區移動：標在項目上，並提醒
    const crossings = [];
    let here = '';
    occupied.forEach((o, k) => {
      if (!o.area || o.it.category === '交通') return;
      if (here && o.area !== here) {
        if (known(here, o.area)) items[k].move = `${here}→${o.area} 約 ${travel(here, o.area)} 分鐘`;
        crossings.push([here, o.area]);
      }
      here = o.area;
    });

    // 當天提醒規則
    for (const [x, y] of timeClashes(d.items)) tips.push(`「${x.title}」（${clockLabel(x)}）和「${y.title}」（${clockLabel(y)}）時間重疊，請確認。`);
    const late = flexAll.filter((it) => it.__late);
    const lateMust = late.filter((it) => it.must);
    if (lateMust.length) tips.push(`⭐ 必去的「${lateMust.map((x) => x.title).join('、')}」這天可能來不及，建議把同一天其他行程移到別天。`);
    if (late.length > lateMust.length) tips.push(`這天行程偏滿，「${late.filter((x) => !x.must).map((x) => x.title).join('、')}」可能來不及，可以移到別天。`);
    for (const o of occupied) {
      const it = o.it;
      if (it.__closedLate) tips.push(`「${it.title}」營業到 ${hhmm(it.hours.c)}，這天排不進營業時間，建議移到別天或早點出門。`);
      else if (!o.auto && it.hours && (o.s < it.hours.o || o.s >= it.hours.c)) tips.push(`「${it.title}」營業時間 ${hoursLabel(it.hours).replace('-', '–')}，排在 ${fromMin(o.s)} 可能沒開。`);
      if (it.closed && d.date && isClosedOn(it.closed, d.date)) tips.push(`「${it.title}」${closedLabel(it.closed)}公休，這天（${fmtMD(d.date)}）可能沒開，建議換一天。`);
    }
    if (crossings.length) {
      const route = [crossings[0][0], ...crossings.map((c) => c[1])];
      const unknownPair = crossings.find(([a, b]) => !known(a, b));
      tips.push(`這天會跨區移動：${route.join(' → ')}${route.length > 3 ? '，移動時間較長，可以考慮拆到不同天' : ''}。${unknownPair ? `「${unknownPair[0]}－${unknownPair[1]}」先抓 60 分鐘，可以加一行「移動：${unknownPair[0]}-${unknownPair[1]} 40」寫實際時間。` : ''}`);
    }
    if (d.arrival) tips.push('抵達日預留通關、領行李與交通時間，行程別排太滿。');
    if (d.departure) tips.push('國際線建議起飛前 3 小時出發往機場；記得退房、整理行李、辦退稅。');
    if (occupied.some((o) => THEME_PARK_RE.test(o.it.title + o.it.place))) tips.push('主題樂園建議開園前 30 分鐘到，熱門設施可考慮快速通關。');
    const lateTemple = occupied.find((o) => o.auto && !o.it.hours && /寺|神社/.test(o.it.title + o.it.place) && o.s >= toMin('15:30'));
    if (lateTemple) tips.push(`「${lateTemple.it.title}」排得比較晚，寺社多在 16:30–17:00 關門，建議往前排。`);
    if (d.date && weekday(d.date) === 1 && occupied.some((o) => !o.it.closed && /博物館|美術館/.test(o.it.title + o.it.place))) {
      tips.push('這天是週一，不少博物館、美術館週一公休，請先確認（可以在項目後面寫「公休 週一」讓程式自動避開）。');
    }
    if (occupied.some((o) => /夜市/.test(o.it.title + o.it.place) && o.s < toMin('17:00'))) tips.push('夜市傍晚後才熱鬧，建議排在晚上。');
    if (occupied.some((o) => /溫泉|泡湯/.test(o.it.title + o.it.place))) tips.push('泡湯前後記得補充水分，剛吃飽不建議馬上泡。');
    if (seniors && occupied.filter((o) => isSight(o.it)).length >= 4) tips.push('同行有長輩，中間安排休息，長距離改搭計程車。');
    if (!occupied.some((o) => o.it.category !== '交通')) tips.push('這天還沒有安排，可以排自由活動，或在「想去」清單多寫幾個地方。');
    return { items, tips, late: d.assigned.filter((w) => w.__late || w.__closedLate) };
  };

  let results = days.map(scheduleDay);
  for (let round = 0; round < 3; round++) {
    let changed = false;
    days.forEach((d, i) => {
      for (const w of results[i].late) {
        const c = candidates(w, d).filter((o) => !results[o.index].late.length);
        if (!c.length) continue;
        d.assigned.splice(d.assigned.indexOf(w), 1);
        d.free += dur(w) + MOVE_MIN;
        assign(w, c[0]);
        changed = true;
      }
    });
    if (!changed) break;
    results = days.map(scheduleDay);
  }
  const dayTips = results.map((r) => r.tips);
  days.forEach((d, i) => { d.items = results[i].items; });

  // 8. 住宿（第 5 步已決定）：檢查有沒有哪一晚還沒訂
  const missingStay = [];
  days.forEach((d, i) => {
    if (i === dayCount - 1 && dayCount > 1) return;
    if (!d.stay && dayCount > 1) missingStay.push(`Day ${i + 1}`);
  });

  // 9. 每天的主題
  days.forEach((d, i) => {
    if (d.title) return;
    const names = d.items.filter(isSight).map((it) => it.place || it.title).filter((v, k, a) => a.indexOf(v) === k);
    const parts = [];
    if (d.arrival) parts.push('抵達');
    parts.push(...names.slice(0, 2));
    if (d.departure) parts.push('返程');
    d.title = parts.join('・') || (i === dayCount - 1 && dayCount > 1 ? '返程' : `第 ${i + 1} 天`);
  });

  // 10. 整體建議與行李清單
  const found = detectDestination(meta, allText);
  const dest = found ? found.dest : null;
  const destination = meta.destination || (found ? found.word : '');
  const suggestions = [];
  const packing = [dest && !dest.intl ? '身分證／健保卡' : '護照（效期 6 個月以上）', '手機與充電線', '行動電源', '換洗衣物', '個人常備藥', '好走的鞋子', '雨具'];

  if (!startDate) suggestions.push('還沒有出發日期：在資料最上面加一行「出發：2026/12/20」，就會自動排上日期與星期。');
  for (const s of stayOver) {
    suggestions.push(`住宿「${s.name}」寫到 ${fmtMD(s.to)}退房，超過這趟的 ${dayCount} 天（最後一天 ${fmtMD(addDays(startDate, dayCount - 1))}），已經照「天數：${dayCount}」排；請確認退房日或天數哪個寫錯。`);
  }
  if (unplacedMust.length) {
    suggestions.push(`⭐ 必去的「${unplacedMust.map((w) => w.title).join('、')}」排不進去：可以增加天數、把節奏改成「緊湊」，或刪掉一些非必去的地方。`);
  }
  if (unplaced.length) {
    suggestions.push(`有 ${unplaced.length} 個想去的地方排不下：${unplaced.map((w) => w.title).join('、')}。可以增加天數、把節奏改成「緊湊」，或刪掉一些。`);
  }
  for (const w of closedOut) suggestions.push(`「${w.title}」${closedLabel(w.closed)}公休，旅行的日子剛好都沒開，沒有排進去。`);
  const undatedClosed = wishes.filter((w) => w.closed);
  if (!startDate && undatedClosed.length) suggestions.push(`有寫公休日的地方（${undatedClosed.map((w) => w.title).join('、')}），加上出發日期後程式才能自動避開。`);
  if (unplacedEats.length) suggestions.push(`還沒排進去的美食：${unplacedEats.map((w) => w.title).join('、')}，可以當備案。`);
  for (const k of keep.days.filter((x) => x.index >= dayCount)) {
    if (k.items.length) suggestions.push(`📌 原本在 Day ${k.index + 1} 的「${k.items.map((x) => x.title).join('、')}」：新的行程只有 ${dayCount} 天，已經拿掉了。`);
  }
  if (missingStay.length) suggestions.push(`${missingStay.join('、')} 還沒有住宿資訊，可以加一行「住宿：飯店名稱 12/20-12/22」。`);
  const toBook = [...new Set(days.flatMap((d) => d.items)
    .filter((it) => BOOKING_RE.test(`${it.title} ${it.note}`) && !/已預約|已訂|已購|已買|已付/.test(it.note)).map((it) => it.title))];
  if (toBook.length) suggestions.push(`「${toBook.join('、')}」建議提前預約或購票。`);
  if (dest) { suggestions.push(...dest.tips); packing.push(...dest.packing); }
  if (dest && dest.intl) {
    suggestions.push('出國記得確認護照效期、網卡／eSIM 與信用卡海外刷卡；可投保旅平險。');
    packing.push('網卡／eSIM', '信用卡與少量外幣');
  }
  const month = startDate ? +startDate.slice(5, 7) : 0;
  if (month) { const s = seasonRules(month, dest && dest.name); suggestions.push(...s.tips); packing.push(...s.packing); }
  if (seniors) { suggestions.push('同行有長輩：每天景點不宜多，安排午休、多搭計程車，避免連續爬坡與長距離步行。'); packing.push('長輩慣用藥品'); }
  if (kids) { suggestions.push('帶小孩：預留午睡與休息時間，嬰幼兒可帶推車（先確認景點是否推車友善）。'); packing.push('兒童用品（零食、玩具、備用衣物）'); }
  suggestions.push('機票、住宿、門票的確認信截圖存在手機，也分享一份給同行者。');

  const sightCount = days.reduce((n, d) => n + d.items.filter(isSight).length, 0);
  const mustCount = days.reduce((n, d) => n + d.items.filter((it) => it.must).length, 0);
  const range = startDate ? `${startDate.replace(/-/g, '/')} 出發，` : '';
  const summary = `${range}${destination ? destination + ' ' : ''}${dayCount} 天行程，共安排 ${sightCount} 個景點／活動${mustCount ? `（⭐ 必去 ${mustCount} 個）` : ''}，節奏「${paceLabel}」。`
    + '沒寫時間的項目已依規則估算停留與移動時間，點項目可以修改。';
  const budgetParsed = meta.budget ? parseBudget(meta.budget) : null;

  const plan = {
    title: input.title || meta.title || (destination ? `${destination} ${dayCount} 日遊` : ''),
    destination,
    summary,
    days: days.map((d, i) => ({
      day: i + 1, date: d.date, title: d.title, titleLocked: d.titleLocked, items: d.items, stay: d.stay, tips: dayTips[i],
    })),
    suggestions,
    packing: [...new Set(packing)],
    budget: meta.budget ? `${meta.budget}（建議另外預留約 10% 預備金）` : '',
    budgetInfo: meta.budget ? { text: meta.budget, ...(budgetParsed || {}) } : null,
    people: meta.people || parsePeople(meta.companions) || 0,
    currency: found ? found.currency : 'TWD',
    hidden: keep.hidden,
  };
  return { plan: normalizePlan(plan, { startDate }), engine: 'rules', notice: null };
}

// ---------- 整理與驗證（手動修改存檔時也會經過這裡）----------

const str = (v, max) => [...String(v == null ? '' : v).trim()].slice(0, max).join('');
const strList = (v, maxItems, maxLen) =>
  (Array.isArray(v) ? v : []).map((s) => str(s, maxLen)).filter(Boolean).slice(0, maxItems);

export function normalizePlan(raw, input = {}) {
  const p = raw && typeof raw === 'object' ? raw : {};
  const days = (Array.isArray(p.days) ? p.days : []).slice(0, MAX_DAYS).map((d, i) => {
    d = d && typeof d === 'object' ? d : {};
    let date = /^\d{4}-\d{2}-\d{2}$/.test(String(d.date || '')) ? String(d.date) : '';
    if (input.startDate) date = addDays(input.startDate, i);
    const items = (Array.isArray(d.items) ? d.items : []).slice(0, 40).map((it) => {
      it = it && typeof it === 'object' ? it : { title: String(it || '') };
      const tm = String(it.time || '').match(/(\d{1,2})[:：](\d{2})/);
      const time = tm && +tm[1] < 24 && +tm[2] < 60 ? `${pad2(tm[1])}:${tm[2]}` : '';
      const out = {
        time,
        end: time && isTime(it.end) && toMin(it.end) > toMin(time) ? it.end : '',
        title: str(it.title, 120),
        place: str(it.place, 120),
        note: str(it.note, 400),
        category: CATEGORIES.includes(it.category) ? it.category : guessCategory(String(it.title || '')),
      };
      if (it.must) out.must = true;
      if (it.locked) out.locked = true;
      const h = parseHoursLabel(it.hours);
      if (h) out.hours = hoursLabel(h);
      const c = it.closed ? parseClosedValue(String(it.closed).slice(0, 80)) : null;
      if (c) out.closed = closedLabel(c);
      if (it.move) out.move = str(it.move, 80);
      const mapUrl = cleanMapsUrl(it.mapUrl);
      if (mapUrl) out.mapUrl = mapUrl;
      const ll = cleanLL(it.ll);
      if (ll) out.ll = ll;
      if (Number.isInteger(it.by) && it.by > 0) out.by = it.by; // 聊天室旅程：誰加的
      if (it.src) out.src = str(it.src, 120);
      return out;
    }).filter((it) => it.title);
    const day = {
      day: i + 1, date,
      title: str(d.title, 80) || `第 ${i + 1} 天`,
      items, stay: str(d.stay, 120), tips: strList(d.tips, 12, 300),
    };
    if (d.titleLocked) day.titleLocked = true;
    return day;
  });
  if (!days.length) days.push({ day: 1, date: input.startDate || '', title: '第 1 天', items: [], stay: '', tips: [] });
  const b = p.budgetInfo && typeof p.budgetInfo === 'object' ? p.budgetInfo : null;
  const people = Number.isInteger(p.people) && p.people > 0 && p.people < 100 ? p.people : 0;
  return {
    title: str(input.title || p.title, 60) || '我的旅程',
    destination: str(p.destination, 60),
    summary: str(p.summary, 600),
    days,
    suggestions: strList(p.suggestions, 24, 300),
    packing: strList(p.packing, 40, 60),
    budget: str(p.budget, 400),
    budgetInfo: b ? {
      text: str(b.text, 200),
      amount: Number.isFinite(b.amount) && b.amount > 0 ? Math.min(Math.round(b.amount), 1e12) : 0,
      currency: CURRENCIES[b.currency] ? b.currency : 'TWD',
      perPerson: !!b.perPerson,
    } : null,
    people,
    currency: CURRENCIES[p.currency] ? p.currency : 'TWD',
    hidden: strList(p.hidden, 300, 120),
  };
}

// ---------- 匯出：規則文字（可以再匯入，排出一樣的行程）----------

const escRule = (s) => oneLine(s).replace(/[@＠]/g, '﹫').replace(/[#＃]/g, '♯').replace(/\/\//g, '／／');

function itemToRuleLine(it) {
  const parts = [];
  if (isTime(it.time)) parts.push(isTime(it.end) ? `${it.time}-${it.end}` : it.time);
  parts.push(escRule(it.title) + (it.must ? '（必去）' : ''));
  if (it.place) parts.push(`@${escRule(it.place)}`);
  parts.push(`#${CATEGORIES.includes(it.category) ? it.category : '其他'}`);
  if (it.hours) parts.push(`營業 ${it.hours}`);
  if (it.closed) parts.push(`公休 ${it.closed}`);
  const mapUrl = cleanMapsUrl(it.mapUrl);
  if (mapUrl) parts.push(mapUrl);
  let line = parts.join(' ');
  if (!isTime(it.time)) line = `- ${line}`;
  if (it.note) line += ` // ${oneLine(it.note)}`;
  return line;
}

export function planToRuleText(plan, opts = {}) {
  const out = [`旅程：${oneLine(plan.title)}`];
  if (plan.days[0] && plan.days[0].date) out.push(`出發：${plan.days[0].date.replace(/-/g, '/')}`);
  out.push(`天數：${plan.days.length}`);
  if (plan.destination) out.push(`目的地：${oneLine(plan.destination)}`);
  if (plan.people) out.push(`人數：${plan.people}`);
  if (plan.budgetInfo && plan.budgetInfo.text) out.push(`預算：${oneLine(plan.budgetInfo.text)}`);
  if (opts.prefs) out.push(`// 偏好：${oneLine(opts.prefs)}`);
  for (const d of plan.days) {
    const title = d.title && d.title !== `第 ${d.day} 天` ? ` ${oneLine(d.title)}` : '';
    out.push('', `Day ${d.day}${d.date ? ' ' + d.date.replace(/-/g, '/') : ''}${title}`);
    for (const it of d.items) out.push(itemToRuleLine(it));
    if (d.stay) out.push(`住宿：${oneLine(d.stay)}`);
  }
  return out.join('\n') + '\n';
}

// ---------- 匯出：行事曆檔（.ics，Google 日曆、iPhone 行事曆都能匯入）----------

const icsEsc = (s) => String(s == null ? '' : s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
const utf8Len = (ch) => { const c = ch.codePointAt(0); return c < 0x80 ? 1 : c < 0x800 ? 2 : c < 0x10000 ? 3 : 4; };
function foldLine(line) {
  // 每行最多 75 bytes；接下來的行以一個空白開頭
  const parts = [];
  let cur = '';
  let bytes = 0;
  for (const ch of line) {
    const b = utf8Len(ch);
    if (bytes + b > (parts.length ? 74 : 75)) { parts.push(cur); cur = ''; bytes = 0; }
    cur += ch;
    bytes += b;
  }
  parts.push(cur);
  return parts.join('\r\n ');
}

export function planToIcs(plan, opts = {}) {
  const now = opts.now ? new Date(opts.now) : new Date();
  const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  const uid = String(opts.uid || 'trip').replace(/[^\w-]/g, '');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//CHAT//Trip Planner//ZH-TW', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    `X-WR-CALNAME:${icsEsc(plan.title)}`];
  for (const d of plan.days) {
    if (!d.date) continue;
    const ymd = d.date.replace(/-/g, '');
    const desc = d.items.map((it) => `${it.time ? it.time + ' ' : '・'}${it.title}${it.place ? `（${it.place}）` : ''}`)
      .concat(d.stay ? [`住宿：${d.stay}`] : []).join('\n');
    lines.push('BEGIN:VEVENT', `UID:${uid}-d${d.day}@chat`, `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${ymd}`, `DTEND;VALUE=DATE:${addDays(d.date, 1).replace(/-/g, '')}`,
      `SUMMARY:${icsEsc(`✈️ ${plan.title} Day ${d.day}｜${d.title}`)}`);
    if (desc) lines.push(`DESCRIPTION:${icsEsc(desc)}`);
    lines.push('TRANSP:TRANSPARENT', 'END:VEVENT');
    d.items.forEach((it, k) => {
      if (!isTime(it.time)) return;
      const s = toMin(it.time);
      let e = isTime(it.end) && toMin(it.end) > s ? toMin(it.end) : 0;
      if (!e) {
        const nx = d.items.slice(k + 1).find((x) => isTime(x.time) && toMin(x.time) > s);
        e = nx ? Math.min(toMin(nx.time), s + 180) : s + 60;
      }
      e = Math.min(e, 23 * 60 + 59);
      const t = (m) => `${ymd}T${pad2(Math.floor(m / 60))}${pad2(m % 60)}00`;
      lines.push('BEGIN:VEVENT', `UID:${uid}-d${d.day}-${k}@chat`, `DTSTAMP:${stamp}`, `DTSTART:${t(s)}`, `DTEND:${t(e)}`,
        `SUMMARY:${icsEsc(it.title)}`);
      if (it.place) lines.push(`LOCATION:${icsEsc(it.place)}`);
      const note = [it.note, it.hours ? `營業 ${it.hours}` : '', it.move ? `移動：${it.move}` : ''].filter(Boolean).join('\n');
      if (note) lines.push(`DESCRIPTION:${icsEsc(note)}`);
      lines.push('END:VEVENT');
    });
  }
  lines.push('END:VCALENDAR');
  return lines.map(foldLine).join('\r\n') + '\r\n';
}

// ---------- 地圖連結（直接開 Google 地圖搜尋，不需要任何 API 金鑰）----------

const MAP_GENERIC_RE = /^(早餐|午餐|中餐|晚餐|宵夜|下午茶|自由活動|休息|午休|回飯店|回旅館|回民宿|整理行李|退房|check.?out|check.?in)$/i;

export function itemMapQuery(it) {
  let t = String(it.title || '').trim().replace(/^(早餐|午餐|中餐|晚餐|宵夜|下午茶)\s*[:：]\s*/, '');
  const place = String(it.place || '').trim();
  if (MAP_GENERIC_RE.test(t)) t = '';
  if (it.category === '交通' && !/機場|車站|站|港|碼頭|空港/.test(t)) t = '';
  t = t.replace(/^(抵達|到達|前往|去|逛逛|逛|參觀|參拜|入住|搭乘|搭|走訪|遊覽)\s*/, '')
    .replace(/\s*(起飛|降落|參拜|散步|巡禮|一日遊|半日遊)$/, '').trim();
  if (!t) return place;
  return place && !t.includes(place) ? `${t} ${place}` : t;
}

export function mapsSearchUrl(query) {
  return query ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}` : '';
}

// 項目的 📍 連結：有貼 Google 地圖連結就直接用（開到那個地點），沒有就用名稱搜尋
export function itemMapUrl(it) {
  return cleanMapsUrl(it && it.mapUrl) || mapsSearchUrl(itemMapQuery(it || {}));
}

// 路線上的一站：有座標用座標（最準），沒有就用名稱
export function routePoint(it) {
  return (it && cleanLL(it.ll)) || itemMapQuery(it || {});
}

// 一天的路線（依時間順序，最多 10 站）
export function dayRouteUrl(day) {
  const stops = [];
  for (const it of day.items || []) {
    const q = routePoint(it);
    if (q && stops[stops.length - 1] !== q) stops.push(q);
  }
  if (stops.length < 2) return '';
  return `https://www.google.com/maps/dir/${stops.slice(0, 10).map(encodeURIComponent).join('/')}`;
}

// 兩站之間的導航（Google 地圖的「路線」：從 from 到 to；mode = transit／walking／driving／bicycling）
export function legRouteUrl(from, to, mode) {
  const a = routePoint(from);
  const b = routePoint(to);
  if (!a || !b || a === b) return '';
  const m = ['driving', 'walking', 'bicycling', 'transit'].includes(mode) ? `&travelmode=${mode}` : '';
  return `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(a)}&destination=${encodeURIComponent(b)}${m}`;
}

// 依旅程文字猜交通方式：有寫自駕、租車就用開車，否則用大眾運輸
export function travelModeOf(text) {
  return /自駕|租車|開車|自己開|包車|road\s*trip/i.test(String(text || '')) ? 'driving' : 'transit';
}

// ---------- 多人一起編輯：三方合併 ----------
// base＝改之前看到的版本、mine＝我改完的版本、cur＝伺服器上現在的版本（可能已被別人改過）。
// 只把「我這次真的改了的地方」套到 cur 上，別人同時做的修改不會被蓋掉。

// 行李清單：{ checked: { 物品: true }, extra: [自己加的物品] }
export function mergePacking(base, mine, cur) {
  const n = (v) => ({
    checked: v && v.checked && typeof v.checked === 'object' ? v.checked : {},
    extra: Array.isArray(v && v.extra) ? v.extra : [],
  });
  const B = n(base);
  const M = n(mine);
  const C = n(cur);
  const checked = { ...C.checked };
  for (const k of new Set([...Object.keys(B.checked), ...Object.keys(M.checked)])) {
    const b = !!B.checked[k];
    const m = !!M.checked[k];
    if (b === m) continue;
    if (m) checked[k] = true; else delete checked[k];
  }
  const extra = C.extra.filter((x) => !(B.extra.includes(x) && !M.extra.includes(x)));
  for (const x of M.extra) if (!B.extra.includes(x) && !extra.includes(x)) extra.push(x);
  return { checked, extra };
}

// 記帳：{ items: [{ id, … }], rates: { 幣別: 匯率 }, people }，項目依 id 合併。
// 我刪掉的拿掉、我改過的用我的版本、我新增的加在後面；別人已經刪掉的項目，我只是改過也不會加回來。
export function mergeExpenses(base, mine, cur) {
  const n = (v) => ({
    items: Array.isArray(v && v.items) ? v.items.filter((x) => x && typeof x === 'object' && x.id) : [],
    rates: v && v.rates && typeof v.rates === 'object' ? v.rates : {},
    people: v && Number.isInteger(v.people) ? v.people : 0,
  });
  const B = n(base);
  const M = n(mine);
  const C = n(cur);
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const bMap = new Map(B.items.map((x) => [x.id, x]));
  const mMap = new Map(M.items.map((x) => [x.id, x]));
  const items = [];
  const seen = new Set();
  for (const x of C.items) {
    if (seen.has(x.id)) continue;
    const b = bMap.get(x.id);
    const m = mMap.get(x.id);
    if (b && !m) continue;
    items.push(b && m && !same(b, m) ? m : x);
    seen.add(x.id);
  }
  for (const x of M.items) {
    if (!seen.has(x.id) && !bMap.has(x.id)) { items.push(x); seen.add(x.id); }
  }
  const rates = { ...C.rates };
  for (const k of new Set([...Object.keys(B.rates), ...Object.keys(M.rates)])) {
    if (B.rates[k] === M.rates[k]) continue;
    if (M.rates[k] === undefined) delete rates[k]; else rates[k] = M.rates[k];
  }
  return { items, rates, people: M.people !== B.people ? M.people : C.people };
}

// ---------- 輸入範本、規則說明、給其他 AI 用的整理 prompt ----------
// 放在這裡（而不是 app.js），測試才能確認範本與 prompt 裡的範例照樣匯入不會出錯。

// 給其他 AI 的 prompt 用的範例：已經討論好的完整行程，每一行都寫明確的時間（開始-結束），程式照時間排、不用猜。
// （「插入範本」的 TRIP_TEMPLATE 是給自己手打、讓程式自動排的，兩份用途不同）
export const AI_PROMPT_EXAMPLE = `旅程：京阪 4 日親子遊
出發：2026/12/20
天數：4
旅伴：爸媽、小孩
人數：4
節奏：輕鬆
住宿：難波○○飯店 12/20-12/22
住宿：京都四條△△旅館 12/22-12/23

Day 1 大阪
07:30 桃園機場起飛 #交通 // 長榮 BR178
11:00 抵達關西機場 #交通
12:30-13:30 搭南海電鐵前往難波 #交通
13:30-14:00 難波○○飯店寄放行李 @難波 #住宿
14:00-15:00 午餐：大阪燒 @難波 #餐食 // 店家待確認
15:30-17:30 黑門市場 @難波 #購物 // 時間為估計
18:00-19:30 晚餐：燒肉 @難波 #餐食
19:30-21:00 道頓堀散步 @難波 #景點

Day 2 大阪
08:00-18:00 環球影城 @大阪 #活動 // 已買快速通關
18:30-19:30 晚餐：拉麵 @大阪 #餐食 // 時間為估計

Day 3 京都
09:00-10:00 搭 JR 前往京都 #交通
10:00-10:30 京都四條△△旅館寄放行李 @京都 #住宿
11:00-13:00 !清水寺 @京都 #景點 營業 06:00-18:00
13:00-14:00 午餐：湯豆腐 @京都 #餐食
14:30-16:00 二年坂、三年坂散步 @京都 #景點
18:00-19:30 晚餐：京都料理 @京都 #餐食 // 店家待確認；時間為估計

Day 4 京都
08:00-09:00 飯店早餐、退房 @京都 #餐食
09:30-11:00 伏見稻荷 @京都 #景點
12:00-13:30 搭 HARUKA 前往關西機場 #交通
15:20 關西機場起飛 #交通 // 長榮 BR177

想去：
- 錦市場 @京都

想吃：
- 章魚燒 @大阪`;

// 「插入範本」按鈕會貼進輸入框
export const TRIP_TEMPLATE = `旅程：京阪 5 日親子遊
出發：2026/12/20
天數：5
旅伴：爸媽、小孩
人數：4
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

必去：
- 環球影城
- !清水寺 @京都 營業 06:00-18:00

想去：
- 伏見稻荷 @京都
- 嵐山 @京都
- 奈良公園 @奈良
- 大阪城 @大阪
- 京都國立博物館 @京都 公休 週一

想吃：燒肉、一蘭拉麵 @大阪、湯豆腐 @京都`;

// 輸入規則說明（和 README「旅遊行程輸入規則」一致）
export const TRIP_RULE_LINES = [
  ['基本資料', '「欄位：內容」一行一個：旅程、出發、天數、目的地、旅伴、人數、節奏（輕鬆／一般／緊湊）、預算、住宿。'],
  ['住宿', '「住宿：飯店 12/20-12/22」表示 12/20、12/21 兩晚（後面的日期是退房日）；寫在某一天底下就是那天晚上住哪。有寫「天數：」時以天數為準，退房日超過會提醒。'],
  ['每一天', '單獨一行寫 Day 1、D1、第一天、12/20 或 2026-12-20，後面的字會變成當天主題（例：Day 3 京都）。'],
  ['行程項目', '一行一件事：[時間] 要做的事 [@地點] [#分類] [// 備註]。時間可寫 09:00、9:00-11:30，或早上／中午／下午／傍晚／晚上。'],
  ['時段', '寫了早上／中午／下午／傍晚／晚上的項目，照寫的順序排在那個時段裡（不受節奏的出門時間影響）；同一個時段寫太多件，會自動縮短每件的時間，不會擠到下一個時段。'],
  ['分類', '#景點 #餐食 #交通 #住宿 #購物 #活動 #休息；沒寫會依關鍵字自動判斷（機場→交通、拉麵→餐食…）。'],
  ['地圖連結', '在項目後面貼上 Google 地圖的分享連結，📍 會直接開到那個地點；完整網址還能讀出地名與座標，導航更準。'],
  ['想去清單', '「想去：」底下一行一個（或用、隔開），遇到空行就結束；程式會自動分配到有空的日子，同一區的排在同一天。已經寫在某一天的地方（名稱寫法不同也算，例：「秀林寺」和「秀林寺參拜」）不會再排一次。'],
  ['必去', '前面加 ! 或 ★、後面加（必去），或列在「必去：」清單 → 最優先排入，天數不夠時最後才被捨棄。'],
  ['營業時間', '項目後面寫「營業 09:00-17:00」「公休 週一」，排程會避開還沒開門、已經關門的時段和公休日。'],
  ['想吃清單', '「想吃：燒肉、拉麵」會排進各天的午餐、晚餐（「必吃：」優先）；沒指定的餐會補上「午餐／晚餐」。'],
  ['區域與移動', '「區域：嵐山＝竹林、渡月橋」把地名歸成同一區；「移動：大阪-京都 50」設定兩區之間要幾分鐘。'],
  ['全天行程', '寫「全天」或主題樂園（環球影城、迪士尼…）會占掉一整天。'],
  ['多趟旅程', '單獨一行寫「==== 下一趟 ====」把旅程隔開，一次匯入就會建立好幾趟。'],
  ['其他', '空行、----、// 開頭的行會被忽略；從 AI 複製來的 ``` 程式碼框和 **粗體** 符號也會自動略過。'],
];

// 給其他 AI（ChatGPT、Gemini、Claude…）用的整理 prompt：
// 貼進已經討論好行程的對話，AI 會把行程整理成上面的規則格式，複製回來貼上就能自動排程。
// 規則要和 parseTripText 的實際行為一致（測試會檢查 prompt 裡的範例匯入後沒有 ⚠️）。
export function aiPrompt() {
  return `請幫我把「這段對話裡討論好的旅遊行程」整理成下面規定的純文字格式。我要把結果貼到一個行程規劃 App，由程式自動排出每日時間表，所以格式一定要照規定寫。

【輸出方式】
1. 只輸出一個 \`\`\`text 程式碼區塊，區塊裡就是可以直接貼上的內容；區塊外面不要寫任何說明。
2. 只能用這段對話裡出現過的資訊，不要自己編造航班、時間、店名、地址或網址。
   還沒決定哪天去的地方，放進最後的「想去：」清單（程式會自動安排）；其他不確定的，在那一行最後寫「// 待確認」。
3. 一行只寫一件事。不要用 Markdown 的粗體、表格、標題，也不要加表情符號。
4. 用繁體中文；時間一律寫 24 小時制的「時:分」（例：07:30、14:00）。
5. 每一天底下的每一行都要有明確的時間，寫成「開始-結束」（例：09:00-11:00）；搭飛機這種只有一個時間點的，寫開始時間就好（例：07:30 桃園機場起飛）。
   不要寫「早上、中午、下午、傍晚、晚上」這種時段字，也不要留空。對話裡沒講到確切時間的，依前後行程、交通時間和營業時間估一個合理的時間，並在那行的備註寫「時間為估計」。

【格式】
一、基本資料：放在最前面，一行一個「欄位：內容」，不知道的欄位整行省略
旅程：這趟旅程的名稱
出發：出發日期，寫成 2026/12/20 這種格式
天數：數字
目的地：國家或城市
旅伴：例如 爸媽、小孩、朋友（有長輩或小孩，程式會排鬆一點）
人數：數字
節奏：輕鬆、一般、緊湊 三選一
預算：例如「每人 4 萬」或「總共 10 萬日圓」
住宿：飯店名稱 入住日-退房日（例：「住宿：難波○○飯店 12/20-12/22」＝住 12/20、12/21 兩晚；換飯店就再寫一行）
  退房日是最後一晚的隔天；最後一間的退房日就是回程那天，不能超過「出發日＋天數－1」

二、每一天：用單獨一行「Day 1」「Day 2」……開頭，後面可以接當天主題（例：Day 3 京都）；日期不用寫在這一行。

三、行程項目：寫在某一天底下，一行一件事，依序是
時間 要做的事 @地區 #分類 營業時間 公休 地圖連結 // 備註
- 時間：一定要寫，寫成 09:00-11:30（開始-結束）；只有一個時間點的寫 07:30。不要用時段字，不要留空
- 同一天的項目照實際發生的先後順序寫，時間不要重疊；移動、搭車也要算進時間裡（寫成一行 #交通）
- @地區：所在的城市或區域（例：@京都、@難波），程式用它判斷順路和移動時間
- #分類 只能用這幾個：#景點 #餐食 #交通 #住宿 #購物 #活動 #休息
- 營業時間寫成「營業 09:00-17:00」；公休寫成「公休 週一」
- 一定要去的地方，在名稱前面加「!」（例：!清水寺）
- 對話裡有 Google 地圖連結的話，原樣放在那一行（「//」的前面）
- 「//」後面是備註（交通方式、訂位代號、注意事項、時間為估計）；一行只能出現一次「//」，好幾個備註用「；」接起來
- 搭飛機、搭車也寫成一行，分類用 #交通（例：07:30 桃園機場起飛 #交通 // 長榮 BR178）
- 某天換飯店，可以在那天底下寫一行「住宿：飯店名稱」

四、還沒決定哪一天去的地方：放在最後，分成下面三種清單（沒有就省略）
清單名稱自己一行，底下一行一個、用「- 」開頭；清單中間不要空行，清單結束要空一行
只放「還沒排進任何一天」的地方：已經寫在某一天的景點、餐廳，不要再列進清單；
要標示一定要去，直接在那一天的項目前面加「!」
必去：
- 地點名稱 @地區
想去：
- 地點名稱 @地區
想吃：
- 餐廳或食物 @地區

五、其他
- 不要寫「我們……」「這次……」開頭的敘述句（程式會略過）
- 如果對話裡有好幾趟不同的旅程，每趟之間用單獨一行「==== 下一趟 ====」隔開
- 全部不要超過 30000 字

【範例】（照這個樣子寫，內容換成我們討論好的行程；注意每一行都有時間）
\`\`\`text
${AI_PROMPT_EXAMPLE}
\`\`\``;
}
