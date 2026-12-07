# 01-1 SECS/GEM 教學｜白話筆記

| 項目 | 內容 |
|---|---|
| 原始教材 | `01-1. 工廠自動化-半導體機台通訊規範與開發平台-SECS_GEM教學_(Security C).pdf`（42 頁） |
| 講師／日期 | 周宗賢｜2021/07/20 編撰，2024/03/13 增修（新增名詞說明） |
| 課程目的 | 讓學員了解工廠內與機台溝通的語言 |
| 機密等級 | ASE Confidential / Security-C（本筆記請比照保管） |

**標記說明**　`p.N`＝原 PDF 第 N 頁｜**補充**＝教材沒寫、為了幫助理解加上的業界通用知識（考試與實務仍以教材和講師為準）｜**留意**＝教材中容易看錯或前後不一致的地方

---

## 30 秒看懂

1. 工廠想讓電腦（**Host**）自動跟機台（**Equipment**）對話：問狀態、送配方、叫它開始、聽它回報。
2. 為了讓不同廠牌的機台都「講同一種話」，SEMI 協會訂了一組標準，由下往上四層：
   **怎麼連線**（SECS-I／HSMS）→ **一句話怎麼寫**（SECS-II）→ **什麼情況該講哪句**（GEM）→ **300mm 全自動廠的進階規則**（GEM 300）。
3. 每句話都有編號 **SxFy**（例如 S1F13）。F 是奇數＝先開口的那句，偶數＝回覆。
4. 機台身上有七種可以被讀或被控制的東西：SV、DV、EC、CE、Recipe、RCMD、Alarm。
5. Host 可以自己設定「哪個事件發生時，機台要附上哪些資料」，這叫 **Dynamic Event Report**，是實務上最重要的資料蒐集方式。

> 補充：「Host」是指工廠端跟機台對話的那支程式。在廠內，扮演 Host 的通常是 **EAP**（見 01-6 p.13 的架構圖：機台 ←SECS/GEM→ EAP）。

---

## 1. 為什麼要做機台通訊（p.4–8）

### 1.1 產業背景（p.5）

300mm 世代開始，整個半導體業把工廠系統「標準化」：機台對外的資料格式（Data format）、介面（Interface）都有共同規範，機台才能直接接上 MES 等工廠系統。圖中央那台 Production equipment 對外的通訊就是 **SECS-I/II、GEM、HSMS**。投影片列的關鍵字：Data format、Interface、MachType。

### 1.2 誰需要、想要什麼（p.6）

| 角色 | 想達成的事 |
|---|---|
| 生產製造人員 | 達成生產目標、生產排程、生產自動化、提昇產能、減少 MO（錯誤操作） |
| 製程工程人員 | 提升良率、解決製程問題、管控配方與參數、製程參數即時監控 |
| 設備工程人員 | 提升設備妥善率、預先診斷機台問題、異常即時通知、機台狀態即時監控 |
| 管理人員 | 產能利用率、生產管理、生產報表資訊 |
| 客戶 | 產品生產進度、按時收到貨品、品質保障、生產歷程查詢 |

圖下方列出支撐這些需求的系統：**MES／ECS／RMS**（生產自動化）、**FDC**、**APC**。這些系統要能運作，前提都是「拿得到機台的資料、下得了指令」，這就是機台通訊的價值。

> 補充：MES＝Manufacturing Execution System（製造執行系統，管批號、站點、進出站）；RMS＝Recipe Management System（配方管理系統）；FDC＝Fault Detection and Classification（異常偵測與分類）；APC＝Advanced Process Control（先進製程控制）。ECS 教材沒有展開，一般指 Equipment Control System（設備控制系統）。

### 1.3 一批貨要做對，機台端要把關什麼（p.7）

| 要確認的事 | 對應的檢查點 |
|---|---|
| 機台收到的是正確的產品 | Load Complete（上料完成） |
| 選到正確的配方名稱 | PP Select |
| 配方內容正確 | PP Body Check |
| 機台常數設定正確 | EC Check |
| 生產中各項配方參數正確 | Process Data Collection |

整條流程：**Load Complete →（PP Select／PP Body Check／EC Check）→ Start Process → Process Data Collection → Process End → Unload Complete**

> 補充：PP＝Process Program，就是配方（Recipe）。「PP Body」是配方的內容本體。

