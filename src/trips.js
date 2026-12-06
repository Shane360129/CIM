// 旅遊行程規劃 —— 純規則引擎（不呼叫任何 AI／外部 API）。
//
// 流程：文字 →【輸入規則】解析成「基本資料／每天的安排／想去清單／住宿」
//            →【排程規則】把想去的地方分配到各天、估算時間、補上午晚餐
//            →【建議規則】依目的地、季節、旅伴、行程內容產生提醒與行李清單
//
// 完整的輸入格式見 README「旅遊行程輸入規則」，前端「格式說明」也有同樣內容。

export const MAX_TRIP_TEXT = 30000;
const MAX_DAYS = 30;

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

// ---------- 小工具：時間與日期 ----------

const pad2 = (n) => String(n).padStart(2, '0');
const toMin = (hhmm) => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };
const fromMin = (min) => { const m = Math.max(0, Math.min(23 * 60 + 59, Math.round(min / 5) * 5)); return `${pad2(Math.floor(m / 60))}:${pad2(m % 60)}`; };

function addDays(isoDate, n) {
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}
function diffDays(a, b) {
  const t = (iso) => { const [y, m, d] = iso.split('-').map(Number); return Date.UTC(y, m - 1, d); };
  return Math.round((t(b) - t(a)) / 86400000);
}
const weekday = (iso) => { const [y, m, d] = iso.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)).getUTCDay(); };

