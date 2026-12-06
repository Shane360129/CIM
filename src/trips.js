// 旅遊行程規劃：把使用者貼上／上傳的文字（訂房、機票、想去的景點、筆記…）
// 整理成「每日行程＋建議」。
//
// 引擎優先順序（自動選擇、失敗時往下一個退）：
//   1. Claude（有設定 ANTHROPIC_API_KEY 這個 Worker secret 才會用；品質最好）
//   2. Cloudflare Workers AI（wrangler.jsonc 的 "ai" 綁定；免費額度、零設定）
//   3. 基本整理（不靠 AI：依「Day 1／第一天／12/20」等標題切天數，保證一定有結果）

import Anthropic from '@anthropic-ai/sdk';

export const MAX_TRIP_TEXT = 30000; // 原始文字上限（字元）
const MAX_DAYS = 30;
const WORKERS_AI_MODEL = '@cf/meta/llama-3.3-70b-instruct-fp8-fast';
const WORKERS_AI_MAX_INPUT = 12000; // Workers AI 模型 context 較小，原文超過就截斷並告知
const CLAUDE_MODEL = 'claude-opus-5-5';

export const CATEGORIES = ['景點', '餐食', '交通', '住宿', '購物', '活動', '休息', '其他'];

// Claude structured outputs 與 Workers AI JSON mode 共用的輸出格式
const PLAN_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['title', 'destination', 'summary', 'days', 'suggestions', 'packing', 'budget'],
  properties: {
    title: { type: 'string', description: '旅程名稱，例如「京都大阪 5 日親子遊」' },
    destination: { type: 'string', description: '目的地（城市／地區）' },
    summary: { type: 'string', description: '兩三句話的行程總覽與節奏說明' },
    days: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['day', 'date', 'title', 'items', 'stay', 'tips'],
        properties: {
          day: { type: 'integer', description: '第幾天，從 1 開始' },
          date: { type: 'string', description: 'YYYY-MM-DD；不知道日期就給空字串' },
          title: { type: 'string', description: '當天主題，例如「抵達＋道頓堀夜遊」' },
          items: {
            type: 'array',
            items: {
              type: 'object',
              additionalProperties: false,
              required: ['time', 'title', 'place', 'note', 'category'],
              properties: {
                time: { type: 'string', description: 'HH:MM 24 小時制；不確定可給大約時間或空字串' },
                title: { type: 'string', description: '要做的事' },
                place: { type: 'string', description: '地點名稱（可空）' },
                note: { type: 'string', description: '交通方式、停留時間、訂位、注意事項等（可空）' },
                category: { type: 'string', enum: CATEGORIES },
              },
            },
          },
          stay: { type: 'string', description: '當晚住宿（可空）' },
          tips: { type: 'array', items: { type: 'string' }, description: '當天的小提醒' },
        },
      },
    },
    suggestions: {
      type: 'array', items: { type: 'string' },
      description: '整體建議：順路調整、可能的衝突（公休日、時間太趕）、交通票券、預約、天氣季節、安全等',
    },
    packing: { type: 'array', items: { type: 'string' }, description: '依目的地與季節建議攜帶的物品' },
    budget: { type: 'string', description: '粗估預算或省錢建議；資訊不足可給空字串' },
  },
};

const SYSTEM_PROMPT = `你是一位細心、懂在地交通的旅遊規劃師，服務對象是台灣的家庭與朋友。
使用者會給你一段雜亂的旅遊資料（可能是機票、訂房確認信、想去的景點清單、朋友推薦、筆記等）。
請把它整理成可以直接照著走的「每日行程」，並給出實用建議。

規則：
- 一律使用台灣慣用的繁體中文。地名可附上當地原文（例如「清水寺（清水寺 Kiyomizu-dera）」）。
- 已經確定的安排（航班時間、住宿、已預約的餐廳或門票）必須照原文保留在正確的日期與時間，不可更動。
- 使用者想去但沒排日期的地點，依地理位置分組排進最順路的日子，避免同一天來回奔波。
- 時間要實際：考慮交通移動時間、景點開放時間、用餐時段；抵達日與離開日行程放輕鬆。
- 原文沒提到但合理需要的（午晚餐、移動方式、休息時間）可以補上，並在 note 註明是建議。
- 若資料有矛盾或可能有問題（公休日、太趕、需要事先預約、季節性關閉），寫進 suggestions 提醒。
- 不要編造航班號碼、訂位代號、價格等具體事實；不確定的資訊請用「建議確認」的語氣。
- 每天 4–10 個項目為宜；category 只能用：${CATEGORIES.join('、')}。`;

