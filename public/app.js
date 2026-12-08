/* CIM — LINE 風格網頁聊天室（前端） */
'use strict';

/* ---------- 小工具 ---------- */

const $ = (id) => document.getElementById(id);

function el(tag, attrs, ...children) {
  const n = document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v === null || v === undefined) continue;
      if (k === 'class') n.className = v;
      else if (k === 'text') n.textContent = v;
      else if (k === 'html') n.innerHTML = v; // 只用於內建 SVG 圖示
      else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
      else if (v === true) n.setAttribute(k, ''); // disabled、hidden 這類布林屬性
      else if (v === false) continue;             // false 代表不要這個屬性
      else n.setAttribute(k, v);
    }
  }
  for (const c of children.flat(9)) {
    if (c === null || c === undefined || c === false) continue;
    n.append(c.nodeType ? c : String(c));
  }
  return n;
}

const ICONS = {
  chat: '<path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/>',
  users: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
  plus: '<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>',
  back: '<polyline points="15 18 9 12 15 6"/>',
  menu: '<line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/>',
  image: '<rect x="3" y="3" width="18" height="18" rx="2" ry="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/>',
  smile: '<circle cx="12" cy="12" r="10"/><path d="M8 14s1.5 2 4 2 4-2 4-2"/><line x1="9" y1="9" x2="9.01" y2="9"/><line x1="15" y1="9" x2="15.01" y2="9"/>',
  send: '<line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/>',
  x: '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',
  down: '<polyline points="6 9 12 15 18 9"/>',
  check: '<polyline points="20 6 9 17 4 12"/>',
  camera: '<path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/>',
  search: '<circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>',
  mic: '<path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" y1="19" x2="12" y2="23"/><line x1="8" y1="23" x2="16" y2="23"/>',
  tools: '<rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/>',
  pin: '<path d="M3 10v4h3l6 4V6l-6 4H3z"/><path d="M16.5 8.5a5 5 0 0 1 0 7"/>',
  play: '<polygon points="6 3 20 12 6 21 6 3"/>',
  pause: '<rect x="5" y="4" width="5" height="16" rx="1"/><rect x="14" y="4" width="5" height="16" rx="1"/>',
  trash: '<polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
  reply: '<polyline points="9 14 4 9 9 4"/><path d="M20 20v-7a4 4 0 0 0-4-4H4"/>',
  globe: '<circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/>',
  plane: '<path d="M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/>',
  upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/>',
};

function iconSvg(name) {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICONS[name] || ''}</svg>`;
}

function icon(name, size) {
  const s = el('span', { class: 'ic', html: iconSvg(name) });
  if (size) { s.style.width = s.style.height = size + 'px'; }
  return s;
}

function injectIcons() {
  document.querySelectorAll('[data-icon]').forEach((node) => {
    node.innerHTML = node.classList.contains('ic')
      ? iconSvg(node.dataset.icon)
      : '';
    if (!node.classList.contains('ic')) node.append(icon(node.dataset.icon));
  });
}

const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'];
const timeFmt = new Intl.DateTimeFormat('zh-TW', { hour: 'numeric', minute: '2-digit', hour12: true });
const fmtTime = (ts) => timeFmt.format(ts);
const sameDay = (a, b) => new Date(a).toDateString() === new Date(b).toDateString();

function fmtListTime(ts) {
  const d = new Date(ts);
  const now = new Date();
  if (sameDay(ts, now)) return fmtTime(ts);
  const yesterday = new Date(now); yesterday.setDate(now.getDate() - 1);
  if (sameDay(ts, yesterday)) return '昨天';
  if (d.getFullYear() === now.getFullYear()) return `${d.getMonth() + 1}/${d.getDate()}`;
  return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`;
}

function fmtDateSep(ts) {
  const d = new Date(ts);
  const now = new Date();
  if (sameDay(ts, now)) return '今天';
  const yesterday = new Date(now); yesterday.setDate(now.getDate() - 1);
  if (sameDay(ts, yesterday)) return '昨天';
  const base = `${d.getMonth() + 1}月${d.getDate()}日（週${WEEKDAYS[d.getDay()]}）`;
  return d.getFullYear() === now.getFullYear() ? base : `${d.getFullYear()}年${base}`;
}

function toast(msg) {
  const t = el('div', { class: 'toast', text: msg });
  $('toast-root').append(t);
  setTimeout(() => t.remove(), 2600);
}

// 訊息中的網址：http(s):// 或 www. 開頭，遇到空白、引號或中文標點即結束
// （與伺服器 src/chatserver.js 的 URL_RE / trimUrlTail 保持一致）
const URL_RE = /(?:https?:\/\/|www\.)[^\s<>"'`\u3000、，。！？：；（）「」『』【】《》〈〉…]+/gi;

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

// 只允許 http/https 連結；擋掉 javascript:/data: 等偽裝網址（避免點擊執行程式碼）。
// 協定驗證通過就回傳原字串，保留使用者看到的網址原樣（不做正規化）
function safeHttpUrl(u) {
  try {
    const parsed = new URL(u);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? u : null;
  } catch { return null; }
}

// 把文字中的網址轉成可點的超連結（新分頁開啟），其餘維持純文字
function renderText(text) {
  const frag = document.createDocumentFragment();
  let last = 0;
  for (const m of text.matchAll(URL_RE)) {
    const raw = trimUrlTail(m[0]);
    if (!raw) continue;
    const href = safeHttpUrl(/^https?:\/\//i.test(raw) ? raw : 'https://' + raw);
    if (!href) continue;
    if (m.index > last) frag.append(text.slice(last, m.index));
    frag.append(el('a', {
      class: 'msg-link', href, target: '_blank', rel: 'noopener noreferrer nofollow', text: raw,
    }));
    last = m.index + raw.length;
  }
  if (last < text.length) frag.append(text.slice(last));
  return frag;
}

/* ---------- 狀態 ---------- */

const state = {
  token: localStorage.getItem('cim_token') || null,
  me: null,
  users: new Map(),          // userId -> user
  convs: [],                 // 聊天室清單（伺服器格式）
  currentConv: null,         // 目前開啟的聊天室 id
  msgCache: new Map(),       // convId -> { messages, members, hasMore }
  ws: null,
  wsRetry: 0,
  wsAlive: false,
  heartbeat: null,
  lastReadSent: new Map(),   // convId -> 已回報的已讀訊息 id
  typingTimer: null,
  lastTypingSent: 0,
  tab: 'chats',
  authMode: 'login',
  appInfo: null,
  sound: localStorage.getItem('cim_sound') !== '0',
  soundKey: localStorage.getItem('cim_sound_key') || 'ding', // 選了哪一種提示音（清單在 SOUNDS）
  notify: localStorage.getItem('cim_notify') !== '0',
  notifDismissed: localStorage.getItem('cim_notif_dismissed') === '1',
  theme: localStorage.getItem('cim_theme') || 'auto',
  skin: localStorage.getItem('cim_skin') || 'techo',
  fontSize: localStorage.getItem('cim_font') || 'md',
  typeface: localStorage.getItem('cim_typeface') || 'default',
  stealth: localStorage.getItem('cim_stealth') === '1',
  pushOn: localStorage.getItem('cim_push') === '1',
  installPrompt: null,        // beforeinstallprompt 事件（Android／桌面 Chrome 可一鍵安裝）
  installDismissed: localStorage.getItem('cim_install_dismissed') === '1',
  replyTarget: null,          // { id, convId, name, preview }
  unreadMarker: null,         // { convId, afterId }：本次打開聊天室的未讀分隔線位置
  customStickers: null,       // 自訂貼圖清單（懶載入）
  stickerMap: new Map(),      // sticker id -> data URL
  toolTab: 'shopping',
  toolsOpen: false,          // 聊天室小工具彈窗是否開著（決定要不要即時重畫）
  toolConv: null,            // 小工具是從哪個聊天室打開的（行事曆顯示「我的行事曆」用）
  foodGroups: null,          // 「今天吃什麼」勾選的類別（懶載入自 localStorage）
  trips: [],                  // 旅遊行程清單（摘要）
  currentTrip: null,          // 正在看的旅程 id
  tripDetail: null,           // 正在看的旅程完整資料
  rec: null,                  // 錄音中：{ recorder, chunks, timer, seconds, stream }
  audio: null,                // 播放中：{ el, mid, posEl, btnEl }
};

const userOf = (id) => state.users.get(id) || null;
const nameOf = (id, fallback) => { const u = userOf(id); return u ? u.displayName : (fallback || '未知'); };
const convById = (id) => state.convs.find((c) => c.id === id) || null;
const isMemo = (conv) => conv.type === 'dm' && conv.members.length === 1;

function dmPartner(conv) {
  if (conv.type !== 'dm') return null;
  const other = conv.members.find((m) => m.userId !== state.me.id);
  return other ? userOf(other.userId) : state.me;
}

function convTitle(conv) {
  if (conv.type === 'group') return conv.name || '群組';
  if (isMemo(conv)) return '我的記事本';
  const partner = dmPartner(conv);
  return partner ? partner.displayName : '對話';
}

function msgPreview(m) {
  if (!m) return '尚無訊息';
  if (m.deleted) return '已收回訊息';
  if (m.type === 'system') return m.content;
  if (m.type === 'image') return '[圖片]';
  if (m.type === 'sticker') return m.content.startsWith('sid:') ? '[貼圖]' : '[貼圖] ' + m.content;
  if (m.type === 'audio') return '[語音訊息]';
  if (m.type === 'poll') {
    try { return '[投票] ' + JSON.parse(m.content).q; } catch { return '[投票]'; }
  }
  if (m.type === 'game') return '[小遊戲]'; // 以前放在聊天訊息裡的小遊戲（現在搬到小遊戲頁面），舊訊息還在
  return m.content.replace(/\n/g, ' ');
}

/* ---------- API ---------- */

async function api(path, options = {}) {
  const headers = { ...(options.headers || {}) };
  let { timeout, ...opts } = options;
  if (opts.body !== undefined && !(opts.body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
    opts = { ...opts, body: JSON.stringify(opts.body) };
  }
  if (state.token) headers['Authorization'] = 'Bearer ' + state.token;
  let res;
  let timer = null;
  try {
    if (timeout) {
      const ac = new AbortController();
      timer = setTimeout(() => ac.abort(), timeout);
      opts = { ...opts, signal: ac.signal };
    }
    res = await fetch(path, { ...opts, headers });
  } catch {
    // 連不上（離線、逾時）：標記起來，旅遊頁會改用存在這台裝置的資料
    const err = new Error('無法連線到伺服器，請檢查網路');
    err.offline = true;
    throw err;
  } finally {
    clearTimeout(timer);
  }
  let data = null;
  try { data = await res.json(); } catch { /* 非 JSON */ }
  if (res.status === 401 && !path.startsWith('/api/login') && !path.startsWith('/api/register')) {
    sessionExpired();
    throw new Error((data && data.error) || '請重新登入');
  }
  if (!res.ok) {
    const err = new Error((data && data.error) || `發生錯誤（${res.status}）`);
    err.status = res.status; // 409＝別人剛改過（旅程多人編輯）
    throw err;
  }
  return data;
}

function sessionExpired() {
  if (!state.token) return;
  state.token = null;
  localStorage.removeItem('cim_token');
  resetTripsOnLogout();
  stopWs();
  showAuth();
  toast('登入已過期，請重新登入');
}

/* ---------- 頭像 ---------- */

function avatarEl(user, size, extraClass) {
  const d = el('div', { class: 'avatar' + (extraClass ? ' ' + extraClass : '') });
  d.style.width = d.style.height = size + 'px';
  if (user && user.avatar) {
    d.append(el('img', { src: user.avatar, alt: '' }));
  } else {
    d.style.background = (user && user.avatarColor) || '#98A2B3';
    d.style.fontSize = Math.round(size * 0.42) + 'px';
    d.textContent = user ? [...user.displayName][0] : '?';
  }
  return d;
}

function groupAvatarEl(size) {
  const d = el('div', { class: 'avatar group-avatar' });
  d.style.width = d.style.height = size + 'px';
  d.append(icon('users', Math.round(size * 0.55)));
  return d;
}

function convAvatarEl(conv, size) {
  if (conv.type === 'group') {
    if (conv.avatar) {
      const d = el('div', { class: 'avatar' });
      d.style.width = d.style.height = size + 'px';
      d.append(el('img', { src: conv.avatar, alt: '' }));
      return d;
    }
    return groupAvatarEl(size);
  }
  return avatarEl(dmPartner(conv), size);
}

/* ---------- 登入／註冊 ---------- */

function showAuth() {
  state.authMode = 'login';
  $('app').classList.add('hidden');
  $('auth').classList.remove('hidden');
  document.body.classList.remove('chat-open');
  refreshAppInfo();
}

async function refreshAppInfo() {
  try {
    state.appInfo = await api('/api/app-info');
  } catch {
    state.appInfo = { firstRun: false, registrationOpen: true };
  }
  if (state.appInfo.firstRun) setAuthMode('register');
  else renderAuthMode();
}

function setAuthMode(mode) {
  state.authMode = mode;
  renderAuthMode();
}

function renderAuthMode() {
  const reg = state.authMode === 'register';
  const info = state.appInfo || {};
  $('auth-tab-login').classList.toggle('active', !reg);
  $('auth-tab-register').classList.toggle('active', reg);
  $('f-displayname').classList.toggle('hidden', !reg);
  $('firstrun-hint').classList.toggle('hidden', !(reg && info.firstRun));
  $('f-invite').classList.toggle('hidden', !(reg && !info.firstRun && info.registrationOpen));
  $('reg-closed').classList.toggle('hidden', !(reg && !info.firstRun && !info.registrationOpen));
  $('auth-submit').textContent = reg ? '註冊' : '登入';
  $('auth-submit').disabled = reg && !info.firstRun && !info.registrationOpen;
  $('f-password').autocomplete = reg ? 'new-password' : 'current-password';
  $('auth-error').classList.add('hidden');
}

async function submitAuth(e) {
  e.preventDefault();
  const errBox = $('auth-error');
  errBox.classList.add('hidden');
  const username = $('f-username').value.trim();
  const password = $('f-password').value;
  try {
    $('auth-submit').disabled = true;
    let data;
    if (state.authMode === 'register') {
      data = await api('/api/register', {
        method: 'POST',
        body: {
          username,
          password,
          displayName: $('f-displayname').value.trim(),
          inviteCode: $('f-invite').value.trim(),
        },
      });
    } else {
      data = await api('/api/login', { method: 'POST', body: { username, password } });
    }
    state.token = data.token;
    localStorage.setItem('cim_token', data.token);
    state.me = data.user;
    $('f-password').value = '';
    await enterApp();
  } catch (err) {
    errBox.textContent = err.message;
    errBox.classList.remove('hidden');
  } finally {
    const info = state.appInfo || {};
    $('auth-submit').disabled =
      state.authMode === 'register' && !info.firstRun && !info.registrationOpen;
  }
}

/* ---------- 進入主畫面 ---------- */

async function enterApp() {
  leaveOfflineMode();
  $('auth').classList.add('hidden');
  $('app').classList.remove('hidden');
  await Promise.all([loadUsers(), loadConvs()]);
  offlineRememberMe();
  flushTripQueue();
  renderFriends();
  renderSettings();
  switchTab(location.hash.startsWith('#trips') ? 'trips' : 'chats');
  connectWs();
  updateNotifBanner();
  syncPushSubscription();
  if (state.appInfo === null) {
    api('/api/app-info').then((i) => { state.appInfo = i; }).catch(() => {});
  }
}

async function loadUsers() {
  const data = await api('/api/users');
  state.users = new Map(data.users.map((u) => [u.id, u]));
  state.usersPrivacy = !!data.privacy;
}

let convsLoading = null;
async function loadConvs() {
  if (convsLoading) return convsLoading;
  convsLoading = (async () => {
    try {
      const data = await api('/api/conversations');
      state.convs = data.conversations;
      renderChatList();
      updateUnreadBadges();
      if (state.currentConv) {
        const conv = convById(state.currentConv);
        if (!conv) closeChat();
        else { updateChatHeader(conv); applyWallpaper(conv); }
      }
    } finally {
      convsLoading = null;
    }
  })();
  return convsLoading;
}

let convsChangedTimer = null;
function scheduleConvReload() {
  clearTimeout(convsChangedTimer);
  convsChangedTimer = setTimeout(async () => {
    await loadUsers().catch(() => {});
    await loadConvs().catch(() => {});
    renderFriends();
  }, 200);
}

/* ---------- 分頁切換 ---------- */

function switchTab(tab) {
  state.tab = tab;
  document.querySelectorAll('.nav-btn').forEach((b) =>
    b.classList.toggle('active', b.dataset.tab === tab));
  $('tab-chats').classList.toggle('hidden', tab !== 'chats');
  $('tab-friends').classList.toggle('hidden', tab !== 'friends');
  $('tab-settings').classList.toggle('hidden', tab !== 'settings');
  // 旅遊行程是獨立的整頁版面：隱藏左側面板與聊天視窗
  document.body.classList.toggle('trips-mode', tab === 'trips');
  $('trips').classList.toggle('hidden', tab !== 'trips');
  if (tab === 'friends') renderFriends();
  if (tab === 'settings') renderSettings();
  // 小工具已移進聊天室彈窗（openToolsModal），不再是底部分頁
  if (tab === 'trips') {
    if (!location.hash.startsWith('#trips')) setTripHash(state.currentTrip);
    renderTrips();
  } else {
    if (location.hash.startsWith('#trips')) history.replaceState(null, '', location.pathname + location.search);
    document.body.classList.remove('trip-open');
  }
  document.body.classList.remove('chat-open');
  updateOfflinePill();
}

/* ---------- 聊天清單 ---------- */

function renderChatList() {
  const box = $('chat-list');
  box.textContent = '';
  if (!state.convs.length) {
    box.append(el('div', { class: 'list-empty', text: '還沒有任何聊天。\n到「好友」找人開始聊天，或按右上角＋建立群組。' }));
    return;
  }
  for (const conv of state.convs) {
    const row = el('button', { class: 'row', onclick: () => openConv(conv.id) },
      convAvatarEl(conv, 52),
      el('div', { class: 'row-main' },
        el('div', { class: 'row-title-line' },
          conv.pinnedChat ? el('span', { class: 'row-pin' }, icon('pin', 14)) : null,
          el('div', { class: 'row-name', text: convTitle(conv) }),
          conv.type === 'group' ? el('span', { class: 'row-count', text: String(conv.members.length) }) : null),
        el('div', { class: 'row-sub', text: previewWithSender(conv) })),
      el('div', { class: 'row-side' },
        el('div', { class: 'row-time', text: conv.lastMessage ? fmtListTime(conv.lastActivity) : '' }),
        conv.unread > 0 ? el('span', { class: 'badge', text: conv.unread > 99 ? '99+' : String(conv.unread) }) : null));
    bindLongPress(row, () => convMenuModal(conv));
    box.append(row);
  }
}

/* ---------- 聊天室長按選單（置頂／背景） ---------- */

async function toggleConvPin(conv) {
  try {
    await api(`/api/conversations/${conv.id}/prefs`, {
      method: 'PATCH', body: { pinned: !conv.pinnedChat },
    });
    conv.pinnedChat = !conv.pinnedChat;
    await loadConvs().catch(() => {});
    toast(conv.pinnedChat ? '已置頂' : '已取消置頂');
  } catch (e2) { toast(e2.message); }
}

function convMenuModal(conv) {
  const close = openModal(el('div', { class: 'modal' },
    el('div', { class: 'modal-title', text: convTitle(conv) }),
    el('div', { class: 'modal-body' },
      el('button', {
        class: 'set-item', onclick: () => { close(); toggleConvPin(conv); },
      }, el('span', { class: 'grow', text: conv.pinnedChat ? '取消置頂' : '置頂聊天室' })),
      el('button', {
        class: 'set-item', onclick: () => { close(); wallpaperModal(conv); },
      }, el('span', { class: 'grow', text: '聊天室背景' }))),
    el('div', { class: 'modal-actions' },
      el('button', { class: 'btn btn-ghost', text: '關閉', onclick: () => close() }))));
}

const WALLPAPER_COLORS = ['#F0E9D8', '#F3E3E7', '#E2EBF2', '#E4EFE1', '#EFE8F5', '#F6EFDD'];

async function setWallpaper(conv, value) {
  await api(`/api/conversations/${conv.id}/prefs`, { method: 'PATCH', body: { wallpaper: value } });
  conv.wallpaper = value;
  if (state.currentConv === conv.id) applyWallpaper(conv);
}

function wallpaperModal(conv) {
  const dots = el('div', { class: 'wp-dots' });
  for (const c of WALLPAPER_COLORS) {
    const d = el('button', { type: 'button', class: 'wp-dot', 'aria-label': '背景顏色' });
    d.style.background = c;
    if (conv.wallpaper === 'c:' + c) d.classList.add('active');
    d.addEventListener('click', async () => {
      try { await setWallpaper(conv, 'c:' + c); close(); toast('背景已更換'); }
      catch (e2) { toast(e2.message); }
    });
    dots.append(d);
  }
  const close = openModal(el('div', { class: 'modal' },
    el('div', { class: 'modal-title', text: '聊天室背景' }),
    el('div', { class: 'modal-body' },
      el('div', { class: 'set-note', text: '只改變你自己看到的背景，親友不受影響。' }),
      dots,
      el('button', {
        class: 'set-item', onclick: () => pickWallpaperPhoto(conv, () => close()),
      }, el('span', { class: 'grow', text: '🖼️ 用自己的照片' })),
      conv.wallpaper ? el('button', {
        class: 'set-item', onclick: async () => {
          try { await setWallpaper(conv, null); close(); toast('已恢復預設背景'); }
          catch (e2) { toast(e2.message); }
        },
      }, el('span', { class: 'grow', text: '恢復預設背景' })) : null),
    el('div', { class: 'modal-actions' },
      el('button', { class: 'btn btn-ghost', text: '關閉', onclick: () => close() }))));
}

function pickFile(accept, onFile) {
  const input = el('input', { type: 'file', accept, hidden: '' });
  document.body.append(input);
  input.addEventListener('change', () => {
    const f = input.files && input.files[0];
    input.remove();
    if (f) onFile(f);
  });
  input.click();
}

function pickWallpaperPhoto(conv, done) {
  pickFile('image/*', async (file) => {
    try {
      toast('圖片處理中…');
      const dataUrl = await compressImage(file, 1080, 430000);
      await setWallpaper(conv, dataUrl);
      done();
      toast('背景已更換');
    } catch (e2) { toast(e2.message || '無法設定背景'); }
  });
}

function previewWithSender(conv) {
  const m = conv.lastMessage;
  if (!m) return '尚無訊息';
  if (conv.type === 'group' && m.type !== 'system' && !m.deleted) {
    const who = m.senderId === state.me.id ? '我' : nameOf(m.senderId);
    return `${who}：${msgPreview(m)}`;
  }
  return msgPreview(m);
}

function updateUnreadBadges() {
  const total = state.convs.reduce((s, c) => s + (c.unread || 0), 0);
  const badge = $('nav-unread');
  badge.classList.toggle('hidden', total === 0);
  badge.textContent = total > 99 ? '99+' : String(total);
  const base = state.stealth ? '線上文件' : 'CHAT';
  document.title = total > 0 ? `(${total}) ${base}` : base;
}

/* ---------- 好友 ---------- */

function renderFriends() {
  if (!state.me) return;
  const box = $('friend-list');
  box.textContent = '';
  // 隱私模式下（非管理員）才需要「加好友」按鈕；管理員本來就看得到全部
  $('btn-add-friend').classList.toggle('hidden', !(state.usersPrivacy && !state.me.isAdmin));

  const meRow = el('button', {
    class: 'row',
    onclick: () => openDmWith(state.me.id),
  },
    avatarEl(state.me, 52),
    el('div', { class: 'row-main' },
      el('div', { class: 'row-name' },
        el('span', { text: state.me.displayName }),
        state.me.isAdmin ? el('span', { class: 'role-badge', text: '👑 管理員' }) : null),
      el('div', { class: 'row-sub', text: '我的記事本 — 傳訊息給自己做筆記' })));
  box.append(meRow);

  const others = [...state.users.values()].filter((u) => u.id !== state.me.id && !u.disabled);
  box.append(el('div', { class: 'list-section', text: `好友 ${others.length}` }));
  if (!others.length) {
    const emptyText = state.usersPrivacy && !state.me.isAdmin
      ? '還沒有其他好友。\n點右上「＋」輸入親友的帳號加好友，\n或請管理員把你拉進群組。'
      : '還沒有其他成員。\n到「設定」複製邀請訊息，傳給親友請他們註冊！';
    box.append(el('div', { class: 'list-empty', text: emptyText }));
    return;
  }
  for (const u of others) {
    const row = el('button', { class: 'row', onclick: () => showProfile(u) },
      avatarEl(u, 52),
      el('div', { class: 'row-main' },
        el('div', { class: 'row-name' },
          el('span', { text: u.displayName }),
          u.isAdmin ? el('span', { class: 'role-badge', text: '👑 管理員' }) : null),
        el('div', { class: 'row-sub', text: u.statusMessage || '@' + u.username })));
    if (state.usersPrivacy && !state.me.isAdmin && !u.isAdmin) {
      bindLongPress(row, async () => {
        const v = await openSheet([{ label: `移除好友「${u.displayName}」`, value: 'rm', danger: true }]);
        if (v !== 'rm') return;
        try {
          await api(`/api/contacts/${u.id}`, { method: 'DELETE' });
          await loadUsers();
          renderFriends();
          toast('已移除好友');
        } catch (e2) { toast(e2.message); }
      });
    }
    box.append(row);
  }
  box.append(el('div', {
    class: 'list-note',
    text: state.me.isAdmin
      ? '你是管理員，看得到所有成員。其他成員只會看到你，以及跟他同一個群組的人。'
      : '為了保護隱私，這裡只會顯示管理員，以及跟你同一個群組的成員。',
  }));
}

async function addFriendModal() {
  const v = await promptModal('加好友', {
    placeholder: '輸入對方的帳號（英文小寫）', maxlength: 20,
  });
  if (v === null || !v.trim()) return;
  try {
    const data = await api('/api/contacts', { method: 'POST', body: { username: v.trim() } });
    await loadUsers();
    renderFriends();
    toast(`已加入「${data.user.displayName}」！`);
  } catch (e2) { toast(e2.message); }
}

function showProfile(user) {
  const close = openModal(
    el('div', { class: 'modal' },
      el('div', { class: 'modal-body' },
        el('div', { class: 'profile-card' },
          avatarEl(user, 88),
          el('div', { class: 'p-name', text: user.displayName }),
          user.isAdmin ? el('div', { class: 'role-badge profile-badge', text: '👑 管理員' }) : null,
          user.statusMessage ? el('div', { class: 'p-status', text: user.statusMessage }) : null,
          el('div', { class: 'p-username', text: '@' + user.username }))),
      el('div', { class: 'modal-actions' },
        el('button', { class: 'btn btn-ghost', text: '關閉', onclick: () => close() }),
        el('button', {
          class: 'btn btn-primary', text: '傳訊息',
          onclick: () => { close(); openDmWith(user.id); },
        }))));
}

async function openDmWith(userId) {
  try {
    const data = await api('/api/conversations', { method: 'POST', body: { type: 'dm', userId } });
    if (!convById(data.conversation.id)) {
      state.convs.unshift(data.conversation);
    }
    await loadConvs().catch(() => {});
    switchTab('chats');
    openConv(data.conversation.id);
  } catch (err) {
    toast(err.message);
  }
}

/* ---------- 設定 ---------- */

// 設定頁的「字型」列：值用該字型本身顯示
function typefaceSettingItem() {
  const tf = typefaceOf(state.typeface);
  const item = setItem('字型', tf.name, openTypefacePicker);
  const value = item.querySelector('.value');
  if (value) value.style.fontFamily = `var(${tf.body})`;
  return item;
}

function setItem(label, value, onclick) {
  return el('button', { class: 'set-item', onclick },
    el('span', { class: 'grow', text: label }),
    value !== null ? el('span', { class: 'value', text: value }) : null);
}

function switchItem(label, checked, onchange) {
  const input = el('input', { type: 'checkbox' });
  input.checked = checked;
  input.addEventListener('change', () => onchange(input.checked));
  return el('div', { class: 'set-item' },
    el('span', { class: 'grow', text: label }),
    el('label', { class: 'switch' }, input, el('span', { class: 'track' })));
}

function renderSettings() {
  if (!state.me) return;
  const box = $('settings-body');
  box.textContent = '';

  // 個人檔案
  const avatarWrap = avatarEl(state.me, 64);
  avatarWrap.style.cursor = 'pointer';
  avatarWrap.addEventListener('click', changeAvatar);
  box.append(el('div', { class: 'set-group' },
    el('div', { class: 'set-profile' },
      avatarWrap,
      el('div', { class: 'set-profile-info' },
        el('div', { class: 'set-profile-name', text: state.me.displayName }),
        el('div', { class: 'set-profile-status', text: state.me.statusMessage || '（尚未設定狀態消息）' })),
      icon('camera')),
    setItem('暱稱', state.me.displayName, async () => {
      const v = await promptModal('修改暱稱', { value: state.me.displayName, maxlength: 30 });
      if (v === null) return;
      patchMe({ displayName: v });
    }),
    setItem('狀態消息', state.me.statusMessage || '未設定', async () => {
      const v = await promptModal('狀態消息', {
        value: state.me.statusMessage, maxlength: 100, placeholder: '寫點什麼給大家看…', allowEmpty: true,
      });
      if (v === null) return;
      patchMe({ statusMessage: v });
    })));

  // 外觀
  box.append(el('div', { class: 'set-group' },
    el('div', { class: 'set-group-title', text: '外觀' }),
    skinRow(),
    el('div', { class: 'set-item' },
      el('span', { text: '主題' }),
      segControl([['auto', '自動'], ['light', '淺色'], ['dark', '深色']], state.theme, (v) => {
        state.theme = v;
        localStorage.setItem('cim_theme', v);
        applyAppearance();
        renderSettings();
      })),
    el('div', { class: 'set-item' },
      el('span', { text: '字體大小' }),
      segControl([['sm', '小'], ['md', '標準'], ['lg', '大'], ['xl', '特大']], state.fontSize, (v) => {
        state.fontSize = v;
        localStorage.setItem('cim_font', v);
        applyAppearance();
        renderSettings();
      })),
    typefaceSettingItem()));

  // 我的行事曆（LINE 行事曆 bot 的 iCal 網址）
  box.append(el('div', { class: 'set-group' },
    el('div', { class: 'set-group-title', text: '我的行事曆' }),
    setItem('📗 連結 LINE 行事曆', null, extCalModal),
    el('div', { class: 'set-note', text: '連結後，在聊天室選單的「行事曆」看得到自己的行程；每個聊天室可以各自決定要不要開放給成員看（成員只看得到標題和時間）。' })));

  // 加入主畫面
  if (canInstall()) {
    box.append(el('div', { class: 'set-group' },
      el('div', { class: 'set-group-title', text: '加入主畫面' }),
      setItem('📲 把 CHAT 加到主畫面', null, doInstall),
      el('div', { class: 'set-note', text: '加入後從主畫面圖示開啟，就像一般 App。Android 按下直接安裝；iPhone 會顯示 Safari 操作步驟。' })));
  }

  // 通知
  const notifGroup = el('div', { class: 'set-group' },
    el('div', { class: 'set-group-title', text: '通知' }),
    switchItem('桌面通知', state.notify, async (on) => {
      state.notify = on;
      localStorage.setItem('cim_notify', on ? '1' : '0');
      if (on) await ensureNotifPermission();
      updateNotifBanner();
    }),
    switchItem('新訊息音效', state.sound, (on) => {
      state.sound = on;
      localStorage.setItem('cim_sound', on ? '1' : '0');
      if (on) ding();
    }),
    setItem('提示音', soundOf(state.soundKey).name, openSoundPicker));
  if (pushSupported()) {
    notifGroup.append(
      switchItem('離線推播（網頁沒開也通知）', state.pushOn, async (on) => {
        if (on) {
          const ok2 = await enablePush();
          if (!ok2) { renderSettings(); return; }
          toast('離線推播已開啟');
        } else {
          await disablePush();
        }
        renderSettings();
      }),
      el('div', { class: 'set-note', text: 'iPhone 要先用 Safari「加入主畫面」、從主畫面開啟後才能開離線推播。推播內容一律只顯示「新訊息」，不會外洩聊天內容。' }));
  }
  notifGroup.append(
    switchItem('上班低調模式', state.stealth, (on) => {
      state.stealth = on;
      localStorage.setItem('cim_stealth', on ? '1' : '0');
      applyAppearance();
      toast(on ? '低調模式開啟：標題與通知都會偽裝' : '低調模式已關閉');
    }),
    el('div', { class: 'set-note', text: '低調模式：分頁標題顯示「線上文件」、分頁圖示換成文件樣式、通知只顯示「有新內容」。只影響這台裝置。' }));
  box.append(notifGroup);

  // 管理員
  if (state.me.isAdmin) {
    const codeInput = el('input', { placeholder: '設定邀請碼（親友註冊時要輸入）', maxlength: 50 });
    codeInput.style.cssText = 'flex:1;border:1px solid var(--line);border-radius:8px;padding:8px 10px;outline:none;min-width:0';
    api('/api/admin/settings').then((s) => { codeInput.value = s.inviteCode || ''; }).catch(() => {});
    const saveBtn = el('button', {
      class: 'btn btn-small btn-primary', text: '儲存',
      onclick: async () => {
        try {
          const r = await api('/api/admin/settings', { method: 'PATCH', body: { inviteCode: codeInput.value } });
          toast(r.inviteCode ? '邀請碼已更新' : '已關閉註冊');
        } catch (e2) { toast(e2.message); }
      },
    });
    const privacySwitch = switchItem('好友名單隱私', true, async (on) => {
      try {
        await api('/api/admin/settings', { method: 'PATCH', body: { privacyContacts: on } });
        toast(on ? '已開啟：親友需自行加好友才互相看得見' : '已關閉：所有成員互相看得見');
      } catch (e2) { toast(e2.message); renderSettings(); }
    });
    api('/api/admin/settings').then((s2) => {
      const input = privacySwitch.querySelector('input');
      if (input) input.checked = !!s2.privacyContacts;
    }).catch(() => {});
    box.append(el('div', { class: 'set-group' },
      el('div', { class: 'set-group-title', text: '管理員' }),
      el('div', { class: 'set-item' }, codeInput, saveBtn),
      privacySwitch,
      el('div', { class: 'set-note', text: '好友名單隱私開啟時：親友只看得到你、同聊天室的成員、以及自己輸入帳號加的好友；你（管理員）永遠看得到全部成員。' }),
      setItem('複製邀請訊息', null, async () => {
        try {
          const s = await api('/api/admin/settings');
          if (!s.inviteCode) return toast('請先設定邀請碼');
          const text = `邀請你加入我們的 CHAT 聊天室！\n1. 打開 ${location.origin}\n2. 點「註冊」建立帳號\n3. 邀請碼：${s.inviteCode}`;
          await navigator.clipboard.writeText(text);
          toast('邀請訊息已複製，貼給親友吧！');
        } catch (e2) { toast(e2.message); }
      }),
      setItem('成員管理', `${[...state.users.values()].filter((u) => !u.disabled).length} 位`, manageMembersModal),
      setItem('下載聊天備份', null, downloadBackup),
      el('div', { class: 'set-note', text: '邀請碼留空並儲存＝關閉註冊。已註冊的人不受影響。' })));
  }

  // 帳號
  box.append(el('div', { class: 'set-group' },
    el('div', { class: 'set-group-title', text: '帳號' }),
    setItem('帳號', '@' + state.me.username, () => {}),
    setItem('變更密碼', null, changePasswordModal),
    setItem('登出', null, async () => {
      if (!(await confirmModal('登出', '確定要登出嗎？'))) return;
      try { await api('/api/logout', { method: 'POST' }); } catch {}
      state.token = null;
      localStorage.removeItem('cim_token');
      resetTripsOnLogout();
      stopWs();
      closeChat();
      showAuth();
    })));

  box.append(el('div', { class: 'set-note', text: 'CHAT v1.0 — 手機瀏覽器選單中點「加入主畫面」，就能像 App 一樣使用。' }));
}

async function patchMe(body) {
  try {
    const data = await api('/api/me', { method: 'PATCH', body });
    state.me = data.user;
    state.users.set(data.user.id, data.user);
    renderSettings();
    renderFriends();
  } catch (err) { toast(err.message); }
}

function changeAvatar() {
  const items = [{ label: '選擇照片', value: 'pick' }];
  if (state.me.avatar) items.push({ label: '移除頭像', value: 'remove', danger: true });
  openSheet(items).then((v) => {
    if (v === 'pick') $('avatar-input').click();
    if (v === 'remove') patchMe({ avatar: null });
  });
}

function changePasswordModal() {
  const oldIn = el('input', { type: 'password', placeholder: '目前密碼', autocomplete: 'current-password' });
  const newIn = el('input', { type: 'password', placeholder: '新密碼（至少 6 個字元）', autocomplete: 'new-password' });
  const new2In = el('input', { type: 'password', placeholder: '再輸入一次新密碼', autocomplete: 'new-password' });
  const err = el('div', { class: 'modal-error hidden' });
  const close = openModal(el('div', { class: 'modal' },
    el('div', { class: 'modal-title', text: '變更密碼' }),
    el('div', { class: 'modal-body' }, oldIn, newIn, new2In, err),
    el('div', { class: 'modal-actions' },
      el('button', { class: 'btn btn-ghost', text: '取消', onclick: () => close() }),
      el('button', {
        class: 'btn btn-primary', text: '確定',
        onclick: async () => {
          err.classList.add('hidden');
          if (newIn.value !== new2In.value) {
            err.textContent = '兩次輸入的新密碼不一樣';
            return err.classList.remove('hidden');
          }
          try {
            await api('/api/me/password', {
              method: 'POST',
              body: { oldPassword: oldIn.value, newPassword: newIn.value },
            });
            close();
            toast('密碼已更新');
          } catch (e2) {
            err.textContent = e2.message;
            err.classList.remove('hidden');
          }
        },
      }))));
}

/* ---------- 聊天視窗 ---------- */

function openConv(convId) {
  const conv = convById(convId);
  if (!conv) return;
  if (farmPanel && farmPanel.convId !== convId) closeFarmPanel(); // 換到別的聊天室：農場面板跟著關
  state.currentConv = convId;
  document.body.classList.add('chat-open');
  $('chat-empty').classList.add('hidden');
  $('chat-view').classList.remove('hidden');
  $('typing').classList.add('hidden');
  $('btn-jump').classList.add('hidden');
  hidePicker();
  clearReply();
  cancelRec();
  updateChatHeader(conv);
  updatePinBanner(convId);
  applyWallpaper(conv);
  const mineMember = conv.members.find((x) => x.userId === state.me.id);
  state.unreadMarker = conv.unread > 0 && mineMember
    ? { convId, afterId: mineMember.lastReadId }
    : null;

  const cached = state.msgCache.get(convId);
  renderMessages(convId);
  if (cached) scrollToBottom(false);
  fetchMessages(convId).catch((e) => toast(e.message));
  if (!isTouch()) $('input').focus();
}

function closeChat() {
  closeFarmPanel();
  state.currentConv = null;
  state.unreadMarker = null;
  applyWallpaper(null);
  document.body.classList.remove('chat-open');
  $('chat-view').classList.add('hidden');
  $('chat-empty').classList.remove('hidden');
  hidePicker();
}

function applyWallpaper(conv) {
  const sc = $('msg-scroll');
  const w = conv && conv.wallpaper;
  if (w && w.startsWith('c:')) {
    sc.style.background = w.slice(2);
  } else if (w) {
    sc.style.background = `url("${w}") center / cover no-repeat`;
  } else {
    sc.style.background = '';
  }
}

function updateChatHeader(conv) {
  $('chat-title').textContent = convTitle(conv);
  let sub = '';
  if (conv.type === 'group') sub = `${conv.members.length} 位成員`;
  else if (isMemo(conv)) sub = '只有你看得到的小空間';
  else {
    const p = dmPartner(conv);
    sub = (p && p.statusMessage) || '';
  }
  $('chat-sub').textContent = sub;
  $('chat-sub').classList.toggle('hidden', !sub);
}

async function fetchMessages(convId) {
  const data = await api(`/api/conversations/${convId}/messages?limit=50`);
  state.msgCache.set(convId, {
    messages: data.messages,
    members: data.members,
    hasMore: data.hasMore,
    pinned: data.pinned || null,
    aroundMode: false,
    hasNewer: false,
  });
  if (state.currentConv === convId) {
    renderMessages(convId);
    updatePinBanner(convId);
    const sep = document.getElementById('unread-sep');
    if (sep) $('msg-scroll').scrollTop = Math.max(0, sep.offsetTop - 72);
    else scrollToBottom(false);
    sendReadIfNeeded(convId);
  }
}

async function loadOlder() {
  const convId = state.currentConv;
  const cache = state.msgCache.get(convId);
  if (!convId || !cache || !cache.hasMore || !cache.messages.length) return;
  const scroller = $('msg-scroll');
  const prevHeight = scroller.scrollHeight;
  try {
    const data = await api(`/api/conversations/${convId}/messages?limit=50&before=${cache.messages[0].id}`);
    cache.messages = [...data.messages, ...cache.messages];
    cache.hasMore = data.hasMore;
    cache.members = data.members;
    renderMessages(convId);
    scroller.scrollTop = scroller.scrollHeight - prevHeight + scroller.scrollTop;
  } catch (e) { toast(e.message); }
}

function readLabelFor(conv, cache, m) {
  if (m.senderId !== state.me.id || m.deleted || m.type === 'system') return '';
  if (isMemo(conv)) return '';
  const readers = cache.members.filter((x) => x.userId !== state.me.id && x.lastReadId >= m.id).length;
  if (readers === 0) return '';
  return conv.type === 'group' ? `已讀 ${readers}` : '已讀';
}

// 圖片／語音的來源：優先用伺服器簽的同源網址，沒有才退回訊息內容裡的 data URL
function mediaSrc(m) {
  const media = m.meta && m.meta.media;
  if (typeof media === 'string' && media.startsWith('/api/media/')) return media;
  return m.content;
}

function buildMessageContent(m) {
  if (m.deleted) return el('div', { class: 'bubble deleted', text: '已收回訊息' });
  if (m.type === 'image') {
    // 伺服器只給簽章網址（舊訊息或剛送出的本地訊息才會有 data URL）
    const src = mediaSrc(m);
    return el('img', {
      class: 'msg-img', src, alt: '圖片', loading: 'lazy', decoding: 'async',
      onclick: () => openViewer(src),
    });
  }
  if (m.type === 'sticker') {
    if (m.content.startsWith('sid:')) return buildCustomSticker(m.content.slice(4));
    return el('div', { class: 'msg-sticker', text: m.content });
  }
  if (m.type === 'audio') return buildAudioMsg(m);
  if (m.type === 'poll') return buildPollCard(m);
  if (m.type === 'game') return el('div', { class: 'bubble deleted', text: '（以前的小遊戲：現在改到右上角 ☰ 的「🎮 小遊戲」開新的一桌）' });
  const frag = document.createDocumentFragment();
  frag.append(el('div', { class: 'bubble' }, renderText(m.content)));
  if (m.meta && m.meta.link && m.meta.link.title) frag.append(buildLinkCard(m.meta.link));
  return frag;
}

// 連結預覽卡片：縮圖（由伺服器簽章的同源代理供應）＋標題／摘要／站名，整張可點
function buildLinkCard(L) {
  const href = safeHttpUrl(L.url);
  if (!href) return null;
  let host = L.site || '';
  if (!host) { try { host = new URL(href).hostname; } catch {} }
  // 只接受伺服器產生的代理路徑，避免載入任意外站圖片（CSP 也只允許同源）
  const imgSrc = typeof L.image === 'string' && L.image.startsWith('/api/link-image?') ? L.image : null;
  const card = el('a', {
    class: 'link-card' + (imgSrc ? ' has-img' : ''), href, target: '_blank',
    rel: 'noopener noreferrer nofollow', title: href,
  });
  if (imgSrc) {
    const img = el('img', { class: 'lc-img', src: imgSrc, alt: '', loading: 'lazy', decoding: 'async' });
    img.addEventListener('error', () => { img.remove(); card.classList.remove('has-img'); });
    card.append(img);
  }
  card.append(el('div', { class: 'lc-body' },
    el('div', { class: 'lc-title', text: L.title }),
    L.desc ? el('div', { class: 'lc-desc', text: L.desc }) : null,
    el('div', { class: 'lc-site' }, icon('globe', 12), el('span', { class: 'lc-host', text: host }))));
  return card;
}

function buildCustomSticker(sid) {
  const id = Number(sid);
  const src = state.stickerMap.get(id);
  if (src) {
    return el('img', {
      class: 'msg-sticker-img', src, alt: '貼圖',
      onclick: () => openViewer(src),
    });
  }
  // 尚未載入貼圖清單：先放占位，載入完成後重畫
  ensureStickers().then(() => {
    if (state.currentConv) renderMessagesKeepScroll(state.currentConv);
  }).catch(() => {});
  return el('div', { class: 'msg-sticker-img loading', text: '…' });
}

function renderMessagesKeepScroll(convId) {
  const sc = $('msg-scroll');
  const atBottom = nearBottom();
  const top = sc.scrollTop;
  renderMessages(convId);
  if (atBottom) scrollToBottom(false);
  else sc.scrollTop = top;
}

function buildMessageNode(conv, cache, m, prev) {
  const frag = document.createDocumentFragment();
  if (!prev || !sameDay(prev.createdAt, m.createdAt)) {
    frag.append(el('div', { class: 'date-sep', text: fmtDateSep(m.createdAt) }));
  }
  if (m.type === 'system') {
    // 聊天室旅程的系統訊息（新增、更新了旅程…）：點一下打開那趟旅程
    const tripId = m.meta && Number.isInteger(m.meta.trip) ? m.meta.trip : 0;
    frag.append(tripId
      ? el('button', {
        class: 'sys-msg sys-link', type: 'button', 'data-mid': m.id, title: '打開這趟旅程',
        onclick: () => openTripFromChat(tripId, conv.id),
      }, m.content, el('span', { class: 'sys-go', text: ' 查看 ›' }))
      : el('div', { class: 'sys-msg', text: m.content, 'data-mid': m.id }));
    return frag;
  }

  const mine = m.senderId === state.me.id;
  const head = !prev || prev.senderId !== m.senderId || prev.type === 'system' ||
    (m.createdAt - prev.createdAt) > 5 * 60 * 1000 || !sameDay(prev.createdAt, m.createdAt);

  const stack = el('div', { class: 'msg-stack' });
  if (m.meta && m.meta.reply) {
    const r = m.meta.reply;
    stack.append(el('div', { class: 'quote', onclick: () => scrollToMessage(r.id) },
      el('div', { class: 'qname', text: nameOf(r.senderId) }),
      el('div', { class: 'qtext', text: r.text })));
  }
  stack.append(buildMessageContent(m));

  const meta = el('div', { class: 'meta' },
    el('span', { class: 'read', text: readLabelFor(conv, cache, m) }),
    el('span', { class: 'time', text: fmtTime(m.createdAt) }));

  const line = el('div', { class: 'msg-line' }, stack, meta);
  attachMsgMenu(line, m);

  const row = el('div', { class: `msg-row ${mine ? 'mine' : 'theirs'}${head ? ' head' : ''}`, 'data-mid': m.id });
  if (!mine) {
    const slot = el('div', { class: 'msg-avatar-slot' });
    if (head) slot.append(avatarEl(userOf(m.senderId), 36));
    row.append(slot);
  }
  const body = el('div', { class: 'msg-body' });
  if (!mine && head && conv.type === 'group') {
    body.append(el('div', { class: 'msg-name', text: nameOf(m.senderId) }));
  }
  body.append(line);
  const chips = renderReactionChips(m);
  if (chips) body.append(chips);
  row.append(body);
  frag.append(row);
  return frag;
}

function renderMessages(convId) {
  const conv = convById(convId);
  const cache = state.msgCache.get(convId);
  const list = $('msg-list');
  list.textContent = '';
  $('btn-load-more').classList.toggle('hidden', !(cache && cache.hasMore));
  if (!conv || !cache) return;
  let prev = null;
  let sepDone = !(state.unreadMarker && state.unreadMarker.convId === convId);
  for (const m of cache.messages) {
    if (!sepDone && m.type !== 'system' && m.id > state.unreadMarker.afterId) {
      list.append(el('div', { class: 'unread-sep', id: 'unread-sep' },
        el('span', { text: '以下是未讀訊息' })));
      sepDone = true;
    }
    list.append(buildMessageNode(conv, cache, m, prev));
    prev = m;
  }
}

// 只換掉一則訊息的節點。連結預覽回來、對方改了訊息時原本會整張清單重畫，
// 聊天室裡有圖片時一次要花 ~38ms，而且所有圖片都會閃一下重新解碼。
function replaceMessageNode(convId, m) {
  const conv = convById(convId);
  const cache = state.msgCache.get(convId);
  if (!conv || !cache) return false;
  const row = $('msg-list').querySelector(`[data-mid="${m.id}"]`);
  if (!row) return false;
  const idx = cache.messages.findIndex((x) => x.id === m.id);
  if (idx < 0) return false;
  const frag = buildMessageNode(conv, cache, m, idx > 0 ? cache.messages[idx - 1] : null);
  // buildMessageNode 會順便帶出日期分隔線，但就地替換時那條線已經在畫面上了
  const first = frag.firstChild;
  if (first && first.classList && first.classList.contains('date-sep')) first.remove();
  row.replaceWith(frag);
  return true;
}

function appendMessage(convId, m) {
  const conv = convById(convId);
  const cache = state.msgCache.get(convId);
  if (!conv || !cache) return;
  const prev = cache.messages.length >= 2 ? cache.messages[cache.messages.length - 2] : null;
  $('msg-list').append(buildMessageNode(conv, cache, m, prev));
}

function updateReadLabels(convId) {
  if (state.currentConv !== convId) return;
  const conv = convById(convId);
  const cache = state.msgCache.get(convId);
  if (!conv || !cache) return;
  const byId = new Map(cache.messages.map((m) => [m.id, m]));
  document.querySelectorAll('#msg-list .msg-row.mine').forEach((row) => {
    const m = byId.get(Number(row.dataset.mid));
    const span = row.querySelector('.read');
    if (m && span) span.textContent = readLabelFor(conv, cache, m);
  });
}

function nearBottom(px = 150) {
  const s = $('msg-scroll');
  return s.scrollHeight - s.scrollTop - s.clientHeight < px;
}

function scrollToBottom(smooth = true) {
  const s = $('msg-scroll');
  s.scrollTo({ top: s.scrollHeight, behavior: smooth ? 'smooth' : 'auto' });
  $('btn-jump').classList.add('hidden');
}

function sendReadIfNeeded(convId) {
  if (document.visibilityState !== 'visible') return;
  const cache = state.msgCache.get(convId);
  if (!cache || !cache.messages.length) return;
  const lastId = cache.messages[cache.messages.length - 1].id;
  if ((state.lastReadSent.get(convId) || 0) >= lastId) return;
  state.lastReadSent.set(convId, lastId);
  api(`/api/conversations/${convId}/read`, { method: 'POST', body: { lastMessageId: lastId } })
    .catch(() => state.lastReadSent.delete(convId));
  const conv = convById(convId);
  if (conv && conv.unread) {
    conv.unread = 0;
    renderChatList();
    updateUnreadBadges();
  }
}

/* ---------- 訊息選單（收回／複製） ---------- */

const QUICK_REACTIONS = ['❤️', '👍', '😂', '😮', '😢', '🙏'];

function bindLongPress(node, fn) {
  node.addEventListener('contextmenu', (e) => { e.preventDefault(); fn(e); });
  let timer = null;
  node.addEventListener('touchstart', (e) => {
    timer = setTimeout(() => fn(e), 550);
  }, { passive: true });
  ['touchend', 'touchmove', 'touchcancel'].forEach((evt) =>
    node.addEventListener(evt, () => clearTimeout(timer), { passive: true }));
}

function attachMsgMenu(node, m) {
  if (m.type === 'system') return;
  const open = (e) => {
    e.preventDefault();
    if (!m.deleted) openMsgSheet(m);
  };
  node.addEventListener('contextmenu', open);
  let pressTimer = null;
  node.addEventListener('touchstart', (e) => {
    pressTimer = setTimeout(() => open(e), 550);
  }, { passive: true });
  ['touchend', 'touchmove', 'touchcancel'].forEach((evt) =>
    node.addEventListener(evt, () => clearTimeout(pressTimer), { passive: true }));
}

function openMsgSheet(m) {
  const sheet = el('div', { class: 'sheet' });
  const emojiRow = el('div', { class: 'sheet-emojis' });
  for (const emo of QUICK_REACTIONS) {
    emojiRow.append(el('button', {
      type: 'button', text: emo,
      onclick: async () => {
        close();
        try {
          await api(`/api/messages/${m.id}/react`, { method: 'POST', body: { emoji: emo } });
        } catch (e2) { toast(e2.message); }
      },
    }));
  }
  sheet.append(emojiRow);
  const add = (label, danger, fn) => sheet.append(el('button', {
    class: danger ? 'danger' : '', text: label,
    onclick: () => { close(); fn(); },
  }));
  add('回覆', false, () => setReply(m));
  if (m.type === 'text') {
    add('複製', false, async () => {
      try { await navigator.clipboard.writeText(m.content); toast('已複製'); } catch { toast('無法複製'); }
    });
  }
  add('設為公告', false, async () => {
    try {
      await api(`/api/conversations/${m.conversationId}/pin`, {
        method: 'POST', body: { messageId: m.id },
      });
    } catch (e2) { toast(e2.message); }
  });
  if (m.senderId === state.me.id && Date.now() - m.createdAt < 24 * 3600 * 1000) {
    add('收回', true, async () => {
      try { await api(`/api/messages/${m.id}/unsend`, { method: 'POST' }); } catch (e2) { toast(e2.message); }
    });
  }
  sheet.append(el('button', { class: 'cancel', text: '取消', onclick: () => close() }));
  const close = openModal(sheet);
}

/* ---------- 傳送訊息 ---------- */

let sending = false;
async function sendText() {
  const input = $('input');
  const text = input.value.replace(/\s+$/, '');
  if (!text.trim() || !state.currentConv || sending) return;
  input.value = '';
  autoGrow();
  hidePicker();
  sending = true;
  try {
    await postMessage(state.currentConv, 'text', text);
  } catch (err) {
    input.value = text;
    autoGrow();
    toast(err.message);
  } finally {
    sending = false;
    if (!isTouch()) input.focus();
  }
}

async function postMessage(convId, type, content, extra = {}) {
  const body = { type, content, ...extra };
  if (state.replyTarget && state.replyTarget.convId === convId) body.replyTo = state.replyTarget.id;
  const data = await api(`/api/conversations/${convId}/messages`, { method: 'POST', body });
  clearReply();
  handleIncomingMessage(data.message, true);
  return data.message;
}

async function sendSticker(sticker) {
  if (!state.currentConv) return;
  hidePicker();
  try { await postMessage(state.currentConv, 'sticker', sticker); }
  catch (err) { toast(err.message); }
}

function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(new Error('無法讀取檔案'));
    r.readAsDataURL(file);
  });
}