### 1.4 Host 與機台實際怎麼一來一往（p.8）

| 順序 | 誰先開口 | 內容 | 白話 |
|---|---|---|---|
| 1 | 機台（主動） | 事件回報：Load Completed | 「貨放好了」 |
| 2 | Host（主動），機台被動回答 | EC 上傳至 Host | 「把你的設定值給我看」 |
| 3 | Host | 配方傳送至機台 | 「這批要用這份配方」 |
| 4 | Host | 遠端命令 PP-SELECT | 「選這個配方」 |
| 5 | Host | 遠端命令 Start | 「開始做」 |
| 6 | 機台 | 事件回報：Process Start | 「我開始了」 |
| 7 | Host（可多次） | 狀態資料查詢 | 「現在溫度多少？」 |
| 8 | 機台 | 事件回報：Process End | 「做完了」 |
| 9 | 機台 | 事件回報：Unload Completed | 「貨拿走了」 |

Host 的上面還有 MES：Host 把機台回報的結果往上報，也把 MES 的指示往下傳。

**這一頁的重點**：對話只有兩種方向——
- **Host 主動、機台被動**：查詢資料、下命令、傳配方。
- **機台主動**：事件回報、警報回報。

---

## 2. 四個關鍵名詞與分層（p.9–14）

| 名詞 | 全名 | 一句話 |
|---|---|---|
| SEMI | Semiconductor Equipment and Materials International（補充） | 訂這些標準的國際協會 |
| SECS | SEMI Equipment Communications Standard | 半導體設備通訊標準 |
| HSMS | High Speed SECS Message Services | 用網路（TCP/IP）傳 SECS 訊息的方式 |
| GEM | Generic Equipment Model | 通用設備模型：規定機台該有哪些標準行為 |

SEMI 的標準涵蓋很多領域（設備自動化硬體與軟體、Facility、安全、平面顯示、氣體、材料、微影、Packaging、製程化學品、矽材料與製程控制…），這門課只談其中的 **Equipment Automation Software**（設備自動化軟體，p.11 紅框）。

### 2.1 分層圖（p.13，最重要的一張）

由上往下看，越下面越接近「線路」：

| 層 | 標準（年份） | 教材說明 | 白話比喻（補充） |
|---|---|---|---|
| 300mm（GEM 300） | E39、E40、E87、E90、E94…（1995） | 提昇產能（產品混合生產）、支援自動物料搬運系統、Load Port 及 FOUP 行為標準化、支援先進製程所需的配方調整能力、記錄產品生產歷史資料 | 全自動化工廠的加強版劇本 |
| GEM | E30（1992） | 規範常用的 SECS 訊息、規範標準的操作及訊息傳遞程序、**著重於通用設備的相容性** | 標準對話劇本：什麼場合講哪句 |
| SECS-II | E5（1982） | 著重於各種訊息的封包方式，滿足所有不同應用的需求 | 語言的文法與單字 |
| SECS-I ／ HSMS | E4（1980）／E37（1994） | 著重於訊息的傳送能力；SECS-I 走 RS232，HSMS 走 TCP/IP | 電話線路：老式專線 vs 網路 |

> 留意：**SECS-I 和 SECS-II 不是「第一版、第二版」**，而是上下兩層：SECS-I 管「怎麼傳」，SECS-II 管「傳的內容怎麼寫」。HSMS 取代的是 SECS-I（傳輸層），SECS-II 的內容完全不用改。

### 2.2 更細的協定分層（p.14）

| 屬於 | 細層 |
|---|---|
| 應用（AP／GEM／300mm） | User application program |
| SECS-II | Conversations（對話）／Message Formats（訊息格式）／Data Item Formats（資料項目格式） |
| SECS-I ／ HSMS | Transaction（交易）／Message（訊息）／Block（區塊）／Physical（實體線路） |

### 2.3 GEM 300 標準家族（p.12）

圖中最底層是黃色的 **E37.1 HSMS-SS** 與 **E4 SECS-I**，上面一層橘色 **E5 SECS-II**，再上面是粉紅色 **E30 GEM** 與一整排灰色的 GEM 300 標準。左側 **E84** 對接「自動物料搬運」，其餘對接「主控制器」。

