// CIM 聊天伺服器 — 單一 Durable Object（SQLite 儲存 + WebSocket Hibernation）。
// Worker 會把所有 /api/* 與 /ws 請求轉送到名為 "main" 的唯一實例。
// 家庭／親友規模（數十人）用單一實例最簡單也最一致：所有資料與連線都在同一處，
// 不需要 D1、不需要設定任何密鑰，`wrangler deploy` 完即可使用。

// ▼ 小遊戲（只有 CIM 有；搬到朋友的版本時整段拿掉）
import { GAME_KINDS, GameError, newGameState, publicGame, applyGameAction } from './games.js';
// ▲ 小遊戲
import {
  planTrip, parseTripText, normalizePlan, keepFromPlan, MAX_TRIP_TEXT, MAX_BATCH, CURRENCIES,
  mergePacking, mergeExpenses,
} from '../public/trip-rules.js';
import { parseIcs, normalizeIcalUrl, maskIcalUrl, twToday, addDays as addDateDays, MAX_ICS_BYTES } from './ical.js';

const SESSION_TTL = 1000 * 60 * 60 * 24 * 60; // 60 天未使用即需重新登入
const UNSEND_WINDOW = 1000 * 60 * 60 * 24; // 送出後 24 小時內可收回
const DAY = 86400000;
const MEDIA_TTL_DAYS = 30; // 圖片／語音簽章網址的有效天數
const EXPORT_PAGE_BYTES = 8 * 1024 * 1024; // 備份每頁最多約 8MB 內容（伺服器記憶體上限 128MB）
const EXPORT_MAX_ROWS = 200;               // 純文字訊息時，每頁最多幾則
const MAX_TEXT = 4000;
const MAX_IMAGE = 700000; // data URL 長度上限（約 500KB 圖檔）
const MAX_GIF = 1900000; // GIF 原檔直傳以保留動畫，上限約 1.4MB 檔案
const MAX_AVATAR = 80000;
const MAX_STICKER = 20;
const MAX_AUDIO = 900000; // 語音 data URL 上限（約 60 秒 opus）
const MAX_REACTION = 16;
const MAX_STICKER_IMG = 90000; // 自訂貼圖 data URL 上限（約 65KB 圖檔）
const MAX_STICKERS = 100;
const MAX_WALLPAPER = 450000; // 聊天室背景 data URL 上限（約 330KB 圖檔）
const LINK_FETCH_BYTES = 262144; // 連結預覽最多讀 256KB HTML
const LINK_IMAGE_BYTES = 3000000; // 連結預覽縮圖代理上限（約 3MB）
const PUSH_THROTTLE = 60000; // 每人離線推播最小間隔
const MAX_TRIP_NOTES = 5000;
const MAX_EXPENSES = 500;
const EXPENSE_CATS = ['餐飲', '交通', '住宿', '門票', '購物', '其他'];

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT UNIQUE NOT NULL,
  display_name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  salt TEXT NOT NULL,
  avatar TEXT,
  avatar_color TEXT NOT NULL,
  status_message TEXT NOT NULL DEFAULT '',
  is_admin INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  last_seen INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS conversations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  type TEXT NOT NULL,
  name TEXT,
  dm_key TEXT UNIQUE,
  created_by INTEGER,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS members (
  conversation_id INTEGER NOT NULL,
  user_id INTEGER NOT NULL,
  joined_at INTEGER NOT NULL,
  last_read_id INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (conversation_id, user_id)
);
CREATE TABLE IF NOT EXISTS messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  conversation_id INTEGER NOT NULL,
  sender_id INTEGER NOT NULL,
  type TEXT NOT NULL,
  content TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  deleted INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_messages_conv ON messages (conversation_id, id);
CREATE INDEX IF NOT EXISTS idx_members_user ON members (user_id);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT);
`;

// v2：表情回應、回覆、投票、公告、離線推播、購物清單、行事曆、停用帳號
const SCHEMA_V2 = `
ALTER TABLE messages ADD COLUMN reply_to INTEGER;
ALTER TABLE messages ADD COLUMN meta TEXT;
ALTER TABLE conversations ADD COLUMN pinned_message_id INTEGER;
ALTER TABLE users ADD COLUMN disabled INTEGER NOT NULL DEFAULT 0;
CREATE TABLE IF NOT EXISTS reactions (
  message_id INTEGER NOT NULL,
  user_id INTEGER NOT NULL,
  emoji TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (message_id, user_id, emoji)
);
CREATE INDEX IF NOT EXISTS idx_reactions_msg ON reactions (message_id);
CREATE TABLE IF NOT EXISTS poll_votes (
  message_id INTEGER NOT NULL,
  user_id INTEGER NOT NULL,
  opt INTEGER NOT NULL,
  PRIMARY KEY (message_id, user_id)
);
CREATE TABLE IF NOT EXISTS push_subs (
  endpoint TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL,
  sub TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_push_user ON push_subs (user_id);
CREATE TABLE IF NOT EXISTS shopping (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  text TEXT NOT NULL,
  done INTEGER NOT NULL DEFAULT 0,
  created_by INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  done_by INTEGER,
  done_at INTEGER
);
CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  date TEXT NOT NULL,
  time TEXT,
  note TEXT NOT NULL DEFAULT '',
  remind_at INTEGER NOT NULL,
  created_by INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  reminded INTEGER NOT NULL DEFAULT 0
);
`;

// 日系低彩度頭像色盤（柿、芥子、抹茶、青磁、藍鼠…）
const AVATAR_COLORS = [
  '#C97E6C', '#C9A46C', '#A8B078', '#7FA88B', '#5E9C6B',
  '#6C9FA8', '#7C8BB0', '#9B85AD', '#B07C93', '#8D8578',
];

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });

const toHex = (buf) =>
  [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
const randomHex = (bytes) => toHex(crypto.getRandomValues(new Uint8Array(bytes)));

const PBKDF2_ITERS = 100000; // Cloudflare Workers 正式環境的 PBKDF2 迭代上限

async function hashPassword(password, saltHex) {
  const salt = new Uint8Array(saltHex.match(/../g).map((h) => parseInt(h, 16)));
  const key = await crypto.subtle.importKey(
    'raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations: PBKDF2_ITERS }, key, 256);
  return toHex(bits);
}

function timingSafeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

const pubUser = (row) => ({
  id: row.id,
  username: row.username,
  displayName: row.display_name,
  statusMessage: row.status_message,
  avatar: row.avatar || null,
  avatarColor: row.avatar_color,
  isAdmin: !!row.is_admin,
  disabled: !!row.disabled,
  createdAt: row.created_at,
});

// v3：聊天室置頂、聊天室背景、群組頭像、自訂貼圖
const SCHEMA_V3 = `
ALTER TABLE members ADD COLUMN pinned INTEGER NOT NULL DEFAULT 0;
ALTER TABLE members ADD COLUMN wallpaper TEXT;
ALTER TABLE conversations ADD COLUMN avatar TEXT;
CREATE TABLE IF NOT EXISTS stickers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  image TEXT NOT NULL,
  added_by INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