async function sendImageFile(file) {
  if (!state.currentConv || !file) return;
  try {
    let dataUrl;
    if (file.type === 'image/gif') {
      // GIF 直接原檔傳送，保留動畫（經過 canvas 壓縮會變成靜態圖）
      if (file.size > 1400000) throw new Error('GIF 檔太大（上限約 1.4MB），請選小一點的');
      dataUrl = await fileToDataUrl(file);
    } else {
      toast('圖片處理中…');
      dataUrl = await compressImage(file, 1280, 620000);
    }
    await postMessage(state.currentConv, 'image', dataUrl);
  } catch (err) {
    toast(err.message || '圖片無法傳送');
  }
}

async function compressImage(file, maxDim, maxLen) {
  if (!/^image\//.test(file.type) && !/\.(heic|heif)$/i.test(file.name || '')) {
    throw new Error('請選擇圖片檔');
  }
  let bitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    bitmap = await new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('不支援這種圖片格式'));
      img.src = URL.createObjectURL(file);
    });
  }
  const w = bitmap.width, h = bitmap.height;
  if (!w || !h) throw new Error('無法讀取圖片');
  let dim = Math.min(1, maxDim / Math.max(w, h));
  for (let attempt = 0; attempt < 5; attempt++) {
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(w * dim));
    canvas.height = Math.max(1, Math.round(h * dim));
    const ctx2 = canvas.getContext('2d');
    ctx2.fillStyle = '#fff';
    ctx2.fillRect(0, 0, canvas.width, canvas.height);
    ctx2.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    let q = 0.85;
    let out = canvas.toDataURL('image/jpeg', q);
    while (out.length > maxLen && q > 0.42) {
      q -= 0.12;
      out = canvas.toDataURL('image/jpeg', q);
    }
    if (out.length <= maxLen) return out;
    dim *= 0.72;
  }
  throw new Error('圖片太大，無法傳送');
}

/* ---------- 輸入框 ---------- */

const isTouch = () => matchMedia('(pointer: coarse)').matches;

function autoGrow() {
  const input = $('input');
  input.style.height = 'auto';
  input.style.height = Math.min(input.scrollHeight, 120) + 'px';
}

function notifyTyping() {
  const convId = state.currentConv;
  if (!convId || !$('input').value.trim()) return;
  const nowTs = Date.now();
  if (nowTs - state.lastTypingSent < 3500) return;
  state.lastTypingSent = nowTs;
  api(`/api/conversations/${convId}/typing`, { method: 'POST' }).catch(() => {});
}

/* ---------- 表情／貼圖 ---------- */

const EMOJIS = ('😀 😃 😄 😁 😆 😅 🤣 😂 🙂 😊 😇 🥰 😍 🤩 😘 😗 😚 😙 😋 😛 😜 🤪 😝 🤗 🤭 🤫 🤔 🤐 😐 😑 😶 😏 😒 🙄 😬 😮‍💨 🤥 😌 😔 😪 🤤 😴 😷 🤒 🤕 🤢 🤮 🥵 🥶 😵 🤯 🥳 🥺 😳 😱 😨 😰 😥 😢 😭 😖 😣 😞 😓 😩 😫 🥱 😤 😡 😠 🤬 💀 💩 🤡 👻 👽 🤖 😺 😸 😹 😻 😼 🙈 🙉 🙊 💋 💌 💘 💝 💖 💗 💓 💞 💕 ❣️ 💔 ❤️ 🧡 💛 💚 💙 💜 🖤 🤍 💯 💢 💥 💫 💦 💨 👋 🤚 ✋ 🖖 👌 🤌 ✌️ 🤞 🤟 🤘 🤙 👈 👉 👆 👇 ☝️ 👍 👎 ✊ 👊 👏 🙌 🤝 🙏 💪 🎉 🎊 🎂 🎁 🌹 🌸 🌞 🌝 🌈 ⭐ 🔥 ✨ ☔ ⚡ 🍀 🍺 🍻 ☕ 🧋 🍜 🍱 🍰 🍦 🐶 🐱 🐰 🐻 🐼 🐷 ✅ ❌ ⭕ ❓ ❗ 💤').split(' ');

const STICKERS = ('🥰 😂 😭 😡 😴 🤔 😱 🥳 👍 👎 🙏 👏 💪 🫶 ❤️ 💔 🎉 🌸 ☀️ 🌙 ⭐ 🔥 💯 ✅ 🐶 🐱 🐻 🐼 🍀 🍺 ☕ 🎂 😺 💩 👻 🤖').split(' ');

let pickerBuilt = false;
function buildPicker() {
  if (pickerBuilt) return;
  pickerBuilt = true;
  const eg = $('picker-emoji');
  for (const e of EMOJIS) {
    eg.append(el('button', { type: 'button', text: e, onclick: () => insertEmoji(e) }));
  }
  rebuildStickerGrid();
  ensureStickers().catch(() => {});
}

async function ensureStickers(force) {
  if (!force && state.customStickers !== null) return;
  const data = await api('/api/stickers');
  state.customStickers = data.stickers;
  state.stickerMap = new Map(data.stickers.map((x) => [x.id, x.image]));
  rebuildStickerGrid();
}

function rebuildStickerGrid() {
  if (!pickerBuilt) return;
  const sg = $('picker-sticker');
  sg.textContent = '';

  // 自訂貼圖（長按可刪除自己新增的）
  for (const st of state.customStickers || []) {
    const b = el('button', { type: 'button', class: 'sticker-tile', onclick: () => sendSticker('sid:' + st.id) },
      el('img', { src: st.image, alt: '貼圖' }));
    if (st.addedBy === state.me?.id || state.me?.isAdmin) {
      bindLongPress(b, async () => {
        if (!(await confirmModal('刪除貼圖', '要把這張貼圖從全家的貼圖包移除嗎？', true))) return;
        try { await api(`/api/stickers/${st.id}`, { method: 'DELETE' }); await ensureStickers(true); }
        catch (e2) { toast(e2.message); }
      });
    }
    sg.append(b);
  }

  // 新增貼圖
  const add = el('button', { type: 'button', class: 'sticker-tile sticker-add', title: '新增自訂貼圖' },
    el('span', { text: '＋' }));
  add.addEventListener('click', () => {
    pickFile('image/*', async (file) => {
      try {
        toast('貼圖處理中…');
        const dataUrl = await compressSticker(file);
        await api('/api/stickers', { method: 'POST', body: { image: dataUrl } });
        await ensureStickers(true);
        toast('貼圖已加入，全家都能用！');
      } catch (e2) { toast(e2.message || '無法新增貼圖'); }
    });
  });
  sg.append(add);

  for (const s of STICKERS) {
    sg.append(el('button', { type: 'button', text: s, onclick: () => sendSticker(s) }));
  }
}