> 補充（各編號大致在管什麼，了解即可）：
>
> | 編號 | 教材縮寫 | 管什麼 |
> |---|---|---|
> | E84 | EPIO | 機台 Load Port 與自動搬運設備交接載具時的訊號握手 |
> | E87 | CMS | 載具（Carrier／FOUP）進出與 ID 確認 |
> | E90 | STS | 追蹤每片基板在機台內的位置與狀態 |
> | E40 | PM | Process Job：哪些產品用哪份配方加工 |
> | E94 | CJM | Control Job：管理多個 Process Job 的順序 |
> | E39 | OSS | 以「物件」方式存取資料的通用服務 |
> | E116 | EPT | 機台效能／稼動追蹤 |
> | E109 | RAPM | 光罩與光罩盒管理 |
> | E142 | SM | 基板 Map 資料 |
> | E42／E53／E58 | RMS／ERS／ARAMS | 配方管理／事件回報／可靠度與稼動統計 |

---

## 3. HSMS：用網路線連上機台（p.15–17）

### 3.1 基本觀念（p.16）

- HSMS＝**H**igh Speed **S**ECS **M**essage **S**ervices。
- 用來取代 SECS-I，但跑在 TCP/IP 上。
- 對 SECS-II 與 GEM 的應用**功能上沒有任何改變**（只是換了一條更快的線路）。

兩個角色：

| 角色 | 做什麼 | 通常是誰 |
|---|---|---|
| **Active** | 主動去連線 | Host |
| **Passive** | 等別人來連 | 機台（Equipment） |

設定時：**Host 端要設定機台的 IP 與 Port；機台端要提供自己的 IP 與 Port**。

> 留意：p.16 的圖把 Active 標成「Server」、Passive 標成「Client」，這裡的 Server／Client 指的是工廠角色（Host 電腦是伺服器，機台是它服務的對象），旁邊雲朵的說明也是「Host 設定 client（機台）的 IP 與 Port」。如果你學過網路程式，要注意這和 TCP 的習慣說法剛好相反：在 TCP 層面，Passive 是開著 Port 等人連的一方，Active 是主動撥過去的一方。**記「Active＝主動撥電話、Passive＝等電話」最不會錯。**

### 3.2 連線三步驟（p.17 下方圖）

1. **TCP 連線**：Active 送 Connect → Passive 回 Accept。（電話接通）
2. **Select**：Active 送 `Select.req` → Passive 回 `Select.rsp`。（「我們正式開始講 SECS」）
3. **傳資料**：一方送 Primary Message → 對方回 Reply。

> 補充：接通之後雙方會定期互送 `Linktest.req／Linktest.rsp`，像「你還在嗎？／在」的心跳。01-2 p.24 的模擬器 log 裡就看得到。

### 3.3 Timeout（逾時）設定（p.17 上方表）

| 代號 | 名稱 | 典型值 | 白話（補充） |
|---|---|---|---|
| T3 | Data message reply timeout | 45 秒 | 我問了一句，對方 45 秒內沒回，就當作這次失敗 |
| T5 | Connect Separation Timeout | 10 秒 | 連線失敗後，隔多久才再試一次 |
| T6 | Control Transaction Timeout | 10 秒 | Select、Linktest 這類控制訊息等回覆的時限 |
| T7 | Not Selected Timeout | 10 秒 | TCP 接通了卻遲遲沒做 Select，多久後斷線 |
| T8 | Network Timeout | 10 秒 | 一則訊息傳到一半卡住，最多等多久 |

- T1、T2、T4 是 SECS-I（RS232）才用的，HSMS-SS 用不到。
- 投影片用紅框強調 **T3** 以及 **T6、T7**（旁邊註記「機台端」）。

> 留意：01-2 p.21 模擬器畫面上的預設值是 T3=45、T5=10、**T6=5**、T7=10、**T8=5**，和這頁的「典型值」略有不同。這些值本來就可以設定，實務上以機台規格書與廠內規範為準。

---

## 4. SECS-II：一句話怎麼寫（p.18–26）

### 4.1 訊息編號 SxFy（p.22）

- **Stream**（S）：話題的大分類。
- **Function**（F）：這個分類裡的第幾種訊息。
- Function 是**奇數**，稱為 **Primary Message**（先開口的那句），例：S1F1。
- Function 是**偶數**，稱為 **Secondary Message**（回覆），例：S1F2。
- **回覆的 Function ＝ 原訊息的 Function ＋ 1**，例：S1F1 ↔ S1F2、S6F11 ↔ S6F12。
- **W-bit**（Wait）：標示這句話需不需要對方回覆。