// ---------- 對外：產生行程 ----------

// input: { text, title, startDate, days, prefs, previousPlan, extra }
// 回傳 { plan, engine, notice }
export async function generateTripPlan(env, input) {
  const errors = [];

  if (env.ANTHROPIC_API_KEY) {
    try {
      const plan = await planWithClaude(env, input);
      return { plan: normalizePlan(plan, input), engine: 'claude' };
    } catch (e) {
      console.error('trip planner (claude) failed:', describeError(e));
      errors.push('claude');
    }
  }

  if (env.AI) {
    try {
      const { plan, truncated } = await planWithWorkersAi(env, input);
      return {
        plan: normalizePlan(plan, input),
        engine: 'workers-ai',
        notice: truncated ? `原始文字太長，AI 只讀了前 ${WORKERS_AI_MAX_INPUT} 字` : null,
      };
    } catch (e) {
      console.error('trip planner (workers-ai) failed:', describeError(e));
      errors.push('workers-ai');
    }
  }

  return {
    plan: normalizePlan(basicPlan(input), input),
    engine: 'basic',
    notice: errors.length
      ? 'AI 暫時無法使用，先用基本方式整理，稍後可按「重新規劃」再試'
      : '尚未啟用 AI，先用基本方式整理（啟用方式見 README）',
  };
}

function describeError(e) {
  if (e instanceof Anthropic.APIError) return `API ${e.status}: ${e.message}`;
  return (e && (e.stack || e.message)) || String(e);
}

function buildUserPrompt(input, maxChars) {
  const lines = [];
  if (input.title) lines.push(`旅程名稱：${input.title}`);
  if (input.startDate) lines.push(`出發日期（第 1 天）：${input.startDate}`);
  if (input.days) lines.push(`總天數：${input.days} 天`);
  if (input.prefs) lines.push(`旅伴與偏好：${input.prefs}`);
  let text = input.text || '';
  let truncated = false;
  if (maxChars && text.length > maxChars) {
    text = text.slice(0, maxChars);
    truncated = true;
  }
  lines.push('', '以下是我整理的旅遊資料：', '<資料>', text, '</資料>');
  if (input.previousPlan) {
    lines.push('', '這是先前排好的行程（JSON），請以它為基礎調整，沒被要求改的部分盡量保留：',
      JSON.stringify(input.previousPlan));
  }
  if (input.extra) lines.push('', `這次的調整要求：${input.extra}`);
  lines.push('', '請排出每日行程與建議。');
  return { prompt: lines.join('\n'), truncated };
}

// ---------- 引擎 1：Claude ----------

async function planWithClaude(env, input) {
  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, maxRetries: 1 });
  const { prompt } = buildUserPrompt(input, 0);
  // 長輸出用串流，避免 HTTP 逾時；拒答時由伺服器自動改用其他模型重跑（server-side fallback）
  const stream = client.beta.messages.stream({
    model: env.CLAUDE_MODEL || CLAUDE_MODEL,
    max_tokens: 32000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: {
      effort: 'medium',
      format: { type: 'json_schema', schema: PLAN_SCHEMA },
    },
    system: SYSTEM_PROMPT,
    messages: [{ role: 'user', content: prompt }],
  });
  const msg = await stream.finalMessage();
  if (msg.stop_reason === 'refusal') throw new Error('Claude declined the request');
  if (msg.stop_reason === 'max_tokens') throw new Error('Claude output hit max_tokens');
  const text = msg.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
  return JSON.parse(text);
}

// ---------- 引擎 2：Cloudflare Workers AI ----------

async function planWithWorkersAi(env, input) {
  const { prompt, truncated } = buildUserPrompt(input, WORKERS_AI_MAX_INPUT);
  const messages = [
    { role: 'system', content: SYSTEM_PROMPT + '\n只輸出符合指定格式的 JSON，不要任何其他文字。' },
    { role: 'user', content: prompt },
  ];
  const model = env.WORKERS_AI_MODEL || WORKERS_AI_MODEL;
  let out;
  try {
    out = await env.AI.run(model, {
      messages, max_tokens: 6000, temperature: 0.4,
      response_format: { type: 'json_schema', json_schema: PLAN_SCHEMA },
    });
  } catch (e) {
    // JSON mode 偶爾會回「couldn't be met」：改成一般輸出再自己抽 JSON
    console.warn('workers-ai json mode failed, retrying without it:', e && e.message);
    out = await env.AI.run(model, { messages, max_tokens: 6000, temperature: 0.4 });
  }
  const resp = out && out.response;
  const plan = typeof resp === 'object' && resp !== null ? resp : extractJson(String(resp || ''));
  if (!plan || !Array.isArray(plan.days) || !plan.days.length) throw new Error('AI 回傳的行程格式不正確');
  return { plan, truncated };
}