// 自訂貼圖壓縮：240px、保留透明（webp／png），退回 jpeg；小 GIF 原檔保留動畫
async function compressSticker(file) {
  if (!/^image\//.test(file.type)) throw new Error('請選擇圖片檔');
  if (file.type === 'image/gif' && file.size <= 64000) {
    return fileToDataUrl(file); // 動態貼圖！
  }
  let bitmap;
  try { bitmap = await createImageBitmap(file); }
  catch { throw new Error('不支援這種圖片格式'); }
  const scale = Math.min(1, 240 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  let out = canvas.toDataURL('image/webp', 0.9);
  if (!out.startsWith('data:image/webp') || out.length > 88000) {
    const png = canvas.toDataURL('image/png');
    out = png.length <= 88000 ? png : canvas.toDataURL('image/jpeg', 0.85);
  }
  if (out.length > 88000) throw new Error('圖片太複雜，請換一張或先裁小一點');
  return out;
}

function insertEmoji(emoji) {
  const input = $('input');
  const start = input.selectionStart ?? input.value.length;
  const end = input.selectionEnd ?? input.value.length;
  input.value = input.value.slice(0, start) + emoji + input.value.slice(end);
  input.selectionStart = input.selectionEnd = start + emoji.length;
  autoGrow();
  if (!isTouch()) input.focus();
}

function togglePicker() {
  buildPicker();
  const p = $('picker');
  const willShow = p.classList.contains('hidden');
  p.classList.toggle('hidden');
  if (willShow) scrollToBottom(false);
}

function hidePicker() {
  $('picker').classList.add('hidden');
}

/* ---------- 群組 ---------- */

function memberPickRows(users, selected) {
  return users.map((u) => {
    const row = el('button', { class: 'check-row', type: 'button' },
      el('span', { class: 'check-box' }, icon('check', 14)),
      avatarEl(u, 40),
      el('span', { class: 'row-name', text: u.displayName }));
    row.addEventListener('click', () => {
      if (selected.has(u.id)) { selected.delete(u.id); row.removeAttribute('data-checked'); }
      else { selected.add(u.id); row.setAttribute('data-checked', '1'); }
    });
    return row;
  });
}

function newGroupModal() {
  const others = [...state.users.values()].filter((u) => u.id !== state.me.id && !u.disabled);
  if (!others.length) return toast('目前還沒有其他成員可以加入群組');
  const nameIn = el('input', { placeholder: '群組名稱', maxlength: 30 });
  const selected = new Set();
  const close = openModal(el('div', { class: 'modal' },
    el('div', { class: 'modal-title', text: '建立群組' }),
    el('div', { class: 'modal-body' },
      nameIn,
      el('div', { class: 'member-list' }, memberPickRows(others, selected))),
    el('div', { class: 'modal-actions' },
      el('button', { class: 'btn btn-ghost', text: '取消', onclick: () => close() }),
      el('button', {
        class: 'btn btn-primary', text: '建立',
        onclick: async () => {
          try {
            const data = await api('/api/conversations', {
              method: 'POST',
              body: { type: 'group', name: nameIn.value.trim(), memberIds: [...selected] },
            });
            close();
            await loadConvs().catch(() => {});
            switchTab('chats');
            openConv(data.conversation.id);
          } catch (e2) { toast(e2.message); }
        },
      }))));
}

// 聊天室選單最上面的功能格子：吃什麼、牧場、小遊戲、旅遊、待辦、行事曆（私訊與群組都有）。
// 做成 3 欄的圖示格子，一打開選單就全部看得到、不用往下捲；說明放在滑鼠提示和讀螢幕的標籤裡。
function chatFeatureItems(conv, close) {
  const item = (emoji, label, sub, onclick) => el('button', {
    class: 'feature-item feature-tile', type: 'button', title: sub, 'aria-label': `${label}：${sub}`,
    onclick: () => { close(); onclick(); },
  },
    el('span', { class: 'feature-emoji', text: emoji }),
    el('span', { class: 'feature-label', text: label }));
  return el('div', { class: 'feature-grid' },
    item('🍽️', '今天吃什麼', '隨機抽一個類別，省得想破頭', () => foodPickModal(conv)),
    // 一對一聊天是兩個人的「晴耕谷」（開在聊天區上面的面板）；群組和記事本是家族牧場（開在另一個視窗）
    conv.type === 'dm' && !isMemo(conv)
      ? item('🌱', '我們的農場', '兩個人一起經營的農場', () => openFarmPanel(conv))
      : item('🌾', '家族牧場', '全家一起種田、收成、出貨，跟著現實時間長大', () => openFarm(conv)),
    item('🎮', '小遊戲', '圈圈叉叉、五子棋、2048、數獨…開在另一個頁面，大家一起玩', () => openGames(conv)),
    item('✈️', '旅遊行程', '一起排行程、記帳、整理行李，聊天室成員都能編輯', () => openChatTrips(conv)),
    item('✅', '待辦清單', '要做的、要買的，成員都看得到', () => openToolsModal('shopping')),
    item('📅', '行事曆', '生日、聚餐、提醒，到時通知大家', () => openToolsModal('calendar', conv)));
}

// 牧場開在另一個視窗：電腦上可以一邊聊天一邊玩；手機上開新分頁
function openFarm(conv) {
  const url = `/farm.html?c=${conv.id}`;
  const wide = matchMedia('(min-width: 900px) and (pointer: fine)').matches;
  const w = window.open(url, `farm-${conv.id}`, wide ? 'width=1000,height=760' : '');
  if (!w) location.href = url; // 被擋下彈出視窗的話，就在原本的分頁打開
}

// ---------- 晴耕谷（一對一聊天的雙人農場）----------
// 遊戲本體在 /games/farm/，用同源 iframe 開在聊天區上面：電腦蓋住聊天區（可切全螢幕），手機全螢幕。
// 聊天室照常在背後收訊息；這個對話有新訊息時，面板上的紅點亮起來。
let farmPanel = null; // { convId, node, close }
function openFarmPanel(conv) {
  if (farmPanel) closeFarmPanel();
  const frame = el('iframe', { class: 'farm-frame', src: `/games/farm/?conv=${conv.id}${location.search.includes('test') ? '&test' : ''}`, title: '我們的農場', allow: 'fullscreen' });
  const dot = el('span', { class: 'farm-dot hidden', title: '聊天室有新訊息' });
  const btnFull = el('button', { class: 'farm-btn', type: 'button', text: '⛶', title: '全螢幕', 'aria-label': '全螢幕' });
  const btnClose = el('button', { class: 'farm-btn', type: 'button', text: '✕', title: '關閉，回到聊天', 'aria-label': '關閉農場' });
  const node = el('div', { class: 'farm-panel' }, frame, el('div', { class: 'farm-bar' }, dot, btnFull, btnClose));
  let closed = false;
  const close = (fromPop = false) => {
    if (closed) return;
    closed = true; farmPanel = null;
    node.remove();
    document.body.classList.remove('farm-open');
    document.removeEventListener('keydown', onKey);
    window.removeEventListener('popstate', onPop);
    window.removeEventListener('message', onMsg);
    if (!fromPop && history.state && history.state.farmPanel) history.back(); // 把開面板時多放的那一筆紀錄拿掉
  };
  const onKey = (e) => { if (e.key === 'Escape' && !openModals) close(); };
  const onPop = () => close(true);                 // 手機按返回鍵：關掉遊戲，不是離開聊天
  const onMsg = (e) => {                           // 遊戲裡按 Esc、按關閉：由遊戲通知外面
    if (e.origin !== location.origin || e.source !== frame.contentWindow) return;
    if (e.data && e.data.type === 'farm-close') close();
  };
  btnClose.addEventListener('click', () => close());
  btnFull.addEventListener('click', () => node.classList.toggle('full'));
  document.addEventListener('keydown', onKey);
  window.addEventListener('popstate', onPop);
  window.addEventListener('message', onMsg);
  history.pushState({ farmPanel: true }, '');
  document.body.classList.add('farm-open');
  $('chat').append(node);
  farmPanel = { convId: conv.id, node, dot, close };
  frame.addEventListener('load', () => { try { frame.contentWindow.focus(); } catch {} });
}
function closeFarmPanel() { if (farmPanel) farmPanel.close(); }
// 面板開著的時候，這個對話收到別人的訊息：亮紅點（點一下紅點就關掉遊戲回去看）
function farmPanelNotify(m) {
  if (!farmPanel || !m || m.conversationId !== farmPanel.convId || m.type === 'system' || (state.me && m.senderId === state.me.id)) return;
  farmPanel.dot.classList.remove('hidden');
  try { farmPanel.node.querySelector('iframe').contentWindow.postMessage({ type: 'chat-message' }, location.origin); } catch { /* 遊戲還沒載入好 */ } // 遊戲裡也提示一下
  farmPanel.dot.onclick = () => closeFarmPanel();
}

// 小遊戲也開在另一個頁面：一個聊天室可以同時開好幾桌，不會洗版
function openGames(conv) {
  const url = `/games.html?c=${conv.id}`;
  const wide = matchMedia('(min-width: 900px) and (pointer: fine)').matches;
  const w = window.open(url, `games-${conv.id}`, wide ? 'width=480,height=820' : '');
  if (!w) location.href = url;
}

function chatInfoModal() {
  const conv = convById(state.currentConv);
  if (!conv) return;

  if (conv.type === 'dm') {
    const partner = dmPartner(conv);
    const close = openModal(el('div', { class: 'modal' },
      el('div', { class: 'modal-title', text: convTitle(conv) }),
      el('div', { class: 'modal-body' },
        chatFeatureItems(conv, () => close()),
        partner && partner.id !== state.me.id ? el('button', {
          class: 'set-item', onclick: () => { close(); showProfile(partner); },
        }, el('span', { class: 'grow', text: '查看對方資料' })) : null,
        el('button', {
          class: 'set-item', onclick: () => { close(); toggleConvPin(conv); },
        }, el('span', { class: 'grow', text: conv.pinnedChat ? '取消置頂' : '置頂聊天室' })),
        el('button', {
          class: 'set-item', onclick: () => { close(); wallpaperModal(conv); },
        }, el('span', { class: 'grow', text: '聊天室背景' }))),
      el('div', { class: 'modal-actions' },
        el('button', { class: 'btn btn-ghost', text: '關閉', onclick: () => close() }))));
    return;
  }

  const memberRows = conv.members.map((m) => {
    const u = userOf(m.userId);
    return el('div', { class: 'row' },
      avatarEl(u, 44),
      el('div', { class: 'row-main' },
        el('div', { class: 'row-name' },
          el('span', { text: (u ? u.displayName : '未知') + (m.userId === state.me.id ? '（我）' : '') }),
          u && u.isAdmin ? el('span', { class: 'role-badge', text: '👑 管理員' }) : null)));
  });

  const avatarWrap = el('div', { class: 'group-avatar-wrap' }, convAvatarEl(conv, 72));
  avatarWrap.title = '更換群組照片';
  avatarWrap.addEventListener('click', () => {
    pickFile('image/*', async (file) => {
      try {
        toast('圖片處理中…');
        const dataUrl = await compressImage(file, 256, 76000);
        await api(`/api/conversations/${conv.id}`, { method: 'PATCH', body: { avatar: dataUrl } });
        close();
        loadConvs().catch(() => {});
      } catch (e2) { toast(e2.message || '無法更換群組照片'); }
    });
  });

  const close = openModal(el('div', { class: 'modal' },
    el('div', { class: 'modal-title', text: conv.name || '群組' }),
    el('div', { class: 'modal-body' },
      chatFeatureItems(conv, () => close()),
      el('div', { class: 'group-avatar-row' }, avatarWrap,
        el('div', { class: 'set-note', text: '點照片可更換群組頭像' })),
      el('button', {
        class: 'set-item', onclick: () => { close(); toggleConvPin(conv); },
      }, el('span', { class: 'grow', text: conv.pinnedChat ? '取消置頂' : '置頂聊天室' })),
      el('button', {
        class: 'set-item', onclick: () => { close(); wallpaperModal(conv); },
      }, el('span', { class: 'grow', text: '聊天室背景' })),
      el('button', {
        class: 'set-item', onclick: async () => {
          const v = await promptModal('修改群組名稱', { value: conv.name || '', maxlength: 30 });
          if (v === null || !v.trim()) return;
          try {
            await api(`/api/conversations/${conv.id}`, { method: 'PATCH', body: { name: v.trim() } });
            close();
          } catch (e2) { toast(e2.message); }
        },
      }, el('span', { class: 'grow', text: '修改群組名稱' }), el('span', { class: 'value', text: conv.name || '' })),
      el('button', {
        class: 'set-item', onclick: () => { close(); inviteToGroupModal(conv); },
      }, el('span', { class: 'grow', text: '邀請成員加入' })),
      el('button', {
        class: 'set-item', onclick: () => { close(); pollCreateModal(conv); },
      }, el('span', { class: 'grow', text: '發起投票' })),
      el('div', { class: 'list-section', text: `成員 ${conv.members.length}` }),
      el('div', { class: 'member-list' }, memberRows)),
    el('div', { class: 'modal-actions' },
      el('button', { class: 'btn btn-ghost', text: '關閉', onclick: () => close() }),
      el('button', {
        class: 'btn btn-ghost btn-danger-text', text: '離開群組',
        onclick: async () => {
          if (!(await confirmModal('離開群組', '離開後就看不到這個群組的訊息了，確定嗎？', true))) return;
          try {
            await api(`/api/conversations/${conv.id}/leave`, { method: 'POST' });
            close();
            closeChat();
            loadConvs().catch(() => {});
          } catch (e2) { toast(e2.message); }
        },
      }))));
}

function inviteToGroupModal(conv) {
  const memberIds = new Set(conv.members.map((m) => m.userId));
  const candidates = [...state.users.values()].filter((u) => !memberIds.has(u.id) && !u.disabled);
  if (!candidates.length) return toast('所有成員都已經在群組裡了');
  const selected = new Set();
  const close = openModal(el('div', { class: 'modal' },
    el('div', { class: 'modal-title', text: '邀請成員加入' }),
    el('div', { class: 'modal-body' },
      el('div', { class: 'member-list' }, memberPickRows(candidates, selected))),
    el('div', { class: 'modal-actions' },
      el('button', { class: 'btn btn-ghost', text: '取消', onclick: () => close() }),
      el('button', {
        class: 'btn btn-primary', text: '邀請',
        onclick: async () => {
          if (!selected.size) return;
          try {
            await api(`/api/conversations/${conv.id}/members`, {
              method: 'POST', body: { userIds: [...selected] },
            });
            close();
          } catch (e2) { toast(e2.message); }
        },
      }))));
}

/* ---------- 彈窗基礎 ---------- */

let openModals = 0;

function openModal(modalNode, onClose) {
  const backdrop = el('div', { class: 'modal-backdrop' }, modalNode);
  let closed = false;
  openModals++;
  document.body.classList.add('modal-open');
  const close = () => {
    if (closed) return;
    closed = true;
    backdrop.remove();
    document.removeEventListener('keydown', onKey);
    openModals = Math.max(0, openModals - 1);
    if (!openModals) document.body.classList.remove('modal-open');
    if (onClose) onClose();
  };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  backdrop.addEventListener('click', (e) => { if (e.target === backdrop) close(); });
  document.addEventListener('keydown', onKey);
  $('modal-root').append(backdrop);
  return close;
}

function confirmModal(title, text, danger = false) {
  return new Promise((resolve) => {
    const close = openModal(el('div', { class: 'modal' },
      el('div', { class: 'modal-title', text: title }),
      el('div', { class: 'modal-body' }, el('p', { text })),
      el('div', { class: 'modal-actions' },
        el('button', { class: 'btn btn-ghost', text: '取消', onclick: () => { close(); resolve(false); } }),
        el('button', {
          class: 'btn btn-primary' + (danger ? '' : ''), text: '確定',
          onclick: () => { close(); resolve(true); },
        }))));
  });
}

function promptModal(title, { value = '', placeholder = '', maxlength = 100, allowEmpty = false } = {}) {
  return new Promise((resolve) => {
    const input = el('input', { placeholder, maxlength });
    input.value = value || '';
    const close = openModal(el('div', { class: 'modal' },
      el('div', { class: 'modal-title', text: title }),
      el('div', { class: 'modal-body' }, input),
      el('div', { class: 'modal-actions' },
        el('button', { class: 'btn btn-ghost', text: '取消', onclick: () => { close(); resolve(null); } }),
        el('button', {
          class: 'btn btn-primary', text: '確定',
          onclick: () => {
            const v = input.value.trim();
            if (!v && !allowEmpty) return;
            close();
            resolve(v);
          },
        }))));
    setTimeout(() => input.focus(), 50);
  });
}

function openSheet(items) {
  return new Promise((resolve) => {
    const sheet = el('div', { class: 'sheet' });
    for (const it of items) {
      sheet.append(el('button', {
        class: it.danger ? 'danger' : '',
        text: it.label,
        onclick: () => { close(); resolve(it.value); },
      }));
    }
    sheet.append(el('button', { class: 'cancel', text: '取消', onclick: () => { close(); resolve(null); } }));
    const close = openModal(sheet);
  });
}

function openListModal(title, rows) {
  const close = openModal(el('div', { class: 'modal' },
    el('div', { class: 'modal-title', text: title }),
    el('div', { class: 'modal-body' }, el('div', { class: 'member-list' }, rows)),
    el('div', { class: 'modal-actions' },
      el('button', { class: 'btn btn-ghost', text: '關閉', onclick: () => close() }))));
}

function openViewer(src) {
  $('viewer-img').src = src;
  $('viewer').classList.remove('hidden');
}

/* ---------- WebSocket ---------- */

function connectWs() {
  if (!state.token || state.ws) return;
  const url = (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws';
  let ws;
  try {
    ws = new WebSocket(url, ['cim.v1', 'token.' + state.token]);
  } catch {
    scheduleReconnect();
    return;
  }
  state.ws = ws;
  ws.onopen = () => {
    state.wsRetry = 0;
    state.wsAlive = true;
    $('conn-banner').classList.add('hidden');
    startHeartbeat();
    resync();
  };
  ws.onmessage = (e) => {
    if (e.data === 'pong') { state.wsAlive = true; return; }
    try { handleWsEvent(JSON.parse(e.data)); } catch {}
  };
  ws.onclose = (ev) => {
    if (ev && ev.code === 4003) {
      forceLogout('你已被管理員移出聊天室');
      return;
    }
    if (state.ws === ws) handleWsDown();
  };
  ws.onerror = () => {
    // token 失效時握手會被拒絕：檢查一次登入狀態
    api('/api/me').catch(() => {});
  };
}

function stopWs() {
  stopHeartbeat();
  if (state.ws) {
    const ws = state.ws;
    state.ws = null;
    try { ws.close(); } catch {}
  }
}

// 連線視為中斷：清狀態、顯示提示、排程重連（不等 close 握手完成）
function handleWsDown() {
  stopHeartbeat();
  state.ws = null;
  if (state.token) {
    $('conn-banner').classList.remove('hidden');
    scheduleReconnect();
  }
}

function scheduleReconnect() {
  if (!state.token) return;
  const delay = Math.min(30000, 1000 * 2 ** Math.min(state.wsRetry, 5)) + Math.random() * 500;
  state.wsRetry += 1;
  setTimeout(() => { if (state.token && !state.ws) connectWs(); }, delay);
}

function startHeartbeat() {
  stopHeartbeat();
  state.heartbeat = setInterval(() => {
    if (!state.ws || state.ws.readyState !== 1) return;
    if (!state.wsAlive) {
      // 心跳沒回應：立刻視為斷線並重連，不苦等 close 握手
      const dead = state.ws;
      handleWsDown();
      try { dead.close(); } catch {}
      return;
    }
    state.wsAlive = false;
    try { state.ws.send('ping'); } catch {}
  }, 25000);
}

function stopHeartbeat() {
  clearInterval(state.heartbeat);
  state.heartbeat = null;
}

async function resync() {
  flushTripQueue();
  try {
    await Promise.all([loadUsers(), loadConvs()]);
    renderFriends();
    if (state.currentConv) await fetchMessages(state.currentConv);
  } catch {}
}

/* ---------- 即時事件 ---------- */

function handleWsEvent(ev) {
  switch (ev.type) {
    case 'message': handleIncomingMessage(ev.message, false); farmPanelNotify(ev.message); break;
    case 'read': handleRead(ev); break;
    case 'typing': handleTyping(ev); break;
    case 'unsend': handleUnsend(ev); break;
    case 'message-updated': handleMessageUpdated(ev.message); break;
    case 'stickers-changed':
      state.customStickers = null;
      state.stickerMap = new Map();
      if (pickerBuilt && !$('picker').classList.contains('hidden')) ensureStickers().catch(() => {});
      break;
    case 'user': {
      state.users.set(ev.user.id, ev.user);
      if (state.me && ev.user.id === state.me.id) state.me = ev.user;
      renderFriends();
      renderChatList();
      if (state.tab === 'settings') renderSettings();
      const conv = state.currentConv && convById(state.currentConv);
      if (conv) {
        updateChatHeader(conv);
        // 訊息旁的頭像也即時換新（例如對方剛換了大頭貼）
        renderMessagesKeepScroll(state.currentConv);
      }
      break;
    }
    case 'users-changed':
      loadUsers().then(() => {
        renderFriends();
        renderChatList();
        if (state.currentConv) renderMessagesKeepScroll(state.currentConv);
      }).catch(() => {});
      break;
    case 'conversations-changed': scheduleConvReload(); break;
    case 'reaction': handleReaction(ev); break;
    case 'vote': handleVote(ev); break;
    case 'pin': handlePin(ev); break;
    case 'shopping-changed': if (state.toolsOpen && state.toolTab === 'shopping') renderShopping(); break;
    case 'events-changed': if (state.toolsOpen && state.toolTab === 'calendar') renderCalendar(); break;
    case 'ext-calendar-changed': if (state.toolsOpen && state.toolTab === 'calendar') renderCalendar(); break;
    case 'event-reminder': handleEventReminder(ev); break;
    case 'trips-changed': handleTripsChanged(ev); break;
  }
}

function handleMessageUpdated(m) {
  const cache = state.msgCache.get(m.conversationId);
  if (!cache) return;
  const idx = cache.messages.findIndex((x) => x.id === m.id);
  if (idx < 0) return;
  cache.messages[idx] = m;
  if (state.currentConv !== m.conversationId) return;
  const sc = $('msg-scroll');
  const atBottom = nearBottom();
  const top = sc.scrollTop;
  if (!replaceMessageNode(m.conversationId, m)) return renderMessagesKeepScroll(m.conversationId);
  if (atBottom) scrollToBottom(false);
  else sc.scrollTop = top;
}

function handleIncomingMessage(m, fromSelfPost) {
  const conv = convById(m.conversationId);
  const cache = state.msgCache.get(m.conversationId);

  // 更新訊息快取（避免 POST 回應與 WS 事件重複加入）。
  // 檢視搜尋跳轉的舊訊息時（與最新之間有缺口）不插入，回到最新時整批重抓。
  let added = false;
  if (cache && cache.aroundMode && cache.hasNewer) {
    cache.stale = true;
  } else if (cache) {
    if (!cache.messages.some((x) => x.id === m.id)) {
      cache.messages.push(m);
      cache.messages.sort((a, b) => a.id - b.id);
      added = true;
    }
    if (m.senderId !== 0) {
      const mem = cache.members.find((x) => x.userId === m.senderId);
      if (mem && mem.lastReadId < m.id) mem.lastReadId = m.id;
    }
  }

  // 更新聊天清單
  if (!conv) {
    scheduleConvReload();
  } else {
    conv.lastMessage = m;
    conv.lastActivity = m.createdAt;
    const mem = conv.members.find((x) => x.userId === m.senderId);
    if (mem && mem.lastReadId < m.id) mem.lastReadId = m.id;
    const isOpen = state.currentConv === m.conversationId && document.visibilityState === 'visible';
    if (m.senderId !== state.me.id && !isOpen) conv.unread += 1;
    state.convs.sort((a, b) => b.lastActivity - a.lastActivity);
    renderChatList();
    updateUnreadBadges();
  }

  // 更新開啟中的聊天視窗
  if (state.currentConv === m.conversationId && added) {
    const stick = nearBottom() || m.senderId === state.me.id;
    appendMessage(m.conversationId, m);
    hideTyping();
    if (stick) {
      scrollToBottom(m.senderId !== state.me.id);
    } else {
      setJumpLabel('新訊息');
      $('btn-jump').classList.remove('hidden');
    }
    if (document.visibilityState === 'visible' && m.senderId !== state.me.id) {
      sendReadIfNeeded(m.conversationId);
    }
  }

  // 通知與音效
  if (!fromSelfPost && m.senderId !== state.me.id && m.senderId !== 0) {
    const focused = document.hasFocus() && state.currentConv === m.conversationId;
    if (!focused) {
      if (state.sound) ding();
      showNotification(m, conv);
    }
  }
}

function handleRead(ev) {
  const conv = convById(ev.conversationId);
  if (conv) {
    const mem = conv.members.find((x) => x.userId === ev.userId);
    if (mem && mem.lastReadId < ev.lastReadId) mem.lastReadId = ev.lastReadId;
    if (ev.userId === state.me.id) {
      conv.unread = 0;
      renderChatList();
      updateUnreadBadges();
    }
  }
  const cache = state.msgCache.get(ev.conversationId);
  if (cache) {
    const mem = cache.members.find((x) => x.userId === ev.userId);
    if (mem && mem.lastReadId < ev.lastReadId) mem.lastReadId = ev.lastReadId;
    updateReadLabels(ev.conversationId);
  }
}

let typingHideTimer = null;
function handleTyping(ev) {
  if (state.currentConv !== ev.conversationId || ev.userId === state.me.id) return;
  $('typing').textContent = `${ev.displayName} 正在輸入…`;
  $('typing').classList.remove('hidden');
  clearTimeout(typingHideTimer);
  typingHideTimer = setTimeout(hideTyping, 6000);
}

function hideTyping() {
  clearTimeout(typingHideTimer);
  $('typing').classList.add('hidden');
}

function handleUnsend(ev) {
  const cache = state.msgCache.get(ev.conversationId);
  if (cache) {
    const m = cache.messages.find((x) => x.id === ev.messageId);
    if (m) { m.deleted = true; m.content = ''; }
    if (state.currentConv === ev.conversationId) {
      const s = $('msg-scroll');
      const stick = nearBottom();
      const keep = s.scrollTop;
      renderMessages(ev.conversationId);
      if (stick) scrollToBottom(false); else s.scrollTop = keep;
    }
  }
  const conv = convById(ev.conversationId);
  if (conv && conv.lastMessage && conv.lastMessage.id === ev.messageId) {
    conv.lastMessage.deleted = true;
    conv.lastMessage.content = '';
    renderChatList();
  }
}

/* ---------- 通知與音效 ---------- */

function updateNotifBanner() {
  const show = 'Notification' in window &&
    Notification.permission === 'default' &&
    state.notify && !state.notifDismissed && state.me;
  $('notif-banner').classList.toggle('hidden', !show);
}

async function ensureNotifPermission() {
  if (!('Notification' in window)) return false;
  if (Notification.permission === 'granted') return true;
  if (Notification.permission === 'denied') {
    toast('通知被封鎖了，請到瀏覽器網站設定開啟');
    return false;
  }
  const result = await Notification.requestPermission();
  updateNotifBanner();
  return result === 'granted';
}

function showNotification(m, conv) {
  if (!state.notify || !('Notification' in window) || Notification.permission !== 'granted') return;
  try {
    const sender = userOf(m.senderId);
    let title, bodyText;
    if (state.stealth) {
      title = '提醒';
      bodyText = '有新內容';
    } else {
      title = conv
        ? convTitle(conv) + (conv.type === 'group' && sender ? `｜${sender.displayName}` : '')
        : (sender ? sender.displayName : '新訊息');
      bodyText = msgPreview(m);
    }
    const n = new Notification(title, {
      body: bodyText,
      icon: '/icons/icon-192.png',
      tag: 'cim-conv-' + m.conversationId,
    });
    n.onclick = () => {
      window.focus();
      switchTab('chats');
      openConv(m.conversationId);
      n.close();
    };
  } catch {}
}

// 提示音：都是用瀏覽器現場合成的聲音，不用音檔。每一種是一串音：[幾秒後開始, 頻率, 長度, 其他]。
// 其他可以寫：wave 波形（預設 sine）、to＋glide 在 glide 秒內滑到另一個頻率、vol 最大音量（預設 0.18）、attack 幾秒內到最大聲（預設 0.02）
const SOUNDS = [
  { key: 'ding', name: '叮咚', desc: '兩聲，先高後低', notes: [[0, 987.77, 0.1], [0.11, 783.99, 0.22]] },
  { key: 'drop', name: '水滴', desc: '短短一聲「啵」，往上滑', notes: [[0, 520, 0.16, { to: 1400, glide: 0.09 }]] },
  { key: 'bell', name: '鈴鐺', desc: '清脆的一聲，尾音比較長', notes: [[0, 1318.51, 0.9, { vol: 0.14, attack: 0.005 }], [0, 3639.1, 0.45, { vol: 0.05, attack: 0.005 }], [0, 7120, 0.2, { vol: 0.02, attack: 0.005 }]] },
  { key: 'marimba', name: '木琴', desc: '三個音往上爬', notes: [[0, 1046.5, 0.2, { wave: 'triangle', attack: 0.006 }], [0.09, 1318.51, 0.2, { wave: 'triangle', attack: 0.006 }], [0.18, 1567.98, 0.3, { wave: 'triangle', attack: 0.006 }]] },
  { key: 'bubble', name: '泡泡', desc: '「啵啵」兩聲，輕快', notes: [[0, 600, 0.08, { to: 950, glide: 0.06 }], [0.1, 800, 0.1, { to: 1350, glide: 0.07 }]] },
  { key: 'knock', name: '輕敲', desc: '低低的兩下，像敲桌面，最不吵', notes: [[0, 380, 0.08, { wave: 'triangle', to: 240, glide: 0.06, vol: 0.26, attack: 0.004 }], [0.14, 380, 0.09, { wave: 'triangle', to: 230, glide: 0.07, vol: 0.26, attack: 0.004 }]] },
  { key: 'chord', name: '和弦', desc: '三個音一起響，柔和', notes: [[0, 523.25, 0.7, { vol: 0.09, attack: 0.04 }], [0, 659.25, 0.7, { vol: 0.09, attack: 0.04 }], [0, 783.99, 0.7, { vol: 0.09, attack: 0.04 }]] },
  { key: 'blip', name: '短嗶', desc: '很短的一聲', notes: [[0, 880, 0.12]] },
];
const soundOf = (key) => SOUNDS.find((s) => s.key === key) || SOUNDS[0];

let audioCtx = null;
// 播提示音：沒指定就播設定裡選的那一種（新訊息、行事曆提醒、打開音效開關時都走這裡）
function ding(key = state.soundKey) {
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();
    playSound(audioCtx, key, audioCtx.currentTime);
  } catch {}
}

// 把某一種提示音排進 ctx 裡，從 t0 開始（回傳整段多長，秒）
function playSound(ctx, key, t0) {
  let end = 0;
  for (const [at, freq, dur, opt] of soundOf(key).notes) { beep(ctx, t0 + at, freq, dur, opt); end = Math.max(end, at + dur); }
  return end;
}

function beep(ctx, start, freq, dur, opt = {}) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = opt.wave || 'sine';
  osc.frequency.setValueAtTime(freq, start);
  if (opt.to) osc.frequency.exponentialRampToValueAtTime(opt.to, start + (opt.glide || dur));
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(opt.vol || 0.18, start + (opt.attack || 0.02));
  gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  osc.connect(gain).connect(ctx.destination);
  osc.start(start);
  osc.stop(start + dur + 0.05);
}

// 選提示音：點一下馬上試聽並套用（點已經選的那個會再播一次）
function openSoundPicker() {
  const list = el('div', { class: 'tf-list', role: 'radiogroup', 'aria-label': '提示音' });
  const render = () => {
    list.textContent = '';
    for (const s of SOUNDS) {
      const active = state.soundKey === s.key;
      list.append(el('button', {
        type: 'button', role: 'radio', 'aria-checked': String(active), 'data-sound': s.key,
        class: 'tf-row' + (active ? ' active' : ''),
        onclick: () => choose(s.key),
      },
        el('div', { class: 'tf-main' },
          el('div', { class: 'tf-name', text: s.name + (s.key === 'ding' ? '（預設）' : '') }),
          el('div', { class: 'tf-desc', text: s.desc })),
        el('span', { class: 'tf-check' }, icon('check', 14))));
    }
  };
  const choose = (key) => {
    state.soundKey = key;
    localStorage.setItem('cim_sound_key', key);
    ding(key);
    renderSettings(); // 更新設定頁「提示音」欄位的值
    render();
  };
  render();
  const close = openModal(el('div', { class: 'modal modal-tf' },
    el('div', { class: 'modal-title', text: '提示音' }),
    el('div', { class: 'modal-body' },
      el('p', { text: '點一下試聽並套用，只影響這台裝置。' + (state.sound ? '' : '「新訊息音效」現在是關的，要打開才會響。') }),
      list),
    el('div', { class: 'modal-actions' },
      el('button', { class: 'btn btn-primary', text: '完成', onclick: () => close() }))));
}

/* ---------- 外觀（主題／字體／低調模式） ---------- */

// 可選風格：[代號, 名稱, 預覽底色, 預覽主色]
const SKINS = [
  ['techo', '手札', '#F0E9D8', '#B98A5E'],
  ['ocean', '海洋', '#E7EDF2', '#4A8FBF'],
  ['washi', '和紙抹茶', '#EAE6DD', '#5E9C6B'],
  ['classic', '經典綠', '#7b94bd', '#06C755'],
  ['sakura', '櫻花', '#F6ECEA', '#D77A8C'],
  ['sumi', '墨白', '#F1F0EE', '#4A4A46'],
  ['americana', '美式復古', '#F3ECDD', '#C24D3A'],
  ['aizome', '日式藍染', '#ECEBE2', '#35608D'],
  ['techo', '手札', '#F0E7D8', '#9A6B45'],
  ['lavender', '薰衣草', '#EEECF4', '#8B79C1'],
  ['sunset', '夕陽', '#F9EDE2', '#D0703A'],
];

/* ---------- 字型（設定 → 外觀 → 字型） ----------
 * 只套用在本機（localStorage）。字型全部自架在 public/fonts/（不連 Google、不用 CDN）：
 *  - 每個字型切成上百個 woff2 小檔，CSS 以 unicode-range 標示，
 *    瀏覽器只抓畫面上真的用到的那幾片，第一次看到的字才下載
 *  - Google Fonts 的字型用 scripts/fetch-fonts.mjs 下載（照 Google 原本的分片）
 *  - 系統字體完全不需下載
 * 日系手寫字缺少的繁體字（你、說、嗎…）會自動改用芫荽顯示，所以一併載入芫荽當備援。
 */
// font-family → 自架的 CSS
const FONT_CSS = {
  'Huninn': '/fonts/huninn.css',
  'Noto Sans TC': '/fonts/noto-sans-tc.css',
  'Noto Serif TC': '/fonts/noto-serif-tc.css',
  'LXGW WenKai TC': '/fonts/lxgw-wenkai-tc.css',
  'Iansui': '/fonts/iansui.css',
  'LXGW Marker Gothic': '/fonts/lxgw-marker-gothic.css',
  'Klee One': '/fonts/klee-one.css',
  'Yomogi': '/fonts/yomogi.css',
  'Hachi Maru Pop': '/fonts/hachi-maru-pop.css',
  'Yuji Syuku': '/fonts/yuji-syuku.css',
  'Chenyuluoyan': '/fonts/chenyuluoyan.css',
  'JasonHandwriting': '/fonts/jason-handwriting.css',
};
// 改了範例句或下面的字型名稱，要更新 scripts/fetch-fonts.mjs 的 PREVIEW_TEXT 並重跑 --previews-only
const TF_SAMPLE = '晚餐吃什麼？記得帶傘喔 Aa 123';
const TF_GROUPS = [
  { key: 'basic', name: '基本', note: null },
  { key: 'hand', name: '手寫・繁體完整', note: '台灣設計、免費開源的手寫字，每個繁體字都有。' },
  { key: 'jp', name: '日系手寫', note: '日本字型，少數繁體字會自動改用「芫荽」顯示。' },
];
const TYPEFACES = [
  // 基本
  { key: 'default', group: 'basic', name: '粉圓＋黑體', desc: '標題圓潤、內文清楚（預設）',
    families: ['Huninn', 'Noto Sans TC'], display: '--tf-round', body: '--tf-sans' },
  { key: 'sans', group: 'basic', name: '黑體', desc: '全部用思源黑體，最清楚好讀，長輩推薦',
    families: ['Noto Sans TC'], display: '--tf-sans', body: '--tf-sans' },
  { key: 'serif', group: 'basic', name: '宋體', desc: '思源宋體，書卷氣',
    families: ['Noto Serif TC'], display: '--tf-serif', body: '--tf-serif' },
  { key: 'kai', group: 'basic', name: '楷書', desc: '霞鶩文楷，像用毛筆寫的字',
    families: ['LXGW WenKai TC'], display: '--tf-kai', body: '--tf-kai' },
  { key: 'system', group: 'basic', name: '系統字體', desc: '用手機／電腦內建字體，開啟最快、不需下載',
    families: [], display: '--tf-system', body: '--tf-system' },
  // 手寫（繁體完整）
  { key: 'hand', group: 'hand', name: '芫荽', desc: '輕鬆自然的手寫感，筆畫清楚',
    families: ['Iansui'], display: '--tf-hand', body: '--tf-hand' },
  { key: 'chenyu', group: 'hand', name: '辰宇落雁體', desc: '台灣人氣手寫字，秀氣又工整',
    families: ['Chenyuluoyan'], display: '--tf-chenyu', body: '--tf-chenyu' },
  { key: 'jason', group: 'hand', name: '清松手寫體', desc: '隨性的日常筆跡，像朋友寫的便條',
    families: ['JasonHandwriting'], display: '--tf-jason', body: '--tf-jason' },
  { key: 'marker', group: 'hand', name: '霞鶩漫黑', desc: '麥克筆手寫感，筆畫粗一點更好讀',
    families: ['LXGW Marker Gothic'], display: '--tf-marker', body: '--tf-marker' },
  // 日系手寫（缺字以芫荽補）
  { key: 'klee', group: 'jp', name: 'Klee 硬筆', desc: '像用鉛筆寫在筆記本上，整齊',
    families: ['Klee One', 'Iansui'], display: '--tf-klee', body: '--tf-klee' },
  { key: 'yomogi', group: 'jp', name: 'Yomogi 隨筆', desc: '隨手寫的鉛筆字，輕鬆',
    families: ['Yomogi', 'Iansui'], display: '--tf-yomogi', body: '--tf-yomogi' },
  { key: 'hachi', group: 'jp', name: '八丸 POP', desc: '圓圓的可愛少女字',
    families: ['Hachi Maru Pop', 'Iansui'], display: '--tf-hachi', body: '--tf-hachi' },
  { key: 'yuji', group: 'jp', name: 'Yuji 毛筆', desc: '毛筆書法，適合寫祝福',
    families: ['Yuji Syuku', 'Iansui'], display: '--tf-yuji', body: '--tf-yuji' },
];
const typefaceOf = (key) => TYPEFACES.find((t) => t.key === key) || TYPEFACES[0];
// 已掛上 CSS 的 family（index.html 靜態載入的預設字型，<link data-family="…"> 也算）
const loadedFamilies = new Set();
for (const link of document.querySelectorAll('link[data-family]')) loadedFamilies.add(link.dataset.family);
const fontLinkPromises = new Map();
function addFontLink(href) {
  if (fontLinkPromises.has(href)) return fontLinkPromises.get(href);
  const p = new Promise((resolve, reject) => {
    const link = el('link', { rel: 'stylesheet', href });
    link.onload = () => resolve();
    link.onerror = () => reject(new Error('font css failed'));
    document.head.append(link);
  });
  fontLinkPromises.set(href, p);
  return p;
}

// 這個字型是否還有東西要下載
function typefaceNeedsDownload(tf) {
  return tf.families.some((f) => !loadedFamilies.has(f));
}

// 掛上某個 family 的 CSS（只掛一次）
function loadFamilyCss(f) {
  return addFontLink(FONT_CSS[f]).then(() => { loadedFamilies.add(f); });
}

// 載入某個字型；回傳的 Promise 在字型真的可用時才 resolve
async function ensureTypefaceLoaded(key) {
  const tf = typefaceOf(key);
  const missing = tf.families.filter((f) => !loadedFamilies.has(f));
  if (!missing.length) return;
  await Promise.all(missing.map(loadFamilyCss));
  if (document.fonts && document.fonts.load) {
    await Promise.all(missing.map((f) => document.fonts.load(`16px "${f}"`, TF_SAMPLE)));
  }
}

// 選擇器預覽：Google Fonts 那 10 套用「只有預覽那幾十個字」的迷你字型（/fonts/previews.css，合計約 200 KB，
// font-family 叫「<名稱> 預覽」，scripts/fetch-fonts.mjs 產生；改了字型名稱或 TF_SAMPLE 要重跑）；
// 辰宇、清松沒有迷你版，照樣掛完整的 CSS（只抓預覽用到的那幾片）
const PREVIEW_FAMILIES = new Set(['Huninn', 'Noto Sans TC', 'Noto Serif TC', 'LXGW WenKai TC', 'Iansui',
  'LXGW Marker Gothic', 'Klee One', 'Yomogi', 'Hachi Maru Pop', 'Yuji Syuku']);
// 每個字型變數（style.css 的 --tf-*）前幾順位的字型：預覽時換成迷你版，後面接原本的變數當備援
const TF_VAR_FAMILIES = {
  '--tf-round': ['Huninn', 'Noto Sans TC'], '--tf-sans': ['Noto Sans TC'], '--tf-serif': ['Noto Serif TC'],
  '--tf-kai': ['LXGW WenKai TC'], '--tf-hand': ['Iansui', 'Huninn'], '--tf-chenyu': ['Chenyuluoyan', 'Iansui'],
  '--tf-jason': ['JasonHandwriting', 'Iansui'], '--tf-marker': ['LXGW Marker Gothic', 'Iansui'],
  '--tf-klee': ['Klee One', 'Iansui'], '--tf-yomogi': ['Yomogi', 'Iansui'], '--tf-hachi': ['Hachi Maru Pop', 'Iansui'],
  '--tf-yuji': ['Yuji Syuku', 'Iansui'],
};
const previewFontStack = (v) => [...(TF_VAR_FAMILIES[v] || []).map((f) => (PREVIEW_FAMILIES.has(f) ? `"${f} 預覽"` : `"${f}"`)), `var(${v})`].join(', ');
let previewFontsRequested = false;
function loadTypefacePreviews() {
  if (previewFontsRequested) return;
  previewFontsRequested = true;
  addFontLink('/fonts/previews.css').catch(() => {});
  for (const f of new Set(TYPEFACES.flatMap((tf) => tf.families)))
    if (!PREVIEW_FAMILIES.has(f) && !loadedFamilies.has(f)) loadFamilyCss(f).catch(() => {});
}

// 選擇器頂端的即時預覽：用目前選到的字型畫兩句對話
function buildTypefacePreview(tf) {
  const line = (mine, text) => el('div', { class: 'tfp-line' + (mine ? ' mine' : '') },
    el('div', { class: 'tfp-bubble', text }));
  const box = el('div', { class: 'tf-preview', 'aria-hidden': 'true' },
    el('div', { class: 'tfp-name', text: '家庭群組' }),
    line(false, '晚餐吃什麼？'),
    line(true, '想吃火鍋 🍲 記得帶傘喔'));
  box.style.setProperty('--font-body', `var(${tf.body})`);
  box.style.setProperty('--font-display', `var(${tf.display})`);
  box.style.setProperty('--tf-scale', tf.group === 'basic' ? '1' : '1.08');
  return box;
}

function openTypefacePicker() {
  loadTypefacePreviews();
  const preview = el('div');
  const list = el('div', { class: 'tf-list', role: 'radiogroup', 'aria-label': '字型' });
  const loading = new Set();
  const render = () => {
    preview.textContent = '';
    preview.append(buildTypefacePreview(typefaceOf(state.typeface)));
    list.textContent = '';
    for (const g of TF_GROUPS) {
      list.append(el('div', { class: 'tf-group' },
        el('div', { class: 'tf-group-name', text: g.name }),
        g.note ? el('div', { class: 'tf-group-note', text: g.note }) : null));
      for (const tf of TYPEFACES) {
        if (tf.group !== g.key) continue;
        const active = state.typeface === tf.key;
        const name = el('div', { class: 'tf-name', text: tf.name + (tf.key === 'default' ? '（預設）' : '') });
        const sample = el('div', { class: 'tf-sample', text: TF_SAMPLE });
        name.style.fontFamily = previewFontStack(tf.display);
        sample.style.fontFamily = previewFontStack(tf.body);
        const tags = [];
        if (!tf.families.length) tags.push('免下載');
        else if (loading.has(tf.key)) tags.push('下載中…');
        list.append(el('button', {
          type: 'button', role: 'radio', 'aria-checked': String(active),
          class: 'tf-row' + (active ? ' active' : '') + (loading.has(tf.key) ? ' loading' : ''),
          onclick: () => choose(tf.key),
        },
          el('div', { class: 'tf-main' }, name, sample,
            el('div', { class: 'tf-desc' }, tf.desc,
              tags.map((t) => el('span', { class: 'tf-tag', text: t })))),
          el('span', { class: 'tf-check' }, icon('check', 14))));
      }
    }
  };
  const choose = async (key) => {
    if (state.typeface === key) return;
    state.typeface = key;
    localStorage.setItem('cim_typeface', key);
    applyAppearance();       // 立即套用（字型下載完成前先以備用字體顯示）
    renderSettings();        // 更新設定頁「字型」欄位的值
    const tf = typefaceOf(key);
    const needsDownload = typefaceNeedsDownload(tf);
    if (needsDownload) loading.add(key);
    render();
    if (!needsDownload) return;
    try {
      await ensureTypefaceLoaded(key);
    } catch {
      toast('字型下載失敗，先用備用字體顯示');
    } finally {
      loading.delete(key);
      if (list.isConnected) render();
    }
  };
  render();
  const close = openModal(el('div', { class: 'modal modal-tf' },
    el('div', { class: 'modal-title', text: '字型' }),
    el('div', { class: 'modal-body' },
      preview,
      el('p', { text: '點一下立即套用，只影響這台裝置。第一次使用某個字型需要下載，可能要等幾秒。' }),
      list),
    el('div', { class: 'modal-actions' },
      el('button', { class: 'btn btn-primary', text: '完成', onclick: () => close() }))));
}

let systemDarkMq = null;
function applyAppearance() {
  document.body.classList.remove('font-sm', 'font-lg', 'font-xl');
  if (state.fontSize !== 'md') document.body.classList.add('font-' + state.fontSize);
  for (const [key] of SKINS) document.body.classList.remove('skin-' + key);
  if (state.skin !== 'washi') document.body.classList.add('skin-' + state.skin);
  for (const t of TYPEFACES) document.body.classList.remove('typeface-' + t.key);
  if (state.typeface !== 'default') document.body.classList.add('typeface-' + state.typeface);
  ensureTypefaceLoaded(state.typeface).catch(() => {});
  if (!systemDarkMq) {
    systemDarkMq = matchMedia('(prefers-color-scheme: dark)');
    systemDarkMq.addEventListener('change', () => {
      if (state.theme === 'auto') applyAppearance();
    });
  }
  const dark = state.theme === 'dark' || (state.theme === 'auto' && systemDarkMq.matches);
  document.body.classList.toggle('theme-dark', dark);
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    const panel = getComputedStyle(document.body).getPropertyValue('--panel').trim();
    metaTheme.content = panel || (dark ? '#201B12' : '#F6F1E3');
  }
  const iconLink = document.querySelector('link[rel="icon"]');
  if (iconLink) iconLink.href = state.stealth ? '/doc.svg' : '/icon.svg';
  updateUnreadBadges();
}