> 補充：一問一答合起來叫一個 **Transaction**（交易）。

### 4.2 Stream 一覽（p.19–20）

●＝投影片特別標記、最常用的。有 ● 的七個 Stream，白話說明出自 p.20；其餘是名稱的直譯。

| Stream | 名稱 | 白話 | 常用 |
|---|---|---|---|
| S1 | Equipment Status | Host 主動查詢機台資訊 | ● |
| S2 | Equipment Control and Diagnostics | 控制／改變機台功能 | ● |
| S3 | Material Status | 物料狀態 | |
| S4 | Material Control | 物料控制 | |
| S5 | Exception Handling | 機台異常（Alarm）回報／管理 | ● |
| S6 | Data Collection | 機台主動回報資料 | ● |
| S7 | Process Program Management | 製程配方的傳送／管理 | ● |
| S8 | Control Program Transfer | 控制程式傳送 | |
| S9 | System Errors | 通訊異常 | ● |
| S10 | Terminal Services | 終端機服務（在機台螢幕顯示文字、操作員回話） | ● |
| S11 | Host File Services | 已刪除 | |
| S12 | Wafer Mapping | 晶圓圖 | |
| S13 | Data Set Transfers | 資料集傳輸 | |
| S14 | Object Services | 物件服務 | |
| S15 | Recipe Services | 配方服務 | |
| S16 | Processing Management | 加工管理（投影片在這一帶標註「GEM 300」） | |
| S17 | Equipment Control and Diagnostics | 設備控制與診斷 | |

另外 **Function 0（SxF0）** 代表「結束／取消這次交談」。

**編號誰可以用（p.19 下方）**

| 範圍 | 歸屬 |
|---|---|
| Stream 0 全部 Function；Stream 1–63 的 Function 0–63；Stream 64–127 的 Function 0 | SEMI 保留 |
| Stream 1–63 的 Function 64–255；Stream 64–127 的 Function 1–255 | 使用者可自訂 |

### 4.3 訊息裡的資料長什麼樣（p.21、p.24）

一則訊息的內容由**資料項目**（Data Item）組成，可以用 **List**（清單）一層包一層，就像資料夾裡再放資料夾。

寫法：`<型別 [個數] 值>`

| 型別代號 | 意思 |
|---|---|
| `L` | List（清單，裡面可以再放別的項目） |
| `A` | ASCII 文字 |
| `B` | Binary（二進位） |
| `J` | JIS-8（日文字元） |
| `I1` `I2` `I4` `I8` | 有號整數（1、2、4、8 bytes） |
| `U1` `U2` `U4` `U8` | 無號整數（1、2、4、8 bytes） |
| `F4` `F8` | 浮點數（4、8 bytes） |
| `Boolean` | 布林（True／False） |

p.21 用 S2F35（Link Event Report）示範「清單包清單」，整理成結構如下：

```
S2F35  Link Event Report
<L 2
  <DATAID>              這次設定的編號
  <L a                  「可變長度」清單：要設定幾個事件就有幾項
    <L 2
      <CEID>            哪一個事件
      <L b              這個事件要帶哪些報告（也是可變長度）
        <RPTID>
      >
    >
  >
>.
```

投影片特別提醒：這種「執行時才決定有幾項」的可變長度清單，在 GEM 的資料蒐集情境裡大量使用。

### 4.4 SML：把訊息寫成人看得懂的文字（p.23、p.25、p.26）

- **SML＝SECS Message Language**，GW Associates 發展出來、用來描述 SECS-II 訊息的通用寫法。
- 和 SEMI 標準文件的寫法類似，但**更精確、更規則**；設備手冊裡很常見。
- 格式：**`SxFy W items.`**

| 部分 | 意思 |
|---|---|
| `SxFy` | Stream 與 Function 編號 |
| `W` | W-bit（要對方回覆） |
| `items` | SECS-II 資料項目 |
| `.` | 句點，代表這則訊息定義結束 |

**範例（p.25）**

```
主動端送：S1F1 .                 Are You There Request（你在嗎？）沒有帶資料

被動端回：S1F2                   On Line Data（我在）
          <L 2
            <A "PS5500">         機型
            <A "001122">         軟體版本
          >.
```

