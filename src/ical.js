// 外部行事曆（iCalendar／.ics）：檢查網址、解析行程。只給伺服器用，不依賴任何套件。
// 目前用在「我的行事曆」：LINE 行事曆 bot 傳「匯出」給的網址（Firebase 雲端函式 exportIcal）。

export const MAX_ICS_BYTES = 1_000_000; // .ics 檔案上限 1MB
export const MAX_ICS_EVENTS = 1000;     // 一份行事曆最多讀幾筆行程

const pad = (n) => String(n).padStart(2, '0');
const TW_OFFSET = 8 * 3600 * 1000; // 台灣沒有日光節約，固定 UTC+8

// 某個時間點在台灣是幾月幾日幾點
export function twParts(ms) {
  const d = new Date(ms + TW_OFFSET);
  return {
    date: `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`,
    time: `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`,
  };
}

export const twToday = (now = Date.now()) => twParts(now).date;

// 'YYYY-MM-DD' 加減天數
export function addDays(date, n) {
  const [y, m, d] = date.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

// 只接受 Google 雲端函式（Firebase Functions：*.cloudfunctions.net、*.run.app）的 https 網址，
// 伺服器才不會被拿去連內網或其他網站。webcal:// 會換成 https://。
// 拿掉 start、days（「匯出 5月」那種只有一段期間的網址），永遠讀「今天以後」的全部行程。
// testPort：只給本機測試用（wrangler dev --var EXT_CAL_TEST_PORT:埠號），放行 http://127.0.0.1:埠號。
export function normalizeIcalUrl(str, testPort = null) {
  let u;
  try {
    let s = String(str || '').trim();
    if (/^webcal:\/\//i.test(s)) s = 'https://' + s.slice('webcal://'.length);
    u = new URL(s);
  } catch { return null; }
  if (u.username || u.password) return null;
  const local = testPort && u.protocol === 'http:' && u.hostname === '127.0.0.1' && u.port === String(testPort);
  if (!local) {
    if (u.protocol !== 'https:' || u.port) return null;
    if (!/^[a-z0-9-]+(\.[a-z0-9-]+)*\.(cloudfunctions\.net|run\.app)$/i.test(u.hostname)) return null;
  }
  u.searchParams.delete('start');
  u.searchParams.delete('days');
  u.hash = '';
  if (u.href.length > 600) return null;
  return u.href;
}

// 給本人看的遮蔽版網址：不露出 uid 和 token（拿到 uid 就能讀寫整本行事曆）
export function maskIcalUrl(href) {
  try {
    const u = new URL(href);
    const token = u.searchParams.get('token') || '';
    return `${u.host}${u.pathname}${token ? ` · token …${token.slice(-4)}` : ''}`;
  } catch { return '（網址格式不明）'; }
}

// 折行還原：下一行開頭是空白或 tab 的是上一行的延續
const unfold = (text) => text.replace(/\r\n?/g, '\n').replace(/\n[ \t]/g, '');

const unescapeText = (s) => s.replace(/\\([\\;,nN])/g, (_, c) => (c === 'n' || c === 'N' ? '\n' : c));

// 一行：NAME;PARAM=V;PARAM2="V":VALUE（冒號在引號裡不算）
function parseLine(line) {
  let inQ = false;
  let i = 0;
  for (; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') inQ = !inQ;
    else if (ch === ':' && !inQ) break;
  }
  if (i >= line.length) return null;
  const [name, ...ps] = line.slice(0, i).split(';');
  const params = {};
  for (const p of ps) {
    const k = p.indexOf('=');
    if (k > 0) params[p.slice(0, k).toUpperCase()] = p.slice(k + 1).replace(/^"|"$/g, '');
  }
  return { name: name.toUpperCase(), params, value: line.slice(i + 1) };
}

// DTSTART／DTEND → { date, time, allDay }，一律換成台灣時間
//   20261220（VALUE=DATE）→ 全天；20261220T100000Z → UTC 換台灣；
//   TZID=… 或沒寫時區 → 照寫的時間（bibi 行事曆匯出的就是 Asia/Taipei）
function parseDt(p) {
  const v = p.value.trim();
  let m = v.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (m || String(p.params.VALUE || '').toUpperCase() === 'DATE') {
    m = m || v.match(/^(\d{4})(\d{2})(\d{2})/);
    return m ? { date: `${m[1]}-${m[2]}-${m[3]}`, time: null, allDay: true } : null;
  }
  m = v.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})?(Z)?$/);
  if (!m) return null;
  if (m[7]) return { ...twParts(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0))), allDay: false };
  return { date: `${m[1]}-${m[2]}-${m[3]}`, time: `${m[4]}:${m[5]}`, allDay: false };
}

function finishEvent(c) {
  if (!c.start || c.status === 'CANCELLED') return null;
  const s = c.start;
  let endDate = s.date;
  let endTime = null;
  if (c.end) {
    // 全天行程的 DTEND 是「結束的隔天」（不含），要減一天
    if (s.allDay && c.end.allDay) endDate = c.end.date > s.date ? addDays(c.end.date, -1) : s.date;
    else if (!s.allDay && !c.end.allDay && c.end.date >= s.date) { endDate = c.end.date; endTime = c.end.time; }
  }
  return {
    title: (c.title || '').replace(/\s+/g, ' ').trim().slice(0, 100) || '（沒有標題）',
    description: (c.description || '').trim().slice(0, 500),
    startDate: s.date,
    endDate,
    startTime: s.allDay ? null : s.time,
    endTime: s.allDay ? null : endTime,
    allDay: !!s.allDay,
  };
}

// 解析 .ics 文字 → 依開始時間排序的行程陣列（最多 MAX_ICS_EVENTS 筆，取消的行程略過）
export function parseIcs(text) {
  const events = [];
  let cur = null;
  for (const raw of unfold(String(text)).split('\n')) {
    if (!raw.trim()) continue;
    const line = parseLine(raw);
    if (!line) continue;
    const val = line.value.trim().toUpperCase();
    if (line.name === 'BEGIN' && val === 'VEVENT') { cur = {}; continue; }
    if (line.name === 'END' && val === 'VEVENT') {
      const ev = cur && finishEvent(cur);
      if (ev) events.push(ev);
      cur = null;
      if (events.length >= MAX_ICS_EVENTS) break;
      continue;
    }
    if (!cur) continue;
    if (line.name === 'SUMMARY') cur.title = unescapeText(line.value);
    else if (line.name === 'DESCRIPTION') cur.description = unescapeText(line.value);
    else if (line.name === 'DTSTART') cur.start = parseDt(line);
    else if (line.name === 'DTEND') cur.end = parseDt(line);
    else if (line.name === 'STATUS') cur.status = val;
  }
  const key = (e) => e.startDate + (e.startTime || '');
  return events.sort((a, b) => key(a).localeCompare(key(b)));
}