function skinRow() {
  const row = el('div', { class: 'skin-row' });
  for (const [key, label, roomBg, accent] of SKINS) {
    const dot = el('span', { class: 'dot' });
    dot.style.background = `linear-gradient(135deg, ${roomBg} 50%, ${accent} 50%)`;
    row.append(el('button', {
      type: 'button',
      class: 'skin-swatch' + (state.skin === key ? ' active' : ''),
      onclick: () => {
        state.skin = key;
        localStorage.setItem('cim_skin', key);
        applyAppearance();
        renderSettings();
      },
    }, dot, label));
  }
  return row;
}

/* ---------- 加入主畫面（PWA 安裝） ---------- */

function isStandalone() {
  return matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
}

function isIOS() {
  return /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

function canInstall() {
  return !isStandalone() && (state.installPrompt !== null || isIOS());
}

function updateInstallUi() {
  const showBanner = canInstall() && !state.installDismissed && matchMedia('(max-width: 700px)').matches;
  $('install-banner').classList.toggle('hidden', !showBanner);
}

async function doInstall() {
  if (state.installPrompt) {
    const ev = state.installPrompt;
    ev.prompt();
    const choice = await ev.userChoice.catch(() => null);
    if (choice && choice.outcome === 'accepted') {
      state.installPrompt = null;
      updateInstallUi();
    }
    return;
  }
  if (isIOS()) {
    const close = openModal(
      el('div', { class: 'modal' },
        el('div', { class: 'modal-title', text: '加入主畫面（iPhone）' }),
        el('div', { class: 'modal-body' },
          el('div', { class: 'install-steps' },
            el('div', { class: 'install-step', text: '1️⃣ 用 Safari 開啟本網頁' }),
            el('div', { class: 'install-step', text: '2️⃣ 點下方中間的「分享」按鈕（方框加向上箭頭）' }),
            el('div', { class: 'install-step', text: '3️⃣ 往下捲，選「加入主畫面」' }),
            el('div', { class: 'install-step', text: '4️⃣ 右上角按「新增」就完成了' }),
            el('div', { class: 'set-note', text: '之後從主畫面的 CHAT 圖示開啟就是全螢幕 App，也才能開啟離線推播（Apple 的規定）。' }))),
        el('div', { class: 'modal-actions' },
          el('button', { class: 'btn btn-primary', text: '知道了', onclick: () => close() }))));
    return;
  }
  toast('請用手機瀏覽器選單裡的「加到主畫面」');
}

function forceLogout(msg) {
  state.token = null;
  localStorage.removeItem('cim_token');
  resetTripsOnLogout();
  stopWs();
  closeChat();
  showAuth();
  if (msg) toast(msg);
}

function segControl(options, value, onChange) {
  const seg = el('div', { class: 'seg' });
  for (const [val, label] of options) {
    seg.append(el('button', {
      type: 'button', class: val === value ? 'active' : '', text: label,
      onclick: () => onChange(val),
    }));
  }
  return seg;
}

/* ---------- 回覆／引用 ---------- */

function setReply(m) {
  state.replyTarget = { id: m.id, convId: m.conversationId };
  $('reply-name').textContent = '回覆 ' + nameOf(m.senderId);
  $('reply-text').textContent = msgPreview(m);
  $('reply-bar').classList.remove('hidden');
  if (!isTouch()) $('input').focus();
}

function clearReply() {
  state.replyTarget = null;
  $('reply-bar').classList.add('hidden');
}

function scrollToMessage(mid) {
  const row = document.querySelector(`#msg-list [data-mid="${mid}"]`);
  if (!row) { toast('這則訊息在更早的紀錄裡'); return; }
  row.scrollIntoView({ block: 'center', behavior: 'smooth' });
  row.classList.remove('flash');
  void row.offsetWidth;
  row.classList.add('flash');
}

// 重新渲染單一訊息（表情回應／投票更新時用，不動整個列表）
function rerenderMessage(convId, mid) {
  if (state.currentConv !== convId) return;
  const conv = convById(convId);
  const cache = state.msgCache.get(convId);
  if (!conv || !cache) return;
  const idx = cache.messages.findIndex((x) => x.id === mid);
  if (idx < 0) return;
  const old = document.querySelector(`#msg-list [data-mid="${mid}"]`);
  if (!old) return;
  const frag = buildMessageNode(conv, cache, cache.messages[idx], idx > 0 ? cache.messages[idx - 1] : null);
  const fresh = frag.querySelector(`[data-mid="${mid}"]`);
  if (fresh) old.replaceWith(fresh);
}

/* ---------- 表情回應、投票、公告（即時事件） ---------- */

function renderReactionChips(m) {
  if (!m.reactions || !m.reactions.length) return null;
  const wrap = el('div', { class: 'reaction-chips' });
  for (const r of m.reactions) {
    const own = r.users.includes(state.me.id);
    wrap.append(el('button', {
      class: 'rchip' + (own ? ' own' : ''), type: 'button',
      title: r.users.map(nameOf).join('、'),
      onclick: () => api(`/api/messages/${m.id}/react`, { method: 'POST', body: { emoji: r.emoji } })
        .catch((e) => toast(e.message)),
    }, `${r.emoji} ${r.users.length}`));
  }
  return wrap;
}

function handleReaction(ev) {
  const cache = state.msgCache.get(ev.conversationId);
  if (!cache) return;
  const m = cache.messages.find((x) => x.id === ev.messageId);
  if (!m) return;
  m.reactions = ev.reactions;
  rerenderMessage(ev.conversationId, ev.messageId);
}

function handleVote(ev) {
  const cache = state.msgCache.get(ev.conversationId);
  if (!cache) return;
  const m = cache.messages.find((x) => x.id === ev.messageId);
  if (!m) return;
  m.votes = ev.votes;
  rerenderMessage(ev.conversationId, ev.messageId);
}

function handlePin(ev) {
  const conv = convById(ev.conversationId);
  if (conv) conv.pinnedMessageId = ev.pinned ? ev.pinned.id : null;
  const cache = state.msgCache.get(ev.conversationId);
  if (cache) cache.pinned = ev.pinned;
  if (state.currentConv === ev.conversationId) updatePinBanner(ev.conversationId);
}

function updatePinBanner(convId) {
  const banner = $('pin-banner');
  const cache = state.msgCache.get(convId);
  const p = cache && cache.pinned;
  if (!p) { banner.classList.add('hidden'); return; }
  $('pin-text').textContent = `${nameOf(p.senderId)}：${msgPreview(p)}`;
  banner.classList.remove('hidden');
}

/* ---------- 語音訊息 ---------- */

const fmtDur = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

function stopAudio() {
  if (!state.audio) return;
  try { state.audio.el.pause(); } catch {}
  const { posEl, btnEl } = state.audio;
  if (posEl) posEl.style.width = '0';
  if (btnEl) { btnEl.textContent = ''; btnEl.append(icon('play', 18)); }
  state.audio = null;
}

function buildAudioMsg(m) {
  const playBtn = el('button', { class: 'audio-play', type: 'button', 'aria-label': '播放語音' }, icon('play', 18));
  const pos = el('div', { class: 'apos' });
  const track = el('div', { class: 'audio-track' }, pos);
  const durLabel = el('span', { class: 'audio-dur', text: fmtDur((m.meta && m.meta.duration) || 0) });
  playBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (state.audio && state.audio.mid === m.id) { stopAudio(); return; }
    stopAudio();
    const a = new Audio(mediaSrc(m));
    state.audio = { el: a, mid: m.id, posEl: pos, btnEl: playBtn };
    playBtn.textContent = '';
    playBtn.append(icon('pause', 18));
    a.addEventListener('timeupdate', () => {
      const d = a.duration && isFinite(a.duration) ? a.duration : ((m.meta && m.meta.duration) || 1);
      pos.style.width = Math.min(100, (a.currentTime / d) * 100) + '%';
    });
    a.addEventListener('ended', stopAudio);
    a.play().catch(() => { stopAudio(); toast('無法播放語音'); });
  });
  return el('div', { class: 'audio-msg' }, playBtn, track, durLabel);
}

async function startRec() {
  if (!state.currentConv || state.rec) return;
  if (!navigator.mediaDevices || !window.MediaRecorder) {
    toast('這個瀏覽器不支援錄音');
    return;
  }
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch (err) {
    toast(err && err.name === 'NotFoundError'
      ? '找不到麥克風裝置'
      : '需要麥克風權限才能錄語音訊息');
    return;
  }
  const mime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4']
    .find((t) => MediaRecorder.isTypeSupported(t)) || '';
  const recorder = new MediaRecorder(
    stream, mime ? { mimeType: mime, audioBitsPerSecond: 32000 } : undefined);
  const chunks = [];
  recorder.addEventListener('dataavailable', (e) => { if (e.data.size) chunks.push(e.data); });
  state.rec = { recorder, chunks, seconds: 0, stream, timer: null };
  recorder.start(250);
  $('rec-time').textContent = '0:00';
  $('rec-bar').classList.remove('hidden');
  document.querySelector('.composer').classList.add('hidden');
  hidePicker();
  state.rec.timer = setInterval(() => {
    if (!state.rec) return;
    state.rec.seconds += 1;
    $('rec-time').textContent = fmtDur(state.rec.seconds);
    if (state.rec.seconds >= 60) finishRec(true);
  }, 1000);
}

function teardownRec() {
  if (!state.rec) return;
  clearInterval(state.rec.timer);
  try { state.rec.stream.getTracks().forEach((t) => t.stop()); } catch {}
  state.rec = null;
  $('rec-bar').classList.add('hidden');
  document.querySelector('.composer').classList.remove('hidden');
}

function cancelRec() {
  if (!state.rec) return;
  try { state.rec.recorder.stop(); } catch {}
  teardownRec();
}

function finishRec(send) {
  const rec = state.rec;
  if (!rec) return;
  const seconds = Math.max(1, rec.seconds);
  const convId = state.currentConv;
  rec.recorder.addEventListener('stop', async () => {
    if (!send || !convId) return;
    const blob = new Blob(rec.chunks, { type: rec.recorder.mimeType || 'audio/webm' });
    if (blob.size > 650000) { toast('錄音檔太大，請縮短一點'); return; }
    try {
      const dataUrl = await new Promise((res, rej) => {
        const fr = new FileReader();
        fr.onload = () => res(fr.result);
        fr.onerror = () => rej(new Error('讀取錄音失敗'));
        fr.readAsDataURL(blob);
      });
      await postMessage(convId, 'audio', dataUrl, { duration: seconds });
    } catch (e) { toast(e.message); }
  }, { once: true });
  try { rec.recorder.stop(); } catch {}
  teardownRec();
}

/* ---------- 投票 ---------- */

function buildPollCard(m) {
  let poll;
  try { poll = JSON.parse(m.content); } catch { return el('div', { class: 'bubble', text: '[投票]' }); }
  const votes = m.votes || [];
  const total = votes.length;
  const card = el('div', { class: 'poll-card' });
  card.append(el('div', { class: 'poll-q', text: poll.q }));
  poll.options.forEach((label, i) => {
    const count = votes.filter((v) => v.opt === i).length;
    const mineVote = votes.some((v) => v.userId === state.me.id && v.opt === i);
    const fill = el('div', { class: 'fill' });
    fill.style.width = total ? Math.round((count / total) * 100) + '%' : '0';
    card.append(el('button', {
      class: 'poll-opt' + (mineVote ? ' voted' : ''), type: 'button',
      onclick: (e) => {
        e.stopPropagation();
        api(`/api/messages/${m.id}/vote`, { method: 'POST', body: { opt: i } })
          .catch((e2) => toast(e2.message));
      },
    }, fill,
      el('span', { class: 'olabel', text: label }),
      el('span', { class: 'ocount', text: String(count) })));
  });
  card.append(el('div', { class: 'poll-total', text: `${total} 人投票 · 點選項投票，再點一次取消` }));
  return card;
}

function pollCreateModal(conv) {
  const qIn = el('input', { placeholder: '想問大家什麼？（例：晚餐吃什麼）', maxlength: 100 });
  const optWrap = el('div');
  const optInputs = [];
  const addOpt = (val = '') => {
    if (optInputs.length >= 6) return;
    const inp = el('input', { placeholder: `選項 ${optInputs.length + 1}`, maxlength: 30 });
    inp.value = val;
    optInputs.push(inp);
    optWrap.append(inp);
  };
  addOpt(); addOpt();
  const err = el('div', { class: 'modal-error hidden' });
  const close = openModal(el('div', { class: 'modal' },
    el('div', { class: 'modal-title', text: '發起投票' }),
    el('div', { class: 'modal-body' }, qIn, optWrap,
      el('button', {
        class: 'btn btn-ghost btn-small', type: 'button', text: '＋ 增加選項',
        onclick: () => addOpt(),
      }),
      err),
    el('div', { class: 'modal-actions' },
      el('button', { class: 'btn btn-ghost', text: '取消', onclick: () => close() }),
      el('button', {
        class: 'btn btn-primary', text: '送出',
        onclick: async () => {
          const q = qIn.value.trim();
          const options = optInputs.map((i2) => i2.value.trim()).filter(Boolean);
          if (!q || options.length < 2) {
            err.textContent = '請輸入問題和至少 2 個選項';
            err.classList.remove('hidden');
            return;
          }
          try {
            await postMessage(conv.id, 'poll', '', { poll: { q, options } });
            close();
          } catch (e2) {
            err.textContent = e2.message;
            err.classList.remove('hidden');
          }
        },
      }))));
}

/* ---------- 今天吃什麼（隨機選餐） ----------
   只列「類別大項」（乾鍋、海鮮粥…），不列單一菜名；可以先勾要不要哪幾類再抽。 */

const FOOD_GROUPS = [
  { key: 'breakfast', label: '早餐', items: [
    '中式早餐店', '西式早餐店', '豆漿店', '燒餅油條', '鹹豆漿', '飯糰', '蛋餅',
    '蘿蔔糕', '清粥小菜', '早午餐', '美式早餐', '三明治', '貝果', '可頌',
    '吐司專賣', '法式吐司', '麥片燕麥', '水果優格', '包子饅頭', '油條'] },
  { key: 'latenight', label: '宵夜', items: [
    '鹹酥雞', '鹽水雞', '雞排', '滷味', '熱滷味', '燒烤攤', '串燒', '烤肉串',
    '熱炒宵夜', '麻辣燙', '關東煮', '夜市小吃', '宵夜粥', '泡麵', '便利商店',
    '炸物拼盤', '烤玉米', '蔥抓餅', '雞蛋糕'] },
  { key: 'snack', label: '台式小吃', items: [
    '滷肉飯', '雞肉飯', '爌肉飯', '排骨飯', '雞腿飯', '控肉飯', '肉燥飯',
    '牛肉麵', '擔仔麵', '陽春麵', '切仔麵', '乾麵', '米粉湯', '米苔目',
    '大腸麵線', '肉羹', '魷魚羹', '花枝羹', '碗粿', '肉圓', '刈包', '蔥油餅',
    '水餃', '鍋貼', '小籠包', '臭豆腐', '蚵仔煎', '蚵仔麵線', '棺材板',
    '筒仔米糕', '油飯', '甜不辣', '黑白切'] },
  { key: 'rice', label: '飯食・便當', items: [
    '便當', '自助餐', '快餐', '燴飯', '炒飯', '咖哩飯', '豬排飯', '雞排飯',
    '焗烤飯', '煲仔飯', '油雞飯', '海南雞飯', '蛋包飯', '牛丼',
    '親子丼', '咖哩烏龍'] },
  { key: 'noodle', label: '麵食', items: [
    '拉麵', '烏龍麵', '蕎麥麵', '義大利麵', '刀削麵', '炸醬麵', '涼麵',
    '炒麵', '炒米粉', '麻醬麵', '酸辣粉', '米線', '河粉', '意麵',
    '鐵板麵', '手工麵疙瘩'] },
  { key: 'hot', label: '鍋物', items: [
    '火鍋', '麻辣鍋', '乾鍋', '涮涮鍋', '個人小火鍋', '石頭火鍋', '酸菜白肉鍋',
    '藥膳鍋', '薑母鴨', '羊肉爐', '藥燉排骨', '壽喜燒', '起司鍋',
    '泰式酸辣鍋', '牛奶鍋', '酸菜魚', '海鮮鍋'] },
  { key: 'soup', label: '粥品・湯品', items: [
    '海鮮粥', '廣東粥', '地瓜粥', '皮蛋瘦肉粥', '白粥配菜', '雞湯', '魚湯',
    '牛肉湯', '藥燉湯品', '四神湯', '貢丸湯', '味噌湯定食', '燉湯專賣'] },
  { key: 'taiwanese', label: '台菜・合菜', items: [
    '台菜餐廳', '熱炒快炒', '客家菜', '眷村菜', '桌菜合菜', '辦桌菜',
    '土雞城', '甕仔雞', '三杯料理', '古早味餐廳'] },
  { key: 'chinese', label: '中式各省', items: [
    '川菜', '粵菜', '江浙菜', '上海菜', '湘菜', '北平菜', '東北菜', '雲南料理',
    '新疆料理', '北方麵食', '烤鴨', '獅子頭', '麻辣香鍋', '水煮魚', '宮保料理'] },
  { key: 'hk', label: '港式', items: [
    '港式茶餐廳', '港式飲茶', '燒臘', '叉燒飯', '港式蘿蔔糕', '腸粉', '雲吞麵',
    '煲湯', '菠蘿油', '絲襪奶茶簡餐'] },
  { key: 'jp', label: '日式', items: [
    '壽司', '迴轉壽司', '生魚片', '丼飯', '日式咖哩', '炸豬排', '天婦羅',
    '燒肉', '居酒屋', '鐵板燒', '日式定食', '大阪燒', '章魚燒',
    '日式火鍋', '鰻魚飯', '日式家庭料理'] },
  { key: 'kr', label: '韓式', items: [
    '韓式烤肉', '韓式炸雞', '石鍋拌飯', '辣炒年糕', '韓式炸醬麵', '韓式湯飯',
    '部隊鍋', '韓式定食', '泡菜鍋', '韓式小吃'] },
  { key: 'sea', label: '東南亞', items: [
    '泰式料理', '泰式打拋飯', '越南河粉', '越式法國麵包', '越式料理',
    '印尼料理', '馬來料理', '新加坡叻沙', '南洋咖哩', '海南料理', '緬甸料理'] },
  { key: 'india', label: '印度・中東', items: [
    '印度咖哩', '印度烤餅', '坦都里烤雞', '中東烤肉', '沙威瑪', '土耳其料理',
    '印度素食', '中東拌盤'] },
  { key: 'us', label: '美式', items: [
    '美式漢堡', '美式餐廳', '炸雞', '熱狗堡', '潛艇堡', '美式烤肉',
    '肋排', '美式三明治', '美式家庭餐廳', '雞翅'] },
  { key: 'eu', label: '義式・歐陸', items: [
    '義式料理', '披薩', '燉飯', '焗烤', '法式料理', '法式小館', '西班牙料理',
    '德式豬腳', '地中海料理', '希臘料理', '歐式自助餐'] },
  { key: 'latin', label: '墨西哥・中南美', items: [
    '墨西哥捲餅', '塔可', '墨西哥料理', '巴西烤肉', '祕魯料理', '拉丁風味餐'] },
  { key: 'steak', label: '牛排・排餐', items: [
    '牛排', '平價牛排', '夜市牛排', '排餐', '豬排餐', '雞排餐', '海陸大餐',
    '鐵板排餐'] },
  { key: 'sea_food', label: '海鮮', items: [
    '海產店', '生魚片丼', '烤魚', '清蒸海鮮', '螃蟹料理', '蝦料理', '生蠔',
    '海鮮燒烤', '龍蝦餐', '漁港小吃'] },
  { key: 'bbq', label: '燒烤・BBQ', items: [
    '中式燒烤', '碳烤', '烤肉吃到飽', '美式 BBQ', '烤全雞', '鹽烤台式'] },
  { key: 'veg', label: '素食・蔬食', items: [
    '素食自助餐', '蔬食料理', '素食麵店', '素食火鍋', '蔬食早午餐', '純素餐廳',
    '養生餐', '素食便當'] },
  { key: 'light', label: '輕食・健康', items: [
    '沙拉', '健康餐盒', '舒肥餐', '水煮餐', '低卡便當', '減脂餐', '生酮餐',
    '高蛋白餐', '穀物碗', '希臘優格餐'] },
  { key: 'fast', label: '速食・炸物', items: [
    '速食店', '連鎖速食', '炸物專賣', '薯條漢堡', '熱狗堡攤',
    '炸雞塊', '熱壓吐司'] },
  { key: 'sweet', label: '甜點・下午茶', items: [
    '甜點店', '蛋糕', '鬆餅', '可麗餅', '冰淇淋', '剉冰', '豆花', '甜湯',
    '燒仙草', '紅豆湯', '蛋塔', '泡芙', '布丁', '銅鑼燒', '下午茶套餐'] },
  { key: 'drink', label: '飲料・咖啡', items: [
    '手搖飲', '珍珠奶茶', '咖啡廳', '咖啡簡餐', '果汁', '冰沙', '氣泡飲',
    '茶館', '豆漿米漿', '調酒小酌'] },
];

function foodGroupKeys() {
  if (!state.foodGroups) {
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem('cim_food_groups') || 'null'); } catch {}
    const all = FOOD_GROUPS.map((g) => g.key);
    const keep = Array.isArray(saved) ? saved.filter((k) => all.includes(k)) : [];
    state.foodGroups = new Set(keep.length ? keep : all);
  }
  return state.foodGroups;
}

function saveFoodGroups() {
  try { localStorage.setItem('cim_food_groups', JSON.stringify([...foodGroupKeys()])); } catch {}
}

function foodPool() {
  const on = foodGroupKeys();
  const pool = FOOD_GROUPS.filter((g) => on.has(g.key)).flatMap((g) => g.items);
  return pool.length ? pool : FOOD_GROUPS.flatMap((g) => g.items);
}

const pickOne = (arr) => arr[Math.floor(Math.random() * arr.length)];

// 抽 n 個不重複的類別（不夠就有幾個給幾個）
function pickMany(arr, n) {
  const rest = arr.slice();
  const out = [];
  while (out.length < n && rest.length) out.push(rest.splice(Math.floor(Math.random() * rest.length), 1)[0]);
  return out;
}

function foodPickModal(conv) {
  let current = null;
  let timer = null;
  const result = el('div', { class: 'food-result', text: '？' });
  const note = el('div', { class: 'food-note', text: '按下面的按鈕，讓它幫你決定' });
  const chips = el('div', { class: 'food-chips' });
  const poolNote = el('div', { class: 'food-poolnote' });
  const setAll = (all) => {
    const on = foodGroupKeys();
    on.clear();
    if (all) for (const g of FOOD_GROUPS) on.add(g.key);
    saveFoodGroups();
    renderChips();
  };

  const renderChips = () => {
    const on = foodGroupKeys();
    chips.textContent = '';
    for (const g of FOOD_GROUPS) {
      chips.append(el('button', {
        class: 'food-chip' + (on.has(g.key) ? ' on' : ''), type: 'button',
        onclick: () => {
          if (on.has(g.key)) on.delete(g.key); else on.add(g.key);
          saveFoodGroups();
          renderChips();
        },
      }, `${g.label} ${g.items.length}`));
    }
    poolNote.textContent = `目前會從 ${foodPool().length} 個選項裡抽` +
      (on.size ? '' : '（沒勾＝全部都抽）');
  };
  renderChips();

  // fromFarm：從家族牧場煮過的菜裡抽（分享時會註明）
  let fromFarm = false;
  const draw = (farmPool) => {
    const pool = farmPool || foodPool();
    fromFarm = !!farmPool;
    clearInterval(timer);
    result.classList.add('spinning');
    let ticks = 0;
    timer = setInterval(() => {
      result.textContent = pickOne(pool);
      if (++ticks < 14) return;
      clearInterval(timer);
      timer = null;
      current = pickOne(pool);
      result.textContent = current;
      result.classList.remove('spinning');
      result.classList.remove('pop');
      void result.offsetWidth;
      result.classList.add('pop');
      note.textContent = fromFarm ? `從家族牧場煮過的 ${pool.length} 道菜裡抽中的 — 自己種的最好吃！`
        : `從 ${pool.length} 個選項裡抽中的 — 不喜歡就再抽一次`;
      shareBtn.disabled = false;
    }, 65);
  };

  const shareBtn = el('button', {
    class: 'btn btn-primary', text: '分享到聊天室', disabled: true,
    onclick: async () => {
      if (!current) return;
      try {
        await postMessage(conv.id, 'text', fromFarm ? `🍽️ 今天吃「${current}」！（家族牧場煮過的菜）` : `🍽️ 今天吃「${current}」！（隨機抽的）`);
        close();
      } catch (e) { toast(e.message); }
    },
  });

  // 家族牧場煮過的菜：有的話多一個按鈕，從那些菜裡抽（沒有牧場、沒煮過就不顯示）
  const farmBtn = el('button', { class: 'btn btn-ghost btn-block hidden', text: '🌾 從家族牧場煮過的菜裡抽' });
  api(`/api/farm/${conv.id}/dishes`).then((d) => {
    const names = (d.dishes || []).map((x) => x.name);
    if (!names.length) return;
    farmBtn.textContent = `🌾 從家族牧場煮過的菜裡抽（${names.length} 道）`;
    farmBtn.onclick = () => draw(names);
    farmBtn.classList.remove('hidden');
  }).catch(() => {});

  const close = openModal(el('div', { class: 'modal modal-food' },
    el('div', { class: 'modal-title', text: '🍽️ 今天吃什麼' }),
    el('div', { class: 'modal-body' },
      result, note,
      el('div', { class: 'food-acts' },
        el('button', { class: 'btn btn-primary btn-block', text: '隨機抽一個！', onclick: () => draw() }),
        farmBtn,
        el('button', {
          class: 'btn btn-ghost btn-block', text: '抽 3 個給大家投票',
          onclick: async () => {
            const options = pickMany(foodPool(), 3);
            if (options.length < 2) return;
            try {
              await postMessage(conv.id, 'poll', '', { poll: { q: '今天吃什麼？', options } });
              close();
            } catch (e) { toast(e.message); }
          },
        })),
      el('div', { class: 'food-sec' },
        el('span', { class: 'grow', text: '要抽哪幾類（點一下開關）' }),
        el('button', { class: 'food-all', type: 'button', text: '全選', onclick: () => setAll(true) }),
        el('button', { class: 'food-all', type: 'button', text: '全不選', onclick: () => setAll(false) })),
      poolNote,
      chips),
    el('div', { class: 'modal-actions' },
      el('button', { class: 'btn btn-ghost', text: '關閉', onclick: () => close() }),
      shareBtn)),
    () => clearInterval(timer));

  draw();
}

/* ---------- 訊息搜尋 ---------- */

let searchTimer = null;

function toggleSearch(show) {
  const bar = $('search-bar');
  const showing = show !== undefined ? show : bar.classList.contains('hidden');
  bar.classList.toggle('hidden', !showing);
  $('search-results').classList.toggle('hidden', !showing);
  $('chat-list').classList.toggle('hidden', showing);
  if (showing) {
    $('search-results').textContent = '';
    $('search-input').value = '';
    $('search-input').focus();
  }
}

function makeSnippet(text, q) {
  const one = text.replace(/\n/g, ' ');
  const idx = one.toLowerCase().indexOf(q.toLowerCase());
  const start = Math.max(0, idx - 12);
  const seg = (start > 0 ? '…' : '') + one.slice(start, start + 60);
  const frag = document.createDocumentFragment();
  const pos = seg.toLowerCase().indexOf(q.toLowerCase());
  if (pos < 0) { frag.append(seg); return frag; }
  frag.append(seg.slice(0, pos));
  frag.append(el('mark', { text: seg.slice(pos, pos + q.length) }));
  frag.append(seg.slice(pos + q.length));
  return frag;
}