```
主動端送：S1F3                   Selected Equipment Status Request
          <L 3                   「請給我這 3 個狀態變數的值」
            <I1 0x05>
            <I1 0x07>
            <I1 0x09>
          >.

被動端回：S1F4                   Selected Equipment Status Data
          <L 3                   照順序回 3 個值
            <F4 0.45546>
            <F4 5.34435>
            <F4 4.45279>
          >.
```

**SEMI 標準寫法 vs SML（p.26，以 S5F1 警報回報為例）**

| SEMI 標準文件 | SML |
|---|---|
| `S5,F1 Alarm Report Send (ARS)`，內容 `L,3`：1. ALCD　2. ALID　3. ALTX | `S5F1 [W] <L[3] <B [1] ALCD> <U4 ALID> <A [1..40] ALTX> >.` |

SML 多寫出了每個項目的**型別與長度**，所以更精確。

> 補充：ALCD＝警報代碼（發生或解除、類別），ALID＝警報編號，ALTX＝警報文字。

### 4.5 實際 log 怎麼讀（p.22）

```
S1F13 W  (Sent)  CommRequest      <L[2] <A[5] 'Quartet'> <A[9] 'Version 1'>>   機型、軟體版本
S1F14    (Rcvd)  CommRequestAck   <L[2] <B 00> <L[0]>>                         00＝接受
** Communications Established **                                               通訊建立
S1F1 W   (Sent)  AreYouThere
S1F2     (Rcvd)  OnlineData       <L[0]>
** Online **                                                                   上線
```

白話：先用 **S1F13／S1F14「建立通訊」**，再用 **S1F1／S1F2「確認在線」**。這也是每次連線的開場白。

> 補充：這段 log 裡回覆的訊息名稱都帶 `_Host`（CommRequestAck_Host、OnlineData_Host），代表回覆來自 Host，也就是這段 log 是站在機台那一側錄的。

---

## 5. 機台身上的七種「資源」（p.27–28）

「烤箱比喻」一欄是為了幫助理解加的例子（補充）。

| 縮寫 | 全名 | 教材說明 | 烤箱比喻 | 誰主動 |
|---|---|---|---|---|
| **SV** | Status Variable | 機台的狀態變數，如溫度、壓力、流量、數量 | 目前爐溫、目前壓力 | Host 隨時可以問 |
| **DV** | Data Value | 附加在事件報表（event report）內的資料，事件發送時隨報表一併送到 Host | 「剛剛是哪個門被打開」 | 跟著事件送出，事件當下才有意義 |
| **EC** | Equipment Constant | 與配方無關的機台參數設定值，操作人員與 Host 都可以設定 | 通訊逾時秒數這類「設定選單」裡的值 | Host 可讀可改 |
| **CE** | Collection Event | 機台的事件；機台主動通知 Host 發生了什麼 | 烘烤開始、烘烤結束、門開了 | 機台主動 |
| **PP／Recipe** | Process Program | 機台的製程配方；單一製程的機台只要提供 Process Program 當配方即可 | 「150°C 烤 60 分鐘」這份食譜 | Host 上傳、下載、選用 |
| **RCMD** | Remote Command | 遠端命令控制機台 | 遙控器上的 START、STOP | Host 主動 |
| **AL** | Alarm | 機台的異常；機台主動通知 Host | 過溫警報 | 機台主動 |

**SV、DV、EC 三者合稱「V」（Variable，變數）**（p.27 紅框）。它們各自有編號（SVID、DV 的 ID、ECID），統稱 **VID**。

### DV 的經典例子：Load Port 事件（p.28）

題目：某設備有 2 個 Load Port（LP1、LP2），每個 Port 有 4 個事件（Ready to Load、Load Complete、Ready to Unload、Unload Complete）。該回報幾個事件？

| 做法 | 事件數 | 怎麼知道是哪個 Port |
|---|---|---|
| 方法一：獨立事件 | 8 個（LP1 四個＋LP2 四個） | 事件本身就分 Port；各 Port 有自己的 SV（TagID1、TagID2） |
| 方法二：共用事件 | 4 個 | 事件報告裡多帶一個 **DV「PTN」（Port 編號）**，說明這次是哪個 Port |

