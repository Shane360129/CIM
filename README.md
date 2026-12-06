# CHAT · 親友專屬聊天室 💙

一個部署在 **Cloudflare** 上、介面仿 **LINE** 的網頁聊天室（App 名稱：**CHAT**，程式庫沿用 CIM）。
專為「上班不能用手機、只能開網頁」的情境設計：你在公司用瀏覽器開網頁，
親友在手機把它「加到主畫面」當 App 用，隨時都能聯絡上你。

| | |
|---|---|
| 💬 **1 對 1 與群組聊天** | 訊息永久保存在你自己的 Cloudflare 帳號裡，換裝置、重新整理都不會消失 |
| ✅ **已讀回條** | 跟 LINE 一樣顯示「已讀」（群組顯示「已讀 N」） |
| ⌨️ **即時體驗** | WebSocket 即時推播、「正在輸入…」提示、新訊息通知與音效 |
| 🖼️ **豐富訊息** | 圖片（自動壓縮）、語音訊息、貼圖、表情符號、收回訊息（24 小時內） |
| 💛 **互動** | 表情回應（對訊息按 ❤️👍）、回覆引用、投票、群組公告置頂、訊息搜尋 |
| 🔔 **離線推播** | 網頁沒開也收得到通知（Web Push，金鑰全自動產生、零設定） |
| 🏠 **家庭小工具** | 全家共用購物清單、家庭行事曆（到時自動提醒所有人） |
| ✈️ **旅遊行程** | 獨立的「旅遊」頁：貼上或上傳文字檔（機票、訂房、想去的景點…），AI 自動排出每日行程與建議；每趟旅程都會保存，可手動修改、記筆記、分享給親友 |
| 🌙 **外觀** | 深色模式（自動／手動）、四段字體大小（長輩友善）、上班低調模式 |
| 🔐 **邀請碼註冊** | 只有拿到邀請碼的親友能註冊；第一位註冊者（你）自動成為管理員，可管理成員 |
| 📝 **我的記事本** | 跟自己聊天，當備忘錄用 |
| 📱 **PWA** | 手機瀏覽器「加入主畫面」後就像原生 App |
| 💸 **免費** | Cloudflare 免費方案即可運行，不需要信用卡 |

---

## 🚀 部署（約 5 分鐘）