function runSearch() {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(async () => {
    const q = $('search-input').value.trim();
    const box = $('search-results');
    if (!q) { box.textContent = ''; return; }
    try {
      const data = await api('/api/search?q=' + encodeURIComponent(q));
      box.textContent = '';
      if (!data.results.length) {
        box.append(el('div', { class: 'list-empty', text: `找不到含「${q}」的訊息` }));
        return;
      }
      for (const m of data.results) {
        const conv = convById(m.conversationId);
        box.append(el('button', {
          class: 'row',
          onclick: () => openConvAt(m.conversationId, m.id),
        },
          avatarEl(userOf(m.senderId), 44),
          el('div', { class: 'row-main' },
            el('div', { class: 'row-title-line' },
              el('div', { class: 'row-name', text: conv ? convTitle(conv) : nameOf(m.senderId) })),
            el('div', { class: 'row-sub search-snippet' }, makeSnippet(m.content, q))),
          el('div', { class: 'row-side' },
            el('div', { class: 'row-time', text: fmtListTime(m.createdAt) }))));
      }
    } catch (e) { toast(e.message); }
  }, 300);
}

function setJumpLabel(label) {
  const jump = $('btn-jump');
  jump.textContent = '';
  jump.append(icon('down', 16), ' ' + label);
}

function jumpToLatest() {
  const convId = state.currentConv;
  const cache = convId && state.msgCache.get(convId);
  if (cache && (cache.aroundMode || cache.stale)) {
    fetchMessages(convId).catch((e) => toast(e.message));
  } else {
    scrollToBottom();
  }
}

// 從搜尋結果跳到訊息所在位置（載入該訊息前後的紀錄）
async function openConvAt(convId, mid) {
  const conv = convById(convId);
  if (!conv) { toast('找不到這個聊天室'); return; }
  toggleSearch(false);
  closeFarmPanel();
  state.currentConv = convId;
  document.body.classList.add('chat-open');
  $('chat-empty').classList.add('hidden');
  $('chat-view').classList.remove('hidden');
  $('typing').classList.add('hidden');
  hidePicker();
  clearReply();
  cancelRec();
  updateChatHeader(conv);
  try {
    const data = await api(`/api/conversations/${convId}/messages?around=${mid}`);
    state.msgCache.set(convId, {
      messages: data.messages, members: data.members, hasMore: data.hasMore,
      pinned: data.pinned || null, aroundMode: true, hasNewer: data.hasNewer,
    });
    renderMessages(convId);
    updatePinBanner(convId);
    scrollToMessage(mid);
    if (data.hasNewer) {
      setJumpLabel('回到最新');
      $('btn-jump').classList.remove('hidden');
    } else {
      $('btn-jump').classList.add('hidden');
    }
    sendReadIfNeeded(convId);
  } catch (e) { toast(e.message); }
}

/* ---------- 聊天室小工具：待辦清單與行事曆 ---------- */

// 待辦與行事曆從獨立分頁搬進聊天室：面板平常收在 #tools-holder，
// 開啟時整塊搬進彈窗（節點不重建，綁好的事件與捲動位置都留著）。
// conv：從哪個聊天室打開（行事曆會多顯示「我的行事曆」和成員開放給這裡的行程）
function openToolsModal(tab, conv = null) {
  if (state.toolsOpen) return;
  state.toolConv = conv;
  const panel = $('tools-panel');
  const close = openModal(
    el('div', { class: 'modal modal-tools' },
      el('div', { class: 'modal-title', text: '待辦・行事曆' }),
      el('div', { class: 'modal-body tools-modal-body' }, panel),
      el('div', { class: 'modal-actions' },
        el('button', { class: 'btn btn-ghost', text: '關閉', onclick: () => close() }))),
    () => {
      state.toolsOpen = false;
      state.toolConv = null;
      $('tools-holder').append(panel); // 收回暫存區，下次還能再開
    });
  state.toolsOpen = true;
  setToolTab(tab || state.toolTab);
}

function setToolTab(tab) {
  state.toolTab = tab;
  $('tool-tab-shopping').classList.toggle('active', tab === 'shopping');
  $('tool-tab-calendar').classList.toggle('active', tab === 'calendar');
  $('tool-shopping').classList.toggle('hidden', tab !== 'shopping');
  $('tool-calendar').classList.toggle('hidden', tab !== 'calendar');
  if (tab === 'shopping') renderShopping();
  else renderCalendar();
}

async function renderShopping() {
  try {
    const data = await api('/api/shopping');
    const box = $('shopping-list');
    box.textContent = '';
    if (!data.items.length) {
      box.append(el('div', { class: 'list-empty', text: '清單是空的。\n加入要買的東西，全家人都會即時看到！' }));
      return;
    }
    for (const it of data.items) {
      const check = el('button', { class: 'tcheck', type: 'button', 'aria-label': '完成' }, icon('check', 14));
      check.addEventListener('click', () =>
        api(`/api/shopping/${it.id}`, { method: 'PATCH', body: { done: !it.done } })
          .catch((e) => toast(e.message)));
      box.append(el('div', { class: 'titem' + (it.done ? ' done' : '') },
        check,
        el('div', { class: 'tmain' },
          el('div', { class: 'ttext', text: it.text }),
          el('div', { class: 'tsub', text: it.done ? `${nameOf(it.doneBy, it.doneByName)} 已買到` : `${nameOf(it.createdBy, it.createdByName)} 新增` })),
        el('button', {
          class: 'icon-btn', type: 'button', 'aria-label': '刪除',
          onclick: () => api(`/api/shopping/${it.id}`, { method: 'DELETE' })
            .catch((e) => toast(e.message)),
        }, icon('trash', 18))));
    }
  } catch (e) { toast(e.message); }
}

function eventSub(ev2) {
  const d = new Date(ev2.remindAt);
  const parts = [`週${WEEKDAYS[d.getDay()]}`];
  if (ev2.time) parts.push(ev2.time);
  if (ev2.note) parts.push(ev2.note);
  parts.push(`${nameOf(ev2.createdBy, ev2.createdByName)} 建立`);
  return parts.join(' · ');
}

function eventRow(ev2, isPast) {
  const d = new Date(ev2.remindAt);
  return el('div', { class: 'eitem' + (isPast ? ' past' : '') },
    el('div', { class: 'edate' },
      el('div', { class: 'em', text: `${d.getMonth() + 1}月` }),
      el('div', { class: 'ed', text: String(d.getDate()) })),
    el('div', { class: 'emain' },
      el('div', { class: 'etitle', text: ev2.title }),
      el('div', { class: 'esub', text: eventSub(ev2) })),
    el('button', {
      class: 'icon-btn', type: 'button', 'aria-label': '刪除',
      onclick: async () => {
        if (!(await confirmModal('刪除事項', `確定刪除「${ev2.title}」嗎？`))) return;
        api(`/api/events/${ev2.id}`, { method: 'DELETE' }).catch((e) => toast(e.message));
      },
    }, icon('trash', 18)));
}

async function renderCalendar() {
  try {
    const conv = state.toolConv;
    // 家庭行事曆和「我的行事曆」一起抓，畫面一次換好（不會先閃一半）
    const [data, ext] = await Promise.all([
      api('/api/events'),
      conv ? api(`/api/conversations/${conv.id}/ext-calendar`).catch(() => null) : null,
    ]);
    if (state.toolConv !== conv) return; // 抓的期間換了聊天室或關掉了
    const box = $('event-list');
    box.textContent = '';
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    const upcoming = data.events.filter((e) => e.remindAt >= todayStart.getTime());
    const past = data.events.filter((e) => e.remindAt < todayStart.getTime()).slice(-3).reverse();
    if (!upcoming.length && !past.length) {
      box.append(el('div', { class: 'list-empty', text: '還沒有任何事項。\n加入生日、聚餐、繳費提醒，到時全家都會收到通知！' }));
    }
    for (const e of upcoming) box.append(eventRow(e, false));
    if (past.length) {
      box.append(el('div', { class: 'list-section', text: '已過去' }));
      for (const e of past) box.append(eventRow(e, true));
    }
    if (conv && ext) box.append(extCalendarsSection(conv, ext));
  } catch (e) { toast(e.message); }
}

function addEventModal() {
  const titleIn = el('input', { placeholder: '標題（例：媽媽生日、回診）', maxlength: 60 });
  const dateIn = el('input', { type: 'date' });
  const timeIn = el('input', { type: 'time' });
  const noteIn = el('input', { placeholder: '備註（可留空）', maxlength: 200 });
  const err = el('div', { class: 'modal-error hidden' });
  const close = openModal(el('div', { class: 'modal' },
    el('div', { class: 'modal-title', text: '新增行事曆事項' }),
    el('div', { class: 'modal-body' },
      titleIn, dateIn, timeIn, noteIn,
      el('p', { text: '到了時間全家人都會收到提醒；沒填時間就是當天早上 8 點提醒。' }),
      err),
    el('div', { class: 'modal-actions' },
      el('button', { class: 'btn btn-ghost', text: '取消', onclick: () => close() }),
      el('button', {
        class: 'btn btn-primary', text: '新增',
        onclick: async () => {
          const title = titleIn.value.trim();
          const date = dateIn.value;
          const time = timeIn.value || null;
          if (!title || !date) {
            err.textContent = '請填標題和日期';
            err.classList.remove('hidden');
            return;
          }
          const [y, mo, da] = date.split('-').map(Number);
          const [hh, mm2] = (time || '08:00').split(':').map(Number);
          const remindAt = new Date(y, mo - 1, da, hh, mm2).getTime();
          try {
            await api('/api/events', {
              method: 'POST',
              body: { title, date, time, note: noteIn.value.trim(), remindAt },
            });
            close();
          } catch (e2) {
            err.textContent = e2.message;
            err.classList.remove('hidden');
          }
        },
      }))));
}

function handleEventReminder(ev) {
  const e = ev.event;
  toast(`行事曆提醒：${e.title}`);
  if (state.sound) ding();
  if (state.notify && 'Notification' in window && Notification.permission === 'granted') {
    try {
      const n = new Notification(state.stealth ? '提醒' : '行事曆提醒', {
        body: state.stealth ? '有新內容' : e.title,
        icon: '/icons/icon-192.png',
        tag: 'cim-event-' + e.id,
      });
      n.onclick = () => { window.focus(); n.close(); };
    } catch {}
  }
  if (state.toolsOpen && state.toolTab === 'calendar') renderCalendar();
}

/* ---------- 我的行事曆（LINE 行事曆 bot 的 iCal，只能看）---------- */

const ymdDate = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };

function agoText(ms) {
  if (!ms) return '還沒同步';
  const min = Math.round((Date.now() - ms) / 60000);
  if (min < 1) return '剛剛同步';
  if (min < 60) return `${min} 分鐘前同步`;
  const h = Math.round(min / 60);
  return h < 24 ? `${h} 小時前同步` : `${Math.round(h / 24)} 天前同步`;
}

// 一筆外部行程：日期、標題、時間（跨天顯示期間）；自己的行程多顯示說明。沒有刪除鈕（要改請到原本的行事曆）
function extEventRow(e) {
  const d = ymdDate(e.startDate);
  const parts = [`週${WEEKDAYS[d.getDay()]}`];
  if (e.endDate !== e.startDate) {
    const end = ymdDate(e.endDate);
    parts.push(`到 ${end.getMonth() + 1}/${end.getDate()}`);
  }
  if (e.allDay) parts.push('全天');
  else if (e.startTime) parts.push(e.endTime && e.endDate === e.startDate ? `${e.startTime}–${e.endTime}` : e.startTime);
  if (e.description) parts.push(e.description);
  return el('div', { class: 'eitem extcal-item' },
    el('div', { class: 'edate' },
      el('div', { class: 'em', text: `${d.getMonth() + 1}月` }),
      el('div', { class: 'ed', text: String(d.getDate()) })),
    el('div', { class: 'emain' },
      el('div', { class: 'etitle', text: e.title }),
      el('div', { class: 'esub', text: parts.join(' · ') })));
}

// 聊天室行事曆下面的區塊：我的行事曆（含開放開關）＋成員開放給這裡的行事曆
function extCalendarsSection(conv, data) {
  const wrap = el('div', { class: 'extcal' });
  if (!data.linked) {
    wrap.append(el('button', {
      class: 'extcal-link', type: 'button', text: '📗 連結我的 LINE 行事曆，在這裡看自己的行程 ›',
      onclick: () => extCalModal(),
    }));
  }
  for (const cal of data.calendars) {
    wrap.append(el('div', {
      class: 'list-section extcal-head',
      text: cal.mine ? '📗 我的行事曆' : `📗 ${nameOf(cal.ownerId, cal.ownerName)} 的行事曆`,
    }));
    if (cal.mine) {
      if (!isMemo(conv)) {
        wrap.append(switchItem('讓這個聊天室的成員也看得到（只有標題和時間）', !!cal.sharedHere, async (on) => {
          try {
            await api(`/api/conversations/${conv.id}/ext-calendar`, { method: 'PUT', body: { on } });
            toast(on ? '已開放給這個聊天室' : '已取消開放');
          } catch (e) { toast(e.message); }
          renderCalendar();
        }));
      }
      wrap.append(el('div', {
        class: 'extcal-note' + (cal.error ? ' warn' : ''),
        text: [
          isMemo(conv) ? '只有你看得到' : cal.sharedHere ? '這個聊天室的成員也看得到標題和時間' : '只有你看得到',
          agoText(cal.fetchedAt),
          cal.error ? `⚠️ ${cal.error}` : '',
        ].filter(Boolean).join(' · '),
      }));
    } else {
      wrap.append(el('div', { class: 'extcal-note', text: `${nameOf(cal.ownerId, cal.ownerName)} 開放給這個聊天室 · ${agoText(cal.fetchedAt)}` }));
    }
    if (!cal.events.length) wrap.append(el('div', { class: 'extcal-empty', text: '接下來 90 天沒有行程' }));
    for (const e of cal.events) wrap.append(extEventRow(e));
  }
  return wrap;
}

// 設定 → 我的行事曆：連結（貼 LINE bot「匯出」的網址）、同步、取消連結、看開放給哪些聊天室
async function extCalModal() {
  const body = el('div', { class: 'modal-body extcal-modal' });
  const close = openModal(el('div', { class: 'modal' },
    el('div', { class: 'modal-title', text: '📗 我的行事曆' }),
    body,
    el('div', { class: 'modal-actions' },
      el('button', { class: 'btn btn-ghost', text: '關閉', onclick: () => close() }))));
  const after = () => { if (state.toolsOpen && state.toolTab === 'calendar') renderCalendar(); };

  const render = (st) => {
    body.textContent = '';
    if (!st.linked) {
      const input = el('input', {
        placeholder: 'https://…cloudfunctions.net/exportIcal?uid=…&token=…',
        autocomplete: 'off', spellcheck: 'false', autocapitalize: 'off',
      });
      const err = el('div', { class: 'modal-error hidden' });
      const btn = el('button', { class: 'btn btn-primary btn-block', type: 'button', text: '連結' });
      btn.addEventListener('click', async () => {
        if (!input.value.trim()) { input.focus(); return; }
        btn.disabled = true;
        btn.textContent = '讀取行事曆中…';
        err.classList.add('hidden');
        try {
          const st2 = await api('/api/ext-calendar', { method: 'PUT', body: { url: input.value.trim() } });
          toast(`已連結，讀到 ${st2.count} 筆行程`);
          render(st2);
          after();
        } catch (e) {
          err.textContent = e.message;
          err.classList.remove('hidden');
          btn.disabled = false;
          btn.textContent = '連結';
        }
      });
      body.append(
        el('p', { text: '在 LINE 對你的行事曆 bot 傳「匯出」，把它回給你的網址整個貼在下面。' }),
        input, err, btn,
        el('p', { class: 'extcal-warn', text: '⚠️ 這個網址等於整本行事曆的鑰匙。它只存在伺服器，不會給任何人看到（之後連你自己也只看得到遮住的版本），也不會進管理員的備份。請不要把它貼到聊天室。' }));
      return;
    }
    const shareNames = st.shares
      .map((id) => (state.convs || []).find((c) => c.id === id))
      .filter(Boolean).map((c) => convTitle(c));
    const syncBtn = el('button', { class: 'btn btn-ghost', type: 'button', text: '🔄 立即同步' });
    syncBtn.addEventListener('click', async () => {
      syncBtn.disabled = true;
      try {
        const st2 = await api('/api/ext-calendar/refresh', { method: 'POST' });
        toast(st2.error ? st2.error : `已同步，${st2.count} 筆行程`);
        render(st2);
        after();
      } catch (e) { toast(e.message); syncBtn.disabled = false; }
    });
    const unlinkBtn = el('button', { class: 'btn btn-ghost btn-danger-text', type: 'button', text: '取消連結' });
    unlinkBtn.addEventListener('click', async () => {
      if (!(await confirmModal('取消連結', '取消後伺服器會刪掉這個網址和讀到的行程，開放給聊天室的設定也一起取消。要再用就重新貼一次網址。', true))) return;
      try {
        render(await api('/api/ext-calendar', { method: 'DELETE' }));
        toast('已取消連結');
        after();
      } catch (e) { toast(e.message); }
    });
    body.append(
      el('div', { class: 'extcal-status' },
        el('div', { class: 'extcal-ok', text: `✅ 已連結（${st.count} 筆行程 · ${agoText(st.fetchedAt)}）` }),
        el('div', { class: 'extcal-url', text: st.url }),
        st.error ? el('div', { class: 'extcal-note warn', text: `⚠️ 上次同步失敗：${st.error}` }) : null),
      el('div', { class: 'extcal-btns' }, syncBtn, unlinkBtn),
      el('div', { class: 'list-section', text: '開放給這些聊天室（成員看得到標題和時間）' }),
      shareNames.length
        ? el('div', { class: 'extcal-shares' }, ...shareNames.map((n) => el('div', { class: 'extcal-share', text: `💬 ${n}` })))
        : el('div', { class: 'extcal-note', text: '還沒有開放給任何聊天室：只有你自己看得到。' }),
      el('p', { class: 'extcal-note', text: '要開放或取消：到那個聊天室的選單 →「📅 行事曆」，切換「讓這個聊天室的成員也看得到」。' }));
  };

  try { render(await api('/api/ext-calendar')); } catch (e) { toast(e.message); close(); }
}

/* ---------- 旅遊行程（獨立頁面）---------- */

const TRIP_CAT_EMOJI = {
  景點: '📍', 餐食: '🍽️', 交通: '🚆', 住宿: '🏨', 購物: '🛍️', 活動: '🎟️', 休息: '☕', 其他: '📝',
};
const TRIP_CATS = Object.keys(TRIP_CAT_EMOJI);
// 時間軸上各分類的圓點顏色（CSS：.trip-item.cat-…）
const TRIP_CAT_CLASS = { 景點: 'spot', 餐食: 'food', 交通: 'move', 住宿: 'stay', 購物: 'shop', 活動: 'fun', 休息: 'rest', 其他: 'other' };
const TRIP_ENGINE_LABEL = { rules: '依規則自動規劃' };
const MAX_TRIP_TEXT = 30000;
const MAX_TRIP_BATCH = 20;
const TRIP_SEP_LINE = '==== 下一趟 ====';
const EXPENSE_CAT_EMOJI = { 餐飲: '🍜', 交通: '🚃', 住宿: '🏨', 門票: '🎫', 購物: '🛍️', 其他: '🧾' };
const EXPENSE_CATS = Object.keys(EXPENSE_CAT_EMOJI);
const MAX_EXPENSES = 500;

// 規則引擎（/trip-rules.js）和伺服器是同一份程式：瀏覽器用它即時檢查、預覽排程、匯出、產生地圖連結，不連任何外部服務
let TR = null;
let trLoading = null;
function loadTripRules() {
  if (TR) return Promise.resolve(TR);
  if (!trLoading) {
    trLoading = import('/trip-rules.js')
      .then((m) => { TR = m; return m; })
      .catch((e) => { trLoading = null; throw e; });
  }
  return trLoading;
}

const tripPad = (n) => String(n).padStart(2, '0');
const tripClone = (v) => JSON.parse(JSON.stringify(v));
const fmtInt = (n) => Math.round(n).toLocaleString('en-US');

function todayIso() {
  const d = new Date();
  return `${d.getFullYear()}-${tripPad(d.getMonth() + 1)}-${tripPad(d.getDate())}`;
}

function fmtTripDate(iso, withWeekday = true) {
  if (!iso) return '';
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return `${m}/${d}` + (withWeekday ? `（${WEEKDAYS[dt.getDay()]}）` : '');
}

function tripDateRange(t) {
  if (!t.startDate) return '';
  const y = t.startDate.slice(0, 4);
  const s = `${y}/${fmtTripDate(t.startDate, false)}`;
  return t.endDate && t.endDate !== t.startDate ? `${s} – ${fmtTripDate(t.endDate, false)}` : s;
}

function fmtMoney(n, cur) {
  const c = TR && TR.CURRENCIES[cur];
  const s = (Math.round(n * 100) / 100).toLocaleString('en-US', { maximumFractionDigits: 2 });
  return c ? `${c.symbol}${s}` : `${s} ${cur}`;
}

function downloadFile(name, content, type) {
  const blob = new Blob([content], { type });
  const a = el('a', { href: URL.createObjectURL(blob), download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

const tripFileName = (trip, suffix, ext) => `${trip.title.replace(/[\\/:*?"<>|]/g, '_')}${suffix}.${ext}`;

// 網址同步：#trips 或 #trips/12，方便加書籤、重新整理後回到同一頁
function setTripHash(id) {
  const h = id ? `#trips/${id}` : '#trips';
  if (location.hash !== h) history.replaceState(null, '', h);
}

/* ---------- 旅程存在這台裝置：沒有網路也能打開（登出時清掉）---------- */

const OFFLINE_KEY = 'cim_offline_v1';
const OFFLINE_MAX_DETAILS = 12;
let offlineMode = false;   // 開啟 App 時連不上伺服器，用存下的資料進入
let offlineCache;          // 記憶體裡的副本（undefined＝還沒讀）
let offlineRetryTimer = null;

function offlineMem() {
  if (offlineCache === undefined) {
    offlineCache = null;
    try {
      const d = JSON.parse(localStorage.getItem(OFFLINE_KEY) || 'null');
      if (d && d.v === 1 && d.details && typeof d.details === 'object') offlineCache = d;
    } catch {}
  }
  // 換了帳號：前一個人的資料不給看
  if (offlineCache && state.me && offlineCache.uid !== state.me.id) offlineClear();
  return offlineCache;
}

function offlineClear() {
  offlineCache = null;
  try { localStorage.removeItem(OFFLINE_KEY); } catch {}
}

function offlineSave(mutate) {
  if (!state.me) return;
  const d = offlineMem() || { v: 1, uid: state.me.id, me: null, users: [], trips: [], details: {}, queue: [] };
  offlineCache = d;
  mutate(d);
  d.uid = state.me.id;
  d.savedAt = Date.now();
  for (;;) {
    try { localStorage.setItem(OFFLINE_KEY, JSON.stringify(d)); return; } catch {
      // 空間不夠：丟掉最久沒打開的旅程再試
      const ids = Object.keys(d.details).sort((a, b) => (d.details[a]._at || 0) - (d.details[b]._at || 0));
      if (!ids.length) return;
      delete d.details[ids[0]];
    }
  }
}

const slimUser = (u) => { const { avatar, ...rest } = u; return rest; };
const tripSummaryOf = (t) => ({
  id: t.id, title: t.title, destination: t.destination, startDate: t.startDate, endDate: t.endDate,
  status: t.status, shared: t.shared, conversationId: t.conversationId || null,
  createdBy: t.createdBy, createdAt: t.createdAt, updatedAt: t.updatedAt,
});
const isUpcomingTrip = (t, today) => !t.endDate || t.endDate >= today;

function offlineRememberMe() {
  offlineSave((d) => {
    d.me = slimUser(state.me);
    d.users = [...state.users.values()].map(slimUser);
  });
}

// 只留最多 12 趟：即將出發的優先，其次是最近打開的；已刪除的旅程一併清掉
function pruneOffline(d) {
  const ids = new Set((d.trips || []).map((t) => t.id));
  const today = todayIso();
  const list = Object.values(d.details).filter((t) => ids.has(t.id));
  list.sort((a, b) => (isUpcomingTrip(b, today) - isUpcomingTrip(a, today)) || ((b._at || 0) - (a._at || 0)));
  d.details = Object.fromEntries(list.slice(0, OFFLINE_MAX_DETAILS).map((t) => [t.id, t]));
}

function cacheTripDetail(trip) {
  if (!trip || !trip.id || !trip.plan || !state.me) return;
  const d = offlineMem();
  const c = d && d.details[trip.id];
  if (c && c.updatedAt === trip.updatedAt) return;
  offlineSave((dd) => {
    dd.details[trip.id] = { ...trip, _at: Date.now() };
    if (!dd.trips.some((t) => t.id === trip.id)) dd.trips.push(tripSummaryOf(trip));
    pruneOffline(dd);
  });
}

function offlineTrip(id) {
  const d = offlineMem();
  return (d && d.details[id]) || null;
}

// 先把即將出發的旅程存下來，到了國外沒網路也能看
let prefetchTimer = null;
function schedulePrefetch() {
  clearTimeout(prefetchTimer);
  prefetchTimer = setTimeout(prefetchTrips, 1500);
}

async function prefetchTrips() {
  if (offlineMode || !state.me) return;
  const today = todayIso();
  const want = (state.trips || []).filter((t) => isUpcomingTrip(t, today) && t.status !== 'error')
    .sort((a, b) => (a.startDate || '9999').localeCompare(b.startDate || '9999'))
    .slice(0, 8);
  for (const t of want) {
    const c = offlineTrip(t.id);
    if (c && c.updatedAt === t.updatedAt) continue;
    try {
      const data = await api(`/api/trips/${t.id}`);
      cacheTripDetail(data.trip);
    } catch (e) {
      if (e.offline) return;
    }
  }
}

// 離線時改的行李勾選、記帳、筆記：先存在這台裝置，連線後再送出。
// base＝離線前最後一次從伺服器拿到的版本（連線後三方合併，別人這段時間的修改不會被蓋掉）；
// 同一個欄位改了好幾次，base 保留最早的那一份。
function queueTripSave(id, field, value, base) {
  offlineSave((d) => {
    const prev = (d.queue || []).find((q) => q.id === id && q.field === field);
    d.queue = (d.queue || []).filter((q) => q !== prev);
    d.queue.push({ id, field, value, base: prev ? prev.base : base, at: Date.now() });
    if (d.details[id]) d.details[id][field] = value;
  });
  updateOfflinePill();
}

let tripFlushing = false;
async function flushTripQueue() {
  const d = offlineMem();
  if (tripFlushing || offlineMode || !state.token || !d || !d.queue || !d.queue.length) return;
  tripFlushing = true;
  let synced = 0;
  try {
    for (const q of [...d.queue]) {
      try {
        const body = { [q.field]: q.value };
        if (q.base !== undefined) body[`${q.field}Base`] = q.base;
        const data = await tripPatch(q.id, body);
        synced++;
        const cur = state.tripDetail;
        if (cur && cur.id === q.id) {
          cur[q.field] = data.trip[q.field];
          cur.updatedAt = data.trip.updatedAt;
          setTripBase(cur, data.trip, q.field);
        }
      } catch (e) {
        if (e.offline) break;
        toast(`離線時的修改無法同步：${e.message}`);
      }
      offlineSave((dd) => { dd.queue = (dd.queue || []).filter((x) => x !== q); });
    }
  } finally {
    tripFlushing = false;
    updateOfflinePill();
  }
  if (synced) toast(`已同步離線時的 ${synced} 筆修改`);
}

const tripsOffline = () => offlineMode || navigator.onLine === false;

function updateOfflinePill() {
  const pill = $('offline-pill');
  if (!pill) return;
  const d = state.me ? offlineMem() : null;
  const pending = d && d.queue ? d.queue.length : 0;
  const off = !!state.me && (offlineMode || (state.tab === 'trips' && navigator.onLine === false));
  pill.classList.toggle('hidden', !off && !pending);
  pill.textContent = off
    ? `📴 離線中・只能看存在這台裝置的旅程${pending ? `（${pending} 筆修改等連線後同步）` : ''}`
    : `🔄 ${pending} 筆離線時的修改同步中…`;
}

async function retryOnline() {
  // 還有沒存的輸入就先不重新整理，等下一次
  if (!offlineMode || !state.token || tripFormDirty || tripDetailDirty()) return;
  try {
    await api('/api/me');
    location.reload();
  } catch {}
}

// 開 App 時連不上伺服器：用存在這台裝置的資料進入（只能看旅程）
function enterOfflineMode() {
  const d = offlineMem();
  if (!d || !d.me) return false;
  offlineMode = true;
  state.me = d.me;
  state.users = new Map((d.users || []).map((u) => [u.id, u]));
  if (!state.users.has(d.me.id)) state.users.set(d.me.id, d.me);
  state.trips = d.trips || [];
  $('auth').classList.add('hidden');
  $('app').classList.remove('hidden');
  document.body.classList.add('offline-mode');
  renderChatList();
  renderFriends();
  renderSettings();
  switchTab('trips');
  clearInterval(offlineRetryTimer);
  offlineRetryTimer = setInterval(retryOnline, 30000);
  updateOfflinePill();
  return true;
}

function leaveOfflineMode() {
  offlineMode = false;
  clearInterval(offlineRetryTimer);
  offlineRetryTimer = null;
  document.body.classList.remove('offline-mode');
  updateOfflinePill();
}

// 登出、被登出：清掉存在這台裝置的旅程資料
function resetTripsOnLogout() {
  leaveOfflineMode();
  offlineClear();
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith('cim_trip_pack_')) localStorage.removeItem(k);
  } catch {}
  for (const st of packLocal.values()) clearTimeout(st.timer);
  packLocal.clear();
  state.trips = [];
  state.currentTrip = null;
  state.tripDetail = null;
  $('trip-list').textContent = '';
  $('trip-view').textContent = '';
  $('trip-view').classList.add('hidden');
  $('trip-empty').classList.remove('hidden');
  document.body.classList.remove('trip-open');
}

/* ---------- 旅程清單 ---------- */

async function loadTrips() {
  if (offlineMode) {
    const d = offlineMem();
    state.trips = (d && d.trips) || [];
    renderTripList();
    return;
  }
  try {
    const data = await api('/api/trips');
    state.trips = data.trips;
    const d = offlineMem();
    if (!d || JSON.stringify(d.trips) !== JSON.stringify(data.trips)) {
      offlineSave((dd) => { dd.trips = data.trips; pruneOffline(dd); });
    }
    schedulePrefetch();
  } catch (e) {
    const d = e.offline ? offlineMem() : null;
    if (!d) throw e;
    state.trips = d.trips || [];
  }
  renderTripList();
}

// ---------- 聊天室旅程：從聊天室選單進來時，只看這個聊天室的旅程 ----------

function openChatTrips(conv) {
  if (state.currentTrip) closeTrip();
  state.tripConv = conv.id;
  switchTab('trips');
  renderTripList();
}

// 點聊天室裡「新增了旅程／更新了行程」的系統訊息
function openTripFromChat(tripId, convId) {
  state.tripConv = convId;
  switchTab('trips');
  openTrip(tripId);
}

function backToChat(convId) {
  state.tripConv = null;
  closeTrip();
  switchTab('chats');
  if (convById(convId)) openConv(convId);
}

const tripConvName = (t) => {
  const c = t.conversationId ? convById(t.conversationId) : null;
  return c ? convTitle(c) : '';
};

function renderTripList() {
  const box = $('trip-list');
  box.textContent = '';
  let trips = state.trips || [];
  const scope = state.tripConv ? convById(state.tripConv) : null;
  if (state.tripConv && !scope && !offlineMode) state.tripConv = null; // 聊天室已經不在了
  if (scope) {
    trips = trips.filter((t) => t.conversationId === scope.id);
    box.append(el('div', { class: 'trip-scope' },
      el('div', { class: 'trip-scope-title', text: `💬 ${convTitle(scope)} 的旅程` }),
      el('div', { class: 'trip-scope-sub', text: '聊天室成員都能一起編輯行程、記帳、整理行李' }),
      el('div', { class: 'trip-scope-btns' },
        el('button', { class: 'btn btn-ghost btn-small', type: 'button', text: '‹ 回到聊天室', onclick: () => backToChat(scope.id) }),
        el('button', {
          class: 'btn btn-ghost btn-small', type: 'button', text: '看全部旅程',
          onclick: () => { state.tripConv = null; renderTripList(); },
        }))));
  }
  if (!trips.length) {
    box.append(el('div', {
      class: 'list-empty',
      text: scope
        ? '這個聊天室還沒有旅程。\n按「新增旅程」建立，\n成員都能一起編輯！'
        : '還沒有任何旅程。\n依規則寫下機票、住宿、想去的地方，\n程式會自動排好每日行程！',
    }));
    return;
  }
  const today = todayIso();
  const off = tripsOffline();
  const groups = [
    ['即將出發／進行中', trips.filter((t) => isUpcomingTrip(t, today))],
    ['過去的旅程', trips.filter((t) => !isUpcomingTrip(t, today))],
  ];
  for (const [label, list] of groups) {
    if (!list.length) continue;
    box.append(el('div', { class: 'list-section', text: label }));
    for (const t of list) {
      const sub = [];
      const unavailable = off && !offlineTrip(t.id);
      if (unavailable) sub.push('沒有存在這台裝置');
      if (t.status === 'generating') sub.push('✨ 規劃中…');
      else if (t.status === 'error') sub.push('⚠️ 規劃失敗');
      if (t.destination) sub.push(t.destination);
      if (t.startDate) sub.push(tripDateRange(t));
      if (t.conversationId) { if (!scope) sub.push(`💬 ${tripConvName(t) || '聊天室'}`); }
      else if (t.createdBy !== state.me.id) sub.push(`${nameOf(t.createdBy)} 分享`);
      else if (t.shared) sub.push('已分享');
      box.append(el('button', {
        class: 'row trip-row' + (state.currentTrip === t.id ? ' active' : '') + (unavailable ? ' dim' : ''),
        onclick: async () => { if (await confirmLeaveTripForm()) openTrip(t.id); },
      },
      el('div', { class: 'trip-badge' }, t.startDate
        ? [el('div', { class: 'em', text: `${+t.startDate.slice(5, 7)}月` }), el('div', { class: 'ed', text: String(+t.startDate.slice(8, 10)) })]
        : icon('plane', 20)),
      el('div', { class: 'row-main' },
        el('div', { class: 'row-name', text: t.title }),
        el('div', { class: 'row-sub', text: sub.join(' · ') || '尚未排定日期' }))));
    }
  }
}

function showTripMain(node, { keepScroll = false } = {}) {
  $('trip-empty').classList.add('hidden');
  const view = $('trip-view');
  const old = view.querySelector('.trip-body');
  const top = keepScroll && old ? old.scrollTop : 0;
  view.classList.remove('hidden');
  view.dataset.loading = '';
  view.textContent = '';
  view.append(node);
  const body = view.querySelector('.trip-body');
  if (body) body.scrollTop = top;
  document.body.classList.add('trip-open');
}

function closeTrip() {
  state.currentTrip = null;
  state.tripDetail = null;
  tripFormDirty = false;
  $('trip-view').classList.add('hidden');
  $('trip-view').textContent = '';
  $('trip-empty').classList.remove('hidden');
  document.body.classList.remove('trip-open');
  setTripHash(null);
  renderTripList();
}

// 表單打了字還沒送出：離開前先問一下
let tripFormDirty = false;
async function confirmLeaveTripForm() {
  if (!tripFormDirty || $('trip-view').dataset.loading !== 'form') return true;
  if (!(await confirmModal('放棄輸入的內容？', '剛剛輸入的行程資料還沒送出，離開就不見了。'))) return false;
  tripFormDirty = false;
  return true;
}

function tripHeader(title, sub, actions = []) {
  return el('header', { class: 'chat-header trip-header' },
    el('button', {
      class: 'icon-btn only-mobile', 'aria-label': '返回',
      onclick: async () => { if (await confirmLeaveTripForm()) closeTrip(); },
    }, icon('back')),
    el('div', { class: 'chat-title-wrap' },
      el('div', { class: 'chat-title', text: title }),
      sub ? el('div', { class: 'chat-sub', text: sub }) : null),
    actions);
}

/* ---------- 上傳文字檔 ---------- */

// 讀文字檔：支援 UTF-8、UTF-16（含 BOM）以及台灣常見的 Big5 編碼
async function readTextFile(file) {
  const buf = new Uint8Array(await file.arrayBuffer());
  if (buf[0] === 0xFF && buf[1] === 0xFE) return new TextDecoder('utf-16le').decode(buf);
  if (buf[0] === 0xFE && buf[1] === 0xFF) return new TextDecoder('utf-16be').decode(buf);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buf).replace(/^﻿/, '');
  } catch {
    try { return new TextDecoder('big5').decode(buf); } catch { return new TextDecoder().decode(buf); }
  }
}