→ 這就是 DV 的用途：**同一個事件被多個來源共用時，用 DV 說明「這一次是誰」。**

---

## 6. GEM：標準對話劇本（p.29–35、p.40）

### 6.1 GEM 在做什麼（p.30）

- 規範標準的操作及訊息傳遞程序
- 定義**什麼場合該使用什麼 SECS-II 訊息**
- 定義必需的 data items 及 variable data items
- 著重於通用設備的相容性

結果是「元件製造商（工廠）與設備供應商雙方都得到經濟效益」。

> 補充：SECS-II 只規定「句子怎麼寫」，沒規定「什麼時候該講哪句」。沒有 GEM 的話，每家設備商的用法都不同，Host 程式就得一台一台客製。有了 GEM，工廠的程式可以重複使用，設備商做一次就能賣給所有工廠。

### 6.2 GEM 功能總覽（p.31）

「白話」欄為補充說明。粗體是投影片特別加粗的項目。

| 區塊 | 功能（常用訊息） | 白話 |
|---|---|---|
| 地基 | SECS-I／HSMS | 線路先接通（圖上的「喂？Connected?」） |
| 基本 | Establish Communications（S1F13） | 接通後第一句：「我們開始通訊吧」 |
| 基本 | Control、On-line Identification（S1F1、S1F17…） | 確認對方在線、切換 On-line／Off-line |
| 基本 | Error Messages（S9） | 聽不懂或逾時時的錯誤回報 |
| 基本 | Spooling（S6F23、S2F43） | 斷線時機台先把訊息存起來，恢復後補送 |
| 資料蒐集 | **Event Notification**（S6F11） | 事情發生時機台主動通知 |
| 資料蒐集 | **Dynamic Event Report Configuration**（S2F33、S2F35） | Host 自訂事件要帶哪些資料 |
| 資料蒐集 | Status Data Collection（S1F3、S1F11） | Host 主動問狀態 |
| 資料蒐集 | **Trace Data Collection**（S2F23、S6F1） | 每隔固定時間自動回報一次，像定時抄錶 |
| 資料蒐集 | Variable Data Collection（S6F19） | Host 指名要某一份報告的內容 |
| 資料蒐集 | Limit Monitoring（S6F11、S2） | 數值超出上下限時通知 |
| 控制 | Remote Control（S2F41、S2F49） | 遠端命令：開始、停止… |
| 控制 | Equipment Constants（S2） | 讀寫機台設定值 |
| 控制 | Process Program（Recipe）Management（S7、S15） | 配方的上傳、下載、查詢 |
| 其他 | Alarm Management（S5F1）、Clock | 警報回報、對時 |
| 其他 | Material Movement（S6F11） | 物料進出機台的事件 |
| 其他 | Equipment Terminal Services（S10） | 在機台螢幕顯示文字、操作員回話 |
| 其他 | Equipment Processing State（S6F11） | 機台製程狀態改變時通知 |

### 6.3 Control State：Host 能管到什麼程度（p.32）

Control State Model 定義了 **Host 和設備之間的合作層次**，也規定**操作員**在不同層次可以做的事。

| 狀態 | 教材說明 | 白話 |
|---|---|---|
| **ON-LINE／REMOTE** | 最高層級，Host 可以在最大範圍內控制設備 | Host 全權遙控 |
| **ON-LINE／LOCAL** | 中間層級，Host 可以完整取得資訊，但對設備運作的影響受到限制 | Host 看得到，主控權在現場操作員 |
| **OFF-LINE** | 最低層級，設備不受 Host 控制，只提供非常有限的資訊 | 機台「不理」Host |

**注意（p.32）**：設備在 OFF-LINE 時，Host 送來的 Primary Message 除了 **S1F13** 或 **S1F17** 之外，設備一律回 **SxF0**。

> 補充：所以實務上看到機台一直回 F0，第一件事先查它是不是在 OFF-LINE。

### 6.4 Processing State：機台自己的製程狀態（p.33）

- Process State Model 用來描述設備的運作行為。因為它和設備本身高度相關，**GEM 不規定**設備一定要有哪些狀態。
- 但設備**必須**把自己的行為寫成文件。
- 每一次狀態轉換**必須**送出事件告知主機，並提供兩個狀態變數：**ProcessState**（現在狀態）與 **PreviousProcessState**（前一個狀態）。