`;

// v4：好友隱私制（親友互相看不見，需自行加好友）
const SCHEMA_V4 = `
CREATE TABLE IF NOT EXISTS contacts (
  owner_id INTEGER NOT NULL,
  friend_id INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (owner_id, friend_id)
);
`;

// v6：登入／邀請碼的失敗次數改存資料庫。原本放在記憶體裡，Durable Object
// 一被回收就整個歸零，等於鎖定可以被繞過。
const SCHEMA_V6 = `
CREATE TABLE IF NOT EXISTS guards (
  scope TEXT NOT NULL,
  key TEXT NOT NULL,
  fails INTEGER NOT NULL DEFAULT 0,
  locked_until INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (scope, key)
);
`;

// v7：家族小牧場（一個聊天室一座）。錢與倉庫全家共用，體力每人各自計算
const SCHEMA_V7 = `
CREATE TABLE IF NOT EXISTS farms (
  conversation_id INTEGER PRIMARY KEY,
  money INTEGER NOT NULL,
  created_by INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS farm_tiles (
  conversation_id INTEGER NOT NULL,
  x INTEGER NOT NULL,
  y INTEGER NOT NULL,
  tilled INTEGER NOT NULL DEFAULT 0,
  crop TEXT,
  progress_ms INTEGER NOT NULL DEFAULT 0,
  tick_at INTEGER NOT NULL DEFAULT 0,
  watered_until INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (conversation_id, x, y)
);
CREATE TABLE IF NOT EXISTS farm_items (
  conversation_id INTEGER NOT NULL,
  item TEXT NOT NULL,
  qty INTEGER NOT NULL,
  PRIMARY KEY (conversation_id, item)
);
CREATE TABLE IF NOT EXISTS farm_players (
  conversation_id INTEGER NOT NULL,
  user_id INTEGER NOT NULL,
  energy INTEGER NOT NULL,
  energy_day TEXT NOT NULL,
  PRIMARY KEY (conversation_id, user_id)
);
`;

// 牧場記住「上次是哪一季」，換季後第一次有人打開時在聊天室說一聲
const SCHEMA_V8 = `ALTER TABLE farms ADD COLUMN season_seen TEXT;`;

// 牧場的動物：fed_at 最近一次餵的時間、fed_day 那天（台灣日期）、collected 這次的產品收了沒、
// love 喜歡程度（0～20）、petted_day 最近一次被摸的日期
const SCHEMA_V9 = `
CREATE TABLE IF NOT EXISTS farm_animals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  conversation_id INTEGER NOT NULL,
  kind TEXT NOT NULL,
  name TEXT NOT NULL,
  bought_at INTEGER NOT NULL,
  fed_at INTEGER NOT NULL DEFAULT 0,
  fed_day TEXT NOT NULL DEFAULT '',
  collected INTEGER NOT NULL DEFAULT 1,
  love INTEGER NOT NULL DEFAULT 0,
  petted_day TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_farm_animals_conv ON farm_animals(conversation_id);
`;

// 小鎮：跟每位村民的感情（全家共用）、今天聊過／送過禮了沒、謝禮送到第幾級；
// 牧場記住哪天完成了委託、工具升級到幾級
const SCHEMA_V10 = `
CREATE TABLE IF NOT EXISTS farm_friends (
  conversation_id INTEGER NOT NULL,
  villager TEXT NOT NULL,
  points INTEGER NOT NULL DEFAULT 0,
  talk_day TEXT NOT NULL DEFAULT '',
  gift_day TEXT NOT NULL DEFAULT '',
  reward_level INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (conversation_id, villager)
);
ALTER TABLE farms ADD COLUMN request_day TEXT;
ALTER TABLE farms ADD COLUMN hoe_level INTEGER NOT NULL DEFAULT 1;
ALTER TABLE farms ADD COLUMN can_level INTEGER NOT NULL DEFAULT 1;
`;

// 後山：今天挖掉了哪幾顆石頭（只留當天的）；圖鑑：每種魚、礦石第一次是誰、什麼時候拿到的
const SCHEMA_V11 = `
CREATE TABLE IF NOT EXISTS farm_mined (
  conversation_id INTEGER NOT NULL,
  day TEXT NOT NULL,
  x INTEGER NOT NULL,
  y INTEGER NOT NULL,
  PRIMARY KEY (conversation_id, day, x, y)
);
CREATE TABLE IF NOT EXISTS farm_dex (
  conversation_id INTEGER NOT NULL,
  item TEXT NOT NULL,
  by_user INTEGER NOT NULL,
  at INTEGER NOT NULL,
  PRIMARY KEY (conversation_id, item)
);
`;

// 節慶：今天的節日說過了沒、節慶禮物領了沒、行事曆上的家人生日慶祝過了沒（都記日期）
const SCHEMA_V12 = `
ALTER TABLE farms ADD COLUMN festival_seen TEXT;
ALTER TABLE farms ADD COLUMN festival_claim TEXT;
ALTER TABLE farms ADD COLUMN bday_seen TEXT;
`;

// 加工機（一種一台，有這一列就是買了；input 是正在做的材料，NULL 是空著）、溫室蓋好了沒、房子擴建到第幾級
const SCHEMA_V13 = `
CREATE TABLE IF NOT EXISTS farm_machines (
  conversation_id INTEGER NOT NULL,
  kind TEXT NOT NULL,
  input TEXT,
  qty INTEGER NOT NULL DEFAULT 0,
  started_at INTEGER NOT NULL DEFAULT 0,
  by_user INTEGER,
  PRIMARY KEY (conversation_id, kind)
);
ALTER TABLE farms ADD COLUMN gh_built INTEGER NOT NULL DEFAULT 0;
ALTER TABLE farms ADD COLUMN house_level INTEGER NOT NULL DEFAULT 1;
`;

// 動物寶寶（baby_until：什麼時候長大，0＝大人；last_baby_at：上一胎）；寵物（一種一隻，誰最後摸就跟著誰）
const SCHEMA_V14 = `
ALTER TABLE farm_animals ADD COLUMN baby_until INTEGER NOT NULL DEFAULT 0;
ALTER TABLE farm_animals ADD COLUMN last_baby_at INTEGER NOT NULL DEFAULT 0;
CREATE TABLE IF NOT EXISTS farm_pets (
  conversation_id INTEGER NOT NULL,
  kind TEXT NOT NULL,
  name TEXT NOT NULL,
  love INTEGER NOT NULL DEFAULT 0,
  petted_day TEXT NOT NULL DEFAULT '',
  follow_user INTEGER,
  adopted_at INTEGER NOT NULL,
  PRIMARY KEY (conversation_id, kind)
);
`;

// 村民的故事聽到第幾段；全家的累計（收成、出貨、委託、寶寶）；每週每人的紀錄（週報用）；達成的成就；上次週報是哪一週
const SCHEMA_V15 = `
ALTER TABLE farm_friends ADD COLUMN story_level INTEGER NOT NULL DEFAULT 0;
CREATE TABLE IF NOT EXISTS farm_stats (
  conversation_id INTEGER NOT NULL,
  key TEXT NOT NULL,
  value INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (conversation_id, key)
);
CREATE TABLE IF NOT EXISTS farm_weekly (
  conversation_id INTEGER NOT NULL,
  week TEXT NOT NULL,
  user_id INTEGER NOT NULL,
  actions INTEGER NOT NULL DEFAULT 0,
  harvest INTEGER NOT NULL DEFAULT 0,
  shipped INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (conversation_id, week, user_id)
);
CREATE TABLE IF NOT EXISTS farm_achievements (
  conversation_id INTEGER NOT NULL,
  id TEXT NOT NULL,
  by_user INTEGER,
  at INTEGER NOT NULL,
  PRIMARY KEY (conversation_id, id)
);
ALTER TABLE farms ADD COLUMN report_week TEXT;
`;

// 颱風：哪天吹過了（熟了沒收的作物被吹倒）、前一天預報過了沒；節慶活動：每人每個節日玩一次
const SCHEMA_V16 = `
ALTER TABLE farms ADD COLUMN typhoon_seen TEXT;
ALTER TABLE farms ADD COLUMN typhoon_warned TEXT;
CREATE TABLE IF NOT EXISTS farm_festival_play (
  conversation_id INTEGER NOT NULL,
  day TEXT NOT NULL,
  user_id INTEGER NOT NULL,
  kind TEXT NOT NULL,
  score INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (conversation_id, day, user_id)
);
`;

// 果樹（種在第幾個位置、什麼時候種、上次什麼時候摘）、蜂箱（放在第幾個位置、上次什麼時候收）
const SCHEMA_V17 = `
CREATE TABLE IF NOT EXISTS farm_trees (
  conversation_id INTEGER NOT NULL,
  spot INTEGER NOT NULL,
  kind TEXT NOT NULL,
  planted_at INTEGER NOT NULL,
  picked_at INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (conversation_id, spot)
);
CREATE TABLE IF NOT EXISTS farm_hives (
  conversation_id INTEGER NOT NULL,
  spot INTEGER NOT NULL,
  placed_at INTEGER NOT NULL,
  collected_at INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (conversation_id, spot)
);
`;

// 夜市：每人每晚每個攤位玩一次（撈金魚、套圈圈）；動物選美：每座牧場每週報名一隻
const SCHEMA_V18 = `
CREATE TABLE IF NOT EXISTS farm_market_play (
  conversation_id INTEGER NOT NULL,
  day TEXT NOT NULL,
  user_id INTEGER NOT NULL,
  stall TEXT NOT NULL,
  score INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (conversation_id, day, user_id, stall)
);
CREATE TABLE IF NOT EXISTS farm_beauty (
  conversation_id INTEGER NOT NULL,
  week TEXT NOT NULL,
  animal_id INTEGER NOT NULL,
  animal_name TEXT NOT NULL,
  kind TEXT NOT NULL,
  love INTEGER NOT NULL,
  entered_by INTEGER NOT NULL,
  decided INTEGER NOT NULL DEFAULT 0,
  place INTEGER,
  PRIMARY KEY (conversation_id, week)
);
`;

// 後山洞窟：礦車到過最深第幾層；每天每層挖掉的石頭、打開的寶箱（隔天整批換新）
const SCHEMA_V19 = `
ALTER TABLE farms ADD COLUMN cave_best INTEGER NOT NULL DEFAULT 0;
CREATE TABLE IF NOT EXISTS farm_cave_mined (
  conversation_id INTEGER NOT NULL,
  day TEXT NOT NULL,
  floor INTEGER NOT NULL,
  x INTEGER NOT NULL,
  y INTEGER NOT NULL,
  PRIMARY KEY (conversation_id, day, floor, x, y)
);
CREATE TABLE IF NOT EXISTS farm_cave_chests (
  conversation_id INTEGER NOT NULL,
  day TEXT NOT NULL,
  floor INTEGER NOT NULL,
  PRIMARY KEY (conversation_id, day, floor)
);
`;

// 海邊（之後的野外採集也用）：每天哪些位置的東西已經被撿走了
const SCHEMA_V20 = `
CREATE TABLE IF NOT EXISTS farm_foraged (
  conversation_id INTEGER NOT NULL,
  day TEXT NOT NULL,
  area TEXT NOT NULL,
  x INTEGER NOT NULL,
  y INTEGER NOT NULL,
  PRIMARY KEY (conversation_id, day, area, x, y)
);
`;

// 小鎮修復計畫：每份清單交了多少、哪些地方修好了；每人每天一次的事（拜拜、泡溫泉）
const SCHEMA_V21 = `
CREATE TABLE IF NOT EXISTS farm_bundles (
  conversation_id INTEGER NOT NULL,
  bundle TEXT NOT NULL,
  item TEXT NOT NULL,
  qty INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (conversation_id, bundle, item)
);
CREATE TABLE IF NOT EXISTS farm_projects (
  conversation_id INTEGER NOT NULL,
  project TEXT NOT NULL,
  done_at INTEGER NOT NULL,
  by_user INTEGER NOT NULL,
  PRIMARY KEY (conversation_id, project)
);
CREATE TABLE IF NOT EXISTS farm_daily (
  conversation_id INTEGER NOT NULL,
  day TEXT NOT NULL,
  user_id INTEGER NOT NULL,
  kind TEXT NOT NULL,
  PRIMARY KEY (conversation_id, day, user_id, kind)
);
`;

// 裝飾與家具：擺在牧場、屋子裡的東西（還沒擺的放在倉庫，item 是 deco:種類）
const SCHEMA_V22 = `
CREATE TABLE IF NOT EXISTS farm_decos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  conversation_id INTEGER NOT NULL,
  area TEXT NOT NULL,
  kind TEXT NOT NULL,
  x INTEGER NOT NULL,
  y INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_farm_decos ON farm_decos (conversation_id, area);
`;

// 灑水器、肥料與品質：田裡施的肥料、擺在田裡的灑水器和稻草人、今天烏鴉偷吃了哪幾格
const SCHEMA_V23 = `
ALTER TABLE farm_tiles ADD COLUMN fert TEXT;
ALTER TABLE farms ADD COLUMN crow_day TEXT;
ALTER TABLE farms ADD COLUMN crow_spots TEXT;
CREATE TABLE IF NOT EXISTS farm_gear (
  conversation_id INTEGER NOT NULL,
  x INTEGER NOT NULL,
  y INTEGER NOT NULL,
  kind TEXT NOT NULL,
  placed_at INTEGER NOT NULL,
  PRIMARY KEY (conversation_id, x, y)
);
`;

// 家庭留言板：牧場裡寫給家人的小紙條（最多留 NOTE_MAX 則）
const SCHEMA_V24 = `
CREATE TABLE IF NOT EXISTS farm_notes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  conversation_id INTEGER NOT NULL,
  user_id INTEGER NOT NULL,
  text TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_farm_notes ON farm_notes (conversation_id, id);
`;

// 騎馬與放牧：今天放牧了沒、趕回來了沒；馬的名字、愛心、今天摸過了沒、現在誰在騎
const SCHEMA_V25 = `
ALTER TABLE farms ADD COLUMN graze_day TEXT;
ALTER TABLE farms ADD COLUMN graze_back INTEGER NOT NULL DEFAULT 1;
ALTER TABLE farms ADD COLUMN horse_name TEXT;
ALTER TABLE farms ADD COLUMN horse_love INTEGER NOT NULL DEFAULT 0;
ALTER TABLE farms ADD COLUMN horse_pet_day TEXT;
ALTER TABLE farms ADD COLUMN horse_rider INTEGER;
`;

// 鐵匠鋪：鋤頭、澆水壺、鐮刀打到第幾級（0 還沒打、1 銅、2 銀、3 金）；師傅正在打哪一把、哪一天交給他的
const SCHEMA_V26 = `
ALTER TABLE farms ADD COLUMN hoe_tier INTEGER NOT NULL DEFAULT 0;
ALTER TABLE farms ADD COLUMN can_tier INTEGER NOT NULL DEFAULT 0;
ALTER TABLE farms ADD COLUMN sickle_tier INTEGER NOT NULL DEFAULT 0;
ALTER TABLE farms ADD COLUMN smith_tool TEXT;
ALTER TABLE farms ADD COLUMN smith_day TEXT;
`;

// 捕蟲：有沒有捕蟲網；每一批（今天第幾個 2 小時）哪幾隻蟲已經被抓走（或飛走）了
const SCHEMA_V27 = `
ALTER TABLE farms ADD COLUMN net INTEGER NOT NULL DEFAULT 0;
CREATE TABLE IF NOT EXISTS farm_bugs (
  conversation_id INTEGER NOT NULL,
  day TEXT NOT NULL,
  slot INTEGER NOT NULL,
  area TEXT NOT NULL,
  idx INTEGER NOT NULL,
  PRIMARY KEY (conversation_id, day, slot, area, idx)
);
`;

// 信箱：村民寄來的信（key 讓同一封不會寄兩次）、家人寄的信（to_user 寄給誰；全家的信是 NULL）；
// 附的東西誰收了；每個人讀過哪幾封；太舊的收起來（hidden）
const SCHEMA_V28 = `
CREATE TABLE IF NOT EXISTS farm_mail (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  conversation_id INTEGER NOT NULL,
  key TEXT,
  to_user INTEGER,
  from_villager TEXT,
  from_user INTEGER,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  item TEXT,
  qty INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  claimed_by INTEGER,
  claimed_at INTEGER,
  hidden INTEGER NOT NULL DEFAULT 0
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_farm_mail_key ON farm_mail (conversation_id, key);
CREATE INDEX IF NOT EXISTS idx_farm_mail ON farm_mail (conversation_id, id);
CREATE TABLE IF NOT EXISTS farm_mail_read (
  conversation_id INTEGER NOT NULL,
  mail_id INTEGER NOT NULL,
  user_id INTEGER NOT NULL,
  PRIMARY KEY (conversation_id, mail_id, user_id)
);
`;

// ▼ 小遊戲（只有 CIM 有；搬到朋友的版本時整段拿掉）
// 小遊戲頁面：一個聊天室可以同時開好幾桌，每一桌一列，盤面整包存成 JSON（以前放在聊天訊息裡的 games 表留著不動）
const SCHEMA_V30 = `
CREATE TABLE IF NOT EXISTS game_tables (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  conversation_id INTEGER NOT NULL,
  kind TEXT NOT NULL,
  state TEXT NOT NULL,
  created_by INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  invited_at INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_game_tables_conv ON game_tables (conversation_id, updated_at);
`;
const GAME_TABLES_MAX = 30;      // 一個聊天室最多留 30 桌，太久沒人玩的自動收起來
const GAME_INVITE_GAP = 120000;  // 同一桌「在聊天室邀請大家」至少隔 2 分鐘
// ▲ 小遊戲
// 巨大作物（左上角那一格、什麼作物）、今天看過了沒；冬天的雪人（每天一個：堆了幾段、有沒有鼻子）；流星雨的晚上誰許了什麼願
const SCHEMA_V29 = `
ALTER TABLE farms ADD COLUMN giant_day TEXT;
CREATE TABLE IF NOT EXISTS farm_giants (
  conversation_id INTEGER NOT NULL,
  x INTEGER NOT NULL,
  y INTEGER NOT NULL,
  crop TEXT NOT NULL,
  formed_at INTEGER NOT NULL,
  PRIMARY KEY (conversation_id, x, y)
);
CREATE TABLE IF NOT EXISTS farm_snowman (
  conversation_id INTEGER NOT NULL,
  day TEXT NOT NULL,
  parts INTEGER NOT NULL DEFAULT 0,
  nose INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (conversation_id, day)
);
CREATE TABLE IF NOT EXISTS farm_wishes (
  conversation_id INTEGER NOT NULL,
  night TEXT NOT NULL,
  user_id INTEGER NOT NULL,
  wish TEXT NOT NULL,
  PRIMARY KEY (conversation_id, night, user_id)
);
`;

// v31：旅遊行程。原本寫在 SCHEMA_V2 裡，但已經升到 v2 以上的資料庫（例如正式站的 v30）
// 會跳過 V2 而永遠建不出這張表，啟動時查 trips 就失敗、整個聊天室起不來（2026-12-07 事故）。
// 獨立成一版，任何舊資料庫都會補建；只新增表，不動既有資料。
const SCHEMA_V31 = `
CREATE TABLE IF NOT EXISTS trips (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  destination TEXT NOT NULL DEFAULT '',
  start_date TEXT,
  end_date TEXT,
  status TEXT NOT NULL DEFAULT 'ready',
  engine TEXT,
  notice TEXT,
  source_text TEXT NOT NULL DEFAULT '',
  prefs TEXT NOT NULL DEFAULT '',
  form_start TEXT,
  form_days INTEGER,
  plan TEXT,
  notes TEXT NOT NULL DEFAULT '',
  expenses TEXT,
  packing_state TEXT,
  shared INTEGER NOT NULL DEFAULT 0,
  created_by INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_trips_owner ON trips (created_by);
`;

// v32：聊天室旅程（旅程可以屬於某個聊天室，成員都能看、都能編輯）。
// conversation_id：NULL＝個人旅程；plan_rev：行程內容的版本號（兩個人同時改行程時，後送出的會被擋下來重新載入）；
// updated_by：最後修改的人（衝突時告訴使用者是誰改的）。只新增欄位，不動既有資料。
const SCHEMA_V32 = `
ALTER TABLE trips ADD COLUMN conversation_id INTEGER;
ALTER TABLE trips ADD COLUMN plan_rev INTEGER NOT NULL DEFAULT 0;
ALTER TABLE trips ADD COLUMN updated_by INTEGER;
CREATE INDEX IF NOT EXISTS idx_trips_conv ON trips (conversation_id);
`;

// v33：我的行事曆（外部 iCal，例如 LINE 行事曆 bot「匯出」的網址）。
// ext_calendars：每人一份；url 等同整本行事曆的鑰匙，只在伺服器用，不回傳、不進備份。
//   cache＝解析好的行程（JSON）；fetched_at＝最後成功讀到的時間；checked_at＝最後一次去讀（不論成敗）。
// ext_calendar_shares：本人開放給哪些聊天室（成員只看得到標題和時間）。只新增表，不動既有資料。
const SCHEMA_V33 = `
CREATE TABLE IF NOT EXISTS ext_calendars (
  user_id INTEGER PRIMARY KEY,
  url TEXT NOT NULL,
  cache TEXT,
  fetched_at INTEGER,
  checked_at INTEGER,
  error TEXT,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS ext_calendar_shares (
  user_id INTEGER NOT NULL,
  conversation_id INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, conversation_id)
);
CREATE INDEX IF NOT EXISTS idx_extcal_shares_conv ON ext_calendar_shares (conversation_id);
`;
const EXT_CAL_TTL = 10 * 60 * 1000;   // 行程快取 10 分鐘，過了有人打開才重新讀
const EXT_CAL_MIN_GAP = 20 * 1000;    // 手動同步、重新連結：同一人 20 秒內只讀一次
const EXT_CAL_TIMEOUT = 8000;         // 讀行事曆最多等 8 秒
const EXT_CAL_DAYS = 90;              // 聊天室裡顯示今天起 90 天內的行程
const EXT_CAL_LIST_MAX = 80;          // 每份行事曆最多顯示幾筆

// v34：移除家族牧場，刪掉所有牧場的表（資料一併刪除，救不回來）。
// 上面 v7～v29 建牧場表的步驟要留著：全新的資料庫照順序升級時，中間的版本有改到這些表。
const SCHEMA_V34 = `
DROP TABLE IF EXISTS farms;
DROP TABLE IF EXISTS farm_tiles;
DROP TABLE IF EXISTS farm_items;
DROP TABLE IF EXISTS farm_players;
DROP TABLE IF EXISTS farm_animals;
DROP TABLE IF EXISTS farm_friends;
DROP TABLE IF EXISTS farm_mined;
DROP TABLE IF EXISTS farm_dex;
DROP TABLE IF EXISTS farm_machines;
DROP TABLE IF EXISTS farm_pets;
DROP TABLE IF EXISTS farm_stats;
DROP TABLE IF EXISTS farm_weekly;
DROP TABLE IF EXISTS farm_achievements;
DROP TABLE IF EXISTS farm_festival_play;
DROP TABLE IF EXISTS farm_trees;
DROP TABLE IF EXISTS farm_hives;
DROP TABLE IF EXISTS farm_market_play;
DROP TABLE IF EXISTS farm_beauty;
DROP TABLE IF EXISTS farm_cave_mined;
DROP TABLE IF EXISTS farm_cave_chests;
DROP TABLE IF EXISTS farm_foraged;
DROP TABLE IF EXISTS farm_bundles;
DROP TABLE IF EXISTS farm_projects;
DROP TABLE IF EXISTS farm_daily;
DROP TABLE IF EXISTS farm_decos;
DROP TABLE IF EXISTS farm_gear;
DROP TABLE IF EXISTS farm_notes;
DROP TABLE IF EXISTS farm_bugs;
DROP TABLE IF EXISTS farm_mail;
DROP TABLE IF EXISTS farm_mail_read;
DROP TABLE IF EXISTS farm_giants;
DROP TABLE IF EXISTS farm_snowman;
DROP TABLE IF EXISTS farm_wishes;
`;

// 訊息中的網址：http(s):// 或 www. 開頭，遇到空白、引號或中文標點即結束
// （與前端 public/app.js 的 URL_RE / trimUrlTail 保持一致）
const URL_RE = /(?:https?:\/\/|www\.)[^\s<>"'`\u3000、，。！？：；（）「」『』【】《》〈〉…]+/i;

// 去掉黏在網址尾端的英文標點（句號、逗號、右括號…）；
// 成對括號內的右括號保留，例如維基百科的 /wiki/Foo_(bar)
function trimUrlTail(u) {
  for (;;) {
    const last = u[u.length - 1];
    if (!last) return u;
    if ('.,;:!?\'"'.includes(last)) { u = u.slice(0, -1); continue; }
    const open = { ')': '(', ']': '[', '}': '{' }[last];
    if (open && u.split(open).length < u.split(last).length) { u = u.slice(0, -1); continue; }
    return u;
  }
}

// www. 開頭的網址補上 https://
function normalizeUrl(raw) {
  const u = trimUrlTail(raw);
  return /^https?:\/\//i.test(u) ? u : 'https://' + u;
}

// 可安全由伺服器抓取的網址（只允許 http/https；擋 IP、無點主機名、帳密夾帶、內網名稱）
function safeRemoteUrl(str) {
  try {
    const u = new URL(str);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    if (u.username || u.password) return null;
    const host = u.hostname;
    if (!host.includes('.') || /^[\d.]+$/.test(host) || /^\[/.test(host) ||
        /\.(local|localhost|internal|lan|home|arpa)$/i.test(host))
      return null;
    return u.href;
  } catch { return null; }
}

// 訊息中第一個可抓取預覽的網址
function firstHttpUrl(text) {
  const m = String(text).match(URL_RE);
  return m ? safeRemoteUrl(normalizeUrl(m[0])) : null;
}

// 帶逾時的 fetch：外站沒回應時不拖住 Durable Object
async function fetchWithTimeout(url, ms, init) {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), ms);
  try {
    return await fetch(url, { ...init, signal: ac.signal });
  } finally { clearTimeout(timer); }
}

// 自己跟轉址：每一跳都要重新通過 safeRemoteUrl 檢查。
// 交給 fetch 的 redirect:'follow' 只會檢查第一個網址，外站可以用 302 把我們
// 導去內網（例如 http://127.0.0.1/），把不該外流的內容變成聊天室裡的預覽卡。
async function fetchSafeFollow(url, ms, init, maxHops = 3) {
  let current = url;
  for (let hop = 0; ; hop++) {
    const resp = await fetchWithTimeout(current, ms, { ...init, redirect: 'manual' });
    if (![301, 302, 303, 307, 308].includes(resp.status)) return { resp, finalUrl: current };
    const loc = resp.headers.get('location');
    if (!loc) return { resp, finalUrl: current };
    if (hop >= maxHops) throw new HttpError(400, '轉址太多次');
    let next;
    try { next = safeRemoteUrl(new URL(loc, current).href); } catch { next = null; }
    if (!next) throw new HttpError(400, '轉址到不允許的網址');
    current = next;
  }
}

// 最多讀取 max 位元組後就取消串流（不把整個大檔載入記憶體）
async function readCapped(body, max) {
  const reader = body.getReader();
  const chunks = [];
  let size = 0;
  while (size < max) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    size += value.byteLength;
  }
  try { await reader.cancel(); } catch {}
  const out = new Uint8Array(size);
  let off = 0;
  for (const c of chunks) { out.set(c, off); off += c.byteLength; }
  return out;
}

function htmlDecode(str) {
  const named = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
  return str.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (x, k) => {
    if (k[0] === '#') {
      const code = k[1] === 'x' || k[1] === 'X' ? parseInt(k.slice(2), 16) : parseInt(k.slice(1), 10);
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : x;
    }
    return named[k.toLowerCase()] ?? x;
  });
}

function ogTag(html, prop) {
  const re = new RegExp(`<meta\\s[^>]*?(?:property|name)\\s*=\\s*["']?${prop.replace(/[.:]/g, '\\$&')}["'\\s][^>]*>`, 'gi');
  let m;
  while ((m = re.exec(html))) {
    const c = m[0].match(/content\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/i);
    const v = c && (c[1] ?? c[2] ?? c[3]);
    if (v && v.trim()) return htmlDecode(v).trim();
  }
  return null;
}

// 依序嘗試多個 meta 名稱，回傳第一個有值的
function metaOf(html, names) {
  for (const n of names) {
    const v = ogTag(html, n);
    if (v) return v;
  }
  return null;
}