兩種方式擇一。共同前提：一個 [Cloudflare 帳號](https://dash.cloudflare.com/sign-up)（免費，不用信用卡）。

> 💡 建議在**自己的電腦**（家裡）部署，公司電腦之後只需要瀏覽器開網址就能用。
> 部署是一次性的動作，之後只有要更新程式時才需要再做。

### 方法 A：用自己的電腦部署

電腦需裝好 [Node.js](https://nodejs.org/)（18 以上）。

```bash
# 1. 下載這個專案
git clone https://github.com/Shane360129/CIM.git
cd CIM

# 2. 安裝工具
npm install

# 3. 登入 Cloudflare（會開瀏覽器讓你授權）
npx wrangler login

# 4. 部署！
npx wrangler deploy
```

Windows 小提醒：如果在 PowerShell 執行 `npm` / `npx` 出現「**因為這個系統上已停用指令碼執行**」，
那是公司或系統的 PowerShell 執行原則擋住了 `.ps1` 捷徑 —— 改開「**命令提示字元（cmd）**」執行
同樣的指令，或把指令改成 `npm.cmd install`、`npx.cmd wrangler deploy` 就能繞過。

### 方法 B：完全用瀏覽器部署（GitHub Actions，零安裝）

公司電腦被限制、不能裝 Node.js？這個方式**從頭到尾只需要瀏覽器**：

1. 登入 [Cloudflare Dash](https://dash.cloudflare.com/) → 進入 **Workers & Pages** 頁一次
   （第一次進入會請你取一個 `*.workers.dev` 子網域名稱，取好就好）。
2. 在 Workers & Pages 首頁右側複製 **Account ID**。
3. 到右上角頭像 → **My Profile → API Tokens** → **Create Token** →
   選 **Edit Cloudflare Workers** 範本 → 建立，複製產生的 token（只會顯示一次）。
4. 回到 GitHub 這個 repo → **Settings → Secrets and variables → Actions** →
   **New repository secret**，新增兩個：
   - 名稱 `CLOUDFLARE_API_TOKEN`，值＝第 3 步的 token
   - 名稱 `CLOUDFLARE_ACCOUNT_ID`，值＝第 2 步的 Account ID
5. 到 repo 的 **Actions** 分頁 → 左側選「**部署到 Cloudflare**」→ **Run workflow**。
   約一分鐘跑完，打開「部署」步驟的紀錄就能看到你的網址。

之後想更新版本，再按一次 Run workflow 即可。

### 部署完成後

你的網址長得像：

```
https://chat.<你的子網域>.workers.dev
```

**不需要**建資料庫、**不需要**設定任何金鑰 —— 所有資料都存在
Worker 附帶的 Durable Object（SQLite）裡；重新部署不會弄丟資料。

---

## 👨‍👩‍👧 開始使用（3 步驟）

1. **你先註冊**：打開網址 → 「註冊」→ 建立帳號。
   第一位註冊的人自動成為**管理員**（在這之前不會有別人能註冊）。
2. **設定邀請碼**：進「設定」→「管理員」→ 輸入一組邀請碼（例如 `family888`）→ 儲存。
   然後點「**複製邀請訊息**」，把網址＋邀請碼傳給親友。
3. **親友註冊**：親友打開網址 → 註冊時輸入邀請碼。
   註冊完系統會**自動幫他們建立與你的聊天室**，一進來就找得到你。

小提醒：

- **公司電腦**：把網頁開著（瀏覽器分頁），有訊息時分頁標題會顯示未讀數
  `(3) CHAT`，也可以開啟桌面通知與音效。
- **親友手機**：用瀏覽器打開網址 → 選單 → 「**加入主畫面**」，
  之後點圖示開啟就是全螢幕 App 體驗。
- **想關閉註冊**：邀請碼清空再按儲存，就沒有人能再註冊（已註冊的不受影響）。

---

## ✈️ 旅遊行程

左側（手機在下方）導覽列的「**旅遊**」是一個獨立頁面，網址是 `…/#trips`，
可以直接加書籤；每趟旅程也有自己的網址（`#trips/編號`）。

1. 按「**新增旅程**」→ 把資料貼進來，或按「**上傳文字檔**」（`.txt`／`.md`，支援 UTF-8 與 Big5，也可以直接拖曳檔案）。
   機票、訂房確認信、想去的景點、朋友推薦…什麼都可以，格式不用整理。
2. 可選填出發日期、天數、旅伴與偏好（例如「帶爸媽、不想走太多路」）。
3. 按「**自動排出每日行程**」，約 30 秒～2 分鐘後就會得到：每日時間表、住宿、當天提醒、
   整體建議（太趕、公休、要預約…）、行李清單與預算建議。

每趟旅程都**存在伺服器上**，之後隨時回來看。在旅程頁可以：

- 點任一項目修改時間／地點／備註，或「＋新增項目」；
- 在「**我的旅遊筆記**」記下航班編號、訂房代號、緊急電話、花費、心得；
- 右上選單：**調整行程**（例如「第三天輕鬆一點」，AI 會在原行程上修改）、補充資料再規劃、
  加入家庭行事曆、傳到聊天室、下載成文字檔、分享給所有親友、刪除。

旅程預設**只有自己看得到**；按「分享給所有親友」後，大家都能在旅遊頁看到（唯讀，含筆記）。

### AI 怎麼來？（三選一，自動判斷）

| 方式 | 設定 | 說明 |
|---|---|---|
| **Cloudflare Workers AI**（預設） | 不用設定 | 使用 Cloudflare 免費額度（每天 1 萬 neurons，大約可規劃十幾二十次） |
| **Claude**（品質最好，建議） | 設定 `ANTHROPIC_API_KEY` | 中文行程、交通與時間安排更細緻；依用量計費（到 [Claude Console](https://platform.claude.com/) 申請 API 金鑰） |
| 基本整理 | — | 上面兩種都不能用時的備案：依「Day 1／第一天／12/20」等標題切分天數，不會給 AI 建議 |

設定 Claude 金鑰：

- **方法 A（自己的電腦）**：`npx wrangler secret put ANTHROPIC_API_KEY`，貼上金鑰即可（不用重新部署）。
- **方法 B（GitHub Actions）**：在 repo 的 Secrets 再新增一個 `ANTHROPIC_API_KEY`，然後重新 Run workflow。

小提醒：

- 每人每天最多請 AI 規劃 40 次，同一時間只能跑一個，避免誤觸。
- Workers AI 一次最多讀前 12,000 字；Claude 可讀完整 30,000 字。
- 若用方法 B 部署時出現與 AI 權限有關的錯誤，請到 Cloudflare 的 API Token 加上
  **Account → Workers AI → Edit** 權限後再跑一次。
- 本機 `npm run dev` 時 Workers AI 需要連到 Cloudflare，請先 `npx wrangler login`。

---

## 🧱 技術架構

```
瀏覽器（前端 SPA，public/）
   │  HTTPS（REST API：登入、傳訊息、已讀…）
   │  WebSocket（即時接收：新訊息、已讀、輸入中…）
   ▼
Cloudflare Worker（src/index.js）── 靜態檔由 Cloudflare Assets 供應
   ▼
ChatServer Durable Object（src/chatserver.js）
   ├─ SQLite 儲存：使用者、聊天室、訊息、已讀進度、邀請碼、旅遊行程
   └─ WebSocket Hibernation：所有線上成員的即時連線
```

設計重點：

- **單一 Durable Object 實例**承載全部狀態。親友規模（數十人）下這是最簡單、
  最一致的架構：沒有分散式競態、免設定 D1/KV/R2、部署零設定。
- **密碼**以 PBKDF2-SHA256（21 萬次迭代＋隨機鹽）雜湊儲存；登入與邀請碼嘗試皆有次數鎖定。
- **Session** 為隨機 token 存伺服器端，60 天未使用自動失效；改密碼會踢掉其他裝置。
- WebSocket 使用 **Hibernation API**，沒人講話時 DO 休眠，幾乎不耗用量。
- 圖片在**瀏覽器端壓縮**成 JPEG（最長邊 1280px、約 450KB 內）後以 data URL 存進資料庫。

### 免費方案夠用嗎？

夠。Workers 免費方案每天 10 萬次請求、Durable Objects（SQLite 版）含 5GB 儲存。
以家人朋友的訊息量（即使天天貼圖傳照片）通常連免費額度的邊都碰不到。

---

## 🛠️ 常用操作

| 想做什麼 | 指令／位置 |
|---|---|
| 本機開發預覽 | `npm run dev` → http://localhost:8787 |
| 部署／更新 | `npx wrangler deploy` |
| 重新產生 App 圖示 | `npm run icons`（改 `scripts/gen-icons.mjs` 配色後執行） |
| 備份聊天資料 | 網頁「設定」→「管理員」→「下載聊天備份」 |
| 換自己的網域 | Cloudflare Dash → Workers → chat → Settings → Domains & Routes |

## 📁 檔案結構

```
wrangler.jsonc        Cloudflare 設定（Worker、Durable Object、靜態資源）
src/index.js          Worker 入口（路由轉送）
src/chatserver.js     聊天伺服器：帳號、訊息、群組、旅程、WebSocket（Durable Object）
src/trips.js          旅遊行程 AI 規劃（Claude → Workers AI → 基本整理）
public/index.html     前端頁面骨架
public/app.js         前端邏輯（登入、聊天、已讀、通知、貼圖…）
public/style.css      LINE 風格樣式（桌面／手機自適應）
public/manifest.webmanifest + sw.js + icons/   PWA（加到主畫面）
scripts/gen-icons.mjs 產生 PNG 圖示的小工具（零相依）
legacy-github-pages/  舊版（GitHub Pages + MQTT 端對端加密版）留存
```

## 🔔 離線推播小抄

在「設定 → 通知 → 離線推播」開啟後，網頁完全關閉也會收到「新訊息」提醒
（內容一律不顯示聊天文字，兼顧隱私與低調）：

- **Android／電腦 Chrome、Edge**：直接開啟即可。
- **iPhone**：iOS 16.4 以上，需先用 Safari「**加入主畫面**」，再從主畫面圖示開啟 CHAT，
  才能開啟離線推播（這是 Apple 的限制）。
- 為避免轟炸，離線推播每人最多每分鐘一則。

## ⚠️ 已知限制

- 沒有語音／視訊通話。
- 傳一般檔案（文件、影片）尚未支援（適合之後掛 Cloudflare R2 再加）。
- 訊息在伺服器上以明文儲存於**你自己**的 Cloudflare 帳號（跟 LINE 一樣是伺服器可讀的模式）；
  若需要端對端加密，`legacy-github-pages/` 裡的舊版是加密的（但無帳號、無歷史訊息）。
- 請遵守你所在公司的網路使用規範。