範例狀態圖：`INIT → IDLE → SETUP → READY → EXECUTING`，中途可進入 `PAUSE`；SETUP／READY／EXECUTING／PAUSE 合稱 PROCESSING ACTIVE。

> 留意：p.33 寫「每一個狀態變換（Transaction）」，這裡指的是狀態的「轉換」（Transition），不要和 4.1 提到的「一問一答＝Transaction」搞混。

### 6.5 Dynamic Event Report：讓 Host 決定事件要帶什麼資料（p.34–35、p.40）

**先分清楚三種編號**

| 編號 | 是什麼 | 誰決定 | 比喻 |
|---|---|---|---|
| **VID** | 一筆資料（SV、DV、EC 的編號總稱） | 機台手冊 | 表單上的一個欄位 |
| **RPTID** | 一份報告，裡面列了幾個 VID | **Host 自訂** | 一張表單 |
| **CEID** | 一個會發生的事件 | 機台手冊 | 「什麼時候要交表單」 |

**三個動作**

| 動作 | 訊息 | 白話 |
|---|---|---|
| Define Report | S2F33 | 設計表單：報告 201 要包含哪些 VID |
| Link Event Report | S2F35 | 把表單綁到事件：事件 2021 發生時要交報告 201 |
| Enable Event | S2F37 | 打開這個事件的通知開關 |

之後事件一發生，機台就送出 **S6F11**（裡面有 CEID、綁定的報告、各變數的值），Host 回 S6F12。

**完整流程（p.34）：先清乾淨，再重建**

| 步驟 | 動作 | 訊息 |
|---|---|---|
| 1 | Disable All Event（關掉所有事件） | S2F37 |
| 2 | UnLink All Event Report（解除所有連結） | S2F35 |
| 3 | Delete All Report（刪掉所有報告） | S2F33 |
| 4 | Define All Report（定義報告） | S2F33 |
| 5 | Link All Event Report（連結事件與報告） | S2F35 |
| 6 | Enable All Event（啟用事件） | S2F37 |

> 補充：為什麼要先清？因為機台會記住上一次的設定。Host 重新連線時先全部清掉再重設，才能確保機台上的設定和 Host 以為的一致。

**p.35 的定義整理**

- Dynamic Event Report Configuration 讓 **Host 決定它要看到什麼資料**，適用於事件回報、Trace 資料回報、指定變數查詢、上下限監控。
- 它提供：Host 自訂／刪除報告；Host 把報告連結到指定事件或解除連結。
- VID 的集合＝所有 SVID、ECID 與 DV 的 ID 的聯集。

**範例（p.40）：同一個事件，帶的資料可以不一樣**

情況 A：事件 2021 只連結報告 201，報告 201 的內容是 VID 1009（TransferState）。

```
S6F11
<L 3
  <U2 94>                DATAID
  <U4 2021>              CEID：發生的是 2021 號事件
  <L 1                   報告清單（這次 1 份）
    <L 2
      <U2 201>           RPTID：201 號報告
      <L 1
        <U1 3>           TransferState = 3
      >
    >
  >
>.
```

情況 B：報告 201 的內容改成 VID 1201（PortNo），再多連結一份報告 204（VID 1009 TransferState、VID 1314 CarrierID）。

```
S6F11
<L 3
  <U2 94>                DATAID
  <U4 2021>              CEID：同一個事件
  <L 2                   這次帶 2 份報告
    <L 2
      <U2 201>           RPTID 201
      <L 1
        <U1 2>           PortNo = 2
      >
    >
    <L 2
      <U2 204>           RPTID 204
      <L 2
        <U1 3>           TransferState = 3
        <A "CID0001">    CarrierID
      >
    >
  >
>.
```

→ **事件帶什麼資料，完全由 Host 的設定決定，機台只是照辦。**（以上兩段依 p.40 改寫，把可變長度清單的個數直接寫出來，方便閱讀。）

> 留意：p.40 右上角寫的「PRTID=204」是 RPTID 的筆誤。

---

## 7. 怎麼讀機台手冊的變數表（p.36–39）

這四頁是某台機台 SECS/GEM 手冊的截圖，示範「手冊長什麼樣」。