// 「12/20」沒寫年份：用今年；如果已經過了一個月以上，當成明年
function makeIso(month, day, year) {
  if (month < 1 || month > 12 || day < 1 || day > 31) return '';
  if (!year) {
    const now = new Date();
    year = now.getFullYear();
    const iso = `${year}-${pad2(month)}-${pad2(day)}`;
    if (diffDays(iso, now.toISOString().slice(0, 10)) > 31) year++;
  }
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

// 解析一個日期字串：2026-12-20、2026/12/20、12/20、12月20日
function parseDate(s) {
  const m = String(s).match(/(?:(\d{4})\s*[\/.\-年]\s*)?(\d{1,2})\s*[\/.\-月]\s*(\d{1,2})/);
  return m ? makeIso(+m[2], +m[3], m[1] ? +m[1] : 0) : '';
}

// ---------- 輸入規則 1：每一天的標題 ----------
// 支援：Day 1、D1、第一天、第1天、12/20、2026-12-20、12月20日（六）
// 前後可以加 #、【】、[]、== 裝飾；標題後面的文字會變成當天主題。

const CN_NUM = { 一: 1, 二: 2, 兩: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 };
function cnToInt(s) {
  if (/^\d+$/.test(s)) return +s;
  if (s.length === 1) return CN_NUM[s] || 0;
  if (s.startsWith('十')) return 10 + (CN_NUM[s[1]] || 0);
  if (s.endsWith('十')) return (CN_NUM[s[0]] || 0) * 10;
  if (s.length === 3 && s[1] === '十') return (CN_NUM[s[0]] || 0) * 10 + (CN_NUM[s[2]] || 0);
  return 0;
}

const stripDecor = (line) => line.replace(/^[#\s【\[=＝]+/, '').replace(/[】\]=＝\s]+$/, '').trim();

export function parseDayHeader(raw) {
  const line = stripDecor(raw);
  const withDate = (day, rest) => {
    const inner = parseDayHeader(rest);
    return inner && inner.date ? { ...inner, day } : { day, rest: rest.trim() };
  };
  let m = line.match(/^(?:day|d)\s*0?(\d{1,2})(?![\d:：])[\s:：.、\-–)）]*(.*)$/i);
  if (m) return withDate(+m[1], m[2]);
  m = line.match(/^第\s*([一二兩三四五六七八九十\d]{1,3})\s*[天日][\s:：.、\-–)）]*(.*)$/);
  if (m) return withDate(cnToInt(m[1]), m[2]);
  m = line.match(/^(?:(\d{4})\s*[\/.\-年]\s*)?(\d{1,2})\s*[\/.\-月]\s*(\d{1,2})(?=$|[\s日(（:：、\-–~])日?(?:\s*[(（][^)）]*[)）])?[\s:：.、\-–]*(.*)$/);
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
  ['days', /^(?:天數|共幾天|days)\s*[:：]\s*(\d{1,2})/i],
  ['destination', /^(?:目的地|地區|去哪|destination)\s*[:：]\s*(.+)$/i],
  ['companions', /^(?:旅伴|同行|成員|同行者)\s*[:：]\s*(.+)$/],
  ['pace', /^(?:節奏|步調|偏好|風格|pace)\s*[:：]\s*(.+)$/i],
  ['budget', /^(?:預算|budget)\s*[:：]\s*(.+)$/i],
  ['stay', /^(?:住宿|飯店|酒店|旅館|民宿|入住|住)\s*[:：]\s*(.+)$/],
];
// 「想去」清單（沒排日期的地方）：整行就是標題，或「想去：A、B、C」
const WISH_RE = /^(?:想去|必去|想玩|口袋名單|待排|待排景點|景點清單|候補)\s*(?:[:：]\s*(.*))?$/;
const EAT_RE = /^(?:想吃|必吃|美食清單|美食|餐廳清單)\s*(?:[:：]\s*(.*))?$/;
const STAY_RANGE_RE = /[\s（(]*(\d{1,2}\s*[\/.月]\s*\d{1,2})日?\s*[-~～到至]\s*(\d{1,2}\s*[\/.月]\s*\d{1,2})日?[)）]?\s*$/;

// ---------- 輸入規則 3：每一行行程 ----------
// [時間] 要做的事 [@地點] [#分類] [// 備註]
//   時間：09:00、9:00-11:30、或「早上／中午／下午／傍晚／晚上」
//   全天：寫「全天」或是主題樂園，會占掉一整天

const TIME_WORDS = [
  [/^(清晨|一早)\s*/, '07:00', true],
  [/^早餐/, '08:00', false],
  [/^(早上|上午)\s*/, '09:00', true],
  [/^(中午|午餐|中餐)/, '12:00', false],
  [/^下午\s*/, '14:00', true],
  [/^(傍晚|黃昏)\s*/, '17:00', true],
  [/^晚餐/, '18:00', false],
  [/^(晚上|晚間)\s*/, '19:00', true],
  [/^(深夜|宵夜)/, '21:00', false],
];
const THEME_PARK_RE = /環球影城|迪士尼|disney|universal|usj|樂園|遊樂園|海洋公園|六福村|麗寶|劍湖山|樂天世界|愛寶|樂高樂園|legoland/i;

export function guessCategory(text) {
  if (/(機場|航班|飛機|班機|起飛|抵達|降落|新幹線|高鐵|火車|電車|地鐵|捷運|巴士|客運|公車|租車|取車|還車|計程車|船|渡輪|flight|train|bus)/i.test(text)) return '交通';
  if (/(飯店|酒店|旅館|民宿|入住|check.?in|退房|check.?out|hotel|airbnb)/i.test(text)) return '住宿';
  if (/(早餐|午餐|晚餐|早午餐|宵夜|餐廳|拉麵|燒肉|壽司|咖啡|甜點|小吃|夜市美食|火鍋|烤肉|牛排|居酒屋|lunch|dinner|breakfast|cafe)/i.test(text)) return '餐食';
  if (/(購物|逛街|商場|百貨|outlet|藥妝|伴手禮|市場|mall|商店街)/i.test(text)) return '購物';
  if (/(休息|自由活動|午休|睡|放空)/.test(text)) return '休息';
  if (/(體驗|課程|表演|門票|預約|tour|和服|浴衣|手作|DIY|潛水|浮潛|滑雪|騎)/i.test(text)) return '活動';
  return '景點';
}

function parseItemLine(line, defaultCategory) {
  let s = line.replace(/^[\s\-*•·●○◆▶►>✓✔☐☑]+/, '').replace(/^\d+[.、)）]\s+/, '').trim();
  let note = '';
  const nm = s.match(/\s*(?:\/\/|備註\s*[:：])\s*(.*)$/);
  if (nm) { note = nm[1].trim(); s = s.slice(0, nm.index).trim(); }
  let place = '';
  const pm = s.match(/[@＠]\s*([^#＃@＠]+?)\s*(?=[#＃]|$)/);
  if (pm) { place = pm[1].trim(); s = s.replace(pm[0], ' ').trim(); }
  let category = '';
  const cm = s.match(/[#＃]\s*(\S+)/);
  if (cm) { category = CATEGORY_ALIASES[cm[1]] || ''; s = s.replace(cm[0], ' ').trim(); }

  let time = ''; let end = ''; let hint = '';
  const tm = s.match(/(?:^|\s)(\d{1,2})[:：](\d{2})(?:\s*[-~～到至]\s*(\d{1,2})[:：](\d{2}))?(?=\s|$|[^\d])/);
  if (tm && +tm[1] < 24 && +tm[2] < 60) {
    time = `${pad2(tm[1])}:${tm[2]}`;
    if (tm[3] && +tm[3] < 24) end = `${pad2(tm[3])}:${tm[4]}`;
    s = (s.slice(0, tm.index) + ' ' + s.slice(tm.index + tm[0].length)).replace(/^[\s\-~～至到:：,，]+/, '').trim();
  } else {
    for (const [re, t, strip] of TIME_WORDS) {
      const mm = s.match(re);
      if (mm) { hint = t; if (strip && s.length > mm[0].length) s = s.slice(mm[0].length).trim(); break; }
    }
  }
  const allDay = /全天|一整天|整天/.test(s) || (THEME_PARK_RE.test(s + place) && !end);
  if (!time && !hint && /夜市|夜景|居酒屋|酒吧|燈會|夜遊/.test(s + place)) hint = '19:00'; // 晚上才好玩的地方
  s = s.replace(/\s{2,}/g, ' ').replace(/[，,。；;\s]+$/, '').trim();
  if (!s) s = place;
  if (!category) category = defaultCategory || guessCategory(`${s} ${place}`);
  return { time, end, hint, title: s, place, note, category, allDay };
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

// ---------- 解析整份文字 ----------

export function parseTripText(text) {
  const meta = {};
  const days = []; // { day?, date?, title, items, stay }
  const wishes = [];
  const stays = []; // { name, from, to }
  let current = null;
  let mode = 'day'; // 'day' | 'wish' | 'eat'

  const addWishes = (rest, cat) => {
    for (const part of rest.split(/[、,，;；\/]/).map((x) => x.trim()).filter(Boolean)) {
      wishes.push(parseItemLine(part, cat));
    }
  };

  for (const raw of String(text || '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || /^[=\-_*~]{3,}$/.test(line) || /^\/\//.test(line)) continue; // 空行、分隔線、// 註解
    const plain = stripDecor(line);

    // 想去／想吃 清單
    let m = plain.match(WISH_RE) || plain.match(EAT_RE);
    if (m) {
      const cat = EAT_RE.test(plain) ? '餐食' : '';
      mode = cat ? 'eat' : 'wish';
      if (m[1]) addWishes(m[1], cat);
      continue;
    }

    // 基本資料
    let matched = false;
    for (const [key, re] of META_RULES) {
      const mm = plain.match(re);
      if (!mm) continue;
      matched = true;
      const v = mm[1].trim();
      if (key === 'stay') {
        const r = v.match(STAY_RANGE_RE);
        const name = r ? v.slice(0, r.index).trim() : v;
        if (r) stays.push({ name, from: parseDate(r[1]), to: parseDate(r[2]) });
        else if (current && mode === 'day') current.stay = name;
        else meta.stay = name;
      } else if (key === 'start') meta.start = parseDate(v);
      else if (key === 'days') meta.days = +v;
      else meta[key] = v;
      break;
    }
    if (matched) continue;

    // 某一天的標題
    const h = parseDayHeader(line);
    if (h) {
      current = { day: h.day || 0, date: h.date || '', title: h.rest || '', items: [], stay: '' };
      days.push(current);
      mode = 'day';
      continue;
    }

    // 敘述句（「我們要去台南玩兩天」）：不當成行程項目，只抓天數
    if (/^(我|我們|這次|今年|明年|預計|打算|規劃|計畫|計劃)/.test(plain) && [...plain].length >= 6) {
      const dm = plain.match(/([\d一二兩三四五六七八九十]{1,3})\s*[天日]/);
      if (dm && !meta.days) meta.days = cnToInt(dm[1]);
      continue;
    }

    // Markdown 大標題（# 京阪 5 日遊）當作旅程名稱
    if (/^#\s/.test(line) && !meta.title && !days.length) { meta.title = plain; continue; }

    if (mode === 'wish' || mode === 'eat') {
      if (/[、，,]/.test(line) && !/[@＠#＃]|\/\//.test(line)) addWishes(line, mode === 'eat' ? '餐食' : '');
      else wishes.push(parseItemLine(line, mode === 'eat' ? '餐食' : ''));
    } else if (current) {
      current.items.push(parseItemLine(line, ''));
    } else {
      wishes.push(parseItemLine(line, '')); // 還沒出現任何一天：當成想去清單
    }
  }
  return { meta, days, wishes: wishes.filter((w) => w.title), stays };
}

// ---------- 規則資料：目的地、季節 ----------

const DESTINATIONS = [
  {
    name: '日本', intl: true,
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
    name: '韓國', intl: true,
    re: /韓國|首爾|釜山|濟州|大邱|仁川|慶州|korea|seoul|busan/i,
    tips: [
      '韓國電壓 220V、圓形雙孔插座，記得帶轉接頭。',
      '交通可以用 T-money 卡；地圖建議用 Naver Map 或 KakaoMap（Google 地圖的導航功能較不完整）。',
    ],
    packing: ['萬國轉接頭', 'T-money 交通卡'],
  },
  {
    name: '泰國', intl: true,
    re: /泰國|曼谷|清邁|普吉|芭達雅|華欣|thailand|bangkok/i,
    tips: ['參觀寺廟要穿過膝、遮肩的衣物。', '天氣炎熱，注意補水與防曬；路邊飲料的冰塊視自己腸胃斟酌。'],
    packing: ['防蚊液', '遮肩薄外套／長褲（進寺廟用）', '萬國轉接頭'],
  },
  {
    name: '港澳', intl: true,
    re: /香港|澳門|hong\s?kong|macau/i,
    tips: ['香港插座是英式三孔，記得帶轉接頭；交通可用八達通。'],
    packing: ['萬國轉接頭', '八達通卡'],
  },
  {
    name: '新加坡／東南亞', intl: true,
    re: /新加坡|吉隆坡|馬來西亞|越南|河內|胡志明|峴港|峇里島|印尼|菲律賓|宿霧|長灘島|singapore|bali/i,
    tips: ['東南亞天氣濕熱，室內冷氣很強，帶件薄外套；注意防蚊與飲水衛生。'],
    packing: ['萬國轉接頭', '防蚊液', '薄外套'],
  },
  {
    name: '歐美澳', intl: true,
    re: /歐洲|法國|巴黎|英國|倫敦|德國|義大利|羅馬|瑞士|西班牙|荷蘭|捷克|奧地利|美國|紐約|洛杉磯|舊金山|夏威夷|加拿大|溫哥華|澳洲|雪梨|墨爾本|紐西蘭/,
    tips: ['長途飛行注意時差，抵達第一天行程排輕鬆一點，幫助調整作息。', '熱門景點常有扒手，貴重物品貼身收好。'],
    packing: ['萬國轉接頭', '頸枕（長途飛行）'],
  },
  {
    name: '台灣', intl: false,
    re: /台北|臺北|新北|基隆|九份|淡水|新竹|苗栗|台中|臺中|彰化|南投|日月潭|清境|雲林|嘉義|阿里山|台南|臺南|高雄|屏東|墾丁|宜蘭|礁溪|花蓮|太魯閣|台東|臺東|澎湖|金門|馬祖|綠島|蘭嶼|小琉球/,
    tips: ['熱門景點、民宿在連假容易客滿，盡早預訂。', '大眾運輸可以用悠遊卡／一卡通。'],
    packing: ['悠遊卡／一卡通'],
  },
];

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
  return { dest: best, word: words.join('・') };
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

// ---------- 排程規則 ----------

export function planTrip(input = {}) {
  const parsed = parseTripText(input.text);
  const { meta } = parsed;
  const allText = `${input.text || ''}\n${input.prefs || ''}`;
  const styleText = `${input.prefs || ''} ${meta.pace || ''} ${meta.companions || ''}`;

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
    prev = idx;
    const slot = slots.get(idx) || { title: '', items: [], stay: '' };
    slot.title = slot.title || d.title;
    slot.items.push(...d.items);
    slot.stay = slot.stay || d.stay;
    slots.set(idx, slot);
  }

  // 3. 節奏：每個景點（含移動）平均占多少分鐘
  let slotMin = /緊湊|充實|多跑|特種兵|行程滿/.test(styleText) ? 110 : /輕鬆|悠閒|慢|不趕|休閒|放鬆/.test(styleText) ? 180 : 140;
  const seniors = SENIOR_RE.test(styleText) || SENIOR_RE.test(input.prefs || '');
  const kids = KID_RE.test(styleText);
  if (seniors || kids) slotMin = Math.round(slotMin * 1.2);
  const paceLabel = slotMin <= 132 ? '緊湊' : slotMin >= 180 ? '輕鬆' : '一般';

  // 4. 總天數
  const sightWishes = parsed.wishes.filter((w) => !isMeal(w));
  let dayCount = Math.max(input.days || 0, meta.days || 0, slots.size ? Math.max(...slots.keys()) + 1 : 0);
  if (startDate) for (const s of parsed.stays) if (s.to) dayCount = Math.max(dayCount, diffDays(startDate, s.to) + 1);
  if (!dayCount) {
    const perDay = Math.max(1, Math.floor(690 / slotMin));
    const parkDays = sightWishes.filter((w) => w.allDay).length;
    dayCount = Math.max(1, parkDays + Math.ceil(sightWishes.filter((w) => !w.allDay).length / perDay));
  }
  dayCount = Math.min(MAX_DAYS, dayCount);

  // 5. 建立每天的時間窗（抵達、離開會縮短可用時間）
  const days = Array.from({ length: dayCount }, (_, i) => {
    const slot = slots.get(i) || { title: '', items: [], stay: '' };
    const date = startDate ? addDays(startDate, i) : '';
    let start = toMin(seniors ? '09:30' : '09:00');
    let end = toMin('21:00');
    let arrival = false; let departure = false;
    for (const it of slot.items) {
      if (it.category !== '交通' || !it.time) continue;
      const t = toMin(it.time);
      if (/抵達|到達|降落|入境|arrive/i.test(it.title)) { arrival = true; start = Math.max(start, t + 90); }
      else if (i === dayCount - 1 && dayCount > 1 && /起飛|搭機|返台|回台|回程|班機|航班|飛|depart/i.test(it.title)) {
        departure = true; end = Math.min(end, t - (/起飛|搭機|班機|航班|飛/.test(it.title) ? 180 : 30));
      } else if (i === 0 && /起飛|搭機|出發/.test(it.title)) { arrival = true; start = Math.max(start, t + 240); }
    }
    const fixed = slot.items.filter((it) => it.time);
    const busy = fixed.reduce((sum, it) => {
      const s = toMin(it.time); const e = s + durationOf(it);
      return sum + Math.max(0, Math.min(e, end) - Math.max(s, start));
    }, 0);
    const explicitSights = slot.items.filter((it) => !it.time && isSight(it));
    const parkDay = slot.items.some((it) => it.allDay);
    const capacity = parkDay ? 0
      : Math.max(0, Math.floor((end - start - busy) / slotMin) - explicitSights.length);
    return {
      index: i, date, title: slot.title, stay: slot.stay, items: [...slot.items], start, end,
      arrival, departure, capacity, assigned: [], meals: [],
    };
  });

  // 6. 把「想去」分配到各天
  const unplaced = [];
  const placeKey = (w) => (w.place || '').replace(/\s/g, '');
  const dayHasPlace = (d, key) => key && (d.title.includes(key)
    || d.items.concat(d.assigned).some((it) => placeKey(it) === key || it.title.includes(key)));
  const middleBonus = (d) => (dayCount > 2 && (d.index === 0 || d.index === dayCount - 1) ? -1 : 0);

  //  6a. 全天（主題樂園）：找一個完全空的中間日
  for (const w of sightWishes.filter((x) => x.allDay)) {
    const free = days.filter((d) => d.capacity >= 3 && !d.items.some((it) => it.allDay) && !d.assigned.length)
      .sort((a, b) => middleBonus(b) - middleBonus(a) || b.capacity - a.capacity || a.index - b.index);
    if (free.length) { free[0].assigned.push(w); free[0].capacity = 0; } else unplaced.push(w);
  }
  //  6b. 其他景點：同一個 @地點 盡量排在同一天
  const groups = new Map();
  sightWishes.filter((x) => !x.allDay).forEach((w, i) => {
    const key = placeKey(w) || `__${i}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(w);
  });
  const ordered = [...groups.entries()].sort((a, b) => b[1].length - a[1].length);
  for (const [key, list] of ordered) {
    const realKey = key.startsWith('__') ? '' : key;
    const queue = [...list];
    while (queue.length) {
      const cands = days.filter((d) => d.capacity > 0)
        .sort((a, b) => (dayHasPlace(b, realKey) - dayHasPlace(a, realKey))
          || (middleBonus(b) - middleBonus(a)) || (b.capacity - a.capacity) || (a.index - b.index));
      if (!cands.length) { unplaced.push(...queue); break; }
      const d = cands[0];
      const take = queue.splice(0, d.capacity);
      d.assigned.push(...take);
      d.capacity -= take.length;
    }
  }
  //  6c. 想吃：排進午餐、晚餐時段（同地點優先）
  const eatQueue = parsed.wishes.filter(isMeal);
  const unplacedEats = [];
  for (const w of eatQueue) {
    const key = placeKey(w);
    const cands = days.filter((d) => d.meals.length < 2 && d.end - d.start >= 120)
      .sort((a, b) => (dayHasPlace(b, key) - dayHasPlace(a, key)) || (a.meals.length - b.meals.length) || (a.index - b.index));
    if (cands.length) cands[0].meals.push(w); else unplacedEats.push(w);
  }

  // 7. 每一天排時間
  const dayTips = days.map(() => []);
  days.forEach((d, i) => {
    const fixed = d.items.filter((it) => it.time).map((it) => ({ ...it, s: toMin(it.time), e: toMin(it.time) + durationOf(it) }));
    const flexAll = [...d.items.filter((it) => !it.time), ...d.assigned];
    // 有「早上／下午／晚上」的項目：先固定在那個時段（避開已有時間的項目），其餘再往空檔填
    const flex = flexAll.filter((it) => !it.hint || it.allDay);
    fixed.sort((a, b) => a.s - b.s);
    for (const it of flexAll.filter((x) => x.hint && !x.allDay)) {
      const dur = durationOf(it);
      let st = Math.max(toMin(it.hint), d.start);
      for (const f of fixed) if (st < f.e && st + dur > f.s) st = f.e + 15;
      if (st + dur > d.end + 30) it.__late = true;
      fixed.push({ ...it, s: st, e: st + dur, soft: true });
      fixed.sort((a, b) => a.s - b.s);
    }
    const hasMealAt = (lo, hi, re) => d.items.some((it) => isMeal(it)
      && ((it.time && toMin(it.time) >= lo && toMin(it.time) < hi) || re.test(it.title)));
    // 一整天都沒有安排（或只有交通）就不硬塞午晚餐，留給「這天還沒有安排」的提醒
    const nothing = !flexAll.some((it) => !isMeal(it)) && !d.items.some((it) => it.time && isSight(it));
    let lunchDone = nothing || hasMealAt(toMin('11:00'), toMin('14:30'), /午餐|中餐|lunch/i)
      || flexAll.some((it) => it.allDay) || d.items.some((it) => it.allDay);
    let dinnerDone = nothing || hasMealAt(toMin('17:00'), toMin('21:30'), /晚餐|dinner/i);
    const mealQueue = [...d.meals];
    const out = fixed.map((f) => ({ item: f, s: f.s, auto: !!f.soft }));
    let cursor = d.start;

    const place = (it, earliest) => {
      const dur = durationOf(it);
      let s = Math.max(cursor, earliest || 0);
      for (const f of fixed) {
        if (!(s < f.e && s + dur > f.s)) continue;
        // 撞到已固定的項目：放得進前面的空檔就往前挪（最多提早 1 小時），否則排到它後面
        const before = f.s - dur - 15;
        if (before >= cursor && before >= (earliest || 0) - 60) s = before;
        else s = f.e + 15;
      }
      out.push({ item: it, s, auto: true });
      cursor = s + dur + 30; // 30 分鐘移動
      return s + dur;
    };
    const mealItem = (label, kind) => {
      const w = mealQueue.shift();
      if (w) return { ...w, title: w.title.includes(label) ? w.title : `${label}：${w.title}` };
      return { time: '', title: label, place: '', note: '附近找吃的，或從想吃清單挑一間', category: '餐食' };
    };

    for (const it of flex) {
      if (!lunchDone && cursor >= toMin('11:30') && d.start <= toMin('13:00')) { place(mealItem('午餐'), toMin('11:30')); lunchDone = true; }
      if (!dinnerDone && cursor >= toMin('17:30') && d.end >= toMin('19:00')) { place(mealItem('晚餐'), toMin('17:30')); dinnerDone = true; }
      const finish = place(it, it.hint ? toMin(it.hint) : 0);
      if (finish > d.end + 30) it.__late = true;
    }
    if (!lunchDone && d.start <= toMin('13:00') && d.end >= toMin('13:30')) place(mealItem('午餐'), toMin('12:00'));
    if (!dinnerDone && d.end >= toMin('19:00') && d.start <= toMin('19:30')) place(mealItem('晚餐'), toMin('18:00'));

    out.sort((a, b) => a.s - b.s);
    d.items = out.map(({ item, s, auto }) => ({
      time: auto ? fromMin(s) : item.time,
      title: item.title, place: item.place, note: item.note, category: item.category,
    }));

    // 當天提醒規則
    const tips = dayTips[i];
    const late = flexAll.filter((it) => it.__late);
    if (late.length) tips.push(`這天行程偏滿，「${late.map((x) => x.title).join('、')}」可能來不及，可以移到別天。`);
    if (d.arrival) tips.push('抵達日預留通關、領行李與交通時間，行程別排太滿。');
    if (d.departure) tips.push('國際線建議起飛前 3 小時出發往機場；記得退房、整理行李、辦退稅。');
    if (out.some((o) => THEME_PARK_RE.test(o.item.title + o.item.place))) tips.push('主題樂園建議開園前 30 分鐘到，熱門設施可考慮快速通關。');
    const lateTemple = out.find((o) => o.auto && /寺|神社/.test(o.item.title + o.item.place) && o.s >= toMin('15:30'));
    if (lateTemple) tips.push(`「${lateTemple.item.title}」排得比較晚，寺社多在 16:30–17:00 關門，建議往前排。`);
    if (d.date && weekday(d.date) === 1 && out.some((o) => /博物館|美術館/.test(o.item.title + o.item.place))) {
      tips.push('這天是週一，不少博物館、美術館週一公休，請先確認。');
    }
    const earlyMarket = out.find((o) => /夜市/.test(o.item.title + o.item.place) && o.s < toMin('17:00'));
    if (earlyMarket) tips.push('夜市傍晚後才熱鬧，建議排在晚上。');
    if (out.some((o) => /溫泉|泡湯/.test(o.item.title + o.item.place))) tips.push('泡湯前後記得補充水分，剛吃飽不建議馬上泡。');
    if (seniors && out.filter((o) => isSight(o.item)).length >= 4) tips.push('同行有長輩，中間安排休息，長距離改搭計程車。');
    if (!out.some((o) => o.item.category !== '交通')) tips.push('這天還沒有安排，可以排自由活動，或在「想去」清單多寫幾個地方。');
  });

  // 8. 住宿：當天寫的 > 有日期區間的 > 整趟共用的
  const missingStay = [];
  days.forEach((d, i) => {
    if (i === dayCount - 1 && dayCount > 1) { d.stay = d.stay || ''; return; }
    if (!d.stay && d.date) {
      const s = parsed.stays.find((x) => x.from && x.to && d.date >= x.from && d.date < x.to);
      if (s) d.stay = s.name;
    }
    if (!d.stay) d.stay = meta.stay || '';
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
  if (unplaced.length) {
    suggestions.push(`有 ${unplaced.length} 個想去的地方排不下：${unplaced.map((w) => w.title).join('、')}。可以增加天數、把節奏改成「緊湊」，或刪掉一些。`);
  }
  if (unplacedEats.length) suggestions.push(`還沒排進去的美食：${unplacedEats.map((w) => w.title).join('、')}，可以當備案。`);
  if (missingStay.length) suggestions.push(`${missingStay.join('、')} 還沒有住宿資訊，可以加一行「住宿：飯店名稱 12/20-12/22」。`);
  const toBook = [...new Set(days.flatMap((d) => d.items).filter((it) => BOOKING_RE.test(`${it.title} ${it.note}`)).map((it) => it.title))];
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
  const range = startDate ? `${startDate.replace(/-/g, '/')} 出發，` : '';
  const summary = `${range}${destination ? destination + ' ' : ''}${dayCount} 天行程，共安排 ${sightCount} 個景點／活動，節奏「${paceLabel}」。`
    + '沒寫時間的項目已依規則估算時間（含 30 分鐘移動），點項目可以修改。';

  const plan = {
    title: input.title || meta.title || (destination ? `${destination} ${dayCount} 日遊` : ''),
    destination,
    summary,
    days: days.map((d, i) => ({ day: i + 1, date: d.date, title: d.title, items: d.items, stay: d.stay, tips: dayTips[i] })),
    suggestions,
    packing: [...new Set(packing)],
    budget: meta.budget ? `${meta.budget}（建議另外預留約 10% 預備金）` : '',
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
      return {
        time: tm ? `${pad2(tm[1])}:${tm[2]}` : str(it.time, 12),
        title: str(it.title, 120),
        place: str(it.place, 120),
        note: str(it.note, 400),
        category: CATEGORIES.includes(it.category) ? it.category : guessCategory(String(it.title || '')),
      };
    }).filter((it) => it.title);
    return {
      day: i + 1, date,
      title: str(d.title, 80) || `第 ${i + 1} 天`,
      items, stay: str(d.stay, 120), tips: strList(d.tips, 10, 200),
    };
  });
  if (!days.length) days.push({ day: 1, date: input.startDate || '', title: '第 1 天', items: [], stay: '', tips: [] });
  return {
    title: str(input.title || p.title, 60) || '我的旅程',
    destination: str(p.destination, 60),
    summary: str(p.summary, 600),
    days,
    suggestions: strList(p.suggestions, 20, 300),
    packing: strList(p.packing, 40, 60),
    budget: str(p.budget, 400),
  };
}