// → [{ name, text }]
async function readTripFiles(files) {
  const out = [];
  for (const f of files) {
    if (f.size > 2 * 1024 * 1024) { toast(`「${f.name}」太大了（上限 2MB）`); continue; }
    if (/\.(pdf|docx?|xlsx?|pptx?|jpe?g|png|gif|heic|zip)$/i.test(f.name)) {
      toast(`「${f.name}」不是純文字檔，請另存成 .txt 或直接複製內容貼上`);
      continue;
    }
    const text = (await readTextFile(f)).replace(/\r\n?/g, '\n').trim();
    if (text) out.push({ name: f.name.replace(/\.[^.]+$/, '') || f.name, text });
  }
  return out;
}

// 多個檔案：各自一趟（用「下一趟」分隔線隔開，沒寫名稱的用檔名當旅程名稱），或合併成同一趟
function joinTripFiles(files, separate) {
  if (!separate) return files.map((f) => (files.length > 1 ? `// 檔案：${f.name}\n${f.text}` : f.text)).join('\n\n');
  return files.map((f) => {
    const hasTitle = TR ? !!TR.parseTripText(f.text).meta.title : /^\s*(旅程|行程名稱|旅程名稱)\s*[:：]/m.test(f.text);
    return hasTitle ? f.text : `旅程：${f.name}\n${f.text}`;
  }).join(`\n\n${TRIP_SEP_LINE}\n\n`);
}

// 讓 textarea 可以按按鈕上傳，也能把檔案直接拖進來；allowSplit：可以選「每個檔案各一趟」
function attachTripFileInput(textarea, button, onChange, { allowSplit = false } = {}) {
  const add = async (fileList) => {
    if (!fileList || !fileList.length) return;
    const files = await readTripFiles([...fileList]);
    if (!files.length) return;
    await loadTripRules().catch(() => {});
    const cur = textarea.value.trim();
    let separate = false;
    if (allowSplit && (files.length > 1 || cur)) {
      const choice = await openSheet(files.length > 1
        ? [
          { label: `每個檔案各建立一趟旅程（共 ${files.length} 趟）`, value: 'split' },
          { label: '全部合併成同一趟旅程', value: 'merge' },
        ]
        : [
          { label: '當成另一趟旅程（和目前的內容分開）', value: 'split' },
          { label: '接在目前內容的後面（同一趟）', value: 'merge' },
        ]);
      if (!choice) return;
      separate = choice === 'split';
    }
    const text = joinTripFiles(files, separate);
    textarea.value = cur ? `${cur}\n\n${separate ? `${TRIP_SEP_LINE}\n\n` : ''}${text}` : text;
    onChange();
    toast(`已讀入 ${files.length} 個檔案`);
  };
  button.addEventListener('click', () => {
    const input = $('trip-file-input');
    input.value = '';
    input.onchange = () => add(input.files);
    input.click();
  });
  textarea.addEventListener('dragover', (e) => { e.preventDefault(); textarea.classList.add('drag'); });
  textarea.addEventListener('dragleave', () => textarea.classList.remove('drag'));
  textarea.addEventListener('drop', (e) => {
    e.preventDefault();
    textarea.classList.remove('drag');
    add(e.dataTransfer.files);
  });
}

/* ---------- 輸入規則 ---------- */
// 範本（TRIP_TEMPLATE）、規則說明（TRIP_RULE_LINES）、給其他 AI 的整理 prompt（aiPrompt）都在 /trip-rules.js：
// 和解析器放在一起，測試才能確認照著寫一定匯入得了。

function tripRulesCard() {
  const dl = el('dl');
  loadTripRules().then(
    (R) => dl.append(...R.TRIP_RULE_LINES.flatMap(([k, v]) => [el('dt', { text: k }), el('dd', { text: v })])),
    () => dl.append(el('dd', { text: '規則說明載入失敗，請重新整理再試。' })));
  return el('details', { class: 'trip-card trip-rules' },
    el('summary', { text: '📖 輸入規則（怎麼寫，程式才看得懂）' }),
    dl,
    el('p', { class: 'trip-hint', text: '排程規則：節奏「一般」每天 09:00 出門、21:00 前回飯店；「輕鬆」09:30–20:30、景點多待一點；「緊湊」08:30–21:30。有長輩或小孩會晚 30 分鐘出門、早 30 分鐘回飯店。抵達後預留 1.5 小時、國際線起飛前 3 小時出發；同一區的項目之間抓 30 分鐘移動，跨區依移動時間表（例：大阪↔京都約 50 分鐘）。' }));
}

// 複製文字：先用剪貼簿 API，不行就退回舊做法；都失敗就開一個框讓使用者自己全選複製
async function copyText(text, title = '複製') {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* 往下試 */ }
  const ta = el('textarea', { readonly: 'readonly', rows: 12 });
  ta.value = text;
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.append(ta);
  ta.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch { ok = false; }
  ta.remove();
  if (ok) return true;
  const box = el('textarea', { readonly: 'readonly', rows: 14, class: 'trip-ai-manual' });
  box.value = text;
  const close = openModal(el('div', { class: 'modal' },
    el('div', { class: 'modal-title', text: title }),
    el('div', { class: 'modal-body' }, el('p', { text: '這個瀏覽器不讓網頁直接複製，請在下面長按（或 Ctrl+A）全選後自己複製。' }), box),
    el('div', { class: 'modal-actions' }, el('button', { class: 'btn btn-primary', text: '完成', onclick: () => close() }))));
  setTimeout(() => { box.focus(); box.select(); }, 50);
  return false;
}

// 用其他 AI 整理行程：複製 prompt → 貼到已經和 AI 討論好行程的對話 → AI 回的規則文字貼回輸入框
function aiPromptCard() {
  const label = '📋 複製 prompt';
  const btn = el('button', { class: 'btn btn-primary btn-small', type: 'button', text: label });
  btn.addEventListener('click', async () => {
    try {
      const R = await loadTripRules();
      if (await copyText(R.aiPrompt(), '複製給 AI 的 prompt')) {
        toast('已複製！貼到你和 AI 討論行程的對話裡');
        btn.textContent = '✓ 已複製';
        setTimeout(() => { btn.textContent = label; }, 2500);
      }
    } catch (e) { toast(e.message || '無法複製'); }
  });
  const pre = el('pre', { class: 'trip-ai-pre' });
  const preview = el('details', { class: 'trip-ai-preview' }, el('summary', { text: '看 prompt 的內容' }), pre);
  preview.addEventListener('toggle', () => {
    if (preview.open && !pre.textContent) loadTripRules().then((R) => { pre.textContent = R.aiPrompt(); }, () => {});
  });
  return el('div', { class: 'trip-card trip-ai' },
    el('div', { class: 'trip-card-head' },
      el('div', { class: 'trip-card-title', text: '🤖 已經和 AI 討論好行程了？讓它幫你整理成規則文字' }),
      btn),
    el('ol', { class: 'trip-ai-steps' },
      el('li', { text: '按「複製 prompt」。' }),
      el('li', { text: '到你和 AI（ChatGPT、Gemini、Claude…）討論行程的那個對話，貼上送出。' }),
      el('li', { text: 'AI 會回一段規則格式的文字：按它的「複製」，貼進上面的輸入框；「逐行檢查」沒有 ⚠️ 就可以排程。' })),
    el('p', { class: 'trip-hint', text: 'prompt 只是一段文字，App 不會連到任何 AI 服務。AI 偶爾會寫錯，貼回來後看一下逐行檢查再送出。' }),
    preview);
}

/* ---------- 新增／修改旅程的表單（即時逐行檢查、排程預覽、一次建立多趟）---------- */

const TRIP_LINE_ICON = { meta: '🧾', day: '📅', item: '📍', list: '📝', wish: '📝', skip: '⏭️', sentence: '💬' };

function keepSummary(plan) {
  const locked = plan.days.reduce((n, d) => n + d.items.filter((it) => it.locked).length, 0);
  const titles = plan.days.filter((d) => d.titleLocked).length;
  const hidden = (plan.hidden || []).length;
  const parts = [];
  if (locked) parts.push(`📌 固定的 ${locked} 項`);
  if (hidden) parts.push(`刪掉的 ${hidden} 項`);
  if (titles) parts.push(`改過主題的 ${titles} 天`);
  return { total: locked + hidden + titles, parts };
}