| 頁 | 表 | 內容舉例 | 看懂重點 |
|---|---|---|---|
| p.36 | SVID（Status Variables） | 500 MDLN 機型名稱、502 SOFTREV 軟體版本、503 ALARMSET 目前發生中的警報清單、512 Clock 機台時鐘、513 SpoolCountActual 目前暫存的訊息數 | 欄位：編號、名稱、說明、格式（ASCII、U4、LIST…） |
| p.37 | VID（Data Variables） | 100 AlarmID 最近變化的警報、101 PPChangeName 被新增／編輯／刪除的配方名、103 PPChangeStatus（1＝新增、2＝編輯、3＝刪除） | DV 是「事件發生當下才有效」的資料 |
| p.38 | ECID（Equipment Constants） | 800 EstablishCommunicationsTimeout、801 MaxSpoolMessages、802 MaxSpoolTransmit、803 OverwriteSpool | EC 是機台的設定值 |
| p.39 | CEID（Collection Events） | 3 OperatorCommandIssued、10 ECChange、11 HostCommandAccepted、14 ControlStateLocal、15 ControlStateRemote、16 EquipmentOffline、17 MessageRecognition | 最右欄是建議搭配的變數（例如 ECChange 建議帶 DV 2052、2053） |

兩個重點：

1. **這些編號每台機台都不一樣**，一定要查那台機台自己的手冊。
2. p.39 原文提到：機台出廠時**預設沒有設定任何報告**，要由 Host 依需求設定——這正是 6.5 那套流程存在的原因。

---

## 8. 容易混淆的地方

| 容易混淆 | 釐清 |
|---|---|
| SECS-I vs SECS-II | 不是新舊版本，是不同層：一個管傳輸、一個管內容 |
| HSMS vs SECS-II | HSMS 取代的是 SECS-I；SECS-II 內容不變 |
| Active／Passive vs Server／Client | Active＝主動去連（通常是 Host）；Passive＝等連線（通常是機台） |
| SV vs DV | SV 隨時可查；DV 只在事件當下有效，跟著事件報告送出 |
| SV vs EC | SV 是「現在的狀態」；EC 是「設定值」 |
| CE vs Alarm | 都是機台主動通知；CE 是一般事件，Alarm 是異常 |
| Report vs Event | Event 是「什麼時候」；Report 是「帶哪些資料」；兩者要靠 Link 綁在一起 |
| ON-LINE／LOCAL vs REMOTE | 都能取得資訊；只有 REMOTE 時 Host 能全權控制 |

---

## 9. 自我檢查

1. SECS-I 和 SECS-II 是第一版和第二版嗎？
2. 看到 S6F12，它是回覆哪一句？誰回給誰？
3. Host 通常是 Active 還是 Passive？誰要設定誰的 IP？
4. T3 是什麼？典型值是多少？
5. Host 送 S1F3 給機台，機台卻回 S1F0，最可能的原因是什麼？
6. SV 和 DV 差在哪裡？
7. 想讓機台在某個事件發生時自動附上指定的資料，Host 要依序送哪三種訊息？
8. `<L 2 <A "PS5500"> <A "001122">>` 是什麼意思？
9. 為什麼每次重新連線都要先 Disable、UnLink、Delete，再重新 Define、Link、Enable？

### 參考答案

1. 不是。SECS-I 管「怎麼傳」（RS232），SECS-II 管「訊息內容怎麼寫」，是上下兩層。
2. 回覆 S6F11（事件報告）。S6F11 由機台送出，所以 S6F12 是 Host 回給機台。
3. 通常 Host 是 Active（主動去連）、機台是 Passive。Host 端要設定機台的 IP 與 Port。
4. 資料訊息的回覆逾時；典型值 45 秒。
5. 機台在 OFF-LINE。此時除了 S1F13、S1F17 之外，機台一律回 SxF0。
6. SV 隨時有效、Host 隨時可查；DV 只在事件發生當下有效，跟著事件報告送出。
7. S2F33 定義報告 → S2F35 把報告連結到事件 → S2F37 啟用事件。
8. 一個含 2 個項目的清單，兩個項目都是 ASCII 文字（在 S1F2 裡代表機型與軟體版本）。
9. 機台會記住上次的設定；先清掉再重設，才能確保機台上的設定和 Host 以為的一致。

---

## 參考資料（p.41）

SEMI E4、E5、E37、E37.1、E30；另列有 secs.tw、secs.itri.org.tw、semi.org、tsia.org.tw 等網站。