function extractJson(text) {
  const cleaned = text.replace(/```(?:json)?/gi, '');
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try { return JSON.parse(cleaned.slice(start, end + 1)); } catch { return null; }
}

// ---------- 引擎 3：基本整理（不靠 AI）----------

const CN_NUM = { 一: 1, 二: 2, 兩: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 };

function cnToInt(s) {
  if (/^\d+$/.test(s)) return +s;
  if (s.length === 1) return CN_NUM[s] || 0;
  if (s.startsWith('十')) return 10 + (CN_NUM[s[1]] || 0); // 十一～十九
  if (s.endsWith('十')) return (CN_NUM[s[0]] || 0) * 10; // 二十、三十
  if (s.length === 3 && s[1] === '十') return (CN_NUM[s[0]] || 0) * 10 + (CN_NUM[s[2]] || 0);
  return 0;
}

// 判斷一行是不是「某一天」的標題，回傳 { day?, date?, rest } 或 null
function parseDayHeader(line) {
  // 「Day 1 12/20 抵達」這種：天數後面又接日期，就把日期也解析出來
  const withDate = (day, rest) => {
    const inner = parseDayHeader(rest);
    return inner && inner.monthDay ? { ...inner, day } : { day, rest };
  };
  let m = line.match(/^(?:day|d)\s*0?(\d{1,2})\b[\s:：.、\-–)）]*(.*)$/i);
  if (m) return withDate(+m[1], m[2]);
  m = line.match(/^第\s*([一二兩三四五六七八九十\d]{1,3})\s*[天日][\s:：.、\-–)）]*(.*)$/);
  if (m) return withDate(cnToInt(m[1]), m[2]);
  m = line.match(/^(?:(\d{4})[\/.\-年])?(\d{1,2})[\/.\-月](\d{1,2})日?(?:\s*[(（][^)）]*[)）])?[\s:：.、\-–]*(.*)$/);
  if (m && +m[2] >= 1 && +m[2] <= 12 && +m[3] >= 1 && +m[3] <= 31) {
    return { monthDay: [+m[2], +m[3]], year: m[1] ? +m[1] : null, rest: m[4] };
  }
  return null;
}

function guessCategory(text) {
  if (/(機場|航班|飛機|班機|起飛|抵達|新幹線|高鐵|火車|電車|地鐵|捷運|巴士|公車|租車|計程車|jr|flight|train|bus)/i.test(text)) return '交通';
  if (/(飯店|酒店|旅館|民宿|入住|check.?in|退房|check.?out|hotel|airbnb)/i.test(text)) return '住宿';
  if (/(早餐|午餐|晚餐|早午餐|宵夜|餐廳|拉麵|燒肉|壽司|咖啡|甜點|小吃|夜市|lunch|dinner|breakfast|cafe)/i.test(text)) return '餐食';
  if (/(購物|逛街|商場|百貨|outlet|藥妝|伴手禮|市場|mall)/i.test(text)) return '購物';
  if (/(休息|自由活動|睡|泡湯|溫泉)/.test(text)) return '休息';
  if (/(體驗|課程|表演|樂園|門票|預約|tour)/i.test(text)) return '活動';
  return '景點';
}

function lineToItem(line) {
  const clean = line.replace(/^[\s\-*•·●○◆▶►>#]+|^\d+[.、)）]\s*/g, '').trim();
  const tm = clean.match(/(\d{1,2})[:：](\d{2})/);
  let time = '';
  let title = clean;
  if (tm) {
    time = `${tm[1].padStart(2, '0')}:${tm[2]}`;
    title = clean.replace(tm[0], '').replace(/^[\s\-~～至到:：]+/, '').trim() || clean;
  }
  return { time, title, place: '', note: '', category: guessCategory(clean) };
}

export function basicPlan(input) {
  const lines = String(input.text || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !/^[=\-_*~]{3,}$/.test(l));

  const days = [];
  const loose = [];
  let current = null;
  for (const line of lines) {
    const h = parseDayHeader(line);
    if (h) {
      current = { header: h, title: h.rest || '', items: [] };
      days.push(current);
      continue;
    }
    if (current) current.items.push(lineToItem(line));
    else loose.push(lineToItem(line));
  }

  let result;
  if (days.length) {
    result = days.map((d, i) => ({ ...d, day: i + 1 }));
    if (loose.length) result[0].items.unshift(...loose);
  } else {
    // 沒有天數標題：平均分配到每一天
    const n = Math.min(MAX_DAYS, input.days || Math.max(1, Math.ceil(loose.length / 5)));
    const per = Math.max(1, Math.ceil(loose.length / n));
    result = Array.from({ length: n }, (_, i) => ({
      day: i + 1, title: '', items: loose.slice(i * per, (i + 1) * per),
    }));
  }

  const year = input.startDate ? +input.startDate.slice(0, 4) : new Date().getFullYear();
  return {
    title: input.title || '',
    destination: '',
    summary: '這是依照你的文字自動切分的基本版本，時間與順序請再確認。啟用 AI 後可以得到更完整的安排與建議。',
    days: result.map((d) => {
      let date = '';
      const h = d.header;
      if (h && h.monthDay) {
        date = `${h.year || year}-${String(h.monthDay[0]).padStart(2, '0')}-${String(h.monthDay[1]).padStart(2, '0')}`;
      }
      return { day: d.day, date, title: d.title || `第 ${d.day} 天`, items: d.items, stay: '', tips: [] };
    }),
    suggestions: [
      '出發前確認各景點的營業時間與公休日，熱門餐廳與門票盡量提早預約。',
      '抵達日與離開日行程排輕鬆一點，預留機場與交通的緩衝時間。',
      '把訂房、機票、保險等確認信截圖存在手機，並和同行者分享一份。',
      '查好當地交通票券（一日券、交通卡）是否划算，可省下不少車資。',
    ],
    packing: ['護照／證件影本', '充電器與行動電源', '轉接頭', '常備藥品', '好走的鞋子', '雨具'],
    budget: '',
  };
}

// ---------- 整理與驗證（不論哪個引擎的輸出都要過這一關）----------

const str = (v, max) => [...String(v == null ? '' : v).trim()].slice(0, max).join('');
const strList = (v, maxItems, maxLen) =>
  (Array.isArray(v) ? v : []).map((s) => str(s, maxLen)).filter(Boolean).slice(0, maxItems);

function addDays(isoDate, n) {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + n));
  return dt.toISOString().slice(0, 10);
}

export function normalizePlan(raw, input = {}) {
  const p = raw && typeof raw === 'object' ? raw : {};
  const days = (Array.isArray(p.days) ? p.days : []).slice(0, MAX_DAYS).map((d, i) => {
    d = d && typeof d === 'object' ? d : {};
    let date = /^\d{4}-\d{2}-\d{2}$/.test(String(d.date || '')) ? String(d.date) : '';
    if (input.startDate) date = addDays(input.startDate, i); // 有指定出發日就以它為準
    const items = (Array.isArray(d.items) ? d.items : []).slice(0, 30).map((it) => {
      it = it && typeof it === 'object' ? it : { title: String(it || '') };
      const tm = String(it.time || '').match(/(\d{1,2})[:：](\d{2})/);
      return {
        time: tm ? `${tm[1].padStart(2, '0')}:${tm[2]}` : str(it.time, 12),
        title: str(it.title, 120),
        place: str(it.place, 120),
        note: str(it.note, 400),
        category: CATEGORIES.includes(it.category) ? it.category : guessCategory(String(it.title || '')),
      };
    }).filter((it) => it.title);
    return {
      day: i + 1,
      date,
      title: str(d.title, 80) || `第 ${i + 1} 天`,
      items,
      stay: str(d.stay, 120),
      tips: strList(d.tips, 8, 200),
    };
  });
  if (!days.length) days.push({ day: 1, date: input.startDate || '', title: '第 1 天', items: [], stay: '', tips: [] });
  return {
    title: str(input.title || p.title, 60) || `${str(p.destination, 30) || '我的'}旅程`,
    destination: str(p.destination, 60),
    summary: str(p.summary, 600),
    days,
    suggestions: strList(p.suggestions, 15, 300),
    packing: strList(p.packing, 30, 60),
    budget: str(p.budget, 400),
  };
}