// 從 content-type 或 HTML <meta charset> 取得編碼；Workers 的 TextDecoder 支援 big5/gbk 等
function pickCharset(ctype, headBytes) {
  const fromHeader = ctype.match(/charset=["']?([\w-]+)/i);
  if (fromHeader) return fromHeader[1];
  const ascii = new TextDecoder('latin1').decode(headBytes.subarray(0, 4096));
  const fromMeta = ascii.match(/<meta[^>]+charset=["']?([\w-]+)/i);
  return fromMeta ? fromMeta[1] : 'utf-8';
}

// 把 data:image/jpeg;base64,xxxx 拆成 { mime, bytes }；格式不符回傳 null
// 解碼用一般迴圈：Uint8Array.from(字串, 回呼) 對每個位元組呼叫一次函式，
// 一張 450KB 的照片要 37ms，迴圈只要 2ms 多，結果完全相同。
function parseDataUrl(str) {
  const m = /^data:([a-z]+\/[a-z0-9.+-]+);base64,(.*)$/is.exec(str || '');
  if (!m) return null;
  try {
    const bin = atob(m[2]);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return { mime: m[1].toLowerCase(), bytes };
  } catch { return null; }
}

// 只看開頭判斷是不是可以走 /api/media 的照片／語音。列訊息時用這個，
// 不要整張解碼 —— 解碼 30 張照片要 1.3 秒 CPU，只看開頭不到 0.01ms。
const isMediaDataUrl = (str) => /^data:(image|audio)\/[a-z0-9.+-]+;base64,/i.test(str || '');

// 將 base64url 字串解回位元組；格式不合回傳 null
function fromB64url(str) {
  try {
    const b64 = str.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (str.length % 4)) % 4);
    return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  } catch { return null; }
}

const pubMessage = (row) => ({
  id: row.id,
  conversationId: row.conversation_id,
  senderId: row.sender_id,
  type: row.type,
  content: row.deleted ? '' : row.content,
  createdAt: row.created_at,
  deleted: !!row.deleted,
  replyTo: row.reply_to || null,
  meta: row.deleted || !row.meta ? null : JSON.parse(row.meta),
});

// 聊天室清單只需要「[圖片]」「[語音訊息]」這種一行預覽，不必把整包 data URL
// 一起送。原本一個結尾是圖片的聊天室，光清單就要傳幾百 KB。
const HEAVY_TYPES = new Set(['image', 'audio']);
const pubMessageLite = (row) => {
  const m = pubMessage(row);
  if (HEAVY_TYPES.has(m.type)) m.content = '';
  return m;
};

const b64url = (buf) =>
  btoa(String.fromCharCode(...new Uint8Array(buf)))
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const b64urlJson = (obj) => b64url(new TextEncoder().encode(JSON.stringify(obj)));

// 各訊息類型在清單與引用中的簡短預覽
function previewOf(row) {
  if (row.deleted) return '已收回訊息';
  if (row.type === 'image') return '[圖片]';
  if (row.type === 'sticker')
    return row.content.startsWith('sid:') ? '[貼圖]' : '[貼圖] ' + row.content;
  if (row.type === 'audio') return '[語音訊息]';
  if (row.type === 'poll') {
    try { return '[投票] ' + JSON.parse(row.content).q; } catch { return '[投票]'; }
  }
  // 小遊戲已移除，但以前開過的遊戲訊息還留在資料庫裡
  if (row.type === 'game') return '[小遊戲]';
  return String(row.content).slice(0, 60);
}

export { firstHttpUrl, trimUrlTail, normalizeUrl, safeRemoteUrl, ogTag, metaOf, pickCharset, fromB64url };

export class ChatServer {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
    this.sql = ctx.storage.sql;
    ctx.blockConcurrencyWhile(async () => {
      this.sql.exec(SCHEMA);
      const v = Number(this.getSetting('schema_version') || 1);
      if (v < 2) {
        this.sql.exec(SCHEMA_V2);
        this.setSetting('schema_version', '2');
      }
      if (v < 3) {
        this.sql.exec(SCHEMA_V3);
        this.setSetting('schema_version', '3');
      }
      if (v < 4) {
        this.sql.exec(SCHEMA_V4);
        this.setSetting('schema_version', '4');
      }
      if (v < 6) {
        this.sql.exec(SCHEMA_V6);
        this.setSetting('schema_version', '6');
      }
      if (v < 7) {
        this.sql.exec(SCHEMA_V7);
        this.setSetting('schema_version', '7');
      }
      if (v < 8) {
        this.sql.exec(SCHEMA_V8);
        this.setSetting('schema_version', '8');
      }
      if (v < 9) {
        this.sql.exec(SCHEMA_V9);
        this.setSetting('schema_version', '9');
      }
      if (v < 10) {
        this.sql.exec(SCHEMA_V10);
        this.setSetting('schema_version', '10');
      }
      if (v < 11) {
        this.sql.exec(SCHEMA_V11);
        this.setSetting('schema_version', '11');
      }
      if (v < 12) {
        this.sql.exec(SCHEMA_V12);
        this.setSetting('schema_version', '12');
      }
      if (v < 13) {
        this.sql.exec(SCHEMA_V13);
        this.setSetting('schema_version', '13');
      }
      if (v < 14) {
        this.sql.exec(SCHEMA_V14);
        this.setSetting('schema_version', '14');
      }
      if (v < 15) {
        this.sql.exec(SCHEMA_V15);
        this.setSetting('schema_version', '15');
      }
      if (v < 16) {
        this.sql.exec(SCHEMA_V16);
        this.setSetting('schema_version', '16');
      }
      if (v < 17) {
        this.sql.exec(SCHEMA_V17);
        this.setSetting('schema_version', '17');
      }
      if (v < 18) {
        this.sql.exec(SCHEMA_V18);
        this.setSetting('schema_version', '18');
      }
      if (v < 19) {
        this.sql.exec(SCHEMA_V19);
        this.setSetting('schema_version', '19');
      }
      if (v < 20) {
        this.sql.exec(SCHEMA_V20);
        this.setSetting('schema_version', '20');
      }
      if (v < 21) {
        this.sql.exec(SCHEMA_V21);
        this.setSetting('schema_version', '21');
      }
      if (v < 22) {
        this.sql.exec(SCHEMA_V22);
        this.setSetting('schema_version', '22');
      }
      if (v < 23) {
        this.sql.exec(SCHEMA_V23);
        this.setSetting('schema_version', '23');
      }
      if (v < 24) {
        this.sql.exec(SCHEMA_V24);
        this.setSetting('schema_version', '24');
      }
      if (v < 25) {
        this.sql.exec(SCHEMA_V25);
        this.setSetting('schema_version', '25');
      }
      if (v < 26) {
        this.sql.exec(SCHEMA_V26);
        this.setSetting('schema_version', '26');
      }
      if (v < 27) {
        this.sql.exec(SCHEMA_V27);
        this.setSetting('schema_version', '27');
      }
      if (v < 28) {
        this.sql.exec(SCHEMA_V28);
        this.setSetting('schema_version', '28');
      }
      if (v < 29) {
        this.sql.exec(SCHEMA_V29);
        this.setSetting('schema_version', '29');
      }
      // ▼ 小遊戲（只有 CIM 有；搬到朋友的版本時整段拿掉）
      if (v < 30) {
        this.sql.exec(SCHEMA_V30);
        this.setSetting('schema_version', '30');
      }
      // ▲ 小遊戲
      if (v < 31) {
        this.sql.exec(SCHEMA_V31);
        this.setSetting('schema_version', '31');
      }
      if (v < 32) {
        this.sql.exec(SCHEMA_V32);
        this.setSetting('schema_version', '32');
      }
      if (v < 33) {
        this.sql.exec(SCHEMA_V33);
        this.setSetting('schema_version', '33');
      }
      if (v < 34) {
        this.sql.exec(SCHEMA_V34);
        this.setSetting('schema_version', '34');
      }
      // 旅程表後來加的欄位：舊資料庫補上（CREATE TABLE IF NOT EXISTS 不會改到已存在的表）
      const tripCols = this.sql.exec(`SELECT * FROM trips LIMIT 0`).columnNames;
      for (const [col, type] of [['form_start', 'TEXT'], ['form_days', 'INTEGER'], ['expenses', 'TEXT'], ['packing_state', 'TEXT']]) {
        if (!tripCols.includes(col)) this.sql.exec(`ALTER TABLE trips ADD COLUMN ${col} ${type}`);
      }
    });
    // 心跳不喚醒 DO：客戶端送 "ping"，執行環境自動回 "pong"
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  async fetch(request) {
    let response;
    try {
      response = await this.route(request, new URL(request.url));
    } catch (e) {
      if (e instanceof HttpError) {
        response = json({ error: e.message }, e.status);
      } else {
        console.error('unhandled error:', e && (e.stack || e.message || e));
        response = json({ error: '伺服器發生錯誤，請稍後再試' }, 500);
      }
    }
    // workerd 要求 request body 被消耗；沒讀完就回應會拋出
    // "Can't read from request stream after response has been sent"。
    // 用 arrayBuffer() 實際讀完，讓 Worker→DO 代理兩端的串流都被吸乾
    if (request.body && !request.bodyUsed) {
      try { await request.arrayBuffer(); } catch {}
    }
    return response;
  }

  // ---------- 路由 ----------

  async route(request, url) {
    const { pathname } = url;
    const method = request.method;
    let m;

    if (pathname === '/ws') return this.handleWs(request);

    // 公開端點
    if (method === 'GET' && pathname === '/api/app-info') return this.appInfo();
    if (method === 'GET' && pathname === '/api/link-image') return this.serveLinkImage(request, url);
    // 圖片／語音：<img>、<audio> 帶不了登入權杖，改以簽章網址取用（授權仍每次重查）
    if (method === 'GET' && (m = pathname.match(/^\/api\/media\/(\d+)$/)))
      return this.serveMedia(request, url, +m[1]);
    if (method === 'POST' && pathname === '/api/register') return this.register(request);
    if (method === 'POST' && pathname === '/api/login') return this.login(request);

    // 其餘皆需登入
    const me = this.requireAuth(request);

    if (method === 'POST' && pathname === '/api/logout') return this.logout(me);
    if (method === 'GET' && pathname === '/api/me') return json({ user: pubUser(me) });
    if (method === 'PATCH' && pathname === '/api/me') return this.updateMe(request, me);
    if (method === 'POST' && pathname === '/api/me/password') return this.changePassword(request, me);
    if (method === 'GET' && pathname === '/api/users') return this.listUsers(me);
    if (method === 'GET' && pathname === '/api/conversations') return this.listConversations(me);
    if (method === 'POST' && pathname === '/api/conversations') return this.createConversation(request, me);
    if (method === 'GET' && pathname === '/api/search') return this.search(url, me);

    if (method === 'GET' && pathname === '/api/push/key') return this.pushKey();
    if (method === 'POST' && pathname === '/api/push/subscribe') return this.pushSubscribe(request, me);
    if (method === 'POST' && pathname === '/api/push/unsubscribe') return this.pushUnsubscribe(request, me);

    // ▼ 小遊戲（只有 CIM 有；搬到朋友的版本時整段拿掉）
    if ((m = pathname.match(/^\/api\/games\/(\d+)$/))) {
      if (method === 'GET') return this.gameList(me, +m[1]);
      if (method === 'POST') return this.gameCreate(request, me, +m[1]);
    }
    if ((m = pathname.match(/^\/api\/games\/(\d+)\/(\d+)$/))) {
      if (method === 'POST') return this.gameTableAction(request, me, +m[1], +m[2]);
      if (method === 'DELETE') return this.gameTableDelete(me, +m[1], +m[2]);
    }
    // ▲ 小遊戲
    if (pathname === '/api/shopping') {
      if (method === 'GET') return this.listShopping();
      if (method === 'POST') return this.addShopping(request, me);
    }
    if ((m = pathname.match(/^\/api\/shopping\/(\d+)$/))) {
      if (method === 'PATCH') return this.toggleShopping(request, me, +m[1]);
      if (method === 'DELETE') return this.deleteShopping(me, +m[1]);
    }
    if (pathname === '/api/events') {
      if (method === 'GET') return this.listEvents();
      if (method === 'POST') return this.addEvent(request, me);
    }
    if ((m = pathname.match(/^\/api\/events\/(\d+)$/)) && method === 'DELETE')
      return this.deleteEvent(me, +m[1]);

    // 我的行事曆（外部 iCal）：本人連結／同步／取消；聊天室裡看行程、開放給成員
    if (pathname === '/api/ext-calendar') {
      if (method === 'GET') return json(this.extCalState(me));
      if (method === 'PUT') return this.setExtCal(request, me);
      if (method === 'DELETE') return this.deleteExtCal(me);
    }
    if (method === 'POST' && pathname === '/api/ext-calendar/refresh') return this.refreshExtCalNow(me);
    if ((m = pathname.match(/^\/api\/conversations\/(\d+)\/ext-calendar$/))) {
      if (method === 'GET') return this.convExtCalendars(me, +m[1]);
      if (method === 'PUT') return this.setExtCalShare(request, me, +m[1]);
    }

    if (pathname === '/api/trips') {
      if (method === 'GET') return this.listTrips(me);
      if (method === 'POST') return this.createTrip(request, me);
    }
    if (pathname === '/api/trips/batch' && method === 'POST') return this.createTripsBatch(request, me);
    if ((m = pathname.match(/^\/api\/trips\/(\d+)$/))) {
      if (method === 'GET') return this.getTrip(me, +m[1]);
      if (method === 'PATCH') return this.updateTrip(request, me, +m[1]);
      if (method === 'DELETE') return this.deleteTrip(me, +m[1]);
    }
    if ((m = pathname.match(/^\/api\/trips\/(\d+)\/replan$/)) && method === 'POST')
      return this.replanTrip(request, me, +m[1]);

    if ((m = pathname.match(/^\/api\/conversations\/(\d+)\/messages$/))) {
      if (method === 'GET') return this.listMessages(url, me, +m[1]);
      if (method === 'POST') return this.postMessage(request, me, +m[1]);
    }
    if ((m = pathname.match(/^\/api\/conversations\/(\d+)\/read$/)) && method === 'POST')
      return this.markRead(request, me, +m[1]);
    if ((m = pathname.match(/^\/api\/conversations\/(\d+)\/typing$/)) && method === 'POST')
      return this.typing(me, +m[1]);
    if ((m = pathname.match(/^\/api\/conversations\/(\d+)\/members$/)) && method === 'POST')
      return this.addMembers(request, me, +m[1]);
    if ((m = pathname.match(/^\/api\/conversations\/(\d+)\/leave$/)) && method === 'POST')
      return this.leaveGroup(me, +m[1]);
    if ((m = pathname.match(/^\/api\/conversations\/(\d+)$/)) && method === 'PATCH')
      return this.renameGroup(request, me, +m[1]);
    if ((m = pathname.match(/^\/api\/conversations\/(\d+)\/prefs$/)) && method === 'PATCH')
      return this.updateConvPrefs(request, me, +m[1]);
    if (pathname === '/api/stickers') {
      if (method === 'GET') return this.listStickers();
      if (method === 'POST') return this.addSticker(request, me);
    }
    if ((m = pathname.match(/^\/api\/stickers\/(\d+)$/)) && method === 'DELETE')
      return this.deleteSticker(me, +m[1]);
    if ((m = pathname.match(/^\/api\/messages\/(\d+)\/unsend$/)) && method === 'POST')
      return this.unsend(me, +m[1]);
    if ((m = pathname.match(/^\/api\/messages\/(\d+)\/react$/)) && method === 'POST')
      return this.react(request, me, +m[1]);
    if ((m = pathname.match(/^\/api\/messages\/(\d+)\/vote$/)) && method === 'POST')
      return this.vote(request, me, +m[1]);
    if ((m = pathname.match(/^\/api\/conversations\/(\d+)\/pin$/)) && method === 'POST')
      return this.pinMessage(request, me, +m[1]);
    if ((m = pathname.match(/^\/api\/admin\/users\/(\d+)$/)) && method === 'DELETE') {
      this.requireAdmin(me);
      return this.removeUser(me, +m[1]);
    }
    if ((m = pathname.match(/^\/api\/admin\/users\/(\d+)\/reset-password$/)) && method === 'POST') {
      this.requireAdmin(me);
      return this.resetPassword(+m[1]);
    }

    if (pathname === '/api/admin/settings') {
      this.requireAdmin(me);
      if (method === 'GET')
        return json({ inviteCode: this.getSetting('invite_code'), privacyContacts: this.privacyOn() });
      if (method === 'PATCH') return this.updateAdminSettings(request);
    }
    if (method === 'GET' && pathname === '/api/admin/export') {
      this.requireAdmin(me);
      return this.exportData(url);
    }

    throw new HttpError(404, '找不到這個端點');
  }

  async readJson(request, maxBytes = 900000) {
    const text = await request.text();
    if (text.length > maxBytes) throw new HttpError(413, '傳送的內容太大');
    try {
      return JSON.parse(text || '{}');
    } catch {
      throw new HttpError(400, '請求格式錯誤');
    }
  }

  // ---------- 認證 ----------

  requireAuth(request) {
    const auth = request.headers.get('Authorization') || '';
    const token = auth.startsWith('Bearer ') ? auth.slice(7) : null;
    const user = this.userByToken(token);
    if (!user) throw new HttpError(401, '請重新登入');
    return user;
  }

  requireAdmin(me) {
    if (!me.is_admin) throw new HttpError(403, '需要管理員權限');
  }

  userByToken(token) {
    if (!token || token.length > 200) return null;
    const row = this.sql
      .exec(
        `SELECT u.*, s.token AS session_token, s.last_seen AS session_seen
         FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ?`,
        token)
      .toArray()[0];
    if (!row || row.disabled) return null;
    const now = Date.now();
    if (now - row.session_seen > SESSION_TTL) {
      this.sql.exec(`DELETE FROM sessions WHERE token = ?`, token);
      return null;
    }
    if (now - row.session_seen > 1000 * 60 * 60)
      this.sql.exec(`UPDATE sessions SET last_seen = ? WHERE token = ?`, now, token);
    return row;
  }

  createSession(userId) {
    const token = randomHex(32);
    const now = Date.now();
    this.sql.exec(
      `INSERT INTO sessions (token, user_id, created_at, last_seen) VALUES (?, ?, ?, ?)`,
      token, userId, now, now);
    this.sql.exec(`DELETE FROM sessions WHERE last_seen < ?`, now - SESSION_TTL);
    return token;
  }

  getSetting(key) {
    const row = this.sql.exec(`SELECT value FROM settings WHERE key = ?`, key).toArray()[0];
    return row ? row.value : null;
  }

  setSetting(key, value) {
    if (value === null)
      this.sql.exec(`DELETE FROM settings WHERE key = ?`, key);
    else
      this.sql.exec(
        `INSERT INTO settings (key, value) VALUES (?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value`, key, value);
  }

  userCount() {
    return this.sql.exec(`SELECT COUNT(*) AS c FROM users`).one().c;
  }

  appInfo() {
    const count = this.userCount();
    const inviteCode = this.getSetting('invite_code');
    return json({
      name: 'CHAT',
      firstRun: count === 0,
      registrationOpen: count === 0 || !!inviteCode,
    });
  }

  async register(request) {
    const body = await this.readJson(request, 20000);
    const username = String(body.username || '').trim().toLowerCase();
    const password = String(body.password || '');
    let displayName = String(body.displayName || '').trim();

    if (!/^[a-z0-9_]{3,20}$/.test(username))
      throw new HttpError(400, '帳號需為 3–20 個小寫英文字母、數字或底線');
    if (password.length < 6 || password.length > 200)
      throw new HttpError(400, '密碼至少需要 6 個字元');
    if (!displayName) displayName = username;
    if ([...displayName].length > 30) throw new HttpError(400, '暱稱最長 30 個字');

    const count = this.userCount();
    if (count > 0) {
      const ip = request.headers.get('CF-Connecting-IP') || 'local';
      if (this.guardLocked('register', ip))
        throw new HttpError(429, '嘗試次數過多，請 15 分鐘後再試');
      const invite = this.getSetting('invite_code');
      if (!invite) throw new HttpError(403, '目前未開放註冊，請聯絡管理員');
      if (!timingSafeEqual(String(body.inviteCode || '').trim(), invite)) {
        this.guardFail('register', ip, 5, 1000 * 60 * 15);
        throw new HttpError(403, '邀請碼不正確');
      }
      this.guardClear('register', ip);
    }
    if (this.sql.exec(`SELECT id FROM users WHERE username = ?`, username).toArray().length)
      throw new HttpError(409, '這個帳號已經有人使用了');

    const salt = randomHex(16);
    const hash = await hashPassword(password, salt);
    const color = AVATAR_COLORS[Math.floor(Math.random() * AVATAR_COLORS.length)];
    const now = Date.now();
    const row = this.sql
      .exec(
        `INSERT INTO users (username, display_name, password_hash, salt, avatar_color, is_admin, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING *`,
        username, displayName, hash, salt, color, count === 0 ? 1 : 0, now)
      .one();

    // 新成員自動與管理員建立 1 對 1 聊天室，讓親友一進來就找得到你
    if (count > 0) {
      const admin = this.sql
        .exec(`SELECT id FROM users WHERE is_admin = 1 ORDER BY id LIMIT 1`).toArray()[0];
      if (admin && admin.id !== row.id) {
        this.ensureDm(row.id, admin.id);
        this.sendToUsers([admin.id], { type: 'conversations-changed' });
      }
    }

    this.sendToUsers(this.audienceOf(row), { type: 'user', user: pubUser(row) });
    const token = this.createSession(row.id);
    return json({ token, user: pubUser(row) });
  }

  async login(request) {
    const body = await this.readJson(request, 20000);
    const username = String(body.username || '').trim().toLowerCase();
    const password = String(body.password || '');
    const now = Date.now();

    if (this.guardLocked('login', username, now))
      throw new HttpError(429, '嘗試次數過多，請 10 分鐘後再試');

    const row = this.sql.exec(`SELECT * FROM users WHERE username = ?`, username).toArray()[0];
    const hash = row ? await hashPassword(password, row.salt) : null;
    if (!row || !timingSafeEqual(hash, row.password_hash)) {
      this.guardFail('login', username, 8, 1000 * 60 * 10, now);
      throw new HttpError(401, '帳號或密碼錯誤');
    }
    this.guardClear('login', username);
    if (row.disabled) throw new HttpError(403, '這個帳號已被管理員停用');
    const token = this.createSession(row.id);
    return json({ token, user: pubUser(row) });
  }

  logout(me) {
    this.sql.exec(`DELETE FROM sessions WHERE token = ?`, me.session_token);
    return json({ ok: true });
  }

  async updateMe(request, me) {
    const body = await this.readJson(request, MAX_AVATAR + 20000);
    const sets = [];
    const args = [];

    if (body.displayName !== undefined) {
      const name = String(body.displayName).trim();
      if (!name || [...name].length > 30) throw new HttpError(400, '暱稱需為 1–30 個字');
      sets.push('display_name = ?');
      args.push(name);
    }
    if (body.statusMessage !== undefined) {
      const s = String(body.statusMessage).trim();
      if ([...s].length > 100) throw new HttpError(400, '狀態消息最長 100 個字');
      sets.push('status_message = ?');
      args.push(s);
    }
    if (body.avatar !== undefined) {
      if (body.avatar === null) {
        sets.push('avatar = NULL');
      } else {
        const a = String(body.avatar);
        if (!a.startsWith('data:image/') || a.length > MAX_AVATAR)
          throw new HttpError(400, '頭像圖片格式不符或太大');
        sets.push('avatar = ?');
        args.push(a);
      }
    }
    if (!sets.length) throw new HttpError(400, '沒有要更新的欄位');

    const row = this.sql
      .exec(`UPDATE users SET ${sets.join(', ')} WHERE id = ? RETURNING *`, ...args, me.id)
      .one();
    this.sendToUsers(this.audienceOf(row), { type: 'user', user: pubUser(row) });
    return json({ user: pubUser(row) });
  }

  async changePassword(request, me) {
    const body = await this.readJson(request, 20000);
    const oldHash = await hashPassword(String(body.oldPassword || ''), me.salt);
    if (!timingSafeEqual(oldHash, me.password_hash))
      throw new HttpError(403, '目前密碼不正確');
    const next = String(body.newPassword || '');
    if (next.length < 6 || next.length > 200)
      throw new HttpError(400, '新密碼至少需要 6 個字元');
    const salt = randomHex(16);
    const hash = await hashPassword(next, salt);
    this.sql.exec(`UPDATE users SET password_hash = ?, salt = ? WHERE id = ?`, hash, salt, me.id);
    // 密碼變更後，其他裝置的登入全部失效
    this.sql.exec(
      `DELETE FROM sessions WHERE user_id = ? AND token != ?`, me.id, me.session_token);
    return json({ ok: true });
  }

  // ---------- 成員可見性 ----------
  // 規則：管理員看得到所有人；一般成員只看得到「管理員」與「跟自己同一個聊天室的人」。
  // 親友之間若沒被管理員拉進同一個群組，彼此完全看不到對方的帳號。

  adminIds() {
    return this.sql.exec(`SELECT id FROM users WHERE is_admin = 1`).toArray().map((r) => r.id);
  }

  // 與 userId 同在任一聊天室的其他成員 id
  coMemberIds(userId) {
    return this.sql
      .exec(
        `SELECT DISTINCT m2.user_id AS id FROM members m1
         JOIN members m2 ON m2.conversation_id = m1.conversation_id
         WHERE m1.user_id = ? AND m2.user_id != ?`, userId, userId)
      .toArray()
      .map((r) => r.id);
  }

  // me 看得到的使用者 id 集合；管理員回傳 null 代表「全部」
  // 管理員設定「好友名單隱私」：開啟（預設）時親友只看得到管理員與同群組成員；關閉則全部互相可見
  privacyOn() {
    return this.getSetting('privacy_contacts') !== '0';
  }

  // me 看得見哪些使用者；null 代表全部
  visibleUserIds(me) {
    if (me.is_admin || !this.privacyOn()) return null;
    return new Set([me.id, ...this.adminIds(), ...this.coMemberIds(me.id)]);
  }

  canSee(me, userId) {
    if (me.is_admin || userId === me.id) return true;
    const visible = this.visibleUserIds(me);
    return !visible || visible.has(userId);
  }

  // 哪些人看得到 userRow（決定 'user' 即時事件要推播給誰）
  audienceOf(userRow) {
    if (userRow.is_admin || !this.privacyOn())
      return this.sql.exec(`SELECT id FROM users`).toArray().map((r) => r.id);
    return [...new Set([userRow.id, ...this.adminIds(), ...this.coMemberIds(userRow.id)])];
  }

  // id → 暱稱（購物清單／行事曆為全家共用，建立者可能不在對方的可見名單內，所以直接附上名字）
  userNames() {
    const map = new Map();
    for (const r of this.sql.exec(`SELECT id, display_name FROM users`).toArray())
      map.set(r.id, r.display_name);
    return map;
  }

  listUsers(me) {
    const rows = this.sql.exec(`SELECT * FROM users ORDER BY created_at`).toArray();
    const visible = this.visibleUserIds(me);
    const list = visible ? rows.filter((r) => visible.has(r.id)) : rows;
    return json({ users: list.map(pubUser) });
  }

  // ---------- 聊天室 ----------

  memberOf(conversationId, userId) {
    return this.sql
      .exec(
        `SELECT * FROM members WHERE conversation_id = ? AND user_id = ?`,
        conversationId, userId)
      .toArray()[0];
  }

  requireMember(conversationId, userId) {
    const conv = this.sql
      .exec(`SELECT * FROM conversations WHERE id = ?`, conversationId).toArray()[0];
    if (!conv || !this.memberOf(conversationId, userId))
      throw new HttpError(404, '找不到這個聊天室，或你不是它的成員');
    return conv;
  }

  memberIds(conversationId) {
    return this.sql
      .exec(`SELECT user_id FROM members WHERE conversation_id = ?`, conversationId)
      .toArray()
      .map((r) => r.user_id);
  }

  convFor(conv, userId) {
    const memberRows = this.sql
      .exec(
        `SELECT user_id, last_read_id, pinned, wallpaper FROM members WHERE conversation_id = ?`,
        conv.id)
      .toArray();
    const members = memberRows.map((r) => ({ userId: r.user_id, lastReadId: r.last_read_id }));
    const mineRow = memberRows.find((r) => r.user_id === userId);
    const last = this.sql
      .exec(
        `SELECT * FROM messages WHERE conversation_id = ? ORDER BY id DESC LIMIT 1`, conv.id)
      .toArray()[0];
    const mine = members.find((x) => x.userId === userId);
    const unread = mine
      ? this.sql
          .exec(
            `SELECT COUNT(*) AS c FROM messages
             WHERE conversation_id = ? AND id > ? AND sender_id != ?`,
            conv.id, mine.lastReadId, userId)
          .one().c
      : 0;
    return {
      id: conv.id,
      type: conv.type,
      name: conv.name,
      createdBy: conv.created_by,
      createdAt: conv.created_at,
      pinnedMessageId: conv.pinned_message_id || null,
      avatar: conv.avatar || null,
      pinnedChat: mineRow ? !!mineRow.pinned : false,
      wallpaper: (mineRow && mineRow.wallpaper) || null,
      members,
      lastMessage: last ? pubMessageLite(last) : null,
      lastActivity: last ? last.created_at : conv.created_at,
      unread,
    };
  }

  listConversations(me) {
    const rows = this.sql
      .exec(
        `SELECT c.* FROM conversations c
         JOIN members m ON m.conversation_id = c.id WHERE m.user_id = ?`, me.id)
      .toArray();
    const list = rows.map((c) => this.convFor(c, me.id));
    list.sort((a, b) => (b.pinnedChat - a.pinnedChat) || (b.lastActivity - a.lastActivity));
    return json({ conversations: list });
  }

  ensureDm(a, b) {
    const key = `dm:${Math.min(a, b)}:${Math.max(a, b)}`;
    const existing = this.sql
      .exec(`SELECT * FROM conversations WHERE dm_key = ?`, key).toArray()[0];
    if (existing) return existing;
    const now = Date.now();
    return this.ctx.storage.transactionSync(() => {
      const conv = this.sql
        .exec(
          `INSERT INTO conversations (type, dm_key, created_by, created_at)
           VALUES ('dm', ?, ?, ?) RETURNING *`, key, a, now)
        .one();
      for (const uid of new Set([a, b]))
        this.sql.exec(
          `INSERT INTO members (conversation_id, user_id, joined_at) VALUES (?, ?, ?)`,
          conv.id, uid, now);
      return conv;
    });
  }

  async createConversation(request, me) {
    const body = await this.readJson(request, 20000);

    if (body.type === 'dm') {
      const otherId = Number(body.userId);
      const other = this.sql.exec(`SELECT id FROM users WHERE id = ?`, otherId).toArray()[0];
      if (!other) throw new HttpError(404, '找不到這位使用者');
      if (!this.canSee(me, otherId)) throw new HttpError(403, '你無法與這位使用者建立聊天室');
      const conv = this.ensureDm(me.id, otherId);
      if (otherId !== me.id) this.sendToUsers([otherId], { type: 'conversations-changed' });
      return json({ conversation: this.convFor(conv, me.id) });
    }

    if (body.type === 'group') {
      let name = String(body.name || '').trim();
      if (!name) name = '未命名群組';
      if ([...name].length > 30) throw new HttpError(400, '群組名稱最長 30 個字');
      const ids = new Set(
        (Array.isArray(body.memberIds) ? body.memberIds : []).map(Number).filter(Number.isInteger));
      ids.add(me.id);
      if (ids.size < 2) throw new HttpError(400, '請至少選擇一位成員');
      for (const uid of ids) {
        if (!this.sql.exec(`SELECT id FROM users WHERE id = ?`, uid).toArray().length)
          throw new HttpError(404, '有成員不存在，請重新整理後再試');
        if (!this.canSee(me, uid)) throw new HttpError(403, '只能邀請你看得到的成員加入群組');
      }

      const now = Date.now();
      const conv = this.ctx.storage.transactionSync(() => {
        const c = this.sql
          .exec(
            `INSERT INTO conversations (type, name, created_by, created_at)
             VALUES ('group', ?, ?, ?) RETURNING *`, name, me.id, now)
          .one();
        for (const uid of ids)
          this.sql.exec(
            `INSERT INTO members (conversation_id, user_id, joined_at) VALUES (?, ?, ?)`,
            c.id, uid, now);
        return c;
      });
      this.addSystemMessage(conv.id, `${me.display_name} 建立了群組「${name}」`);
      this.sendToUsers([...ids], { type: 'conversations-changed' });
      this.sendToUsers([...ids], { type: 'users-changed' });
      return json({ conversation: this.convFor(conv, me.id) });
    }

    throw new HttpError(400, '不支援的聊天室類型');
  }

  async listMessages(url, me, conversationId) {
    const conv = this.requireMember(conversationId, me.id);
    const before = Number(url.searchParams.get('before')) || null;
    const around = Number(url.searchParams.get('around')) || null;
    const limit = Math.min(Math.max(Number(url.searchParams.get('limit')) || 50, 1), 100);
    let rows;
    let hasMore = false;
    let hasNewer = false;
    if (around) {
      const older = this.sql
        .exec(
          `SELECT * FROM messages WHERE conversation_id = ? AND id <= ?
           ORDER BY id DESC LIMIT ?`, conversationId, around, 26)
        .toArray();
      hasMore = older.length > 25;
      if (hasMore) older.pop();
      older.reverse();
      const newer = this.sql
        .exec(
          `SELECT * FROM messages WHERE conversation_id = ? AND id > ?
           ORDER BY id ASC LIMIT ?`, conversationId, around, 26)
        .toArray();
      hasNewer = newer.length > 25;
      if (hasNewer) newer.pop();
      rows = [...older, ...newer];
    } else if (before) {
      rows = this.sql
        .exec(
          `SELECT * FROM messages WHERE conversation_id = ? AND id < ?
           ORDER BY id DESC LIMIT ?`, conversationId, before, limit + 1)
        .toArray();
      hasMore = rows.length > limit;
      if (hasMore) rows.pop();
      rows.reverse();
    } else {
      rows = this.sql
        .exec(
          `SELECT * FROM messages WHERE conversation_id = ?
           ORDER BY id DESC LIMIT ?`, conversationId, limit + 1)
        .toArray();
      hasMore = rows.length > limit;
      if (hasMore) rows.pop();
      rows.reverse();
    }
    const members = this.sql
      .exec(`SELECT user_id, last_read_id FROM members WHERE conversation_id = ?`, conversationId)
      .toArray()
      .map((r) => ({ userId: r.user_id, lastReadId: r.last_read_id }));
    let pinned = null;
    if (conv.pinned_message_id) {
      const p = this.sql
        .exec(`SELECT * FROM messages WHERE id = ?`, conv.pinned_message_id).toArray()[0];
      if (p && !p.deleted) pinned = (await this.attachExtras([pubMessage(p)], me.id))[0];
    }
    return json({
      conversation: {
        id: conv.id, type: conv.type, name: conv.name,
        pinnedMessageId: conv.pinned_message_id || null,
      },
      messages: await this.attachExtras(rows.map(pubMessage), me.id),
      members,
      hasMore,
      hasNewer,
      pinned,
    });
  }

  // 一次補上訊息的表情回應與投票資料
  // 圖片／語音不再把整包 data URL 塞進訊息裡，只給一個簽給這位收件者的網址。
  // 原本打開一個有 30 張圖的聊天室，一次要傳 18MB。
  async attachExtras(messages, viewerId) {
    if (!messages.length) return messages;
    if (viewerId) {
      await Promise.all(messages.map(async (m) => {
        if (m.deleted || (m.type !== 'image' && m.type !== 'audio')) return;
        // 舊資料若不是標準的 base64 data URL，/api/media 解不開，就維持原樣內嵌
        if (!isMediaDataUrl(m.content)) return;
        m.meta = { ...(m.meta || {}), media: await this.signMedia(m.id, viewerId) };
        m.content = '';
      }));
    }
    const ids = messages.map((m) => m.id);
    const ph = ids.map(() => '?').join(',');
    const reactions = this.sql
      .exec(`SELECT * FROM reactions WHERE message_id IN (${ph}) ORDER BY created_at`, ...ids)
      .toArray();
    const votes = this.sql
      .exec(`SELECT * FROM poll_votes WHERE message_id IN (${ph})`, ...ids)
      .toArray();
    for (const m of messages) {
      const mine = reactions.filter((r) => r.message_id === m.id);
      const byEmoji = new Map();
      for (const r of mine) {
        if (!byEmoji.has(r.emoji)) byEmoji.set(r.emoji, []);
        byEmoji.get(r.emoji).push(r.user_id);
      }
      m.reactions = [...byEmoji.entries()].map(([emoji, users]) => ({ emoji, users }));
      if (m.type === 'poll')
        m.votes = votes.filter((v) => v.message_id === m.id).map((v) => ({ userId: v.user_id, opt: v.opt }));
    }
    return messages;
  }

  // 廣播一則訊息：圖片／語音的網址是按收件者簽的，所以逐一送
  async sendMessageToMembers(conversationId, evType, row) {
    for (const uid of this.memberIds(conversationId)) {
      const message = (await this.attachExtras([pubMessage(row)], uid))[0];
      this.sendToUsers([uid], { type: evType, message });
    }
  }

  // ---------- 失敗次數鎖定（存資料庫，DO 被回收也不會歸零）----------

  guardOf(scope, key) {
    const row = this.sql
      .exec(`SELECT fails, locked_until FROM guards WHERE scope = ? AND key = ?`, scope, key)
      .toArray()[0];
    return row ? { fails: row.fails, lockedUntil: row.locked_until } : { fails: 0, lockedUntil: 0 };
  }

  guardLocked(scope, key, now = Date.now()) {
    return this.guardOf(scope, key).lockedUntil > now;
  }

  // 記一次失敗；累積到 max 次就鎖 lockMs 毫秒並把計數歸零
  guardFail(scope, key, max, lockMs, now = Date.now()) {
    const g = this.guardOf(scope, key);
    g.fails += 1;
    if (g.fails >= max) {
      g.lockedUntil = now + lockMs;
      g.fails = 0;
    }
    this.sql.exec(
      `INSERT INTO guards (scope, key, fails, locked_until, updated_at) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(scope, key) DO UPDATE SET fails = ?, locked_until = ?, updated_at = ?`,
      scope, key, g.fails, g.lockedUntil, now, g.fails, g.lockedUntil, now);
    // 順手清掉一天以上沒動過、也沒在鎖定中的舊資料
    this.sql.exec(
      `DELETE FROM guards WHERE updated_at < ? AND locked_until < ?`, now - DAY, now);
  }

  guardClear(scope, key) {
    this.sql.exec(`DELETE FROM guards WHERE scope = ? AND key = ?`, scope, key);
  }

  reactionsOf(messageId) {
    const rows = this.sql
      .exec(`SELECT * FROM reactions WHERE message_id = ? ORDER BY created_at`, messageId)
      .toArray();
    const byEmoji = new Map();
    for (const r of rows) {
      if (!byEmoji.has(r.emoji)) byEmoji.set(r.emoji, []);
      byEmoji.get(r.emoji).push(r.user_id);
    }
    return [...byEmoji.entries()].map(([emoji, users]) => ({ emoji, users }));
  }

  votesOf(messageId) {
    return this.sql
      .exec(`SELECT * FROM poll_votes WHERE message_id = ?`, messageId)
      .toArray()
      .map((v) => ({ userId: v.user_id, opt: v.opt }));
  }

  async postMessage(request, me, conversationId) {
    this.requireMember(conversationId, me.id);
    const body = await this.readJson(request, MAX_GIF + 100000);
    const type = String(body.type || 'text');
    let content = String(body.content || '');
    const meta = {};

    if (type === 'text') {
      content = content.replace(/\r\n/g, '\n');
      if (!content.trim()) throw new HttpError(400, '訊息不能是空的');
      if (content.length > MAX_TEXT) throw new HttpError(400, '訊息太長了（上限 4000 字）');
    } else if (type === 'image') {
      const isGif = content.startsWith('data:image/gif');
      const cap = isGif ? MAX_GIF : MAX_IMAGE;
      if (!content.startsWith('data:image/') || content.length > cap)
        throw new HttpError(400, isGif ? 'GIF 檔太大（上限約 1.4MB），請選小一點的' : '圖片格式不符或太大');
    } else if (type === 'sticker') {
      if (content.startsWith('sid:')) {
        const sid = Number(content.slice(4));
        const found = Number.isInteger(sid) &&
          this.sql.exec(`SELECT id FROM stickers WHERE id = ?`, sid).toArray().length;
        if (!found) throw new HttpError(400, '貼圖不存在（可能已被刪除）');
      } else if (!content.trim() || content.length > MAX_STICKER) {
        throw new HttpError(400, '貼圖格式不符');
      }
    } else if (type === 'audio') {
      if (!content.startsWith('data:audio/') || content.length > MAX_AUDIO)
        throw new HttpError(400, '語音格式不符或太長');
      const dur = Math.round(Number(body.duration));
      if (!Number.isFinite(dur) || dur < 1 || dur > 180)
        throw new HttpError(400, '語音長度不正確');
      meta.duration = dur;
    } else if (type === 'poll') {
      const q = String((body.poll && body.poll.q) || '').trim();
      const options = (Array.isArray(body.poll && body.poll.options) ? body.poll.options : [])
        .map((o) => String(o).trim())
        .filter(Boolean);
      if (!q || [...q].length > 100) throw new HttpError(400, '投票問題需為 1–100 個字');
      if (options.length < 2 || options.length > 6)
        throw new HttpError(400, '投票選項需為 2–6 個');
      if (options.some((o) => [...o].length > 30))
        throw new HttpError(400, '每個選項最長 30 個字');
      content = JSON.stringify({ q, options });
    } else {
      throw new HttpError(400, '不支援的訊息類型');
    }

    // 回覆／引用：存下被回覆訊息的快照
    const replyTo = Number(body.replyTo) || null;
    if (replyTo) {
      const orig = this.sql
        .exec(`SELECT * FROM messages WHERE id = ? AND conversation_id = ?`, replyTo, conversationId)
        .toArray()[0];
      if (!orig) throw new HttpError(404, '找不到要回覆的訊息');
      if (orig.deleted) throw new HttpError(400, '無法回覆已收回的訊息');
      meta.reply = { id: orig.id, senderId: orig.sender_id, type: orig.type, text: previewOf(orig) };
    }

    const row = this.sql
      .exec(
        `INSERT INTO messages (conversation_id, sender_id, type, content, created_at, reply_to, meta)
         VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING *`,
        conversationId, me.id, type, content, Date.now(),
        replyTo, Object.keys(meta).length ? JSON.stringify(meta) : null)
      .one();
    // 自己送出的訊息視同已讀
    this.sql.exec(
      `UPDATE members SET last_read_id = MAX(last_read_id, ?)
       WHERE conversation_id = ? AND user_id = ?`, row.id, conversationId, me.id);

    // 每位收件者拿到的是簽給自己的圖片網址，所以逐一送出
    await this.sendMessageToMembers(conversationId, 'message', row);
    this.notifyOffline(conversationId, me.id);
    if (type === 'text') {
      const url = firstHttpUrl(content);
      if (url) this.ctx.waitUntil(this.attachLinkPreview(row.id, conversationId, url));
    }
    const message = (await this.attachExtras([pubMessage(row)], me.id))[0];
    return json({ message });
  }

  // 送出含網址的訊息後，背景抓取網頁標題／摘要／縮圖，補進 meta.link 並廣播更新
  async attachLinkPreview(messageId, conversationId, url) {
    try {
      const link = await this.fetchLinkPreview(url);
      if (!link) return;
      const row = this.sql.exec(`SELECT * FROM messages WHERE id = ?`, messageId).toArray()[0];
      if (!row || row.deleted) return;
      const meta = row.meta ? JSON.parse(row.meta) : {};
      meta.link = link;
      this.sql.exec(`UPDATE messages SET meta = ? WHERE id = ?`, JSON.stringify(meta), messageId);
      await this.sendMessageToMembers(
        conversationId, 'message-updated', { ...row, meta: JSON.stringify(meta) });
    } catch (e) {
      console.warn('link preview failed:', url, e && e.message);
    }
  }

  // 抓取網頁並解析 Open Graph／Twitter Card／<title>；沒有標題就不做卡片
  async fetchLinkPreview(url) {
    const { resp, finalUrl: landed } = await fetchSafeFollow(url, 6000, {
      headers: {
        'user-agent': 'Mozilla/5.0 (compatible; CHAT-LinkPreview/1.0; +https://github.com/Shane360129/CIM)',
        accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5',
        'accept-language': 'zh-TW,zh;q=0.9,en;q=0.7',
      },
    });
    const ctype = resp.headers.get('content-type') || '';
    if (!resp.ok || !/text\/html|application\/xhtml/i.test(ctype) || !resp.body) return null;
    const bytes = await readCapped(resp.body, LINK_FETCH_BYTES);
    let html;
    try { html = new TextDecoder(pickCharset(ctype, bytes)).decode(bytes); }
    catch { html = new TextDecoder().decode(bytes); }
    // 只看 <body> 之前的部分即可，避免正文裡的假 meta
    const headEnd = html.search(/<body[\s>]/i);
    const head = headEnd > 0 ? html.slice(0, headEnd) : html;

    let title = metaOf(head, ['og:title', 'twitter:title']);
    if (!title) {
      const t = head.match(/<title[^>]*>([^<]*)<\/title>/i);
      title = t && t[1] ? htmlDecode(t[1]).trim() : null;
    }
    if (!title) return null;
    const desc = metaOf(head, ['og:description', 'twitter:description', 'description']);
    const site = metaOf(head, ['og:site_name', 'application-name']);
    const finalUrl = landed || url;

    // 縮圖：解析相對路徑、只留可安全代理的 http(s) 圖片，並簽章後經由 /api/link-image 供應
    let image = null;
    const rawImg = metaOf(head, ['og:image:secure_url', 'og:image', 'og:image:url', 'twitter:image', 'twitter:image:src']);
    if (rawImg) {
      try {
        const abs = safeRemoteUrl(new URL(rawImg, finalUrl).href);
        if (abs && abs.length <= 2000) image = await this.signLinkImage(abs);
      } catch {}
    }
    return {
      url,
      title: [...title].slice(0, 120).join(''),
      desc: desc ? [...desc.replace(/\s+/g, ' ')].slice(0, 200).join('') : null,
      site: [...(site || new URL(finalUrl).hostname)].slice(0, 60).join(''),
      image,
    };
  }

  // 圖片／語音簽章金鑰（與縮圖代理分開，互不牽連）
  async mediaKey() {
    if (this._mediaKey) return this._mediaKey;
    let secret = this.getSetting('media_secret');
    if (!secret) {
      secret = randomHex(32);
      this.setSetting('media_secret', secret);
    }
    this._mediaKey = await crypto.subtle.importKey(
      'raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
    return this._mediaKey;
  }

  // 圖片／語音的取用網址。<img src> 帶不了登入權杖，所以改用 HMAC 簽章，
  // 並把收件者綁進簽章裡；到期時間以「天」對齊，同一個人一整天拿到的網址
  // 都一樣，瀏覽器才快取得住（不然每次列訊息都會重抓一次圖）。
  async signMedia(messageId, userId) {
    const exp = (Math.floor(Date.now() / DAY) + MEDIA_TTL_DAYS) * DAY;
    const sig = await crypto.subtle.sign(
      'HMAC', await this.mediaKey(), new TextEncoder().encode(`${messageId}.${userId}.${exp}`));
    return `/api/media/${messageId}?u=${userId}&e=${exp}&s=${b64url(sig)}`;
  }

  // 供應訊息裡的圖片／語音。簽章只說明「這個網址指向哪一則訊息、是簽給誰的」，
  // 真正的授權仍然每次重新檢查：帳號還在、沒被停用、而且現在仍是該聊天室的成員。
  // 所以把人移出聊天室或停用帳號之後，舊網址會立刻失效。
  async serveMedia(request, url, messageId) {
    const uid = Number(url.searchParams.get('u'));
    const exp = Number(url.searchParams.get('e'));
    const sigBytes = fromB64url(url.searchParams.get('s') || '');
    if (!Number.isInteger(uid) || !Number.isFinite(exp) || !sigBytes || sigBytes.length !== 32)
      throw new HttpError(403, '簽章無效');
    if (exp < Date.now()) throw new HttpError(403, '網址已過期，請重新整理');
    const ok = await crypto.subtle.verify(
      'HMAC', await this.mediaKey(), sigBytes, new TextEncoder().encode(`${messageId}.${uid}.${exp}`));
    if (!ok) throw new HttpError(403, '簽章無效');

    const row = this.sql
      .exec(`SELECT * FROM messages WHERE id = ?`, messageId).toArray()[0];
    if (!row || row.deleted || (row.type !== 'image' && row.type !== 'audio'))
      throw new HttpError(404, '找不到這個檔案');
    const user = this.sql
      .exec(`SELECT id, disabled FROM users WHERE id = ?`, uid).toArray()[0];
    if (!user || user.disabled) throw new HttpError(403, '沒有權限');
    const member = this.sql
      .exec(`SELECT 1 AS ok FROM members WHERE conversation_id = ? AND user_id = ?`,
        row.conversation_id, uid).toArray()[0];
    if (!member) throw new HttpError(403, '沒有權限');

    const parsed = parseDataUrl(row.content);
    if (!parsed) throw new HttpError(404, '找不到這個檔案');
    const prefix = row.type === 'image' ? 'image/' : 'audio/';
    if (!parsed.mime.startsWith(prefix)) throw new HttpError(404, '找不到這個檔案');

    return new Response(parsed.bytes, {
      headers: {
        'content-type': parsed.mime,
        // 訊息內容不會變，簽章網址本身就帶版本資訊，可以放心長快取
        'cache-control': 'private, max-age=604800, immutable',
        'content-length': String(parsed.bytes.byteLength),
        'x-content-type-options': 'nosniff',
        'content-security-policy': "default-src 'none'",
        'content-disposition': 'inline',
      },
    });
  }

  // 縮圖代理簽章金鑰：首次使用時隨機產生並存入 settings，之後所有實例共用
  async linkImageKey() {
    if (this._linkImageKey) return this._linkImageKey;
    let secret = this.getSetting('link_image_secret');
    if (!secret) {
      secret = randomHex(32);
      this.setSetting('link_image_secret', secret);
    }
    this._linkImageKey = await crypto.subtle.importKey(
      'raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
    return this._linkImageKey;
  }

  async signLinkImage(imgUrl) {
    const key = await this.linkImageKey();
    const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(imgUrl));
    return `/api/link-image?u=${encodeURIComponent(imgUrl)}&s=${b64url(sig)}`;
  }

  // 連結預覽縮圖代理：瀏覽器的 <img> 不會帶登入權杖，改以 HMAC 簽章驗證，
  // 只有伺服器產生預覽時簽過的網址才能透過這裡取圖（不是開放代理）。
  // 好處：CSP 維持只允許同源圖片、外站看不到親友的 IP、可被 Cloudflare 快取。
  async serveLinkImage(request, url) {
    const target = url.searchParams.get('u') || '';
    const sigBytes = fromB64url(url.searchParams.get('s') || '');
    if (!target || !sigBytes || sigBytes.length !== 32) throw new HttpError(403, '簽章無效');
    const key = await this.linkImageKey();
    const ok = await crypto.subtle.verify('HMAC', key, sigBytes, new TextEncoder().encode(target));
    if (!ok) throw new HttpError(403, '簽章無效');
    if (!safeRemoteUrl(target)) throw new HttpError(400, '網址不合法');

    let cache = null;
    try { cache = caches.default; } catch {}
    if (cache) {
      const hit = await cache.match(request.url).catch(() => null);
      if (hit) return hit;
    }

    let resp;
    try {
      ({ resp } = await fetchSafeFollow(target, 8000, {
        headers: { 'user-agent': 'Mozilla/5.0 (compatible; CHAT-LinkPreview/1.0)', accept: 'image/*' },
      }));
    } catch (e) {
      if (e instanceof HttpError) throw e;
      throw new HttpError(502, '無法取得圖片');
    }
    const ctype = (resp.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    if (!resp.ok || !resp.body || !/^image\/(jpeg|png|gif|webp|avif)$/.test(ctype))
      throw new HttpError(502, '不是支援的圖片');
    const declared = Number(resp.headers.get('content-length'));
    if (declared > LINK_IMAGE_BYTES) throw new HttpError(502, '圖片過大');
    const bytes = await readCapped(resp.body, LINK_IMAGE_BYTES + 1);
    if (bytes.byteLength > LINK_IMAGE_BYTES) throw new HttpError(502, '圖片過大');

    const out = new Response(bytes, {
      headers: {
        'content-type': ctype,
        'cache-control': 'public, max-age=604800, immutable',
        'x-content-type-options': 'nosniff',
        'content-security-policy': "default-src 'none'",
        'content-disposition': 'inline',
      },
    });
    if (cache) this.ctx.waitUntil(cache.put(request.url, out.clone()).catch(() => {}));
    return out;
  }

  // 個人化設定：聊天室置頂、聊天室背景（只影響自己，跨裝置同步）
  async updateConvPrefs(request, me, conversationId) {
    this.requireMember(conversationId, me.id);
    const body = await this.readJson(request, MAX_WALLPAPER + 20000);
    if (body.pinned !== undefined) {
      this.sql.exec(
        `UPDATE members SET pinned = ? WHERE conversation_id = ? AND user_id = ?`,
        body.pinned ? 1 : 0, conversationId, me.id);
    }
    if (body.wallpaper !== undefined) {
      const w = body.wallpaper === null ? null : String(body.wallpaper);
      if (w !== null) {
        const okColor = /^c:#[0-9A-Fa-f]{6}$/.test(w);
        const okImage = w.startsWith('data:image/') && w.length <= MAX_WALLPAPER;
        if (!okColor && !okImage) throw new HttpError(400, '背景格式不符或圖片太大');
      }
      this.sql.exec(
        `UPDATE members SET wallpaper = ? WHERE conversation_id = ? AND user_id = ?`,
        w, conversationId, me.id);
    }
    this.sendToUsers([me.id], { type: 'conversations-changed' });
    return json({ ok: true });
  }

  // ---------- 自訂貼圖 ----------

  listStickers() {
    const rows = this.sql.exec(`SELECT * FROM stickers ORDER BY id`).toArray();
    return json({ stickers: rows.map((r) => ({ id: r.id, image: r.image, addedBy: r.added_by })) });
  }

  async addSticker(request, me) {
    const body = await this.readJson(request, MAX_STICKER_IMG + 20000);
    const image = String(body.image || '');
    if (!image.startsWith('data:image/') || image.length > MAX_STICKER_IMG)
      throw new HttpError(400, '貼圖格式不符或太大，請換一張圖');
    const count = this.sql.exec(`SELECT COUNT(*) AS c FROM stickers`).one().c;
    if (count >= MAX_STICKERS)
      throw new HttpError(400, `貼圖最多 ${MAX_STICKERS} 張，請先刪掉幾張`);
    const row = this.sql.exec(
      `INSERT INTO stickers (image, added_by, created_at) VALUES (?, ?, ?) RETURNING *`,
      image, me.id, Date.now()).one();
    this.broadcastAll({ type: 'stickers-changed' });
    return json({ sticker: { id: row.id, image: row.image, addedBy: row.added_by } });
  }

  deleteSticker(me, id) {
    const row = this.sql.exec(`SELECT * FROM stickers WHERE id = ?`, id).toArray()[0];
    if (!row) throw new HttpError(404, '找不到這張貼圖');
    if (row.added_by !== me.id && !me.is_admin)
      throw new HttpError(403, '只能刪除自己新增的貼圖');
    this.sql.exec(`DELETE FROM stickers WHERE id = ?`, id);
    this.broadcastAll({ type: 'stickers-changed' });
    return json({ ok: true });
  }

  // meta：附加資訊（例：{ trip: 12 }，畫面上點這行系統訊息會打開那趟旅程）
  addSystemMessage(conversationId, text, meta = null) {
    const row = this.sql
      .exec(
        `INSERT INTO messages (conversation_id, sender_id, type, content, created_at, meta)
         VALUES (?, 0, 'system', ?, ?, ?) RETURNING *`,
        conversationId, text, Date.now(), meta ? JSON.stringify(meta) : null)
      .one();
    this.sendToUsers(this.memberIds(conversationId), { type: 'message', message: pubMessage(row) });
  }

  async markRead(request, me, conversationId) {
    this.requireMember(conversationId, me.id);
    const body = await this.readJson(request, 10000);
    const lastId = Number(body.lastMessageId);
    if (!Number.isInteger(lastId) || lastId <= 0) throw new HttpError(400, '參數錯誤');
    const row = this.sql
      .exec(
        `UPDATE members SET last_read_id = MAX(last_read_id, ?)
         WHERE conversation_id = ? AND user_id = ? RETURNING last_read_id`,
        lastId, conversationId, me.id)
      .one();
    this.sendToUsers(this.memberIds(conversationId), {
      type: 'read',
      conversationId,
      userId: me.id,
      lastReadId: row.last_read_id,
    });
    return json({ ok: true });
  }

  typing(me, conversationId) {
    this.requireMember(conversationId, me.id);
    const others = this.memberIds(conversationId).filter((id) => id !== me.id);
    this.sendToUsers(others, {
      type: 'typing',
      conversationId,
      userId: me.id,
      displayName: me.display_name,
    });
    return json({ ok: true });
  }

  async addMembers(request, me, conversationId) {
    const conv = this.requireMember(conversationId, me.id);
    if (conv.type !== 'group') throw new HttpError(400, '只有群組可以加入成員');
    const body = await this.readJson(request, 20000);
    const ids = (Array.isArray(body.userIds) ? body.userIds : [])
      .map(Number)
      .filter(Number.isInteger);
    const now = Date.now();
    const added = [];
    for (const uid of new Set(ids)) {
      const user = this.sql.exec(`SELECT * FROM users WHERE id = ?`, uid).toArray()[0];
      if (!user || this.memberOf(conversationId, uid)) continue;
      if (!this.canSee(me, uid)) throw new HttpError(403, '只能邀請你看得到的成員加入群組');
      this.sql.exec(
        `INSERT INTO members (conversation_id, user_id, joined_at) VALUES (?, ?, ?)`,
        conversationId, uid, now);
      added.push(user);
    }
    if (added.length) {
      const names = added.map((u) => u.display_name).join('、');
      this.addSystemMessage(conversationId, `${me.display_name} 邀請 ${names} 加入群組`);
      this.sendToUsers(this.memberIds(conversationId), { type: 'conversations-changed' });
      this.sendToUsers(this.memberIds(conversationId), { type: 'users-changed' });
    }
    return json({ ok: true, added: added.map((u) => u.id) });
  }

  leaveGroup(me, conversationId) {
    const conv = this.requireMember(conversationId, me.id);
    if (conv.type !== 'group') throw new HttpError(400, '無法離開 1 對 1 聊天室');
    this.sql.exec(
      `DELETE FROM members WHERE conversation_id = ? AND user_id = ?`, conversationId, me.id);
    const remaining = this.memberIds(conversationId);
    // 離開的人開放給這裡的行事曆一併收回；聊天室沒人了就全部清掉
    if (remaining.length) {
      this.sql.exec(`DELETE FROM ext_calendar_shares WHERE conversation_id = ? AND user_id = ?`, conversationId, me.id);
    } else {
      this.sql.exec(`DELETE FROM ext_calendar_shares WHERE conversation_id = ?`, conversationId);
    }
    // ▼ 小遊戲（只有 CIM 有；搬到朋友的版本時整段拿掉）
    this.closeGameSockets(me.id, conversationId);
    // ▲ 小遊戲
    if (remaining.length === 0) {
      this.sql.exec(`DELETE FROM messages WHERE conversation_id = ?`, conversationId);
      this.sql.exec(`DELETE FROM conversations WHERE id = ?`, conversationId);
      // 聊天室沒人了：裡面的旅程變回各自建立者的個人旅程（不刪掉）
      const owners = this.sql
        .exec(`UPDATE trips SET conversation_id = NULL WHERE conversation_id = ? RETURNING created_by`, conversationId)
        .toArray().map((r) => r.created_by);
      if (owners.length) this.sendToUsers(owners, { type: 'trips-changed' });
      // ▼ 小遊戲（只有 CIM 有；搬到朋友的版本時整段拿掉）
      this.sql.exec(`DELETE FROM game_tables WHERE conversation_id = ?`, conversationId);
      // ▲ 小遊戲
    } else {
      this.addSystemMessage(conversationId, `${me.display_name} 離開了群組`);
      this.sendToUsers(remaining, { type: 'conversations-changed' });
    }
    this.sendToUsers([me.id], { type: 'conversations-changed' });
    return json({ ok: true });
  }

  async renameGroup(request, me, conversationId) {
    const conv = this.requireMember(conversationId, me.id);
    if (conv.type !== 'group') throw new HttpError(400, '只有群組可以修改');
    const body = await this.readJson(request, MAX_AVATAR + 20000);
    let changed = false;
    if (body.name !== undefined) {
      const name = String(body.name || '').trim();
      if (!name || [...name].length > 30) throw new HttpError(400, '群組名稱需為 1–30 個字');
      this.sql.exec(`UPDATE conversations SET name = ? WHERE id = ?`, name, conversationId);
      this.addSystemMessage(conversationId, `${me.display_name} 將群組名稱改為「${name}」`);
      changed = true;
    }
    if (body.avatar !== undefined) {
      const avatar = body.avatar === null ? null : String(body.avatar);
      if (avatar !== null && (!avatar.startsWith('data:image/') || avatar.length > MAX_AVATAR))
        throw new HttpError(400, '圖片格式不符或太大');
      this.sql.exec(`UPDATE conversations SET avatar = ? WHERE id = ?`, avatar, conversationId);
      this.addSystemMessage(conversationId, avatar
        ? `${me.display_name} 更換了群組照片`
        : `${me.display_name} 移除了群組照片`);
      changed = true;
    }
    if (!changed) throw new HttpError(400, '沒有要修改的內容');
    this.sendToUsers(this.memberIds(conversationId), { type: 'conversations-changed' });
    return json({ ok: true });
  }

  unsend(me, messageId) {
    const row = this.sql.exec(`SELECT * FROM messages WHERE id = ?`, messageId).toArray()[0];
    if (!row || row.deleted) throw new HttpError(404, '找不到這則訊息');
    this.requireMember(row.conversation_id, me.id);
    if (row.sender_id !== me.id) throw new HttpError(403, '只能收回自己的訊息');
    if (Date.now() - row.created_at > UNSEND_WINDOW)
      throw new HttpError(403, '已超過 24 小時，無法收回');
    this.sql.exec(
      `UPDATE messages SET deleted = 1, content = '' WHERE id = ?`, messageId);
    const conv = this.sql
      .exec(`SELECT pinned_message_id FROM conversations WHERE id = ?`, row.conversation_id)
      .toArray()[0];
    if (conv && conv.pinned_message_id === messageId) {
      this.sql.exec(
        `UPDATE conversations SET pinned_message_id = NULL WHERE id = ?`, row.conversation_id);
      this.sendToUsers(this.memberIds(row.conversation_id), {
        type: 'pin', conversationId: row.conversation_id, pinned: null,
      });
    }
    this.sendToUsers(this.memberIds(row.conversation_id), {
      type: 'unsend',
      conversationId: row.conversation_id,
      messageId,
    });
    return json({ ok: true });
  }

  // ---------- 管理員 ----------

  async updateAdminSettings(request) {
    const body = await this.readJson(request, 10000);
    if (body.inviteCode !== undefined) {
      const code = String(body.inviteCode || '').trim();
      if (code.length > 50) throw new HttpError(400, '邀請碼最長 50 個字');
      this.setSetting('invite_code', code || null);
    }
    if (body.privacyContacts !== undefined) {
      this.setSetting('privacy_contacts', body.privacyContacts ? '1' : '0');
      this.broadcastAll({ type: 'users-changed' });
    }
    return json({ inviteCode: this.getSetting('invite_code'), privacyContacts: this.privacyOn() });
  }

  // 下載聊天備份，分頁取：
  //   GET /api/admin/export            → 帳號、聊天室、成員與訊息總數（很小）
  //   GET /api/admin/export?after=<id> → 編號大於 id 的下一頁訊息，最多約 EXPORT_PAGE_BYTES
  // 原本一次把全部訊息（含照片）組成一個 JSON：100 張照片時伺服器多吃 219MB，
  // 超過 Cloudflare 每個執行環境 128MB 的上限，大約 50～60 張照片之後備份就會失敗。
  // 試過串流回應，但執行環境不會等瀏覽器讀完才要下一批（300 張照片 1.7 秒就全部排進去），
  // 記憶體一樣沒有上限；分頁則保證每次請求碰到的內容有固定上限，跟照片總數無關。
  exportData(url) {
    const afterParam = url.searchParams.get('after');
    if (afterParam === null) {
      return json({
        exportedAt: Date.now(),
        users: this.sql
          .exec(`SELECT id, username, display_name, status_message, avatar_color, is_admin, created_at FROM users`)
          .toArray(),
        conversations: this.sql.exec(`SELECT * FROM conversations`).toArray(),
        members: this.sql.exec(`SELECT * FROM members`).toArray(),
        trips: this.sql.exec(`SELECT * FROM trips`).toArray(),
        messageCount: this.sql.exec(`SELECT COUNT(*) AS c FROM messages`).one().c,
      });
    }
    const after = Number(afterParam);
    if (!Number.isInteger(after) || after < 0) throw new HttpError(400, '參數錯誤');
    // 先只看每則的大小（不把內容讀進記憶體），湊到 EXPORT_PAGE_BYTES 為止。
    // 純文字一頁可以有很多則；照片一頁十幾張；GIF（最大 1.9MB）一頁只放幾張。
    const sizes = this.sql
      .exec(
        `SELECT id, length(content) + length(coalesce(meta, '')) AS n FROM messages
         WHERE id > ? ORDER BY id LIMIT ?`, after, EXPORT_MAX_ROWS)
      .toArray();
    if (!sizes.length) return json({ messages: [], next: null });
    let used = 0;
    let upto = 0;
    let taken = 0;
    for (const r of sizes) {
      if (taken && used + r.n > EXPORT_PAGE_BYTES) break; // 至少放一則，單則最大也才 1.9MB
      used += r.n;
      upto = r.id;
      taken++;
    }
    const messages = this.sql
      .exec(`SELECT * FROM messages WHERE id > ? AND id <= ? ORDER BY id`, after, upto)
      .toArray();
    const more = taken < sizes.length || sizes.length === EXPORT_MAX_ROWS;
    return json({ messages, next: more ? upto : null });
  }

  // ---------- 表情回應、投票、公告 ----------

  async react(request, me, messageId) {
    const row = this.sql.exec(`SELECT * FROM messages WHERE id = ?`, messageId).toArray()[0];
    if (!row || row.deleted) throw new HttpError(404, '找不到這則訊息');
    this.requireMember(row.conversation_id, me.id);
    const body = await this.readJson(request, 5000);
    const emoji = String(body.emoji || '').trim();
    if (!emoji || emoji.length > MAX_REACTION) throw new HttpError(400, '表情格式不符');
    const existing = this.sql
      .exec(`SELECT 1 AS x FROM reactions WHERE message_id = ? AND user_id = ? AND emoji = ?`,
        messageId, me.id, emoji)
      .toArray()[0];
    if (existing) {
      this.sql.exec(
        `DELETE FROM reactions WHERE message_id = ? AND user_id = ? AND emoji = ?`,
        messageId, me.id, emoji);
    } else {
      const mine = this.sql
        .exec(`SELECT COUNT(*) AS c FROM reactions WHERE message_id = ? AND user_id = ?`,
          messageId, me.id)
        .one().c;
      if (mine >= 6) throw new HttpError(400, '每則訊息最多加 6 種表情');
      this.sql.exec(
        `INSERT INTO reactions (message_id, user_id, emoji, created_at) VALUES (?, ?, ?, ?)`,
        messageId, me.id, emoji, Date.now());
    }
    const reactions = this.reactionsOf(messageId);
    this.sendToUsers(this.memberIds(row.conversation_id), {
      type: 'reaction', conversationId: row.conversation_id, messageId, reactions,
    });
    return json({ reactions });
  }

  async vote(request, me, messageId) {
    const row = this.sql.exec(`SELECT * FROM messages WHERE id = ?`, messageId).toArray()[0];
    if (!row || row.deleted || row.type !== 'poll') throw new HttpError(404, '找不到這個投票');
    this.requireMember(row.conversation_id, me.id);
    const body = await this.readJson(request, 5000);
    const opt = Number(body.opt);
    const poll = JSON.parse(row.content);
    if (!Number.isInteger(opt) || opt < 0 || opt >= poll.options.length)
      throw new HttpError(400, '選項不正確');
    const cur = this.sql
      .exec(`SELECT opt FROM poll_votes WHERE message_id = ? AND user_id = ?`, messageId, me.id)
      .toArray()[0];
    if (cur && cur.opt === opt) {
      this.sql.exec(`DELETE FROM poll_votes WHERE message_id = ? AND user_id = ?`, messageId, me.id);
    } else {
      this.sql.exec(
        `INSERT INTO poll_votes (message_id, user_id, opt) VALUES (?, ?, ?)
         ON CONFLICT(message_id, user_id) DO UPDATE SET opt = excluded.opt`,
        messageId, me.id, opt);
    }
    const votes = this.votesOf(messageId);
    this.sendToUsers(this.memberIds(row.conversation_id), {
      type: 'vote', conversationId: row.conversation_id, messageId, votes,
    });
    return json({ votes });
  }

  async pinMessage(request, me, conversationId) {
    this.requireMember(conversationId, me.id);
    const body = await this.readJson(request, 5000);
    let pinned = null;
    if (body.messageId === null || body.messageId === undefined || body.messageId === 0) {
      this.sql.exec(`UPDATE conversations SET pinned_message_id = NULL WHERE id = ?`, conversationId);
    } else {
      const mid = Number(body.messageId);
      const row = this.sql
        .exec(`SELECT * FROM messages WHERE id = ? AND conversation_id = ?`, mid, conversationId)
        .toArray()[0];
      if (!row || row.deleted || row.type === 'system')
        throw new HttpError(404, '找不到要設為公告的訊息');
      this.sql.exec(`UPDATE conversations SET pinned_message_id = ? WHERE id = ?`, mid, conversationId);
      pinned = row;
      this.addSystemMessage(conversationId, `${me.display_name} 設定了新公告`);
    }
    for (const uid of this.memberIds(conversationId)) {
      const forUser = pinned ? (await this.attachExtras([pubMessage(pinned)], uid))[0] : null;
      this.sendToUsers([uid], { type: 'pin', conversationId, pinned: forUser });
    }
    return json({ ok: true });
  }

  // ---------- 訊息搜尋 ----------

  search(url, me) {
    const q = String(url.searchParams.get('q') || '').trim();
    if (!q || q.length > 50) throw new HttpError(400, '請輸入 1–50 個字的關鍵字');
    const esc = q.replace(/[\\%_]/g, (c) => '\\' + c);
    const rows = this.sql
      .exec(
        `SELECT m.* FROM messages m
         JOIN members mb ON mb.conversation_id = m.conversation_id AND mb.user_id = ?
         WHERE m.deleted = 0 AND m.type = 'text' AND m.content LIKE ? ESCAPE '\\'
         ORDER BY m.id DESC LIMIT 30`,
        me.id, `%${esc}%`)
      .toArray();
    return json({ results: rows.map(pubMessage) });
  }

  // ---------- 購物清單 ----------

  pubShopping(row, names = this.userNames()) {
    return {
      id: row.id, text: row.text, done: !!row.done,
      createdBy: row.created_by, createdAt: row.created_at, doneBy: row.done_by,
      createdByName: names.get(row.created_by) || null,
      doneByName: row.done_by ? names.get(row.done_by) || null : null,
    };
  }

  listShopping() {
    const rows = this.sql
      .exec(`SELECT * FROM shopping ORDER BY done ASC, id DESC LIMIT 200`).toArray();
    const names = this.userNames();
    return json({ items: rows.map((r) => this.pubShopping(r, names)) });
  }

  async addShopping(request, me) {
    const body = await this.readJson(request, 5000);
    const text = String(body.text || '').trim();
    if (!text || [...text].length > 60) throw new HttpError(400, '項目需為 1–60 個字');
    const row = this.sql
      .exec(
        `INSERT INTO shopping (text, created_by, created_at) VALUES (?, ?, ?) RETURNING *`,
        text, me.id, Date.now())
      .one();
    this.broadcastAll({ type: 'shopping-changed' });
    return json({ item: this.pubShopping(row) });
  }

  async toggleShopping(request, me, id) {
    const body = await this.readJson(request, 5000);
    const done = body.done ? 1 : 0;
    const row = this.sql
      .exec(
        `UPDATE shopping SET done = ?, done_by = ?, done_at = ? WHERE id = ? RETURNING *`,
        done, done ? me.id : null, done ? Date.now() : null, id)
      .toArray()[0];
    if (!row) throw new HttpError(404, '找不到這個項目');
    this.broadcastAll({ type: 'shopping-changed' });
    return json({ item: this.pubShopping(row) });
  }

  deleteShopping(me, id) {
    this.sql.exec(`DELETE FROM shopping WHERE id = ?`, id);
    this.broadcastAll({ type: 'shopping-changed' });
    return json({ ok: true });
  }

  // ---------- 家庭行事曆（DO Alarm 到時提醒）----------

  pubEvent(row, names = this.userNames()) {
    return {
      id: row.id, title: row.title, date: row.date, time: row.time, note: row.note,
      remindAt: row.remind_at, createdBy: row.created_by, createdAt: row.created_at,
      reminded: !!row.reminded,
      createdByName: names.get(row.created_by) || null,
    };
  }

  listEvents() {
    const rows = this.sql.exec(`SELECT * FROM events ORDER BY remind_at ASC LIMIT 200`).toArray();
    const names = this.userNames();
    return json({ events: rows.map((r) => this.pubEvent(r, names)) });
  }

  async addEvent(request, me) {
    const body = await this.readJson(request, 8000);
    const title = String(body.title || '').trim();
    const date = String(body.date || '');
    const time = body.time ? String(body.time) : null;
    const note = String(body.note || '').trim();
    const remindAt = Number(body.remindAt);
    if (!title || [...title].length > 60) throw new HttpError(400, '標題需為 1–60 個字');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new HttpError(400, '日期格式不正確');
    if (time && !/^\d{2}:\d{2}$/.test(time)) throw new HttpError(400, '時間格式不正確');
    if ([...note].length > 200) throw new HttpError(400, '備註最長 200 個字');
    if (!Number.isFinite(remindAt)) throw new HttpError(400, '提醒時間不正確');
    const row = this.sql
      .exec(
        `INSERT INTO events (title, date, time, note, remind_at, created_by, created_at, reminded)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING *`,
        title, date, time, note, remindAt, me.id, Date.now(),
        remindAt <= Date.now() ? 1 : 0)
      .one();
    this.scheduleNextAlarm();
    this.broadcastAll({ type: 'events-changed' });
    return json({ event: this.pubEvent(row) });
  }

  deleteEvent(me, id) {
    this.sql.exec(`DELETE FROM events WHERE id = ?`, id);
    this.scheduleNextAlarm();
    this.broadcastAll({ type: 'events-changed' });
    return json({ ok: true });
  }

  scheduleNextAlarm() {
    const next = this.sql
      .exec(`SELECT MIN(remind_at) AS t FROM events WHERE reminded = 0`).one().t;
    if (next) this.ctx.storage.setAlarm(Math.max(next, Date.now() + 1000));
    else this.ctx.storage.deleteAlarm();
  }

  async alarm() {
    const due = this.sql
      .exec(`SELECT * FROM events WHERE reminded = 0 AND remind_at <= ?`, Date.now())
      .toArray();
    for (const e of due) {
      this.sql.exec(`UPDATE events SET reminded = 1 WHERE id = ?`, e.id);
      this.broadcastAll({ type: 'event-reminder', event: this.pubEvent(e) });
    }
    if (due.length) {
      const users = this.sql.exec(`SELECT id FROM users WHERE disabled = 0`).toArray();
      const offline = users
        .filter((u) => this.ctx.getWebSockets(`u:${u.id}`).length === 0)
        .map((u) => u.id);
      const p = this.sendPushTo(offline);
      if (this.ctx.waitUntil) this.ctx.waitUntil(p);
    }
    this.scheduleNextAlarm();
  }

  // ---------- 我的行事曆（外部 iCal，例如 LINE 行事曆 bot）----------
  // 網址只存在伺服器：回傳給本人的是遮蔽版，別人完全拿不到；備份匯出也不含這兩張表。
  // 本人在任何聊天室都看得到自己的行程（含說明）；開放給某個聊天室後，那裡的成員看得到標題和時間。

  extCalRow(userId) {
    return this.sql.exec(`SELECT * FROM ext_calendars WHERE user_id = ?`, userId).toArray()[0] || null;
  }

  extCalTestPort() {
    const p = Number(this.env && this.env.EXT_CAL_TEST_PORT);
    return Number.isInteger(p) && p > 0 ? p : null;
  }

  // 讀網址 → 解析好的行程。不跟轉址（轉址就算失敗），最多讀 1MB、等 8 秒
  async fetchIcal(href) {
    let resp;
    try {
      resp = await fetchWithTimeout(href, EXT_CAL_TIMEOUT, { redirect: 'manual', headers: { accept: 'text/calendar' } });
    } catch {
      throw new HttpError(502, '讀不到行事曆（連線逾時或失敗），請稍後再試');
    }
    if (resp.status === 403 || resp.status === 400) {
      try { await resp.body?.cancel(); } catch {}
      throw new HttpError(400, '行事曆拒絕讀取：網址的 token 不對或已經換過，請在 LINE 重新傳「匯出」拿新網址');
    }
    if (resp.status !== 200 || !resp.body) {
      try { await resp.body?.cancel(); } catch {}
      throw new HttpError(502, `讀不到行事曆（HTTP ${resp.status}），請稍後再試`);
    }
    const bytes = await readCapped(resp.body, MAX_ICS_BYTES + 1);
    if (bytes.byteLength > MAX_ICS_BYTES) throw new HttpError(400, '行事曆檔案太大（超過 1MB）');
    const text = new TextDecoder().decode(bytes);
    if (!/BEGIN:VCALENDAR/i.test(text)) throw new HttpError(400, '這個網址回傳的不是行事曆（.ics）');
    return parseIcs(text);
  }

  // 快取過期才重新讀（force：手動同步，但同一人 20 秒內只讀一次）。讀失敗保留舊的行程、記下錯誤。
  async refreshExtCal(row, force = false) {
    const gap = Date.now() - (row.checked_at || 0);
    if (gap < (force ? EXT_CAL_MIN_GAP : EXT_CAL_TTL)) return row;
    this.extCalInflight ||= new Map();
    let p = this.extCalInflight.get(row.user_id);
    if (!p) {
      p = (async () => {
        let events = null;
        let error = null;
        try { events = await this.fetchIcal(row.url); } catch (e) {
          error = e instanceof HttpError ? e.message : '讀不到行事曆，請稍後再試';
        }
        const now = Date.now();
        // 讀的期間本人可能已經取消連結或換了網址：網址一樣才寫回
        const rows = events
          ? this.sql.exec(`UPDATE ext_calendars SET cache = ?, fetched_at = ?, checked_at = ?, error = NULL
               WHERE user_id = ? AND url = ? RETURNING *`, JSON.stringify(events), now, now, row.user_id, row.url).toArray()
          : this.sql.exec(`UPDATE ext_calendars SET checked_at = ?, error = ?
               WHERE user_id = ? AND url = ? RETURNING *`, now, error, row.user_id, row.url).toArray();
        return rows[0] || null;
      })().finally(() => this.extCalInflight.delete(row.user_id));
      this.extCalInflight.set(row.user_id, p);
    }
    return (await p) || this.extCalRow(row.user_id);
  }

  // 本人開放的聊天室（自己還在裡面的才算）
  extCalShareIds(userId) {
    return this.sql
      .exec(`SELECT s.conversation_id AS id FROM ext_calendar_shares s
             JOIN members m ON m.conversation_id = s.conversation_id AND m.user_id = s.user_id
             WHERE s.user_id = ?`, userId)
      .toArray().map((r) => r.id);
  }

  extCalState(me) {
    const row = this.extCalRow(me.id);
    if (!row) return { linked: false, shares: [] };
    const count = row.cache ? JSON.parse(row.cache).length : 0;
    return {
      linked: true, url: maskIcalUrl(row.url), count,
      fetchedAt: row.fetched_at, checkedAt: row.checked_at, error: row.error,
      shares: this.extCalShareIds(me.id),
    };
  }

  // 通知本人和開放的聊天室成員重畫（行程變了、開放或取消）
  extCalNotify(userId, convIds = this.extCalShareIds(userId)) {
    const ids = new Set([userId]);
    for (const c of convIds) for (const u of this.memberIds(c)) ids.add(u);
    this.sendToUsers([...ids], { type: 'ext-calendar-changed' });
  }

  async setExtCal(request, me) {
    const body = await this.readJson(request, 4000);
    const href = normalizeIcalUrl(body.url, this.extCalTestPort());
    if (!href) {
      throw new HttpError(400,
        '網址不對：請貼 LINE 行事曆 bot 傳「匯出」給你的完整網址（https://…cloudfunctions.net/exportIcal?uid=…&token=…）');
    }
    const old = this.extCalRow(me.id);
    if (old && Date.now() - (old.checked_at || 0) < EXT_CAL_MIN_GAP)
      throw new HttpError(429, '剛剛才讀過，請過 20 秒再試');
    if (old) this.sql.exec(`UPDATE ext_calendars SET checked_at = ? WHERE user_id = ?`, Date.now(), me.id);
    const events = await this.fetchIcal(href); // 先試讀，讀不到就不存
    const now = Date.now();
    this.sql.exec(
      `INSERT INTO ext_calendars (user_id, url, cache, fetched_at, checked_at, error, created_at)
       VALUES (?, ?, ?, ?, ?, NULL, ?)
       ON CONFLICT(user_id) DO UPDATE SET url = excluded.url, cache = excluded.cache,
         fetched_at = excluded.fetched_at, checked_at = excluded.checked_at, error = NULL`,
      me.id, href, JSON.stringify(events), now, now, now);
    this.extCalNotify(me.id);
    return json(this.extCalState(me));
  }

  deleteExtCal(me) {
    const convIds = this.extCalShareIds(me.id);
    this.sql.exec(`DELETE FROM ext_calendars WHERE user_id = ?`, me.id);
    this.sql.exec(`DELETE FROM ext_calendar_shares WHERE user_id = ?`, me.id);
    this.extCalNotify(me.id, convIds);
    return json({ linked: false, shares: [] });
  }

  async refreshExtCalNow(me) {
    const row = this.extCalRow(me.id);
    if (!row) throw new HttpError(404, '還沒有連結行事曆');
    const fresh = await this.refreshExtCal(row, true);
    if (fresh && fresh.checked_at !== row.checked_at) this.extCalNotify(me.id);
    return json(this.extCalState(me));
  }

  // 開放／取消開放給這個聊天室（聊天室會出現一行系統訊息，大家都知道）
  async setExtCalShare(request, me, conversationId) {
    this.requireMember(conversationId, me.id);
    const body = await this.readJson(request, 1000);
    if (!this.extCalRow(me.id)) throw new HttpError(400, '請先到「設定 → 我的行事曆」連結你的行事曆');
    const on = !!body.on;
    const changed = on
      ? this.sql.exec(`INSERT OR IGNORE INTO ext_calendar_shares (user_id, conversation_id, created_at) VALUES (?, ?, ?)
                       RETURNING user_id`, me.id, conversationId, Date.now()).toArray().length
      : this.sql.exec(`DELETE FROM ext_calendar_shares WHERE user_id = ? AND conversation_id = ? RETURNING user_id`,
          me.id, conversationId).toArray().length;
    if (changed) {
      this.addSystemMessage(conversationId, on
        ? `📗 ${me.display_name} 開放了自己的行事曆給這個聊天室（成員看得到行程的標題和時間）`
        : `📗 ${me.display_name} 不再開放自己的行事曆給這個聊天室`);
      this.extCalNotify(me.id, [conversationId]);
    }
    return json(this.extCalState(me));
  }

  // 聊天室裡看得到的行事曆：自己的（含說明）＋成員開放給這裡的（只有標題和時間）
  async convExtCalendars(me, conversationId) {
    this.requireMember(conversationId, me.id);
    const owners = [me.id];
    for (const r of this.sql
      .exec(`SELECT s.user_id FROM ext_calendar_shares s
             JOIN members m ON m.conversation_id = s.conversation_id AND m.user_id = s.user_id
             JOIN users u ON u.id = s.user_id AND u.disabled = 0
             WHERE s.conversation_id = ? AND s.user_id != ? ORDER BY s.created_at`, conversationId, me.id)
      .toArray()) owners.push(r.user_id);
    const names = this.userNames();
    const today = twToday();
    const until = addDateDays(today, EXT_CAL_DAYS);
    const calendars = [];
    for (const uid of owners) {
      let row = this.extCalRow(uid);
      if (!row) continue;
      row = (await this.refreshExtCal(row)) || row;
      const mine = uid === me.id;
      const events = (row.cache ? JSON.parse(row.cache) : [])
        .filter((e) => e.endDate >= today && e.startDate <= until)
        .slice(0, EXT_CAL_LIST_MAX)
        .map((e) => {
          const pub = {
            title: e.title, startDate: e.startDate, endDate: e.endDate,
            startTime: e.startTime, endTime: e.endTime, allDay: e.allDay,
          };
          return mine ? { ...pub, description: e.description } : pub;
        });
      const cal = { ownerId: uid, ownerName: names.get(uid) || null, mine, fetchedAt: row.fetched_at, events };
      if (mine) {
        cal.sharedHere = this.sql
          .exec(`SELECT 1 FROM ext_calendar_shares WHERE user_id = ? AND conversation_id = ?`, uid, conversationId)
          .toArray().length > 0;
        cal.error = row.error;
      }
      calendars.push(cal);
    }
    return json({ linked: !!this.extCalRow(me.id), calendars });
  }

  // ---------- 旅遊行程 ----------
  // 個人旅程（conversation_id 是 NULL）：只有建立者能改，可以分享給大家唯讀。
  // 聊天室旅程：那個聊天室的成員都看得到、都能編輯；刪除、移動只有建立者（建立者已經離開聊天室時，成員也可以）。

  pubTripSummary(row) {
    return {
      id: row.id, title: row.title, destination: row.destination,
      startDate: row.start_date, endDate: row.end_date,
      status: row.status, shared: !!row.shared, conversationId: row.conversation_id || null,
      createdBy: row.created_by, createdAt: row.created_at, updatedAt: row.updated_at,
    };
  }

  // 建立者，或「建立者已經不在這個聊天室」時的聊天室成員：可以刪除、移動
  tripOwnerOk(row, me) {
    if (row.created_by === me.id) return true;
    return !!row.conversation_id && !!this.memberOf(row.conversation_id, me.id) && !this.memberOf(row.conversation_id, row.created_by);
  }

  pubTrip(row, me) {
    const parse = (v) => { try { return v ? JSON.parse(v) : null; } catch { return null; } };
    return {
      ...this.pubTripSummary(row),
      engine: row.engine, notice: row.notice,
      sourceText: row.source_text, prefs: row.prefs, notes: row.notes, plan: parse(row.plan),
      expenses: parse(row.expenses), packing: parse(row.packing_state),
      formStart: row.form_start, formDays: row.form_days,
      planRev: row.plan_rev || 0, updatedBy: row.updated_by || row.created_by,
      isOwner: this.tripOwnerOk(row, me),
      canEdit: row.created_by === me.id || (!!row.conversation_id && !!this.memberOf(row.conversation_id, me.id)),
    };
  }

  // edit：要能編輯；owner：刪除、移動、分享這類只有建立者能做的事
  tripFor(me, id, { edit = false, owner = false } = {}) {
    const row = this.sql.exec(`SELECT * FROM trips WHERE id = ?`, id).toArray()[0];
    if (!row) throw new HttpError(404, '找不到這趟旅程');
    const mine = row.created_by === me.id;
    if (row.conversation_id) {
      if (!this.memberOf(row.conversation_id, me.id)) throw new HttpError(404, '找不到這趟旅程');
    } else if (!mine && !row.shared) {
      throw new HttpError(404, '找不到這趟旅程');
    }
    if (owner && !this.tripOwnerOk(row, me)) throw new HttpError(403, '只有建立這趟旅程的人可以這樣做');
    if (edit && !mine && !row.conversation_id) throw new HttpError(403, '只有建立者可以修改這趟旅程');
    return row;
  }

  // 看得到這趟旅程的人：聊天室成員；分享中＝所有人（回傳 null）；私人＝本人（他的其他裝置）
  tripAudience(row) {
    if (row.conversation_id) return this.memberIds(row.conversation_id);
    if (row.shared) return null;
    return [row.created_by];
  }

  // 通知看得到的人重新載入；before：改之前的那一筆（移到別的聊天室、取消分享時，原本看得到的人也要通知）
  tripsChanged(row, before = null) {
    const ev = { type: 'trips-changed', id: row.id };
    const who = [this.tripAudience(row), before ? this.tripAudience(before) : []];
    if (who.includes(null)) this.broadcastAll(ev);
    else this.sendToUsers(who.flat(), ev);
  }

  // 聊天室旅程的系統訊息（點了會打開旅程）。throttle：同一個人改同一趟，10 分鐘內只說一次，免得洗版
  tripNotice(row, me, text, { throttle = false } = {}) {
    if (!row.conversation_id) return;
    if (throttle) {
      this.tripNoticeAt = this.tripNoticeAt || new Map();
      const key = `${row.id}:${me.id}`;
      const now = Date.now();
      if (now - (this.tripNoticeAt.get(key) || 0) < 10 * 60 * 1000) return;
      this.tripNoticeAt.set(key, now);
    }
    this.addSystemMessage(row.conversation_id, text, { trip: row.id });
  }

  // 行程內容（行程表、名稱）兩個人同時改：後送出的人帶著舊的版本號 → 擋下來請他重新載入，不會蓋掉別人的修改
  checkPlanRev(row, body, me) {
    if (body.planRev === undefined || body.planRev === null) return; // 舊版畫面沒有帶版本號：照舊直接存
    if (Number(body.planRev) === (row.plan_rev || 0)) return;
    throw new HttpError(409, `「${row.title}」的行程剛被${this.tripEditorName(row, me)}修改過`);
  }

  tripEditorName(row, me) {
    const id = row.updated_by || row.created_by;
    if (id === me.id) return '你在另一台裝置';
    const u = this.sql.exec(`SELECT display_name FROM users WHERE id = ?`, id).toArray()[0];
    return u ? ` ${u.display_name} ` : '別人';
  }

  // 建立或移到某個聊天室：必須是成員
  tripConvOf(body, me) {
    if (body.conversationId === undefined || body.conversationId === null) return null;
    const cid = Number(body.conversationId);
    if (!Number.isInteger(cid) || cid <= 0) throw new HttpError(400, '聊天室編號不正確');
    this.requireMember(cid, me.id);
    return cid;
  }

  listTrips(me) {
    const rows = this.sql
      .exec(
        `SELECT * FROM trips
          WHERE (conversation_id IS NULL AND (created_by = ? OR shared = 1))
             OR conversation_id IN (SELECT conversation_id FROM members WHERE user_id = ?)
          ORDER BY COALESCE(start_date, '9999') DESC, id DESC LIMIT 300`, me.id, me.id)
      .toArray();
    return json({ trips: rows.map((r) => this.pubTripSummary(r)) });
  }

  getTrip(me, id) {
    return json({ trip: this.pubTrip(this.tripFor(me, id), me) });
  }

  readTripInput(body) {
    const text = String(body.text || '').replace(/\r\n/g, '\n').trim();
    const title = String(body.title || '').trim();
    const prefs = String(body.prefs || '').trim();
    const startDate = body.startDate ? String(body.startDate) : '';
    const days = body.days ? Number(body.days) : 0;
    if (text.length > MAX_TRIP_TEXT) throw new HttpError(400, `文字最長 ${MAX_TRIP_TEXT} 字，請刪減後再試`);
    if ([...title].length > 60) throw new HttpError(400, '旅程名稱最長 60 個字');
    if ([...prefs].length > 500) throw new HttpError(400, '偏好說明最長 500 個字');
    if (startDate && !/^\d{4}-\d{2}-\d{2}$/.test(startDate)) throw new HttpError(400, '出發日期格式不正確');
    if (days && (!Number.isInteger(days) || days < 1 || days > 30)) throw new HttpError(400, '天數需為 1–30 天');
    return { text, title, prefs, startDate, days };
  }

  // 依規則把文字排成行程（純程式運算，不呼叫外部服務）
  computeTrip(input) {
    const { plan, engine, notice } = planTrip(input);
    const dates = plan.days.map((d) => d.date).filter(Boolean);
    return { plan, engine, notice, start: dates[0] || null, end: dates[dates.length - 1] || null };
  }

  insertTrip(input, me, conversationId = null) {
    const r = this.computeTrip(input);
    const now = Date.now();
    return this.sql
      .exec(
        `INSERT INTO trips (title, destination, start_date, end_date, status, engine, notice, source_text, prefs,
           form_start, form_days, plan, conversation_id, created_by, updated_by, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'ready', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING *`,
        r.plan.title, r.plan.destination, r.start, r.end, r.engine, r.notice || null, input.text, input.prefs,
        input.startDate || null, input.days || null, JSON.stringify(r.plan), conversationId, me.id, me.id, now, now)
      .one();
  }

  // body.conversationId：建立在這個聊天室（成員都能編輯）；沒帶就是個人旅程
  async createTrip(request, me) {
    const body = await this.readJson(request, MAX_TRIP_TEXT * 4 + 10000);
    const input = this.readTripInput(body);
    if (!input.text) throw new HttpError(400, '請貼上或上傳旅遊資料');
    const cid = this.tripConvOf(body, me);
    const row = this.insertTrip(input, me, cid);
    this.tripsChanged(row);
    this.tripNotice(row, me, `✈️ ${me.display_name} 新增了旅程「${row.title}」，大家都能一起編輯`);
    return json({ trip: this.pubTrip(row, me) });
  }

  // 一次建立多趟（「==== 下一趟 ====」隔開的文字，或一次選了好幾個檔案）
  async createTripsBatch(request, me) {
    const body = await this.readJson(request, (MAX_TRIP_TEXT * 4 + 2000) * MAX_BATCH);
    const list = Array.isArray(body.trips) ? body.trips : [];
    if (!list.length) throw new HttpError(400, '沒有要建立的旅程');
    if (list.length > MAX_BATCH) throw new HttpError(400, `一次最多建立 ${MAX_BATCH} 趟旅程`);
    // 先全部檢查過，有一趟不行就整批不建立
    const inputs = list.map((t, i) => {
      try {
        const input = this.readTripInput(t && typeof t === 'object' ? t : {});
        if (!input.text) throw new HttpError(400, '內容是空的');
        return input;
      } catch (e) {
        throw new HttpError(400, `第 ${i + 1} 趟：${e.message}`);
      }
    });
    const cid = this.tripConvOf(body, me);
    const rows = inputs.map((input) => this.insertTrip(input, me, cid));
    this.sendToUsers(cid ? this.memberIds(cid) : [me.id], { type: 'trips-changed' });
    if (cid) {
      const names = rows.map((r) => `「${r.title}」`).join('、');
      this.tripNotice(rows[0], me, `✈️ ${me.display_name} 新增了 ${rows.length} 趟旅程：${names}，大家都能一起編輯`);
    }
    return json({ trips: rows.map((r) => this.pubTrip(r, me)) });
  }

  // 重新規劃：可以整份換掉文字（text）、補充一段（addText），也可以改出發日／天數／偏好
  async replanTrip(request, me, id) {
    const row = this.tripFor(me, id, { edit: true });
    const body = await this.readJson(request, MAX_TRIP_TEXT * 4 + 10000);
    this.checkPlanRev(row, body, me);
    const addText = String(body.addText || '').replace(/\r\n/g, '\n').trim();
    const input = this.readTripInput({
      text: body.text !== undefined ? body.text : (addText ? `${row.source_text}\n\n${addText}` : row.source_text),
      title: '',
      prefs: body.prefs !== undefined ? body.prefs : row.prefs,
      startDate: body.startDate !== undefined ? body.startDate : row.form_start,
      days: body.days !== undefined ? body.days : row.form_days,
    });
    if (!input.text) throw new HttpError(400, '旅遊資料不能是空的');
    // 文字裡有寫「旅程：…」就用新名稱，否則保留目前的名稱（可能是手動改過的）
    if (!parseTripText(input.text).meta.title) input.title = row.title;
    // 預設保留在畫面上做的修改：📌 固定的項目、刪掉的項目、改過的當天主題
    if (body.keepEdits !== false && row.plan) {
      try { input.keep = keepFromPlan(JSON.parse(row.plan)); } catch {}
    }
    const r = this.computeTrip(input);
    const updated = this.sql
      .exec(
        `UPDATE trips SET title = ?, destination = ?, start_date = ?, end_date = ?, status = 'ready', engine = ?, notice = ?,
           source_text = ?, prefs = ?, form_start = ?, form_days = ?, plan = ?, plan_rev = plan_rev + 1, updated_by = ?, updated_at = ?
         WHERE id = ? RETURNING *`,
        r.plan.title, r.plan.destination, r.start, r.end, r.engine, r.notice || null, input.text, input.prefs,
        input.startDate || null, input.days || null, JSON.stringify(r.plan), me.id, Date.now(), id)
      .one();
    this.tripsChanged(updated);
    this.tripNotice(updated, me, `✏️ ${me.display_name} 重新規劃了旅程「${updated.title}」`, { throttle: true });
    return json({ trip: this.pubTrip(updated, me) });
  }

  // 手動修改：名稱、筆記（航班、訂房代號…）、分享、行程內容、行李、記帳、移到聊天室。
  // 多人一起編輯時不互相蓋掉：
  //   行李、記帳 → 帶 packingBase／expensesBase（改之前的版本）就做三方合併，只套用這次真的改了的地方
  //   筆記       → 帶 notesBase，跟伺服器上的不一樣＝別人剛改過 → 409（force: true 才覆蓋）
  //   行程、名稱 → 帶 planRev，版本號不對＝別人剛改過 → 409
  async updateTrip(request, me, id) {
    const row = this.tripFor(me, id, { edit: true });
    const body = await this.readJson(request, 300000);
    const parseJ = (v) => { try { return v ? JSON.parse(v) : null; } catch { return null; } };
    let { title, notes, shared, plan, start_date: startDate, end_date: endDate, destination } = row;
    let { expenses, packing_state: packing } = row;
    let conv = row.conversation_id || null;
    let planChanged = false;

    // 移到聊天室（成員都能編輯）／移回個人旅程：只有建立者
    if (body.conversationId !== undefined) {
      if (!this.tripOwnerOk(row, me)) throw new HttpError(403, '只有建立這趟旅程的人可以移動它');
      conv = body.conversationId === null ? null : this.tripConvOf(body, me);
      if (conv) shared = 0;
      if (!conv && row.created_by !== me.id) throw new HttpError(403, '只有建立者可以把旅程移回個人旅程');
    }
    if (body.shared !== undefined) {
      if (row.created_by !== me.id) throw new HttpError(403, '只有建立者可以分享這趟旅程');
      if (conv) throw new HttpError(400, '聊天室的旅程只有聊天室成員看得到，不用另外分享');
      shared = body.shared ? 1 : 0;
    }
    if (body.expenses !== undefined) {
      if (body.expenses === null) expenses = null;
      else {
        const mine = this.readExpenses(body.expenses);
        const merged = body.expensesBase && typeof body.expensesBase === 'object'
          ? this.readExpenses(mergeExpenses(this.readExpenses(body.expensesBase), mine, parseJ(row.expenses)))
          : mine;
        expenses = JSON.stringify(merged);
      }
    }
    if (body.packing !== undefined) {
      if (body.packing === null) packing = null;
      else {
        const mine = this.readPacking(body.packing);
        const merged = body.packingBase && typeof body.packingBase === 'object'
          ? this.readPacking(mergePacking(this.readPacking(body.packingBase), mine, parseJ(row.packing_state)))
          : mine;
        packing = JSON.stringify(merged);
      }
    }
    if (body.title !== undefined || body.plan !== undefined) this.checkPlanRev(row, body, me);
    if (body.title !== undefined) {
      title = String(body.title).trim();
      if (!title || [...title].length > 60) throw new HttpError(400, '旅程名稱需為 1–60 個字');
      planChanged = planChanged || title !== row.title;
    }
    if (body.notes !== undefined) {
      notes = String(body.notes);
      if ([...notes].length > MAX_TRIP_NOTES) throw new HttpError(400, `筆記最長 ${MAX_TRIP_NOTES} 個字`);
      if (typeof body.notesBase === 'string' && !body.force && body.notesBase !== (row.notes || '') && notes !== (row.notes || '')) {
        throw new HttpError(409, `筆記剛被${this.tripEditorName(row, me)}修改過`);
      }
    }
    if (body.plan !== undefined) {
      planChanged = true;
      const p = normalizePlan(body.plan, { title });
      title = p.title;
      destination = p.destination;
      const dates = p.days.map((d) => d.date).filter(Boolean);
      startDate = dates[0] || null;
      endDate = dates[dates.length - 1] || null;
      plan = JSON.stringify(p);
    } else if (body.title !== undefined && plan) {
      try { plan = JSON.stringify({ ...JSON.parse(plan), title }); } catch {}
    }
    const updated = this.sql
      .exec(
        `UPDATE trips SET title = ?, notes = ?, shared = ?, plan = ?, destination = ?,
           start_date = ?, end_date = ?, expenses = ?, packing_state = ?, conversation_id = ?,
           plan_rev = plan_rev + ?, updated_by = ?, updated_at = ? WHERE id = ? RETURNING *`,
        title, notes, shared, plan, destination, startDate, endDate, expenses, packing, conv,
        planChanged ? 1 : 0, me.id, Date.now(), id)
      .one();
    // 原本看得到的人也要通知（取消分享、移進／移出聊天室時，讓他們把它從清單拿掉）
    this.tripsChanged(updated, row);
    const was = row.conversation_id || null;
    if (was !== conv) {
      if (was) this.addSystemMessage(was, `📦 ${me.display_name} 把旅程「${updated.title}」移出了這個聊天室`);
      if (conv) this.tripNotice(updated, me, `✈️ ${me.display_name} 把旅程「${updated.title}」放到這個聊天室，大家都能一起編輯`);
    } else if (planChanged) {
      this.tripNotice(updated, me, `✏️ ${me.display_name} 更新了旅程「${updated.title}」的行程`, { throttle: true });
    }
    return json({ trip: this.pubTrip(updated, me) });
  }

  // 記帳：{ items: [{ id, day, title, amount, currency, cat, at }], rates: { JPY: 0.21 }, people }
  readExpenses(v) {
    if (!v || typeof v !== 'object') throw new HttpError(400, '花費資料格式不正確');
    const items = Array.isArray(v.items) ? v.items : [];
    if (items.length > MAX_EXPENSES) throw new HttpError(400, `花費最多記 ${MAX_EXPENSES} 筆`);
    // people：0 = 沿用行程文字裡的「人數：」
    const out = { items: [], rates: {}, people: 0 };
    for (const it of items) {
      if (!it || typeof it !== 'object') continue;
      const amount = Number(it.amount);
      const title = String(it.title || '').trim();
      if (!title || [...title].length > 60) throw new HttpError(400, '花費項目名稱需為 1–60 個字');
      if (!Number.isFinite(amount) || amount <= 0 || amount > 1e10) throw new HttpError(400, `「${title}」的金額不正確`);
      const day = Number(it.day) || 0;
      out.items.push({
        id: String(it.id || '').replace(/[^\w-]/g, '').slice(0, 24) || Math.random().toString(36).slice(2, 10),
        day: Number.isInteger(day) && day >= 0 && day <= 30 ? day : 0,
        title,
        amount: Math.round(amount * 100) / 100,
        currency: CURRENCIES[it.currency] ? it.currency : 'TWD',
        cat: EXPENSE_CATS.includes(it.cat) ? it.cat : '其他',
        at: Number.isFinite(Number(it.at)) ? Number(it.at) : Date.now(),
      });
    }
    if (v.rates && typeof v.rates === 'object') {
      for (const [k, r] of Object.entries(v.rates)) {
        const n = Number(r);
        if (CURRENCIES[k] && k !== 'TWD' && Number.isFinite(n) && n > 0 && n < 1e6) out.rates[k] = n;
      }
    }
    const people = Number(v.people);
    if (Number.isInteger(people) && people >= 0 && people <= 99) out.people = people;
    return out;
  }

  // 行李清單勾選：{ checked: { 物品: true }, extra: [自己加的物品] }
  readPacking(v) {
    if (!v || typeof v !== 'object') throw new HttpError(400, '行李清單格式不正確');
    const name = (x) => String(x || '').trim().slice(0, 60);
    const extra = (Array.isArray(v.extra) ? v.extra : []).map(name).filter(Boolean);
    if (extra.length > 60) throw new HttpError(400, '自己加的物品最多 60 項');
    const checked = {};
    const keys = Object.keys(v.checked && typeof v.checked === 'object' ? v.checked : {});
    if (keys.length > 200) throw new HttpError(400, '勾選的物品太多');
    for (const k of keys) if (v.checked[k] && name(k)) checked[name(k)] = true;
    return { checked, extra: [...new Set(extra)] };
  }

  deleteTrip(me, id) {
    const row = this.tripFor(me, id, { owner: true });
    this.sql.exec(`DELETE FROM trips WHERE id = ?`, id);
    this.tripsChanged(row);
    if (row.conversation_id) this.addSystemMessage(row.conversation_id, `🗑️ ${me.display_name} 刪除了旅程「${row.title}」`);
    return json({ ok: true });
  }

  // ---------- 管理員：移除成員 ----------

  removeUser(me, userId) {
    if (userId === me.id) throw new HttpError(400, '不能移除自己');
    const row = this.sql
      .exec(`SELECT * FROM users WHERE id = ? AND disabled = 0`, userId).toArray()[0];
    if (!row) throw new HttpError(404, '找不到這位成員');
    const updated = this.sql
      .exec(`UPDATE users SET disabled = 1 WHERE id = ? RETURNING *`, userId).one();
    this.sql.exec(`DELETE FROM sessions WHERE user_id = ?`, userId);
    this.sql.exec(`DELETE FROM push_subs WHERE user_id = ?`, userId);
    // 被移除的成員：外部行事曆的網址（等同鑰匙）和開放設定一併刪掉
    this.sql.exec(`DELETE FROM ext_calendars WHERE user_id = ?`, userId);
    this.sql.exec(`DELETE FROM ext_calendar_shares WHERE user_id = ?`, userId);
    for (const ws of this.ctx.getWebSockets(`u:${userId}`)) {
      try { ws.close(4003, 'removed'); } catch {}
    }
    // ▼ 小遊戲（只有 CIM 有；搬到朋友的版本時整段拿掉）
    this.closeGameSockets(userId);
    // ▲ 小遊戲
    this.sendToUsers(this.audienceOf(updated), { type: 'user', user: pubUser(updated) });
    return json({ ok: true });
  }

  // 管理員重設成員密碼：產生一次性臨時密碼，舊登入全部失效
  async resetPassword(userId) {
    const row = this.sql
      .exec(`SELECT * FROM users WHERE id = ? AND disabled = 0`, userId).toArray()[0];
    if (!row) throw new HttpError(404, '找不到這位成員');
    // 好唸好抄的字元集（去掉 0/O、1/l 等易混淆字）
    const chars = 'abcdefghjkmnpqrstuvwxyz23456789';
    const rand = crypto.getRandomValues(new Uint8Array(8));
    const tempPassword = [...rand].map((b) => chars[b % chars.length]).join('');
    const salt = randomHex(16);
    const hash = await hashPassword(tempPassword, salt);
    this.sql.exec(`UPDATE users SET password_hash = ?, salt = ? WHERE id = ?`, hash, salt, userId);
    this.sql.exec(`DELETE FROM sessions WHERE user_id = ?`, userId);
    for (const ws of this.ctx.getWebSockets(`u:${userId}`)) {
      try { ws.close(1000, 'password reset'); } catch {}
    }
    // ▼ 小遊戲（只有 CIM 有；搬到朋友的版本時整段拿掉）
    this.closeGameSockets(userId);
    // ▲ 小遊戲
    return json({ tempPassword });
  }

  // ---------- 離線推播（Web Push / VAPID，自動產生金鑰）----------

  async ensureVapid() {
    const pub = this.getSetting('vapid_public');
    const priv = this.getSetting('vapid_private');
    if (pub && priv) return { pub, priv: JSON.parse(priv) };
    const pair = await crypto.subtle.generateKey(
      { name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
    const rawPub = await crypto.subtle.exportKey('raw', pair.publicKey);
    const jwkPriv = await crypto.subtle.exportKey('jwk', pair.privateKey);
    const pubB64 = b64url(rawPub);
    this.setSetting('vapid_public', pubB64);
    this.setSetting('vapid_private', JSON.stringify(jwkPriv));
    return { pub: pubB64, priv: jwkPriv };
  }

  async pushKey() {
    const { pub } = await this.ensureVapid();
    return json({ key: pub });
  }

  async pushSubscribe(request, me) {
    const body = await this.readJson(request, 10000);
    const sub = body.subscription;
    if (!sub || typeof sub.endpoint !== 'string' ||
        !sub.endpoint.startsWith('https://') || sub.endpoint.length > 1000)
      throw new HttpError(400, '訂閱資料不正確');
    this.sql.exec(
      `INSERT INTO push_subs (endpoint, user_id, sub, created_at) VALUES (?, ?, ?, ?)
       ON CONFLICT(endpoint) DO UPDATE SET user_id = excluded.user_id, sub = excluded.sub`,
      sub.endpoint, me.id, JSON.stringify(sub), Date.now());
    // 每人最多 8 個裝置訂閱，超過刪最舊的
    this.sql.exec(
      `DELETE FROM push_subs WHERE user_id = ? AND endpoint NOT IN (
         SELECT endpoint FROM push_subs WHERE user_id = ? ORDER BY created_at DESC LIMIT 8)`,
      me.id, me.id);
    return json({ ok: true });
  }

  async pushUnsubscribe(request, me) {
    const body = await this.readJson(request, 10000);
    this.sql.exec(
      `DELETE FROM push_subs WHERE endpoint = ? AND user_id = ?`,
      String(body.endpoint || ''), me.id);
    return json({ ok: true });
  }

  async vapidJwt(origin) {
    this.jwtCache = this.jwtCache || new Map();
    const cached = this.jwtCache.get(origin);
    if (cached && cached.expMs > Date.now() + 60000) return cached.jwt;
    const { priv } = await this.ensureVapid();
    const key = await crypto.subtle.importKey(
      'jwk', priv, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
    const exp = Math.floor(Date.now() / 1000) + 3600 * 12;
    const data = b64urlJson({ typ: 'JWT', alg: 'ES256' }) + '.' +
      b64urlJson({ aud: origin, exp, sub: 'mailto:admin@example.com' });
    const sig = await crypto.subtle.sign(
      { name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(data));
    const jwt = data + '.' + b64url(sig);
    this.jwtCache.set(origin, { jwt, expMs: exp * 1000 });
    return jwt;
  }

  // 送「無內容」推播喚醒 service worker（不需加密 payload；SW 顯示通用通知）
  async sendPushTo(userIds) {
    if (!userIds.length) return;
    const now = Date.now();
    this.pushLast = this.pushLast || new Map();
    const targets = userIds.filter((id) => (this.pushLast.get(id) || 0) < now - PUSH_THROTTLE);
    if (!targets.length) return;
    for (const id of targets) this.pushLast.set(id, now);
    const ph = targets.map(() => '?').join(',');
    const subs = this.sql
      .exec(`SELECT * FROM push_subs WHERE user_id IN (${ph})`, ...targets).toArray();
    if (!subs.length) return;
    const { pub } = await this.ensureVapid();
    await Promise.all(subs.map(async (s) => {
      try {
        const origin = new URL(s.endpoint).origin;
        const jwt = await this.vapidJwt(origin);
        const res = await fetch(s.endpoint, {
          method: 'POST',
          headers: {
            'Authorization': `vapid t=${jwt}, k=${pub}`,
            'TTL': '86400',
            'Urgency': 'normal',
          },
        });
        if (res.status === 404 || res.status === 410)
          this.sql.exec(`DELETE FROM push_subs WHERE endpoint = ?`, s.endpoint);
      } catch {}
    }));
  }

  notifyOffline(conversationId, senderId) {
    const offline = this.memberIds(conversationId)
      .filter((id) => id !== senderId && this.ctx.getWebSockets(`u:${id}`).length === 0);
    if (!offline.length) return;
    const p = this.sendPushTo(offline);
    if (this.ctx.waitUntil) this.ctx.waitUntil(p);
  }

  // ---------- WebSocket ----------

  handleWs(request) {
    if (request.headers.get('Upgrade') !== 'websocket')
      throw new HttpError(426, '需要 WebSocket 連線');
    // 瀏覽器無法為 WebSocket 加自訂 header，token 改放在子協定欄位
    const protocols = (request.headers.get('Sec-WebSocket-Protocol') || '')
      .split(',')
      .map((s) => s.trim());
    const tokenPart = protocols.find((p) => p.startsWith('token.'));
    const user = this.userByToken(tokenPart ? tokenPart.slice(6) : null);
    if (!user) return new Response('Unauthorized', { status: 401 });

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    // ▼ 小遊戲（只有 CIM 有；搬到朋友的版本時整段拿掉）
    const gamesId = Number(new URL(request.url).searchParams.get('games')) || 0;
    if (gamesId) {
      if (!this.memberOf(gamesId, user.id)) return new Response('Forbidden', { status: 403 });
      this.ctx.acceptWebSocket(server, [`g:${gamesId}`, `gu:${user.id}`]);
      server.serializeAttachment({ userId: user.id, games: gamesId });
      const headers = {};
      if (protocols.includes('cim.v1')) headers['Sec-WebSocket-Protocol'] = 'cim.v1';
      return new Response(null, { status: 101, webSocket: client, headers });
    }
    // ▲ 小遊戲
    this.ctx.acceptWebSocket(server, [`u:${user.id}`]);
    server.serializeAttachment({ userId: user.id });

    const headers = {};
    if (protocols.includes('cim.v1')) headers['Sec-WebSocket-Protocol'] = 'cim.v1';
    return new Response(null, { status: 101, webSocket: client, headers });
  }

  // 客戶端到伺服器一律走 HTTP API；"ping" 由 auto-response 處理，其他訊息一律不理
  webSocketMessage() {}

  webSocketClose(ws) {
    // 客戶端發起關閉時，伺服器須回應 close 以完成握手，
    // 否則客戶端會永遠卡在 CLOSING 狀態
    try {
      ws.close(1000);
    } catch {}
  }

  webSocketError() {}

  // ▼ 小遊戲（只有 CIM 有；搬到朋友的版本時整段拿掉）
  // 小遊戲頁面：一個聊天室同時可以開好幾桌（每一桌一列 game_tables），規則在 src/games.js
  gameTableOf(conversationId, tableId) {
    const row = this.sql.exec(`SELECT * FROM game_tables WHERE id = ? AND conversation_id = ?`, tableId, conversationId).toArray()[0];
    if (!row) throw new HttpError(404, '找不到這一桌，可能已經收起來了');
    return row;
  }

  // 送給瀏覽器的一桌：單人題只看得到自己的盤面，記憶翻翻樂的牌面、踩地雷的雷區、猜數字的答案都先拿掉
  pubTable(row, g, viewerId) {
    return { id: row.id, kind: row.kind, createdBy: row.created_by, createdAt: row.created_at, updatedAt: row.updated_at, game: publicGame(g, viewerId) };
  }

  // 打開小遊戲頁面的家人：每個人收到自己看得到的那一份
  broadcastTable(conversationId, row, g) {
    for (const ws of this.ctx.getWebSockets(`g:${conversationId}`)) {
      const a = ws.deserializeAttachment();
      if (!a) continue;
      try { ws.send(JSON.stringify({ type: 'gametable', conversationId, table: this.pubTable(row, g, a.userId) })); } catch {}
    }
  }

  sendToGames(conversationId, event) {
    const str = JSON.stringify(event);
    for (const ws of this.ctx.getWebSockets(`g:${conversationId}`)) { try { ws.send(str); } catch {} }
  }

  closeGameSockets(userId, conversationId = null) {
    for (const ws of this.ctx.getWebSockets(`gu:${userId}`)) {
      const a = ws.deserializeAttachment() || {};
      if (conversationId === null || a.games === conversationId) {
        try { ws.close(4003, 'games access revoked'); } catch {}
      }
    }
  }

  gameList(me, conversationId) {
    const conv = this.requireMember(conversationId, me.id);
    const memberRows = this.sql
      .exec(`SELECT u.id, u.display_name, u.avatar_color FROM members m JOIN users u ON u.id = m.user_id WHERE m.conversation_id = ?`, conversationId)
      .toArray();
    let title = conv.name || '';
    if (conv.type === 'dm') {
      const other = memberRows.find((r) => r.id !== me.id);
      title = other ? `${me.display_name} 和 ${other.display_name}` : me.display_name;
    }
    // 已經離開聊天室的人，名字也要找得到（他們開過的桌、坐過的位子還在）
    const ids = new Set(memberRows.map((r) => r.id));
    const rows = this.sql
      .exec(`SELECT * FROM game_tables WHERE conversation_id = ? ORDER BY updated_at DESC, id DESC LIMIT ?`, conversationId, GAME_TABLES_MAX)
      .toArray();
    const tables = rows.map((r) => this.pubTable(r, JSON.parse(r.state), me.id));
    const names = this.userNames();
    const extra = new Set();
    const walk = (v, k) => {
      if (Array.isArray(v)) { if (k === 'seats') v.forEach((x) => typeof x === 'number' && extra.add(x)); else v.forEach((x) => walk(x)); }
      else if (v && typeof v === 'object') for (const [kk, vv] of Object.entries(v)) {
        if ((kk === 'userId' || kk === 'holder' || kk === 'createdBy') && typeof vv === 'number') extra.add(vv);
        else if (kk === 'contrib' && vv) Object.keys(vv).forEach((x) => extra.add(Number(x)));
        else walk(vv, kk);
      }
    };
    walk(tables);
    const members = memberRows.map((r) => ({ id: r.id, name: r.display_name, color: r.avatar_color }));
    for (const id of extra) if (!ids.has(id) && names.has(id)) members.push({ id, name: names.get(id), color: null, left: true });
    return json({ me: me.id, title, members, kinds: Object.keys(GAME_KINDS), tables });
  }

  async gameCreate(request, me, conversationId) {
    this.requireMember(conversationId, me.id);
    const body = await this.readJson(request, 2000);
    const kind = String(body.kind || '');
    if (!Object.hasOwn(GAME_KINDS, kind)) throw new HttpError(400, '沒有這款遊戲');
    const now = Date.now();
    const g = newGameState(kind, me.id);
    const row = this.sql
      .exec(`INSERT INTO game_tables (conversation_id, kind, state, created_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?) RETURNING *`,
        conversationId, kind, JSON.stringify(g), me.id, now, now)
      .one();
    // 超過 30 桌：最久沒人玩的那幾桌自動收起來
    const old = this.sql
      .exec(`SELECT id FROM game_tables WHERE conversation_id = ? ORDER BY updated_at DESC, id DESC LIMIT -1 OFFSET ?`, conversationId, GAME_TABLES_MAX)
      .toArray();
    for (const o of old) {
      this.sql.exec(`DELETE FROM game_tables WHERE id = ?`, o.id);
      this.sendToGames(conversationId, { type: 'gametable-removed', conversationId, tableId: o.id });
    }
    this.broadcastTable(conversationId, row, g);
    return json({ table: this.pubTable(row, g, me.id) });
  }

  // 加入座位／落子／滑動／接手／重來（規則在 games.js），還有「在聊天室邀請大家」
  async gameTableAction(request, me, conversationId, tableId) {
    this.requireMember(conversationId, me.id);
    const row = this.gameTableOf(conversationId, tableId);
    const body = await this.readJson(request, 5000);
    const now = Date.now();
    if (body.action === 'invite') {
      if (now - row.invited_at < GAME_INVITE_GAP) throw new HttpError(429, '剛剛才邀請過，等一下再邀請吧');
      this.sql.exec(`UPDATE game_tables SET invited_at = ? WHERE id = ?`, now, tableId);
      this.addSystemMessage(conversationId, `🎮 ${me.display_name} 邀請大家一起玩${GAME_KINDS[row.kind].title}，打開聊天室選單的「小遊戲」就看得到這一桌`);
      return json({ ok: true });
    }
    let g;
    try { g = JSON.parse(row.state); } catch { throw new HttpError(404, '找不到這一桌，可能已經收起來了'); }
    try {
      applyGameAction(g, me, body, now);
    } catch (e) {
      if (e instanceof GameError) throw new HttpError(e.status, e.message);
      throw e;
    }
    this.sql.exec(`UPDATE game_tables SET state = ?, updated_at = ? WHERE id = ?`, JSON.stringify(g), now, tableId);
    const next = { ...row, updated_at: now };
    this.broadcastTable(conversationId, next, g);
    return json({ table: this.pubTable(next, g, me.id) });
  }

  // 收起這一桌：開桌的人隨時可以收；一天沒人動之後，聊天室裡誰都可以收
  gameTableDelete(me, conversationId, tableId) {
    this.requireMember(conversationId, me.id);
    const row = this.gameTableOf(conversationId, tableId);
    if (row.created_by !== me.id && Date.now() - row.updated_at < DAY)
      throw new HttpError(403, '只有開這一桌的人可以收起來（一天沒人玩之後大家都可以收）');
    this.sql.exec(`DELETE FROM game_tables WHERE id = ?`, tableId);
    this.sendToGames(conversationId, { type: 'gametable-removed', conversationId, tableId });
    return json({ ok: true });
  }
  // ▲ 小遊戲

  sendToUsers(userIds, event) {
    const str = JSON.stringify(event);
    for (const uid of new Set(userIds)) {
      for (const ws of this.ctx.getWebSockets(`u:${uid}`)) {
        try {
          ws.send(str);
        } catch {}
      }
    }
  }

  broadcastAll(event) {
    const str = JSON.stringify(event);
    for (const ws of this.ctx.getWebSockets()) {
      try {
        ws.send(str);
      } catch {}
    }
  }
}