function tripForm({ heading, sub, values = {}, submitLabel, mode, trip, onSubmit }) {
  const isNew = mode === 'new';
  const titleIn = el('input', { placeholder: '旅程名稱（可留空，會依目的地自動命名）', maxlength: 60 });
  titleIn.value = values.title || '';
  const dateIn = el('input', { type: 'date', title: '出發日（會覆蓋文字裡的「出發：」）', 'aria-label': '出發日' });
  dateIn.value = values.startDate || '';
  const daysIn = el('input', { type: 'number', min: 1, max: 30, placeholder: '天數（可留空）', inputmode: 'numeric', 'aria-label': '天數' });
  daysIn.value = values.days || '';
  const prefsIn = el('input', { placeholder: '旅伴與節奏（例：帶爸媽、輕鬆）', maxlength: 500 });
  prefsIn.value = values.prefs || '';
  const batchHint = el('p', { class: 'trip-hint hidden', text: '偵測到好幾趟旅程：名稱、出發日、天數請寫在各趟的文字裡（旅程：、出發：、天數：）；「旅伴與節奏」會套用到每一趟。' });
  const textIn = el('textarea', {
    class: 'trip-textarea', spellcheck: 'false',
    placeholder: '依照下面的規則輸入，或按「插入範本」照著改…',
    maxlength: isNew ? MAX_TRIP_TEXT * 4 : MAX_TRIP_TEXT,
  });
  textIn.value = values.text || '';
  const initialText = textIn.value;
  tripFormDirty = false;
  const counter = el('span', { class: 'trip-counter' });
  const uploadBtn = el('button', { class: 'btn btn-ghost btn-small', type: 'button' }, icon('upload', 16), ' 上傳文字檔');
  const templateBtn = el('button', {
    class: 'btn btn-ghost btn-small', type: 'button', text: '插入範本',
    onclick: async () => {
      if (textIn.value.trim() && !(await confirmModal('插入範本', '會用範本取代目前輸入框的內容，確定嗎？'))) return;
      try { textIn.value = (await loadTripRules()).TRIP_TEMPLATE; } catch { toast('範本載入失敗，請重新整理再試'); return; }
      onText();
      textIn.focus();
    },
  });

  // 重新規劃：保留在畫面上做的修改（📌 固定的項目、刪掉的項目、改過的主題）
  let keepCb = null;
  let keepRow = null;
  const kept = !isNew && trip && trip.plan ? keepSummary(trip.plan) : null;
  if (kept && kept.total) {
    keepCb = el('input', { type: 'checkbox' });
    keepCb.checked = true;
    keepCb.addEventListener('change', () => schedule());
    keepRow = el('label', { class: 'trip-keep' }, keepCb,
      el('span', { text: `保留我在畫面上做的修改（${kept.parts.join('、')}）。取消勾選＝完全依文字重排。` }));
  }

  // 即時檢查面板
  const status = el('div', { class: 'trip-check-status' });
  const tabLines = el('button', { class: 'trip-tab active', type: 'button', text: '逐行檢查', onclick: () => setTab('lines') });
  const tabPlan = el('button', { class: 'trip-tab', type: 'button', text: '排程預覽', onclick: () => setTab('plan') });
  const warnCb = el('input', { type: 'checkbox' });
  warnCb.addEventListener('change', () => renderPanel());
  const warnWrap = el('label', { class: 'trip-warn-only' }, warnCb, el('span', { text: '只看要注意的' }));
  const panelBody = el('div', { class: 'trip-check-body' });
  const check = el('div', { class: 'trip-check' }, el('div', { class: 'trip-tabs' }, tabLines, tabPlan, warnWrap), panelBody);

  const err = el('div', { class: 'modal-error hidden' });
  const showErr = (m) => { err.textContent = m; err.classList.remove('hidden'); };
  const submit = el('button', { class: 'btn btn-primary btn-block trip-submit', type: 'button', text: submitLabel });

  let analysis = [];
  let tab = 'lines';
  let pvTrip = 0;
  let timer = null;

  function schedule() { clearTimeout(timer); timer = setTimeout(runPreview, 300); }
  function onText() {
    tripFormDirty = textIn.value !== initialText;
    updateCounter();
    schedule();
  }
  function updateCounter() {
    const len = textIn.value.length;
    counter.textContent = analysis.length > 1 ? `${len} 字・${analysis.length} 趟（每趟上限 ${MAX_TRIP_TEXT} 字）` : `${len} / ${MAX_TRIP_TEXT}`;
  }
  function setTab(t) {
    tab = t;
    tabLines.classList.toggle('active', t === 'lines');
    tabPlan.classList.toggle('active', t === 'plan');
    renderPanel();
  }

  function runPreview() {
    if (!TR) {
      status.textContent = '正在載入規則…';
      loadTripRules().then(runPreview, () => {
        status.textContent = '⚠️ 規則檢查載入失敗（可能是網路不穩），還是可以直接送出';
      });
      return;
    }
    const text = textIn.value;
    analysis = text.trim() ? TR.analyzeTrips(text) : [];
    if (pvTrip >= analysis.length) pvTrip = 0;
    const multi = analysis.length > 1;
    for (const x of [titleIn, dateIn, daysIn]) x.disabled = multi;
    batchHint.classList.toggle('hidden', !multi);
    submit.textContent = multi && isNew ? `✨ 一次建立 ${analysis.length} 趟旅程` : submitLabel;
    updateCounter();
    renderStatus();
    renderPanel();
  }

  function renderStatus() {
    status.textContent = '';
    if (!analysis.length) {
      status.append(el('span', { class: 'trip-hint', text: '輸入後，這裡會即時逐行檢查：哪幾行程式看不懂、每一行會被排到哪裡。' }));
      return;
    }
    const lines = analysis.flatMap((a) => a.parsed.lines);
    const warns = lines.filter((l) => l.level === 'warn').length;
    const items = analysis.reduce((n, a) => n + a.parsed.days.reduce((m, d) => m + d.items.length, 0), 0);
    const wishes = analysis.reduce((n, a) => n + a.parsed.wishes.length, 0);
    status.append(el('span', { class: 'trip-stat ok', text: `✓ 看懂 ${lines.length - warns} 行` }));
    if (warns) {
      status.append(el('button', {
        class: 'trip-stat warn', type: 'button', text: `⚠️ ${warns} 行要注意`,
        onclick: () => { warnCb.checked = true; setTab('lines'); },
      }));
    }
    status.append(el('span', { class: 'trip-stat', text: `${items} 個排好時間的行程・${wishes} 個待排` }));
    if (analysis.length > 1) status.append(el('span', { class: 'trip-stat', text: `共 ${analysis.length} 趟旅程` }));
    const long = analysis.findIndex((a) => a.text.trim().length > MAX_TRIP_TEXT);
    if (long >= 0) status.append(el('span', { class: 'trip-stat warn', text: `第 ${long + 1} 趟超過 ${MAX_TRIP_TEXT} 字` }));
  }

  function renderPanel() {
    panelBody.textContent = '';
    warnWrap.classList.toggle('hidden', tab !== 'lines');
    if (!analysis.length) return;
    if (tab === 'lines') renderLines(); else renderPlanPreview();
  }

  function renderLines() {
    const LIMIT = 500;
    const onlyWarn = warnCb.checked;
    let shown = 0;
    let cut = false;
    analysis.forEach((a, i) => {
      if (cut) return;
      if (analysis.length > 1) {
        const last = a.startLine + a.text.split('\n').length - 1;
        panelBody.append(el('div', { class: 'trip-lines-head', text: `第 ${i + 1} 趟：${a.parsed.meta.title || '（沒寫名稱）'}・第 ${a.startLine}–${last} 行` }));
      }
      for (const l of a.parsed.lines) {
        if (onlyWarn && l.level !== 'warn') continue;
        if (shown >= LIMIT) { cut = true; break; }
        shown++;
        panelBody.append(el('button', {
          class: `trip-line ${l.level}`, type: 'button', title: '點一下跳到這一行',
          onclick: () => gotoLine(l.line),
        },
        el('span', { class: 'ln', text: String(l.line) }),
        el('span', { class: 'lk', text: l.level === 'warn' ? '⚠️' : TRIP_LINE_ICON[l.kind] || '•' }),
        el('span', { class: 'li', text: l.info })));
      }
    });
    if (cut) panelBody.append(el('div', { class: 'trip-hint trip-pad', text: `只顯示前 ${LIMIT} 行` }));
    if (!shown) panelBody.append(el('div', { class: 'trip-hint trip-pad', text: onlyWarn ? '👍 沒有要注意的行' : '（沒有內容）' }));
  }

  // 點檢查結果：選取輸入框裡的那一行
  function gotoLine(n) {
    const lines = textIn.value.split('\n');
    let start = 0;
    for (let i = 0; i < n - 1 && i < lines.length; i++) start += lines[i].length + 1;
    const end = start + (lines[n - 1] || '').length;
    textIn.focus({ preventScroll: true });
    textIn.setSelectionRange(start, end);
    const lh = parseFloat(getComputedStyle(textIn).lineHeight) || 23;
    textIn.scrollTop = Math.max(0, (n - 4) * lh);
    textIn.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  function renderPlanPreview() {
    const multi = analysis.length > 1;
    if (multi) {
      panelBody.append(el('div', { class: 'trip-daybar trip-pad' }, analysis.map((a, i) => el('button', {
        class: 'trip-daychip' + (i === pvTrip ? ' active' : ''), type: 'button',
        text: a.parsed.meta.title || `第 ${i + 1} 趟`,
        onclick: () => { pvTrip = i; renderPanel(); },
      }))));
    }
    const a = analysis[pvTrip];
    let p;
    try {
      p = TR.planTrip({
        text: a.text,
        prefs: prefsIn.value.trim(),
        startDate: multi ? '' : dateIn.value,
        days: multi ? 0 : Number(daysIn.value) || 0,
        title: multi ? '' : isNew ? titleIn.value.trim() : (a.parsed.meta.title ? '' : trip.title),
        keep: keepCb && keepCb.checked ? TR.keepFromPlan(trip.plan) : null,
      }).plan;
    } catch (e) {
      panelBody.append(el('div', { class: 'trip-hint trip-pad', text: `排程預覽失敗：${e.message}` }));
      return;
    }
    const first = p.days[0].date;
    const last = p.days[p.days.length - 1].date;
    panelBody.append(el('div', { class: 'trip-pv-head', text: [p.title, p.destination, first ? `${fmtTripDate(first, false)}–${fmtTripDate(last, false)}` : '', `${p.days.length} 天`].filter(Boolean).join(' · ') }));
    for (const d of p.days) {
      panelBody.append(el('div', { class: 'trip-pv-day' },
        el('div', { class: 'trip-pv-dh', text: `Day ${d.day}${d.date ? ` ${fmtTripDate(d.date)}` : ''}｜${d.title}` }),
        d.items.length
          ? el('ul', null, d.items.map((it) => el('li', null,
            el('span', { class: 'trip-pv-t', text: it.time ? (it.end ? `${it.time}–${it.end}` : it.time) : '—' }),
            el('span', { text: `${it.must ? '⭐' : ''}${it.locked ? '📌' : ''}${it.title}${it.place ? ` @${it.place}` : ''}` }))))
          : el('div', { class: 'trip-hint', text: '（這天沒有安排）' }),
        d.stay ? el('div', { class: 'trip-pv-stay', text: `🛏️ ${d.stay}` }) : null));
    }
    if (p.suggestions.length) panelBody.append(el('div', { class: 'trip-hint trip-pad', text: `另外有 ${p.suggestions.length} 則建議與提醒（排不下的地方、要預約的…），建立後就看得到。` }));
  }

  textIn.addEventListener('input', onText);
  for (const x of [dateIn, daysIn, prefsIn, titleIn]) x.addEventListener('input', () => { if (tab === 'plan') schedule(); });
  attachTripFileInput(textIn, uploadBtn, onText, { allowSplit: isNew });

  submit.addEventListener('click', async () => {
    const text = textIn.value.trim();
    if (!text) { showErr('請輸入或上傳旅遊資料（可以先按「插入範本」照著改）'); return; }
    if (!TR) await loadTripRules().catch(() => {});
    const parts = TR ? TR.splitTrips(text).map((x) => x.text.trim()).filter(Boolean) : [text];
    if (!parts.length) { showErr('沒有內容'); return; }
    if (parts.length > 1 && !isNew) { showErr('修改時只能有一趟旅程：請刪掉「下一趟」分隔線（要一次建立好幾趟，請用「新增旅程」）'); return; }
    if (parts.length > MAX_TRIP_BATCH) { showErr(`一次最多建立 ${MAX_TRIP_BATCH} 趟旅程（現在有 ${parts.length} 趟）`); return; }
    const tooLong = parts.findIndex((x) => x.length > MAX_TRIP_TEXT);
    if (tooLong >= 0) {
      showErr(parts.length > 1 ? `第 ${tooLong + 1} 趟太長了（每趟最多 ${MAX_TRIP_TEXT} 字）` : `文字最長 ${MAX_TRIP_TEXT} 字，請刪減後再試`);
      return;
    }
    const days = daysIn.value ? Number(daysIn.value) : null;
    if (parts.length === 1 && days !== null && !(Number.isInteger(days) && days >= 1 && days <= 30)) { showErr('天數請填 1–30'); return; }
    const prefs = prefsIn.value.trim();
    let body;
    if (parts.length > 1) {
      body = { trips: parts.map((t) => ({ text: t, prefs })) };
    } else {
      body = { startDate: dateIn.value || null, days, prefs, text: parts[0] };
      if (isNew) body.title = titleIn.value.trim();
      if (keepCb) body.keepEdits = keepCb.checked;
    }
    err.classList.add('hidden');
    submit.disabled = true;
    try { await onSubmit(body, parts.length > 1); } catch (e) { showErr(e.message); }
    submit.disabled = false;
  });

  showTripMain(el('div', { class: 'trip-page' },
    tripHeader(heading, sub),
    el('div', { class: 'trip-body' },
      el('div', { class: 'trip-card trip-form' },
        el('label', { text: '基本資料（都可以留空，也可以寫在下面的文字裡）' }),
        isNew ? titleIn : null,
        el('div', { class: 'trip-form-row' }, dateIn, daysIn),
        prefsIn,
        batchHint,
        el('div', { class: 'trip-form-label' },
          el('label', { text: '行程資料' }),
          el('div', { class: 'trip-form-btns' }, templateBtn, uploadBtn)),
        el('p', {
          class: 'trip-hint',
          text: isNew
            ? '一行一件事，依下面的規則寫。可上傳 .txt / .md 文字檔（UTF-8、Big5 都可以），也能直接把檔案拖進來；一次選好幾個檔案，可以各建一趟旅程。'
            : '一行一件事，依下面的規則寫。也可以上傳或拖進文字檔，接在後面。',
        }),
        textIn,
        el('div', { class: 'trip-form-foot' }, counter),
        status,
        check,
        keepRow,
        err,
        submit),
      aiPromptCard(),
      tripRulesCard())));
  $('trip-view').dataset.loading = 'form';
  updateCounter();
  runPreview();
  setTimeout(() => textIn.focus(), 50);
}

async function openNewTrip() {
  if (!(await confirmLeaveTripForm())) return;
  state.currentTrip = null;
  state.tripDetail = null;
  setTripHash(null);
  renderTripList();
  loadTripRules().catch(() => {});
  // 從聊天室進來（只看某個聊天室的旅程時）：建立在那個聊天室，成員都能一起編輯
  const scope = state.tripConv ? convById(state.tripConv) : null;
  tripForm({
    heading: '新增旅程',
    sub: scope ? `建立在「${convTitle(scope)}」，聊天室成員都能一起編輯` : '依規則輸入行程資料，程式自動排好每一天',
    submitLabel: '✨ 自動排出每日行程',
    mode: 'new',
    onSubmit: async (body, batch) => {
      if (scope) body.conversationId = scope.id;
      if (batch) {
        const data = await api('/api/trips/batch', { method: 'POST', body });
        tripFormDirty = false;
        await loadTrips().catch(() => {});
        toast(`已建立 ${data.trips.length} 趟旅程`);
        if (state.tab === 'trips' && state.currentTrip === null) showTripDetail(data.trips[0]);
        return;
      }
      const data = await api('/api/trips', { method: 'POST', body });
      tripFormDirty = false;
      await loadTrips().catch(() => {});
      if (state.tab === 'trips' && state.currentTrip === null) showTripDetail(data.trip);
    },
  });
}

// 修改行程文字後重新規劃（可選擇保留在畫面上做的修改）
function editTripText(trip) {
  loadTripRules().catch(() => {});
  tripForm({
    heading: `修改「${trip.title}」`,
    sub: '改完按重新規劃',
    values: { startDate: trip.formStart, days: trip.formDays, prefs: trip.prefs, text: trip.sourceText },
    submitLabel: '重新規劃',
    mode: 'edit',
    trip,
    onSubmit: async (body) => {
      let data;
      try {
        data = await api(`/api/trips/${trip.id}/replan`, { method: 'POST', body: { ...body, planRev: trip.planRev } });
      } catch (e) {
        if (e.status !== 409) throw e;
        // 別人剛改過行程：拿最新的版本號，表單留著，再按一次就以最新內容為準重新規劃
        const fresh = await api(`/api/trips/${trip.id}`).catch(() => null);
        if (fresh) trip.planRev = fresh.trip.planRev;
        throw new Error(`${e.message}。已取得最新版本，再按一次「重新規劃」會以最新的內容（含別人固定的項目）為準。`);
      }
      tripFormDirty = false;
      loadTrips().catch(() => {});
      if (state.currentTrip === trip.id) showTripDetail(data.trip);
      toast('已重新規劃');
    },
  });
}

/* ---------- 旅程內容 ---------- */

async function openTrip(id) {
  state.currentTrip = id;
  setTripHash(id);
  renderTripList();
  const rules = loadTripRules().catch(() => null);
  try {
    if (offlineMode) throw Object.assign(new Error('離線中'), { offline: true });
    const data = await api(`/api/trips/${id}`);
    await rules;
    if (state.currentTrip !== id) return;
    showTripDetail(data.trip);
  } catch (e) {
    if (state.currentTrip !== id) return;
    const cached = e.offline ? offlineTrip(id) : null;
    if (cached) {
      await rules;
      if (state.currentTrip === id) showTripDetail(cached, { fromCache: true });
      return;
    }
    toast(e.offline ? '離線中，這趟旅程沒有存在這台裝置上' : e.message);
    closeTrip();
  }
}

function showTripDetail(trip, opts = {}) {
  state.currentTrip = trip.id;
  state.tripDetail = trip;
  // 剛從伺服器拿到的這一份：記下來當作之後存檔的「改之前版本」（同一個物件重畫時不覆蓋）
  if (!trip._base) setTripBase(trip);
  setTripHash(trip.id);
  renderTripList();
  const fromCache = !!opts.fromCache || offlineMode;
  if (!fromCache) cacheTripDetail(trip);
  if (!TR) {
    // 規則引擎載入後再畫一次（地圖連結、匯出、幣別要用到）
    loadTripRules().then(() => {
      if (state.tripDetail === trip && $('trip-view').dataset.loading !== 'form') showTripDetail(trip, { ...opts, keepScroll: true });
    }, () => {});
  }
  const editable = trip.canEdit && !fromCache; // 改行程內容要連線；行李、記帳、筆記離線也能改

  const plan = trip.plan;
  const subParts = [];
  if (plan && plan.destination) subParts.push(plan.destination);
  if (trip.startDate) subParts.push(tripDateRange(trip));
  if (plan) subParts.push(`${plan.days.length} 天`);

  const tripConv = trip.conversationId ? convById(trip.conversationId) : null;
  const page = el('div', { class: 'trip-page' },
    tripHeader(trip.title, subParts.join(' · '), [
      tripConv ? el('button', {
        class: 'icon-btn', 'aria-label': `回到「${convTitle(tripConv)}」聊天室`, title: `回到「${convTitle(tripConv)}」聊天室`,
        onclick: async () => { if (await confirmLeaveTripForm()) backToChat(tripConv.id); },
      }, icon('chat')) : null,
      el('button', { class: 'icon-btn', 'aria-label': '更多動作', title: '更多動作', onclick: () => tripActions(trip) }, icon('menu')),
    ]));
  const body = el('div', { class: 'trip-body' });
  page.append(body);

  if (fromCache) {
    const at = trip._at ? new Date(trip._at) : null;
    body.append(el('div', {
      class: 'trip-card trip-notice warn',
      text: `📴 離線中：顯示${at ? ` ${at.getMonth() + 1}/${at.getDate()} ${tripPad(at.getHours())}:${tripPad(at.getMinutes())} ` : ''}存在這台裝置的資料。行李勾選、記帳、筆記還是可以改，連線後會自動同步。`,
    }));
  }

  if (trip.status === 'error' || !plan) {
    body.append(el('div', { class: 'trip-card trip-notice warn' },
      el('p', { text: trip.notice || '這趟旅程規劃失敗了。' }),
      editable ? el('button', { class: 'btn btn-primary btn-small', text: '修改行程文字', onclick: () => editTripText(trip) }) : null));
    body.append(sourceCard(trip));
    showTripMain(page, opts);
    return;
  }

  if (trip.notice) body.append(el('div', { class: 'trip-card trip-notice', text: `ℹ️ ${trip.notice}` }));
  body.append(tripCover(trip, tripConv));

  // 黏在上面的導覽：行程／記帳／行李／筆記，以及每一天（捲動時亮起目前看到的那天）
  const goTo = (id) => { const n = $(id); if (n) n.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
  const dayChips = plan.days.map((d, i) => el('button', {
    class: 'trip-daychip', type: 'button',
    text: d.date ? `D${d.day} ${fmtTripDate(d.date, false)}` : `Day ${d.day}`,
    onclick: () => goTo(`trip-day-${i}`),
  }));
  const secs = [['行程', 'trip-day-0'], ['記帳', 'trip-sec-exp'], ['行李', 'trip-sec-pack'], ['筆記', 'trip-sec-notes']];
  const secTabs = secs.map(([label, id]) => el('button', { class: 'trip-sectab', type: 'button', text: label, onclick: () => goTo(id) }));
  body.append(el('div', { class: 'trip-nav' },
    el('div', { class: 'trip-secbar' }, secTabs),
    plan.days.length > 1 ? el('div', { class: 'trip-daybar' }, dayChips) : null));

  const dayCards = plan.days.map((d, i) => dayCard(trip, d, i, editable));
  body.append(...dayCards);
  watchTripDays(body, dayCards, dayChips);

  if (plan.suggestions.length) {
    body.append(el('div', { class: 'trip-card' },
      el('div', { class: 'trip-card-title', text: '💡 建議與提醒' }),
      el('ul', { class: 'trip-ul' }, plan.suggestions.map((s) => el('li', { text: s })))));
  }

  const exp = expensesCard(trip, trip.canEdit);
  exp.id = 'trip-sec-exp';
  body.append(exp);
  const pack = packingCard(trip, trip.canEdit);
  if (pack) { pack.id = 'trip-sec-pack'; body.append(pack); } else secTabs[2].remove(); // 沒有行李清單（唯讀且是空的）：不放「行李」頁籤
  const notes = notesCard(trip, trip.canEdit);
  notes.id = 'trip-sec-notes';
  body.append(notes);
  body.append(sourceCard(trip));
  showTripMain(page, opts);
}

// 封面：目的地、日期、名稱、誰能看／能編輯、總覽與小統計（去趣這類行程 App 的版面）
function tripCover(trip, tripConv) {
  const plan = trip.plan;
  const items = plan.days.flatMap((d) => d.items);
  const spots = items.filter((it) => ['景點', '活動', '購物'].includes(it.category)).length;
  const meals = items.filter((it) => it.category === '餐食').length;
  const linked = items.filter((it) => it.mapUrl).length;
  let who;
  let whoText;
  if (tripConv) {
    const ids = (tripConv.members || []).map((m) => m.userId);
    who = ids.slice(0, 6).map((id) => state.users.get(id)).filter(Boolean);
    whoText = `💬 ${convTitle(tripConv)}・${ids.length} 人一起編輯`;
  } else if (trip.conversationId) {
    who = [];
    whoText = '💬 聊天室的旅程・成員都能編輯';
  } else {
    who = [state.users.get(trip.createdBy)].filter(Boolean);
    whoText = trip.createdBy !== state.me.id ? `${nameOf(trip.createdBy)} 分享給大家（唯讀）` : (trip.shared ? '已分享給大家（唯讀）' : '只有你看得到');
  }
  const stats = [`🗓️ ${plan.days.length} 天`];
  if (spots) stats.push(`📍 ${spots} 個景點`);
  if (meals) stats.push(`🍜 ${meals} 餐`);
  if (linked) stats.push(`🗺️ ${linked} 個地圖連結`);
  return el('div', { class: 'trip-card trip-cover' },
    el('div', { class: 'trip-cover-top' },
      plan.destination ? el('span', { class: 'trip-cover-dest', text: `📍 ${plan.destination}` }) : null,
      trip.startDate ? el('span', { class: 'trip-cover-date', text: tripDateRange(trip) }) : el('span', { class: 'trip-cover-date', text: '尚未排定日期' })),
    el('div', { class: 'trip-cover-title', text: trip.title }),
    el('div', { class: 'trip-cover-who' },
      who.length ? el('span', { class: 'trip-cover-avatars' }, who.map((u) => avatarEl(u, 24))) : null,
      el('span', { text: whoText }),
      TRIP_ENGINE_LABEL[trip.engine] ? el('span', { class: 'trip-cover-engine', text: `・${TRIP_ENGINE_LABEL[trip.engine]}` }) : null),
    plan.summary ? el('p', { class: 'trip-cover-summary', text: plan.summary }) : null,
    el('div', { class: 'trip-cover-stats' }, stats.map((s) => el('span', { class: 'trip-chip', text: s }))));
}

// 捲動時，讓上面的日期籤亮起目前看到的那一天
let tripDayObserver = null;
function watchTripDays(scroller, cards, chips) {
  if (tripDayObserver) tripDayObserver.disconnect();
  tripDayObserver = null;
  if (chips.length < 2 || !('IntersectionObserver' in window)) return;
  const mark = (i) => chips.forEach((c, k) => c.classList.toggle('active', k === i));
  mark(0);
  tripDayObserver = new IntersectionObserver((entries) => {
    for (const e of entries) if (e.isIntersecting) mark(cards.indexOf(e.target));
  }, { root: scroller, rootMargin: '-130px 0px -60% 0px' });
  cards.forEach((c) => tripDayObserver.observe(c));
}

// Google 地圖連結（直接開網址搜尋，不用 API 金鑰）
function mapLink(query, cls = 'trip-map') {
  if (!TR || !query) return null;
  return el('a', {
    class: cls, href: TR.mapsSearchUrl(query), target: '_blank', rel: 'noopener noreferrer',
    title: `在 Google 地圖查看「${query}」`, 'aria-label': `在 Google 地圖查看「${query}」`,
    onclick: (e) => e.stopPropagation(),
  }, '🗺️');
}

function dayCard(trip, d, index, editable) {
  const card = el('div', { class: 'trip-card trip-day', id: `trip-day-${index}` });
  const route = TR ? TR.dayRouteUrl(d) : '';
  card.append(el('div', { class: 'trip-day-head' },
    el('div', { class: 'trip-day-head-main' },
      el('div', { class: 'trip-day-label', text: d.date ? `Day ${d.day} · ${fmtTripDate(d.date)}` : `Day ${d.day}` }),
      el('div', { class: 'trip-day-title' }, d.title,
        d.titleLocked ? el('span', { class: 'trip-flag', title: '主題是手動改的，重新規劃時會保留', text: ' 📌' }) : null)),
    route ? el('a', {
      class: 'trip-route', href: route, target: '_blank', rel: 'noopener noreferrer',
      title: '用 Google 地圖看這天的路線（依時間順序）',
    }, '🗺️ 路線') : null,
    editable ? el('button', {
      class: 'icon-btn', 'aria-label': '修改當天主題', title: '修改當天主題',
      onclick: () => editDayTitle(trip, index),
    }, icon('edit', 16)) : null));

  const timeline = el('div', { class: 'trip-timeline' });
  if (!d.items.length) timeline.append(el('div', { class: 'trip-empty-day', text: '這天還沒有安排' }));
  // 兩站之間插一段「交通段」：移動時間＋從上一個地點導航過來
  const mode = TR ? TR.travelModeOf(`${trip.prefs || ''}\n${trip.sourceText || ''}`) : 'transit';
  let from = null; // 上一個有地點的項目（導航起點）
  d.items.forEach((it, j) => {
    if (j > 0) timeline.append(tripLeg(d.items[j - 1], from, it, mode));
    timeline.append(tripItemRow(trip, index, it, j, editable));
    if (TR && TR.routePoint(it)) from = it;
  });
  card.append(timeline);
  if (editable) {
    card.append(el('button', {
      class: 'trip-add-item', type: 'button', text: '＋ 新增項目',
      onclick: () => editTripItem(trip, index, -1),
    }));
  }
  if (d.stay) card.append(el('div', { class: 'trip-stay' }, el('span', { text: `🛏️ 住宿：${d.stay}` }), mapLink(d.stay)));
  if (d.tips.length) {
    card.append(el('ul', { class: 'trip-ul trip-tips' }, d.tips.map((t) => el('li', { text: t }))));
  }
  return card;
}

// 項目的 📍：有貼 Google 地圖連結就直接開到那個地點，沒有就用名稱搜尋
function itemMapLink(it) {
  if (!TR) return null;
  const url = TR.itemMapUrl(it);
  if (!url) return null;
  const label = it.mapUrl ? `在 Google 地圖打開「${it.title}」（你貼的連結）` : `在 Google 地圖查看「${TR.itemMapQuery(it)}」`;
  return el('a', {
    class: 'trip-map' + (it.mapUrl ? ' exact' : ''), href: url, target: '_blank', rel: 'noopener noreferrer',
    title: label, 'aria-label': label, onclick: (e) => e.stopPropagation(),
  }, '📍');
}

const tripMin = (t) => { const [h, m] = String(t).split(':').map(Number); return h * 60 + m; };

// 兩站之間：跨區的移動時間（規則算的）或行程預留的空檔，加上「從上一站導航過來」的 Google 地圖連結
function tripLeg(prev, from, it, mode) {
  let text = '';
  if (it.move) text = it.move;
  else if (prev && prev.end && it.time) {
    const gap = tripMin(it.time) - tripMin(prev.end);
    if (gap > 0 && gap <= 240) text = `預留 ${gap} 分鐘`;
  }
  // 「搭車、搭飛機」這種項目本身就是移動，不另外出導航
  const url = TR && from && it.category !== '交通' ? TR.legRouteUrl(from, it, mode) : '';
  if (!text && !url) return el('div', { class: 'trip-leg empty', 'aria-hidden': 'true' });
  return el('div', { class: 'trip-leg' },
    el('span', { class: 'trip-leg-ic', text: mode === 'driving' ? '🚗' : '🚃' }),
    el('span', { class: 'trip-leg-text', text: text || '移動' }),
    url ? el('a', {
      class: 'trip-leg-nav', href: url, target: '_blank', rel: 'noopener noreferrer',
      title: `用 Google 地圖導航：從「${from.title}」到「${it.title}」`, onclick: (e) => e.stopPropagation(),
    }, '🧭 導航') : null);
}

function tripItemRow(trip, dayIndex, it, j, editable) {
  const chips = [];
  if (it.hours) chips.push(`🕘 營業 ${it.hours}`);
  if (it.closed) chips.push(`🚫 ${it.closed}公休`);
  // 聊天室旅程：誰加的（或最後改的）
  const by = trip.conversationId && it.by ? state.users.get(it.by) : null;
  const node = el('div', { class: 'trip-item' + (editable ? ' editable' : '') + (it.must ? ' must' : '') + ` cat-${TRIP_CAT_CLASS[it.category] || 'other'}` },
    el('div', { class: 'trip-time' }, it.time || '', it.end ? el('span', { class: 'trip-time-end', text: `–${it.end}` }) : null),
    el('div', { class: 'trip-dot', text: TRIP_CAT_EMOJI[it.category] || '📍' }),
    el('div', { class: 'trip-item-main' },
      el('div', { class: 'trip-item-title' },
        it.must ? el('span', { class: 'trip-flag', title: '必去', text: '⭐ ' }) : null,
        it.title,
        it.locked ? el('span', { class: 'trip-flag', title: '已固定：重新規劃時會保留', text: ' 📌' }) : null),
      it.place ? el('div', { class: 'trip-item-place', text: it.place }) : null,
      chips.length ? el('div', { class: 'trip-chips' }, chips.map((c) => el('span', { class: 'trip-chip', text: c }))) : null,
      it.note ? el('div', { class: 'trip-item-note', text: it.note }) : null,
      by ? el('div', { class: 'trip-item-by' }, avatarEl(by, 16), el('span', { text: `${by.displayName} 加的` })) : null),
    itemMapLink(it) || el('span'));
  if (editable) node.addEventListener('click', () => editTripItem(trip, dayIndex, j));
  return node;
}

/* ---------- 在畫面上修改行程 ---------- */

// 同一個旅程的修改依序送出，避免先送的蓋掉後送的
let tripSaveChain = Promise.resolve();
function tripPatch(id, body) {
  const p = tripSaveChain.then(() => api(`/api/trips/${id}`, { method: 'PATCH', body }));
  tripSaveChain = p.catch(() => {});
  return p.then((data) => { cacheTripDetail(data.trip); return data; });
}

// 多人一起編輯：記下「最後一次從伺服器拿到的」行李、記帳、筆記（存檔時一起送出，伺服器只套用這次真的改了的地方）
const TRIP_MERGE_FIELDS = ['packing', 'expenses', 'notes'];
// 伺服器上還沒有資料（null）時，base 要當成「空的」而不是「沒有 base」：兩個人同時勾第一個項目才不會互相蓋掉
const TRIP_EMPTY = { packing: () => ({ checked: {}, extra: [] }), expenses: () => ({ items: [], rates: {}, people: 0 }) };
function setTripBase(trip, from = trip, only = null) {
  trip._base = trip._base || {};
  for (const f of only ? [only] : TRIP_MERGE_FIELDS) {
    trip._base[f] = f === 'notes' ? (from.notes || '') : (from[f] ? tripClone(from[f]) : TRIP_EMPTY[f]());
  }
}

// 重新從伺服器載入正在看的旅程（別人剛改過時用）
async function reloadTripDetail(id, { toastText } = {}) {
  try {
    const data = await api(`/api/trips/${id}`);
    if (state.currentTrip === id) showTripDetail(data.trip, { keepScroll: true });
    if (toastText) toast(toastText);
    return data.trip;
  } catch (e) { toast(e.message); return null; }
}

// 在本機複製一份 plan、改完整份送回伺服器（帶版本號：別人剛改過就不會蓋掉）
async function savePlanEdit(trip, mutate) {
  if (tripsOffline()) { toast('離線中無法修改行程，連線後再試'); return false; }
  const plan = tripClone(trip.plan);
  mutate(plan);
  try {
    const data = await tripPatch(trip.id, { plan, planRev: trip.planRev });
    if (state.currentTrip === trip.id) showTripDetail(data.trip, { keepScroll: true });
    loadTrips().catch(() => {});
    return true;
  } catch (e) {
    if (e.status === 409) { await reloadTripDetail(trip.id, { toastText: `${e.message}，已重新載入，請再改一次` }); return false; }
    toast(e.message);
    return false;
  }
}

// 只改某個欄位（行李、記帳、筆記）：不重畫整頁；離線時先存在這台裝置。
// 會一起送出改之前的版本（packingBase…），伺服器做三方合併；回來的是合併後的結果（可能含別人剛做的修改）。
// opts.force：筆記衝突時，使用者選了「用我的版本覆蓋」
async function saveTripField(trip, field, value, opts = {}) {
  trip[field] = value;
  const base = trip._base && field in trip._base ? trip._base[field] : undefined;
  if (offlineMode) { queueTripSave(trip.id, field, value, base); return { queued: true }; }
  try {
    const body = { [field]: value };
    if (base !== undefined) body[`${field}Base`] = base;
    if (opts.force) body.force = true;
    const data = await tripPatch(trip.id, body);
    for (const t of new Set([trip, state.tripDetail])) {
      if (t && t.id === trip.id) { t[field] = data.trip[field]; t.updatedAt = data.trip.updatedAt; setTripBase(t, data.trip, field); }
    }
    return { trip: data.trip };
  } catch (e) {
    if (e.offline) { queueTripSave(trip.id, field, value, base); return { queued: true }; }
    throw e;
  }
}

// 依時間插入（沒寫時間的放最後）
function insertByTime(items, item) {
  if (!item.time) { items.push(item); return; }
  const i = items.findIndex((x) => x.time && x.time > item.time);
  if (i >= 0) { items.splice(i, 0, item); return; }
  let last = -1;
  items.forEach((x, k) => { if (x.time) last = k; });
  items.splice(last + 1, 0, item);
}

async function editDayTitle(trip, index) {
  const d = trip.plan.days[index];
  const v = await promptModal(`Day ${d.day} 的主題（清空＝交給程式自動取名）`, { value: d.title, maxlength: 80, allowEmpty: true });
  if (v === null) return;
  savePlanEdit(trip, (p) => {
    const day = p.days[index];
    day.title = v;
    if (v) day.titleLocked = true; else delete day.titleLocked;
  });
}

function editTripItem(trip, dayIndex, itemIndex) {
  const plan = trip.plan;
  const isNew = itemIndex < 0;
  const it = isNew
    ? { time: '', end: '', title: '', place: '', note: '', category: '景點' }
    : plan.days[dayIndex].items[itemIndex];
  const daySel = el('select', { 'aria-label': '哪一天' }, plan.days.map((d, i) =>
    el('option', { value: String(i), text: `Day ${d.day}${d.date ? ` ${fmtTripDate(d.date)}` : ''}｜${d.title}` })));
  daySel.value = String(dayIndex);
  const timeIn = el('input', { type: 'time', 'aria-label': '開始時間' });
  timeIn.value = /^\d{2}:\d{2}$/.test(it.time || '') ? it.time : '';
  const endIn = el('input', { type: 'time', 'aria-label': '結束時間' });
  endIn.value = /^\d{2}:\d{2}$/.test(it.end || '') ? it.end : '';
  const titleIn = el('input', { placeholder: '要做什麼（例：清水寺參拜）', maxlength: 120 });
  titleIn.value = it.title;
  const placeIn = el('input', { placeholder: '地點（可留空；地圖連結會用到）', maxlength: 120 });
  placeIn.value = it.place || '';
  const noteIn = el('textarea', { placeholder: '備註：交通方式、訂位、注意事項…', maxlength: 400, rows: 3 });
  noteIn.value = it.note || '';
  // Google 地圖分享連結：📍 會直接開到那個地點；完整網址還會自動帶入名稱
  const mapIn = el('input', { placeholder: '📍 貼上 Google 地圖的分享連結（可留空）', maxlength: 600, inputmode: 'url', 'aria-label': 'Google 地圖連結' });
  mapIn.value = it.mapUrl || '';
  mapIn.addEventListener('input', () => {
    if (!TR || titleIn.value.trim()) return;
    const info = TR.mapsLinkInfo(mapIn.value.trim());
    if (info.name) titleIn.value = info.name;
  });
  const catIn = el('select', { 'aria-label': '分類' }, TRIP_CATS.map((c) => el('option', { value: c, text: `${TRIP_CAT_EMOJI[c]} ${c}` })));
  catIn.value = TRIP_CATS.includes(it.category) ? it.category : '其他';
  const mustCb = el('input', { type: 'checkbox' });
  mustCb.checked = !!it.must;
  const lockCb = el('input', { type: 'checkbox' });
  lockCb.checked = true;
  const err = el('div', { class: 'modal-error hidden' });
  const fail = (m) => { err.textContent = m; err.classList.remove('hidden'); };
  const fromText = [it.hours ? `營業 ${it.hours}` : '', it.closed ? `${it.closed}公休` : ''].filter(Boolean).join('、');

  const save = () => {
    const title = titleIn.value.trim();
    const time = timeIn.value;
    const end = endIn.value;
    const to = Number(daySel.value);
    if (!title) return fail('請填寫要做什麼');
    if (end && !time) return fail('有結束時間的話，也要填開始時間');
    if (time && end && end <= time) return fail('結束時間要比開始時間晚');
    const moving = isNew || to !== dayIndex;
    if (moving && plan.days[to].items.length >= 40) return fail('這一天的項目太多了（最多 40 項）');
    const item = { time, end: time && end ? end : '', title, place: placeIn.value.trim(), note: noteIn.value.trim(), category: catIn.value };
    const rawMap = mapIn.value.trim();
    if (rawMap) {
      const url = TR ? TR.cleanMapsUrl(rawMap) : '';
      if (!url) return fail('地圖連結只能貼 Google 地圖的網址（https://maps.app.goo.gl/… 或 https://www.google.com/maps/…）');
      item.mapUrl = url;
      const ll = url === it.mapUrl ? it.ll : TR.mapsLinkInfo(url).ll;
      if (ll) item.ll = ll;
    }
    if (mustCb.checked) item.must = true;
    if (lockCb.checked) item.locked = true;
    item.by = isNew ? state.me.id : (it.by || undefined); // 聊天室旅程顯示「誰加的」
    if (!isNew) {
      for (const k of ['hours', 'closed', 'src']) if (it[k]) item[k] = it[k];
      if (it.move && !moving && item.title === it.title && item.place === (it.place || '')) item.move = it.move;
    }
    close();
    savePlanEdit(trip, (p) => {
      if (!moving && item.time === (it.time || '')) { p.days[dayIndex].items[itemIndex] = item; return; }
      if (!isNew) p.days[dayIndex].items.splice(itemIndex, 1);
      insertByTime(p.days[to].items, item);
    });
  };

  const remove = async () => {
    if (!(await confirmModal('刪除項目', `確定刪除「${it.title}」？之後重新規劃也不會再排進來（可以從「更多動作」還原）。`))) return;
    close();
    savePlanEdit(trip, (p) => {
      const [gone] = p.days[dayIndex].items.splice(itemIndex, 1);
      // 舊版排出來的項目沒有 src：用名稱代替（「午餐」這種通用名稱不算）
      const src = gone && (gone.src || (TR && !/^(早餐|午餐|中餐|晚餐|宵夜|下午茶|自由活動|休息|午休)$/.test(gone.title) ? TR.normTitle(gone.title) : ''));
      if (src) p.hidden = [...new Set([...(p.hidden || []), src])];
    });
  };

  const close = openModal(el('div', { class: 'modal' },
    el('div', { class: 'modal-title', text: isNew ? '新增項目' : '修改項目' }),
    el('div', { class: 'modal-body' },
      daySel,
      el('div', { class: 'trip-field-row' },
        el('label', { class: 'trip-field' }, el('span', { text: '開始時間' }), timeIn),
        el('label', { class: 'trip-field' }, el('span', { text: '結束（可留空）' }), endIn)),
      titleIn, placeIn, mapIn, catIn, noteIn,
      el('label', { class: 'trip-check-label' }, mustCb, el('span', { text: '⭐ 必去（重新規劃時最優先排入）' })),
      el('label', { class: 'trip-check-label' }, lockCb, el('span', { text: '📌 固定在這天、這個時間（重新規劃時保留）' })),
      fromText ? el('p', { text: `${fromText}（來自行程文字）` }) : null,
      err),
    el('div', { class: 'modal-actions' },
      isNew
        ? el('button', { class: 'btn btn-ghost', text: '取消', onclick: () => close() })
        : el('button', { class: 'btn btn-ghost btn-danger-text', text: '刪除', onclick: remove }),
      el('button', { class: 'btn btn-primary', text: '儲存', onclick: save }))));
  setTimeout(() => titleIn.focus(), 50);
}

/* ---------- 預算與花費（記帳）---------- */

function tripExpenses(trip) {
  const e = trip.expenses && typeof trip.expenses === 'object' ? trip.expenses : {};
  return {
    items: Array.isArray(e.items) ? e.items : [],
    rates: e.rates && typeof e.rates === 'object' ? e.rates : {},
    people: Number.isInteger(e.people) && e.people > 0 ? e.people : 0,
  };
}

function tripCurrencies() {
  return TR ? TR.CURRENCIES : { TWD: { label: '新台幣', symbol: 'NT$', rate: 1 } };
}

function expenseRate(exp, cur) {
  const C = tripCurrencies();
  return Number(exp.rates[cur]) || (C[cur] ? C[cur].rate : 1);
}

const expDayLabel = (plan, day) => {
  if (!day) return '行前／不分天';
  const d = plan.days[day - 1];
  return `Day ${day}${d && d.date ? ` ${fmtTripDate(d.date)}` : ''}`;
};

function expensesCard(trip, canEdit) {
  const card = el('div', { class: 'trip-card trip-exp' });
  const render = () => {
    const plan = trip.plan;
    const exp = tripExpenses(trip);
    const people = exp.people || plan.people || 1;
    const twd = (x) => x.amount * expenseRate(exp, x.currency);
    const total = exp.items.reduce((s, x) => s + twd(x), 0);
    card.textContent = '';
    card.append(el('div', { class: 'trip-card-head' },
      el('div', { class: 'trip-card-title', text: '💰 預算與花費' }),
      canEdit ? el('button', { class: 'btn btn-primary btn-small', type: 'button', text: '＋ 記一筆', onclick: () => expenseModal(trip, null, render) }) : null));
    if (plan.budget) card.append(el('p', { class: 'trip-hint', text: `預算：${plan.budget}` }));

    const b = plan.budgetInfo && plan.budgetInfo.amount ? plan.budgetInfo : null;
    const budget = b ? b.amount * expenseRate(exp, b.currency) * (b.perPerson ? people : 1) : 0;
    const rows = [['已花費', `NT$${fmtInt(total)}`]];
    if (people > 1) rows.push([`每人平均（${people} 人）`, `NT$${fmtInt(total / people)}`]);
    if (budget) rows.push(['預算', `NT$${fmtInt(budget)}`], [total > budget ? '超出預算' : '還剩', `NT$${fmtInt(Math.abs(budget - total))}`]);
    card.append(el('div', { class: 'trip-exp-sum' }, rows.map(([k, v]) => el('div', null, el('span', { text: k }), el('b', { text: v })))));
    if (budget) {
      const fill = el('span');
      fill.style.width = `${Math.min(100, Math.round((total / budget) * 100))}%`;
      card.append(el('div', { class: 'trip-bar' + (total > budget ? ' over' : ''), title: `已用 ${Math.round((total / budget) * 100)}%` }, fill));
    }

    if (!exp.items.length) {
      card.append(el('p', {
        class: 'trip-hint',
        text: canEdit ? '還沒有記帳。按「＋ 記一筆」記下每一筆花費：可以用不同幣別，會換算成台幣、算出每人平均，並和預算比較。' : '還沒有記帳。',
      }));
    } else {
      const byCur = new Map();
      const byCat = new Map();
      for (const x of exp.items) {
        byCur.set(x.currency, (byCur.get(x.currency) || 0) + x.amount);
        byCat.set(x.cat, (byCat.get(x.cat) || 0) + twd(x));
      }
      if (byCur.size > 1 || !byCur.has('TWD')) {
        card.append(el('p', { class: 'trip-hint', text: `各幣別：${[...byCur].map(([c, a]) => fmtMoney(a, c)).join('、')}（台幣金額依下面的匯率換算，僅供參考）` }));
      }
      card.append(el('div', { class: 'trip-chips' }, [...byCat].sort((x, y) => y[1] - x[1])
        .map(([c, a]) => el('span', { class: 'trip-chip', text: `${EXPENSE_CAT_EMOJI[c] || '🧾'} ${c} NT$${fmtInt(a)}` }))));
      const byDay = new Map();
      for (const x of exp.items) {
        if (!byDay.has(x.day)) byDay.set(x.day, []);
        byDay.get(x.day).push(x);
      }
      for (const day of [...byDay.keys()].sort((x, y) => x - y)) {
        const list = byDay.get(day).slice().sort((x, y) => (x.at || 0) - (y.at || 0));
        card.append(el('div', { class: 'trip-exp-day' },
          el('div', { class: 'trip-exp-dh' },
            el('span', { text: expDayLabel(plan, day) }),
            el('span', { text: `NT$${fmtInt(list.reduce((s, x) => s + twd(x), 0))}` })),
          list.map((x) => el(canEdit ? 'button' : 'div', {
            class: 'trip-exp-row', type: canEdit ? 'button' : null,
            onclick: canEdit ? () => expenseModal(trip, x, render) : null,
          },
          el('span', { class: 't', text: `${EXPENSE_CAT_EMOJI[x.cat] || '🧾'} ${x.title}` }),
          el('span', { class: 'a' }, fmtMoney(x.amount, x.currency),
            x.currency !== 'TWD' ? el('small', { text: `≈ NT$${fmtInt(twd(x))}` }) : null)))));
      }
    }
    if (canEdit) {
      const used = [...new Set([...exp.items.map((x) => x.currency), plan.currency || 'TWD'])].filter((c) => c !== 'TWD');
      card.append(el('button', {
        class: 'trip-linkbtn', type: 'button',
        text: `⚙️ 人數與匯率（${people} 人${used.length ? `・${used.map((c) => `1 ${c} ≈ ${expenseRate(exp, c)} 台幣`).join('・')}` : ''}）`,
        onclick: () => expenseSettingsModal(trip, render),
      }));
    }
  };
  render();
  return card;
}

async function saveExpenses(trip, value, rerender) {
  const prev = trip.expenses;
  trip.expenses = value;
  rerender();
  try {
    const r = await saveTripField(trip, 'expenses', value);
    if (r.queued) toast('離線中：先記在這台裝置，連線後會自動同步');
    rerender();
  } catch (e) {
    trip.expenses = prev;
    rerender();
    toast(e.message);
  }
}

// 看名稱猜分類（新增時才猜，使用者自己選過就不動）
function guessExpenseCat(title) {
  if (/車|JR|地鐵|捷運|巴士|公車|計程車|taxi|uber|機票|高鐵|新幹線|電車|船|油錢|加油|停車|租車|ic\s*卡|suica|icoca|pass/i.test(title)) return '交通';
  if (/飯店|旅館|民宿|住宿|hotel|hostel|airbnb|房/i.test(title)) return '住宿';
  if (/門票|入場|票|樂園|影城|博物館|美術館|水族館|teamlab|纜車|體驗/i.test(title)) return '門票';
  if (/買|藥妝|伴手禮|紀念品|outlet|百貨|超市|唐吉|衣服|鞋|包/i.test(title)) return '購物';
  if (/餐|飯|麵|吃|咖啡|茶|酒|甜點|早餐|午餐|晚餐|宵夜|燒肉|壽司|拉麵|飲料|便利商店|超商/.test(title)) return '餐飲';
  return '';
}

function defaultExpenseDay(plan) {
  const today = todayIso();
  const i = plan.days.findIndex((d) => d.date === today);
  return i >= 0 ? i + 1 : 0;
}

function expenseModal(trip, entry, rerender) {
  const plan = trip.plan;
  const exp = tripExpenses(trip);
  const C = tripCurrencies();
  const isNew = !entry;
  const daySel = el('select', { 'aria-label': '哪一天' },
    el('option', { value: '0', text: '行前／不分天（機票、訂房…）' }),
    plan.days.map((d) => el('option', { value: String(d.day), text: expDayLabel(plan, d.day) })));
  if (!isNew && entry.day > plan.days.length) daySel.append(el('option', { value: String(entry.day), text: `Day ${entry.day}` }));
  daySel.value = String(isNew ? defaultExpenseDay(plan) : entry.day);
  const titleIn = el('input', { placeholder: '花在什麼（例：一蘭拉麵、JR Pass）', maxlength: 60 });
  titleIn.value = isNew ? '' : entry.title;
  const amountIn = el('input', { placeholder: '金額', inputmode: 'decimal', maxlength: 16 });
  amountIn.value = isNew ? '' : String(entry.amount);
  const curSel = el('select', { 'aria-label': '幣別' }, Object.entries(C).map(([k, c]) => el('option', { value: k, text: `${c.label}（${k}）` })));
  curSel.value = isNew ? (localStorage.getItem('cim_exp_cur') || plan.currency || 'TWD') : entry.currency;
  if (!C[curSel.value]) curSel.value = 'TWD';
  const catSel = el('select', { 'aria-label': '分類' }, EXPENSE_CATS.map((c) => el('option', { value: c, text: `${EXPENSE_CAT_EMOJI[c]} ${c}` })));
  catSel.value = isNew ? '餐飲' : (EXPENSE_CATS.includes(entry.cat) ? entry.cat : '其他');
  let catTouched = !isNew;
  catSel.addEventListener('change', () => { catTouched = true; });
  titleIn.addEventListener('input', () => {
    if (catTouched) return;
    const g = guessExpenseCat(titleIn.value);
    if (g) catSel.value = g;
  });
  const err = el('div', { class: 'modal-error hidden' });
  const fail = (m) => { err.textContent = m; err.classList.remove('hidden'); };

  const save = () => {
    const title = titleIn.value.trim();
    const amount = Number(amountIn.value.replace(/[,\s，]/g, ''));
    if (!title) return fail('請填寫花在什麼');
    if (!Number.isFinite(amount) || amount <= 0 || amount > 1e10) return fail('請填正確的金額');
    if (isNew && exp.items.length >= MAX_EXPENSES) return fail(`最多記 ${MAX_EXPENSES} 筆`);
    const item = {
      id: isNew ? `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}` : entry.id,
      day: Number(daySel.value) || 0, title, amount: Math.round(amount * 100) / 100,
      currency: curSel.value, cat: catSel.value, at: isNew ? Date.now() : entry.at,
    };
    localStorage.setItem('cim_exp_cur', item.currency);
    close();
    const items = isNew ? [...exp.items, item] : exp.items.map((x) => (x.id === entry.id ? item : x));
    saveExpenses(trip, { ...exp, items }, rerender);
  };
  const remove = async () => {
    if (!(await confirmModal('刪除這筆花費', `確定刪除「${entry.title}」？`))) return;
    close();
    saveExpenses(trip, { ...exp, items: exp.items.filter((x) => x.id !== entry.id) }, rerender);
  };
  amountIn.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) save(); });

  const close = openModal(el('div', { class: 'modal' },
    el('div', { class: 'modal-title', text: isNew ? '記一筆花費' : '修改花費' }),
    el('div', { class: 'modal-body' },
      daySel, titleIn,
      el('div', { class: 'trip-field-row' }, amountIn, curSel),
      catSel, err),
    el('div', { class: 'modal-actions' },
      isNew
        ? el('button', { class: 'btn btn-ghost', text: '取消', onclick: () => close() })
        : el('button', { class: 'btn btn-ghost btn-danger-text', text: '刪除', onclick: remove }),
      el('button', { class: 'btn btn-primary', text: '儲存', onclick: save }))));
  setTimeout(() => (isNew ? titleIn : amountIn).focus(), 50);
}

function expenseSettingsModal(trip, rerender) {
  const plan = trip.plan;
  const exp = tripExpenses(trip);
  const C = tripCurrencies();
  const peopleIn = el('input', { type: 'number', min: 1, max: 99, inputmode: 'numeric', placeholder: `人數（行程寫的是 ${plan.people || 1} 人）` });
  peopleIn.value = exp.people ? String(exp.people) : '';
  const curs = [...new Set([plan.currency || 'TWD', ...exp.items.map((x) => x.currency), ...Object.keys(exp.rates)])]
    .filter((c) => c !== 'TWD' && C[c]);
  const rateIns = curs.map((c) => {
    const input = el('input', { inputmode: 'decimal', maxlength: 12, 'aria-label': `${C[c].label}匯率` });
    input.value = String(expenseRate(exp, c));
    return [c, input];
  });
  const err = el('div', { class: 'modal-error hidden' });
  const close = openModal(el('div', { class: 'modal' },
    el('div', { class: 'modal-title', text: '人數與匯率' }),
    el('div', { class: 'modal-body' },
      el('p', { text: '人數用來算每人平均（留空＝用行程文字裡的「人數：」）。' }),
      peopleIn,
      rateIns.length ? el('p', { text: '匯率：1 單位外幣約等於多少新台幣（預設是參考值，可以改成你換匯的匯率）。' }) : null,
      rateIns.map(([c, input]) => el('div', { class: 'trip-rate-row' }, el('span', { text: `1 ${C[c].label}（${c}）＝` }), input, el('span', { text: '台幣' }))),
      err),
    el('div', { class: 'modal-actions' },
      el('button', { class: 'btn btn-ghost', text: '取消', onclick: () => close() }),
      el('button', {
        class: 'btn btn-primary', text: '儲存',
        onclick: () => {
          const people = peopleIn.value ? Number(peopleIn.value) : 0;
          if (!(Number.isInteger(people) && people >= 0 && people <= 99)) { err.textContent = '人數請填 1–99'; err.classList.remove('hidden'); return; }
          const rates = {};
          for (const [c, input] of rateIns) {
            const n = Number(input.value.replace(/[,\s]/g, ''));
            if (!(Number.isFinite(n) && n > 0 && n < 1e6)) { err.textContent = `${C[c].label}的匯率不正確`; err.classList.remove('hidden'); return; }
            if (n !== C[c].rate) rates[c] = n;
          }
          close();
          saveExpenses(trip, { ...exp, people, rates }, rerender);
        },
      }))));
}

/* ---------- 行李清單（存在伺服器，每台裝置同步）---------- */

const packLocal = new Map(); // 旅程 id → { trip, value, json, timer }：還沒送出的勾選

function normPacking(v) {
  const p = v && typeof v === 'object' ? v : {};
  return {
    checked: p.checked && typeof p.checked === 'object' ? { ...p.checked } : {},
    extra: Array.isArray(p.extra) ? [...p.extra] : [],
  };
}

// 兩份行李清單內容一樣嗎（勾了哪些、自己加了哪些；不管順序）
function samePacking(a, b) {
  const x = normPacking(a);
  const y = normPacking(b);
  const on = (p) => Object.keys(p.checked).filter((k) => p.checked[k]).sort().join('\n');
  return on(x) === on(y) && [...x.extra].sort().join('\n') === [...y.extra].sort().join('\n');
}

async function flushPacking(id) {
  const st = packLocal.get(id);
  if (!st) return;
  clearTimeout(st.timer);
  const json = st.json;
  try {
    const r = await saveTripField(st.trip, 'packing', JSON.parse(json));
    const idle = packLocal.get(id) === st && st.json === json; // 送出之後沒有再勾別的
    if (idle) packLocal.delete(id);
    if (!r.queued) localStorage.removeItem(`cim_trip_pack_${id}`);
    // 合併回來多了別人剛勾的：重畫（正在輸入時不打斷，改成顯示「重新載入」）
    if (idle && r.trip && !samePacking(r.trip.packing, JSON.parse(json)) && state.currentTrip === id && state.tripDetail) {
      if (tripDetailDirty()) showTripStale(state.tripDetail); else showTripDetail(state.tripDetail, { keepScroll: true });
    }
  } catch (e) {
    if (packLocal.get(id) === st && st.json === json) packLocal.delete(id);
    toast(e.message);
  }
}

function flushAllPacking() {
  for (const id of [...packLocal.keys()]) flushPacking(id);
}

function packingCard(trip, canEdit) {
  const plan = trip.plan;
  const local = packLocal.get(trip.id);
  const pk = local ? local.value : normPacking(trip.packing);
  const changed = () => {
    trip.packing = pk;
    const st = packLocal.get(trip.id) || { trip };
    st.trip = trip;
    st.value = pk;
    st.json = JSON.stringify(pk);
    clearTimeout(st.timer);
    st.timer = setTimeout(() => flushPacking(trip.id), 700);
    packLocal.set(trip.id, st);
  };
  // 舊版的勾選只存在這台裝置：搬到伺服器，之後每台裝置都看得到
  if (canEdit && !trip.packing && !local) {
    try {
      const old = JSON.parse(localStorage.getItem(`cim_trip_pack_${trip.id}`) || 'null');
      if (old && typeof old === 'object') {
        let n = 0;
        for (const [k, v] of Object.entries(old)) if (v) { pk.checked[k] = true; n++; }
        if (n) changed(); else localStorage.removeItem(`cim_trip_pack_${trip.id}`);
      }
    } catch {}
  }
  if (!plan.packing.length && !pk.extra.length && !canEdit) return null;

  const card = el('div', { class: 'trip-card trip-packcard' });
  const count = el('span', { class: 'trip-counter' });
  const listOf = () => [...plan.packing, ...pk.extra.filter((x) => !plan.packing.includes(x))];
  const updateCount = () => {
    const items = listOf();
    const done = items.filter((x) => pk.checked[x]).length;
    count.textContent = items.length ? `已準備 ${done} / ${items.length}` : '';
  };
  const render = () => {
    card.textContent = '';
    card.append(el('div', { class: 'trip-card-head' }, el('div', { class: 'trip-card-title', text: '🎒 行李清單' }), count));
    card.append(el('div', { class: 'trip-pack' }, listOf().map((name) => {
      const cb = el('input', { type: 'checkbox' });
      cb.checked = !!pk.checked[name];
      cb.disabled = !canEdit;
      cb.addEventListener('change', () => {
        if (cb.checked) pk.checked[name] = true; else delete pk.checked[name];
        changed();
        updateCount();
      });
      const extra = pk.extra.includes(name) && !plan.packing.includes(name);
      return el('label', { class: 'trip-pack-item' }, cb, el('span', { text: name }),
        extra && canEdit ? el('button', {
          class: 'trip-pack-x', type: 'button', 'aria-label': `移除「${name}」`, title: '移除', text: '×',
          onclick: (e) => {
            e.preventDefault();
            pk.extra = pk.extra.filter((x) => x !== name);
            delete pk.checked[name];
            changed();
            render();
          },
        }) : null);
    })));
    if (canEdit) {
      const addIn = el('input', { placeholder: '自己加一項（例：暈車藥）', maxlength: 60, enterkeyhint: 'done' });
      const add = () => {
        const v = addIn.value.trim();
        if (!v) return;
        if (listOf().includes(v)) { toast('清單裡已經有了'); return; }
        if (pk.extra.length >= 60) { toast('自己加的物品最多 60 項'); return; }
        pk.extra.push(v);
        changed();
        render();
        const again = card.querySelector('.trip-pack-add input');
        if (again) again.focus();
      };
      addIn.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); add(); } });
      card.append(el('div', { class: 'trip-pack-add' }, addIn, el('button', { class: 'btn btn-ghost btn-small', type: 'button', text: '加入', onclick: add })));
    } else {
      card.append(el('p', { class: 'trip-hint', text: '只有建立旅程的人可以勾選。' }));
    }
    updateCount();
  };
  render();
  return card;
}

/* ---------- 筆記、原始資料 ---------- */

function notesCard(trip, canEdit) {
  const ta = el('textarea', {
    class: 'trip-notes', maxlength: 5000,
    placeholder: canEdit
      ? '記下這趟旅程的資訊：航班編號、訂房代號、緊急聯絡電話、旅行心得…'
      : '（沒有筆記）',
  });
  ta.value = trip.notes || '';
  if (!canEdit) ta.readOnly = true;
  const status = el('span', { class: 'trip-counter' });
  const save = el('button', {
    class: 'btn btn-primary btn-small', type: 'button', text: '儲存筆記',
    onclick: async () => {
      try {
        const r = await saveTripField(trip, 'notes', ta.value);
        ta.dataset.dirty = '';
        status.textContent = r.queued ? '已存在這台裝置，連線後同步' : '已儲存 ✓';
      } catch (e) {
        if (e.status === 409) { await resolveNotesConflict(trip, ta, status, e); return; }
        toast(e.message);
      }
    },
  });
  ta.addEventListener('input', () => { status.textContent = '尚未儲存'; ta.dataset.dirty = '1'; });
  return el('div', { class: 'trip-card' },
    el('div', { class: 'trip-card-title', text: trip.conversationId ? '📒 大家的旅遊筆記' : '📒 我的旅遊筆記' }),
    ta,
    trip.notes ? el('div', { class: 'trip-print-only trip-summary', text: trip.notes }) : null,
    canEdit ? el('div', { class: 'trip-form-foot' }, status, save) : null);
}

// 筆記剛被別人改過：問要覆蓋還是載入最新的（載入最新的之前，先把自己寫的複製到剪貼簿，不會白寫）
async function resolveNotesConflict(trip, ta, status, e) {
  const mine = ta.value;
  const overwrite = await confirmModal('筆記剛被修改過', `${e.message}。要用你剛寫的內容覆蓋嗎？選「取消」會載入最新的筆記，你剛寫的會先複製到剪貼簿。`);
  if (overwrite) {
    try {
      await saveTripField(trip, 'notes', mine, { force: true });
      ta.dataset.dirty = '';
      status.textContent = '已儲存 ✓';
    } catch (e2) { toast(e2.message); }
    return;
  }
  await copyText(mine, '你剛寫的筆記');
  ta.dataset.dirty = '';
  await reloadTripDetail(trip.id, { toastText: '已載入最新的筆記；你剛寫的內容在剪貼簿裡，可以再貼上' });
}

function sourceCard(trip) {
  return el('details', { class: 'trip-card trip-source' },
    el('summary', { text: '原始資料' }),
    trip.prefs ? el('p', { class: 'trip-hint', text: `偏好：${trip.prefs}` }) : null,
    el('pre', { text: trip.sourceText || '（無）' }));
}

/* ---------- 更多動作：重新規劃、匯出、分享 ---------- */

async function tripActions(trip) {
  const off = tripsOffline();
  const editable = trip.canEdit && !off;
  const items = [];
  if (editable) {
    items.push({ label: '重新命名', value: 'rename' });
    items.push({ label: '修改行程文字並重新規劃', value: 'edittext' });
    items.push({ label: '補充資料後重新規劃', value: 'addtext' });
    const hidden = trip.plan && trip.plan.hidden ? trip.plan.hidden.length : 0;
    if (hidden) items.push({ label: `還原刪掉的 ${hidden} 個項目（重新規劃）`, value: 'unhide' });
  }
  if (trip.plan) {
    items.push({ label: '匯出／下載／列印…', value: 'export' });
    if (!off) {
      items.push({ label: '加入家庭行事曆', value: 'calendar' });
      items.push({ label: '傳到聊天室', value: 'chat' });
    }
  }
  const owner = trip.isOwner !== undefined ? trip.isOwner : trip.createdBy === state.me.id;
  if (!off && owner) {
    if (trip.conversationId) {
      if (trip.createdBy === state.me.id) items.push({ label: '移回我的個人旅程（聊天室的人就看不到了）', value: 'unmove' });
    } else {
      items.push({ label: '💬 放到聊天室（成員都能一起編輯）…', value: 'move' });
      items.push({ label: trip.shared ? '取消分享（只有自己看得到）' : '分享給所有親友（唯讀，含筆記）', value: 'share' });
    }
    items.push({ label: '刪除這趟旅程', value: 'delete', danger: true });
  }
  if (!items.length) { toast('離線中只能查看'); return; }
  const act = await openSheet(items);
  if (!act) return;
  try {
    if (act === 'rename') {
      const v = await promptModal('旅程名稱', { value: trip.title, maxlength: 60 });
      if (!v) return;
      const data = await tripPatch(trip.id, { title: v, planRev: trip.planRev });
      showTripDetail(data.trip, { keepScroll: true });
      loadTrips().catch(() => {});
    } else if (act === 'edittext') {
      editTripText(trip);
    } else if (act === 'addtext') {
      addTextModal(trip);
    } else if (act === 'unhide') {
      if (!(await confirmModal('還原刪掉的項目', '會依目前的行程文字重新規劃一次，刪掉的項目會再排回來（📌 固定的項目照樣保留）。'))) return;
      const plan = tripClone(trip.plan);
      plan.hidden = [];
      const data = await tripPatch(trip.id, { plan, planRev: trip.planRev });
      await replanTrip(data.trip, {});
    } else if (act === 'move') {
      const convs = (state.convs || []).slice(0, 20);
      if (!convs.length) { toast('還沒有聊天室'); return; }
      const convId = await openSheet(convs.map((c) => ({ label: `💬 ${convTitle(c)}`, value: c.id })));
      if (!convId) return;
      const c = convById(convId);
      if (!(await confirmModal('放到聊天室', `「${trip.title}」會放到「${c ? convTitle(c) : '這個聊天室'}」，聊天室的成員都看得到、都能一起編輯行程、記帳、行李和筆記。`))) return;
      const data = await tripPatch(trip.id, { conversationId: convId });
      toast('已放到聊天室，成員都能一起編輯');
      showTripDetail(data.trip, { keepScroll: true });
      loadTrips().catch(() => {});
    } else if (act === 'unmove') {
      if (!(await confirmModal('移回個人旅程', `「${trip.title}」會變回只有你看得到的旅程，聊天室的成員就看不到、也不能編輯了。`))) return;
      const data = await tripPatch(trip.id, { conversationId: null });
      toast('已移回你的個人旅程');
      showTripDetail(data.trip, { keepScroll: true });
      loadTrips().catch(() => {});
    } else if (act === 'export') {
      exportTrip(trip);
    } else if (act === 'calendar') {
      addTripToCalendar(trip);
    } else if (act === 'chat') {
      shareTripToChat(trip);
    } else if (act === 'share') {
      const data = await tripPatch(trip.id, { shared: !trip.shared });
      toast(data.trip.shared ? '已分享，所有親友都能在旅遊頁看到' : '已取消分享');
      showTripDetail(data.trip, { keepScroll: true });
      loadTrips().catch(() => {});
    } else if (act === 'delete') {
      const forAll = trip.conversationId ? '聊天室的成員也都看不到了。' : '';
      if (!(await confirmModal('刪除旅程', `確定刪除「${trip.title}」？行程、記帳與筆記都會一起刪除。${forAll}`, true))) return;
      await api(`/api/trips/${trip.id}`, { method: 'DELETE' });
      closeTrip();
      loadTrips().catch(() => {});
    }
  } catch (e) {
    if (e.status === 409) { await reloadTripDetail(trip.id, { toastText: `${e.message}，已重新載入，請再改一次` }); return; }
    toast(e.message);
  }
}

async function replanTrip(trip, body) {
  try {
    const data = await api(`/api/trips/${trip.id}/replan`, { method: 'POST', body: { ...body, planRev: trip.planRev } });
    if (state.currentTrip === trip.id) showTripDetail(data.trip);
    toast('已重新規劃');
  } catch (e) {
    if (e.status === 409) await reloadTripDetail(trip.id, { toastText: `${e.message}，已重新載入，請再試一次` });
    else toast(e.message);
  }
  loadTrips().catch(() => {});
}

function addTextModal(trip) {
  const ta = el('textarea', { placeholder: '貼上新的資料（新的訂房、朋友推薦的景點…）', rows: 8, maxlength: MAX_TRIP_TEXT });
  const uploadBtn = el('button', { class: 'btn btn-ghost btn-small', type: 'button' }, icon('upload', 16), ' 上傳文字檔');
  attachTripFileInput(ta, uploadBtn, () => {});
  const close = openModal(el('div', { class: 'modal' },
    el('div', { class: 'modal-title', text: '補充資料' }),
    el('div', { class: 'modal-body' },
      el('p', { text: '新資料會接在原始資料後面，依規則重新排一次（📌 固定的項目、刪掉的項目、改過的主題都會保留）。' }),
      uploadBtn, ta),
    el('div', { class: 'modal-actions' },
      el('button', { class: 'btn btn-ghost', text: '取消', onclick: () => close() }),
      el('button', {
        class: 'btn btn-primary', text: '重新規劃',
        onclick: () => {
          const addText = ta.value.trim();
          if (!addText) return;
          close();
          replanTrip(trip, { addText });
        },
      }))));
}

function tripToText(trip) {
  const p = trip.plan;
  const out = [`✈️ ${trip.title}`];
  const sub = [p.destination, tripDateRange(trip)].filter(Boolean).join(' · ');
  if (sub) out.push(sub);
  if (p.summary) out.push('', p.summary);
  for (const d of p.days) {
    out.push('', `【Day ${d.day}${d.date ? ' ' + fmtTripDate(d.date) : ''}】${d.title}`);
    for (const it of d.items) {
      const time = it.time ? `${it.time}${it.end ? `–${it.end}` : ''} ` : '・';
      out.push(`${time}${TRIP_CAT_EMOJI[it.category] || ''}${it.must ? '⭐' : ''}${it.title}${it.place ? `（${it.place}）` : ''}`);
      const extra = [it.hours ? `營業 ${it.hours}` : '', it.closed ? `${it.closed}公休` : '', it.move || ''].filter(Boolean).join('；');
      if (extra) out.push(`    ${extra}`);
      if (it.note) out.push(`    ${it.note}`);
    }
    if (d.stay) out.push(`🛏️ 住宿：${d.stay}`);
    for (const t of d.tips) out.push(`💡 ${t}`);
  }
  if (p.suggestions.length) out.push('', '【建議與提醒】', ...p.suggestions.map((s) => `・${s}`));
  if (p.packing.length) out.push('', '【行李清單】', p.packing.join('、'));
  if (p.budget) out.push('', '【預算】', p.budget);
  return out.join('\n');
}

async function exportTrip(trip) {
  if (!TR) await loadTripRules().catch(() => {});
  const act = await openSheet([
    { label: '📄 下載文字檔（好讀版）', value: 'txt' },
    { label: '🧩 下載規則文字（可以再匯入）', value: 'rules' },
    { label: '📋 複製規則文字', value: 'copy' },
    { label: '📅 下載行事曆檔 .ics（Google／iPhone 日曆）', value: 'ics' },
    { label: '🖨️ 列印／另存成 PDF', value: 'print' },
  ]);
  if (!act) return;
  if (act !== 'txt' && act !== 'print' && !TR) { toast('規則引擎載入失敗，請連線後再試'); return; }
  if (act === 'txt') {
    let text = tripToText(trip);
    if (trip.notes) text += `\n\n【我的旅遊筆記】\n${trip.notes}`;
    downloadFile(tripFileName(trip, '', 'txt'), '﻿' + text, 'text/plain;charset=utf-8');
  } else if (act === 'rules' || act === 'copy') {
    const text = TR.planToRuleText(trip.plan, { prefs: trip.prefs });
    if (act === 'rules') {
      downloadFile(tripFileName(trip, '（規則）', 'txt'), '﻿' + text, 'text/plain;charset=utf-8');
      toast('已下載。之後在「新增旅程」上傳這個檔案，就會排出一樣的行程');
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
      toast('已複製規則文字');
    } catch {
      const ta = el('textarea', { rows: 12, readonly: 'readonly' });
      ta.value = text;
      const close = openModal(el('div', { class: 'modal' },
        el('div', { class: 'modal-title', text: '規則文字' }),
        el('div', { class: 'modal-body' }, el('p', { text: '這台裝置不能自動複製，請全選後手動複製。' }), ta),
        el('div', { class: 'modal-actions' }, el('button', { class: 'btn btn-primary', text: '關閉', onclick: () => close() }))));
      setTimeout(() => { ta.focus(); ta.select(); }, 50);
    }
  } else if (act === 'ics') {
    if (!trip.plan.days.some((d) => d.date)) { toast('這趟旅程沒有日期，請先寫上出發日期'); return; }
    downloadFile(tripFileName(trip, '', 'ics'), TR.planToIcs(trip.plan, { uid: `trip-${trip.id}` }), 'text/calendar;charset=utf-8');
    toast('已下載行事曆檔：用 Google 日曆「匯入」，或在 iPhone 上點開加入行事曆');
  } else if (act === 'print') {
    setTimeout(() => window.print(), 50);
  }
}

async function shareTripToChat(trip) {
  if (!state.convs.length) { toast('還沒有聊天室'); return; }
  const convId = await openSheet(state.convs.slice(0, 12).map((c) => ({ label: convTitle(c), value: c.id })));
  if (!convId) return;
  let text = tripToText(trip);
  if (text.length > 3900) text = text.slice(0, 3880) + '\n…（完整行程請到「旅遊」頁查看）';
  try {
    await postMessage(convId, 'text', text);
    toast('已傳送到聊天室');
  } catch (e) { toast(e.message); }
}

async function addTripToCalendar(trip) {
  const days = trip.plan.days.filter((d) => d.date);
  if (!days.length) {
    toast('這趟旅程沒有日期，請先「補充資料」寫上出發日期');
    return;
  }
  if (!(await confirmModal('加入家庭行事曆', `會把 ${days.length} 天的行程各加一筆到家庭行事曆（當天早上 8 點提醒），全家都看得到。`))) return;
  let ok = 0;
  for (const d of days) {
    const [y, m, da] = d.date.split('-').map(Number);
    const title = [...`✈️ ${trip.title} D${d.day}｜${d.title}`].slice(0, 60).join('');
    const note = [...d.items.map((it) => it.title).join('、')].slice(0, 200).join('');
    try {
      await api('/api/events', {
        method: 'POST',
        body: { title, date: d.date, time: null, note, remindAt: new Date(y, m - 1, da, 8, 0).getTime() },
      });
      ok++;
    } catch (e) { toast(e.message); break; }
  }
  if (ok) toast(`已加入 ${ok} 筆到行事曆`);
}

/* ---------- 即時更新 ---------- */

// 畫面上有還沒存的輸入（筆記打到一半、正在輸入）：不要直接重畫
function tripDetailDirty() {
  const view = $('trip-view');
  const a = document.activeElement;
  const typing = a && view.contains(a) && (/^(TEXTAREA|SELECT)$/.test(a.tagName) || (a.tagName === 'INPUT' && !/^(checkbox|radio|button)$/.test(a.type)));
  return !!view.querySelector('[data-dirty="1"]') || !!typing;
}

function showTripStale(trip) {
  const body = $('trip-view').querySelector('.trip-body');
  if (!body) return;
  const old = body.querySelector('.trip-stale');
  if (old) old.remove();
  body.prepend(el('div', { class: 'trip-card trip-notice trip-stale' },
    el('span', { text: '🔄 這趟旅程在別的地方更新了' }),
    el('button', {
      class: 'btn btn-primary btn-small', type: 'button', text: '重新載入',
      onclick: () => { if (state.currentTrip === trip.id) showTripDetail(trip, { keepScroll: true }); },
    })));
}

function handleTripsChanged(ev) {
  if (state.tab !== 'trips') return;
  loadTrips().catch(() => {});
  // 正在看的旅程在別台裝置被修改：重新載入（正在編輯表單、輸入到一半時不打斷）
  if (!ev.id || state.currentTrip !== ev.id || !state.tripDetail || $('trip-view').dataset.loading === 'form') return;
  const id = ev.id;
  tripSaveChain.then(() => api(`/api/trips/${id}`)).then((data) => {
    if (state.currentTrip !== id || !state.tripDetail || $('trip-view').dataset.loading === 'form') return;
    if (data.trip.updatedAt === state.tripDetail.updatedAt) return;
    if (tripDetailDirty()) { showTripStale(data.trip); return; }
    showTripDetail(data.trip, { keepScroll: true });
  }).catch((e) => {
    if (!e.offline && state.currentTrip === id) closeTrip();
  });
}

function renderTrips() {
  loadTripRules().catch(() => {});
  updateOfflinePill();
  loadTrips().then(() => {
    const m = location.hash.match(/^#trips\/(\d+)$/);
    if (m && state.currentTrip !== +m[1]) openTrip(+m[1]);
  }).catch((e) => toast(e.message));
}

/* ---------- 離線推播（客戶端） ---------- */

function pushSupported() {
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

function urlB64ToUint8(b64) {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4);
  const base = (b64 + pad).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base);
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
}

async function enablePush() {
  if (!pushSupported()) { toast('這個瀏覽器不支援離線推播'); return false; }
  if (!(await ensureNotifPermission())) return false;
  try {
    const reg = await navigator.serviceWorker.ready;
    const { key } = await api('/api/push/key');
    const sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlB64ToUint8(key),
    });
    await api('/api/push/subscribe', { method: 'POST', body: { subscription: sub.toJSON() } });
    state.pushOn = true;
    localStorage.setItem('cim_push', '1');
    return true;
  } catch {
    toast('無法開啟離線推播（iPhone 需先「加入主畫面」後從主畫面開啟）');
    return false;
  }
}

async function disablePush() {
  state.pushOn = false;
  localStorage.setItem('cim_push', '0');
  try {
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    if (sub) {
      await api('/api/push/unsubscribe', { method: 'POST', body: { endpoint: sub.endpoint } })
        .catch(() => {});
      await sub.unsubscribe();
    }
  } catch {}
}

// 登入後靜默續訂（訂閱可能被瀏覽器輪換）
async function syncPushSubscription() {
  if (!state.pushOn || !pushSupported() || Notification.permission !== 'granted') return;
  try {
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      const { key } = await api('/api/push/key');
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlB64ToUint8(key),
      });
    }
    await api('/api/push/subscribe', { method: 'POST', body: { subscription: sub.toJSON() } });
  } catch {}
}

/* ---------- 管理員：下載聊天備份 ---------- */

// 伺服器每頁最多給約 8MB 的訊息（照片多時一次全拿會超過伺服器記憶體上限）。
// 每一頁轉成一個 Blob 片段，最後組成一個檔案：大檔案交給瀏覽器的 Blob 儲存，
// 不會整份留在網頁的記憶體裡。檔案格式跟以前一樣：
// { exportedAt, users, conversations, members, messages: [...] }，訊息一則一行。
async function downloadBackup() {
  const bar = el('div', { class: 'toast', text: '正在準備備份…' });
  $('toast-root').append(bar);
  try {
    const meta = await api('/api/admin/export');
    const head = { exportedAt: meta.exportedAt, users: meta.users, conversations: meta.conversations, members: meta.members, trips: meta.trips || [] };
    const parts = [JSON.stringify(head).slice(0, -1) + ',"messages":[\n'];
    let after = 0;
    let done = 0;
    for (;;) {
      const page = await api(`/api/admin/export?after=${after}`);
      if (page.messages.length) {
        parts.push(new Blob([(done ? ',\n' : '') + page.messages.map((m) => JSON.stringify(m)).join(',\n')]));
        done += page.messages.length;
        bar.textContent = `備份中… ${done} / ${meta.messageCount} 則`;
      }
      if (page.next == null) break;
      after = page.next;
    }
    parts.push('\n]}\n');
    const blob = new Blob(parts, { type: 'application/json' });
    const day = new Date().toLocaleDateString('sv'); // YYYY-MM-DD（本地日期）
    const a = el('a', { href: URL.createObjectURL(blob), download: `chat-backup-${day}.json` });
    document.body.append(a);
    a.click();
    a.remove();
    // 太早釋放網址的話，有些瀏覽器會把還沒開始的下載取消
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    toast(`備份完成：${done} 則訊息（${(blob.size / 1048576).toFixed(1)} MB）`);
  } catch (e) {
    toast(e.message || '無法下載備份');
  } finally {
    bar.remove();
  }
}

/* ---------- 管理員：成員管理 ---------- */

function manageMembersModal() {
  const rows = [...state.users.values()].filter((u) => !u.disabled).map((u) =>
    el('div', { class: 'row' },
      avatarEl(u, 44),
      el('div', { class: 'row-main' },
        el('div', { class: 'row-name', text: u.displayName + (u.isAdmin ? '　👑 管理員' : '') }),
        el('div', { class: 'row-sub', text: '@' + u.username })),
      u.id !== state.me.id ? el('button', {
        class: 'member-remove member-reset', type: 'button', text: '重設密碼',
        onclick: async () => {
          if (!(await confirmModal('重設密碼', `要幫「${u.displayName}」重設密碼嗎？舊密碼會立即失效，所有裝置都需要用新的臨時密碼重新登入。`))) return;
          try {
            const r = await api(`/api/admin/users/${u.id}/reset-password`, { method: 'POST' });
            close();
            showTempPassword(u, r.tempPassword);
          } catch (e2) { toast(e2.message); }
        },
      }) : null,
      u.id !== state.me.id ? el('button', {
        class: 'member-remove', type: 'button', text: '移除',
        onclick: async () => {
          if (!(await confirmModal('移除成員', `確定將「${u.displayName}」移出聊天室嗎？移除後他將無法再登入（聊天紀錄會保留）。`, true))) return;
          try {
            await api(`/api/admin/users/${u.id}`, { method: 'DELETE' });
            toast('已移除');
            close();
            await loadUsers();
            renderSettings();
            renderFriends();
          } catch (e2) { toast(e2.message); }
        },
      }) : null));
  const close = openModal(el('div', { class: 'modal' },
    el('div', { class: 'modal-title', text: '成員管理' }),
    el('div', { class: 'modal-body' }, el('div', { class: 'member-list' }, rows)),
    el('div', { class: 'modal-actions' },
      el('button', { class: 'btn btn-ghost', text: '關閉', onclick: () => close() }))));
}

function showTempPassword(user, tempPassword) {
  const close = openModal(el('div', { class: 'modal' },
    el('div', { class: 'modal-title', text: `${user.displayName} 的臨時密碼` }),
    el('div', { class: 'modal-body' },
      el('div', { class: 'temp-pass', text: tempPassword }),
      el('p', { text: '請用其他方式（口頭、簡訊）把這組密碼交給他。他用「帳號＋這組密碼」登入後，記得到「設定 → 變更密碼」改成自己的密碼。' }),
      el('p', { text: '這組密碼只會顯示這一次。' })),
    el('div', { class: 'modal-actions' },
      el('button', {
        class: 'btn btn-ghost', text: '複製',
        onclick: async () => {
          try { await navigator.clipboard.writeText(tempPassword); toast('已複製'); } catch { toast('無法複製'); }
        },
      }),
      el('button', { class: 'btn btn-primary', text: '完成', onclick: () => close() }))));
}

/* ---------- 事件綁定與啟動 ---------- */

function bindEvents() {
  $('auth-tab-login').addEventListener('click', () => setAuthMode('login'));
  $('auth-tab-register').addEventListener('click', () => setAuthMode('register'));
  $('auth-form').addEventListener('submit', submitAuth);

  document.querySelectorAll('.nav-btn').forEach((b) =>
    b.addEventListener('click', () => {
      // 自己點底下的「旅遊」：看全部旅程（不是剛剛從聊天室進來的那個聊天室的）
      if (b.dataset.tab === 'trips' && state.tripConv) { state.tripConv = null; if (state.tab === 'trips') renderTripList(); }
      switchTab(b.dataset.tab);
    }));

  $('btn-new-group').addEventListener('click', newGroupModal);
  $('btn-back').addEventListener('click', closeChat);
  $('btn-chat-info').addEventListener('click', chatInfoModal);
  $('btn-load-more').addEventListener('click', loadOlder);
  $('btn-jump').addEventListener('click', jumpToLatest);
  $('btn-send').addEventListener('click', sendText);
  $('btn-emoji').addEventListener('click', togglePicker);
  $('btn-image').addEventListener('click', () => $('file-input').click());

  $('picker-tab-emoji').addEventListener('click', () => {
    $('picker-tab-emoji').classList.add('active');
    $('picker-tab-sticker').classList.remove('active');
    $('picker-emoji').classList.remove('hidden');
    $('picker-sticker').classList.add('hidden');
  });
  $('picker-tab-sticker').addEventListener('click', () => {
    $('picker-tab-sticker').classList.add('active');
    $('picker-tab-emoji').classList.remove('active');
    $('picker-sticker').classList.remove('hidden');
    $('picker-emoji').classList.add('hidden');
  });

  const input = $('input');
  input.addEventListener('input', () => { autoGrow(); notifyTyping(); });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.keyCode !== 229 && !isTouch()) {
      e.preventDefault();
      sendText();
    }
  });
  input.addEventListener('paste', (e) => {
    const file = [...(e.clipboardData?.files || [])].find((f) => /^image\//.test(f.type));
    if (file) { e.preventDefault(); sendImageFile(file); }
  });

  $('file-input').addEventListener('change', (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (file) sendImageFile(file);
  });
  $('avatar-input').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try {
      const dataUrl = await compressImage(file, 192, 70000);
      await patchMe({ avatar: dataUrl });
    } catch (err) { toast(err.message); }
  });

  const scroller = $('msg-scroll');
  scroller.addEventListener('scroll', () => {
    if (nearBottom()) $('btn-jump').classList.add('hidden');
  });
  scroller.addEventListener('dragover', (e) => e.preventDefault());
  scroller.addEventListener('drop', (e) => {
    e.preventDefault();
    const file = [...(e.dataTransfer?.files || [])].find((f) => /^image\//.test(f.type));
    if (file) sendImageFile(file);
  });

  $('viewer').addEventListener('click', () => {
    $('viewer').classList.add('hidden');
    $('viewer-img').src = '';
  });

  $('btn-notif-on').addEventListener('click', async () => {
    const granted = await ensureNotifPermission();
    if (granted && pushSupported()) await enablePush();
    updateNotifBanner();
  });
  $('btn-notif-dismiss').addEventListener('click', () => {
    state.notifDismissed = true;
    localStorage.setItem('cim_notif_dismissed', '1');
    updateNotifBanner();
  });

  // 一鍵加入主畫面
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    state.installPrompt = e;
    updateInstallUi();
  });
  window.addEventListener('appinstalled', () => {
    state.installPrompt = null;
    toast('已加入主畫面 🎉');
    updateInstallUi();
  });
  // 手機鍵盤彈出（可視區縮小）時，讓最新訊息貼齊輸入框上方
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', () => {
      if (state.currentConv && document.activeElement === $('input')) {
        setTimeout(() => scrollToBottom(false), 60);
      }
    });
  }

  $('btn-add-friend').addEventListener('click', addFriendModal);
  $('btn-install').addEventListener('click', doInstall);
  $('btn-install-dismiss').addEventListener('click', () => {
    state.installDismissed = true;
    localStorage.setItem('cim_install_dismissed', '1');
    updateInstallUi();
  });
  updateInstallUi();

  // 搜尋
  $('btn-search').addEventListener('click', () => toggleSearch());
  $('btn-search-close').addEventListener('click', () => toggleSearch(false));
  $('search-input').addEventListener('input', runSearch);

  // 聊天室小工具（待辦清單／行事曆）：面板只有一份，事件在這裡綁一次
  $('tool-tab-shopping').addEventListener('click', () => setToolTab('shopping'));
  $('tool-tab-calendar').addEventListener('click', () => setToolTab('calendar'));
  $('shopping-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const text = $('shopping-input').value.trim();
    if (!text) return;
    $('shopping-input').value = '';
    try { await api('/api/shopping', { method: 'POST', body: { text } }); }
    catch (e2) { toast(e2.message); }
  });
  $('btn-add-event').addEventListener('click', addEventModal);

  // 旅遊行程
  $('btn-new-trip').addEventListener('click', openNewTrip);
  $('btn-new-trip-big').addEventListener('click', openNewTrip);
  window.addEventListener('hashchange', () => {
    if (!state.me) return;
    const m = location.hash.match(/^#trips(?:\/(\d+))?$/);
    if (!m) return;
    if (state.tab !== 'trips') switchTab('trips');
    else if (m[1] && state.currentTrip !== +m[1]) openTrip(+m[1]);
  });

  // 語音訊息
  $('btn-mic').addEventListener('click', startRec);
  $('btn-rec-cancel').addEventListener('click', cancelRec);
  $('btn-rec-send').addEventListener('click', () => finishRec(true));

  // 回覆與公告
  $('btn-reply-cancel').addEventListener('click', clearReply);
  $('pin-banner').addEventListener('click', () => {
    const cache = state.msgCache.get(state.currentConv);
    if (cache && cache.pinned) scrollToMessage(cache.pinned.id);
  });
  $('btn-pin-clear').addEventListener('click', async (e) => {
    e.stopPropagation();
    if (!(await confirmModal('取消公告', '要撤下這則公告嗎？'))) return;
    try {
      await api(`/api/conversations/${state.currentConv}/pin`, {
        method: 'POST', body: { messageId: null },
      });
    } catch (e2) { toast(e2.message); }
  });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      if (state.token && !state.ws) connectWs();
      if (state.currentConv) sendReadIfNeeded(state.currentConv);
    }
  });
  window.addEventListener('focus', () => {
    if (state.currentConv) sendReadIfNeeded(state.currentConv);
  });

  // 旅遊：沒網路也能看存下來的旅程；恢復連線後送出離線時的修改
  window.addEventListener('online', () => {
    updateOfflinePill();
    if (offlineMode) retryOnline(); else flushTripQueue();
    if (state.tab === 'trips') renderTripList();
  });
  window.addEventListener('offline', () => {
    updateOfflinePill();
    if (state.tab === 'trips') renderTripList();
  });
  $('offline-pill').addEventListener('click', () => {
    if (offlineMode) retryOnline(); else flushTripQueue();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushAllPacking();
  });
}

async function boot() {
  injectIcons();
  applyAppearance();
  bindEvents();
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  }
  if (state.token) {
    try {
      const data = await api('/api/me', { timeout: 10000 });
      state.me = data.user;
      state.appInfo = await api('/api/app-info').catch(() => null);
      await enterApp();
      return;
    } catch (err) {
      if (state.token) {
        // 連不上伺服器：有存下來的旅程就先進離線模式（只能看旅程）
        if (err.offline && enterOfflineMode()) return;
        // 其他網路問題（非 401）：稍後重試
        toast(err.message);
      }
    }
  }
  showAuth();
}

boot();
