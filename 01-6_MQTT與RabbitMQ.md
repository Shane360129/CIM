# 01-6 Message oriented Middleware 簡介（MQTT 與 RabbitMQ）｜白話筆記

| 項目 | 內容 |
|---|---|
| 原始教材 | `01-6. 工廠自動化-半導體機台通訊規範與開發平台-Message_oriented_middleware_簡介_(Security C).pdf`（27 頁） |
| 講師／日期 | 周宗賢｜2024/03/26 |
| 課程目的 | 說明廠內常用的系統橋接能力 |
| 機密等級 | ASE Confidential / Security-C（本筆記請比照保管） |

**標記說明**　`p.N`＝原 PDF 第 N 頁｜**補充**＝教材沒寫、為了幫助理解加上的通用知識｜**留意**＝教材中容易看錯的地方

教材範例中出現的主機名稱、IP、工號屬於廠內資訊，本筆記一律改用 `<...>` 代替。

---

## 30 秒看懂

1. 前幾份教材講「怎麼從機台拿到資料」；這份講**資料拿到之後，怎麼在各系統之間傳遞**。
2. 做法：系統之間不直接互相呼叫，而是透過一個**中間人**（Broker）轉交訊息。這類軟體叫 **Message-Oriented Middleware**（訊息導向中介軟體）。
3. 教材介紹兩套：
   - **MQTT**：很輕量，像「訂閱頻道」。誰訂了這個主題，誰就收得到。
   - **RabbitMQ**：功能比較多，像「郵局＋信箱」。信會先放進信箱排隊，等收件人來拿。
4. 廠內用法：EAP 電腦 ↔ MQTT ↔ FA Server ↔ MES／資料庫；另外用 RabbitMQ 把大量資料排隊寫進資料庫。

---

## 1. 為什麼需要中間人（補充）

假設 EAP 要把資料交給 MES、資料庫、監控程式。如果讓 EAP 直接一個一個去呼叫：

- 對方當機或變慢，EAP 就跟著卡住。
- 每多一個要資料的系統，EAP 就要改一次程式。

改成透過 Broker：

- EAP 只管把訊息交給 Broker，交完就可以去忙別的（**解耦**）。
- 對方暫時忙不過來，訊息可以先排隊（**緩衝**）。
- 新系統想要資料，自己去訂閱就好，EAP 不用改（**容易擴充**）。

---

## 2. MQTT 與 RabbitMQ 比較（p.4）

| 比較項目 | MQTT | RabbitMQ |
|---|---|---|
| 定位 | IoT（物聯網） | Message-oriented（訊息導向） |
| 傳遞模式 | Pub-sub（發布／訂閱） | Point to point（點對點）＋ Pub-sub |
| Message queues（訊息佇列） | ✗ | ✓ |
| Powerful message routing（強大的訊息路由） | ✗ | ✓ |
| LVQs（Last-Value-Queues，保留最後一筆值） | ✓ | ✗ |
| 使用者舉例 | Facebook | NASA（Nebula 雲端運算）、Google |

> 補充：嚴格來說 MQTT 是一種「通訊協定」，RabbitMQ 是一套「Broker 軟體」，兩者不是同一個層級的東西。教材的 MQTT 部分，Broker 軟體用的是 mosquitto。這張表可以理解成「MQTT 這種做法」對「RabbitMQ 這套產品」。
>
> LVQ 的意思是：Broker 幫每個主題記住「最後一筆值」，新的訂閱者一連上就能馬上拿到。p.10 範例程式 `Publish(...)` 的最後一個參數 `retain` 設為 `true`，就是在使用這個功能。

---

## 3. MQTT（p.5–13）

### 3.1 基本資料（p.6）

- 全名 **Message Queuing Telemetry Transport**（訊息佇列遙測傳輸）。
- 是機器對機器（M2M）／物聯網用的連線協定，設計成**極度輕量**的發布／訂閱訊息傳輸方式。
- 1999 年由 IBM 的 Andy Stanford-Clark 博士與 Arcom（現 Eurotech）的 Arlen Nipper 發明。
- MQTT 3.1.1 版在 2014 年 10 月 29 日成為 OASIS 標準。

### 3.2 四個角色

| 角色 | 是什麼 | 比喻（補充） |
|---|---|---|
| **Publisher** | 發布訊息的人 | 發公告的人 |
| **Subscriber** | 訂閱訊息的人 | 追蹤公告的人 |
| **Topic** | 主題；訊息發到哪、訂閱哪 | 公佈欄的欄位名稱 |
| **Broker** | 負責轉交的中介軟體（MQTT Broker） | 管理公佈欄的人 |

運作方式（p.6）：

1. Client 訂閱（subscribe）某個 Topic。
2. Publisher 把訊息送到該 Topic。
3. 所有訂閱該 Topic 的 Client 都會收到每一則訊息。

重點：**Publisher 和 Subscriber 互相不認識**，中間只靠 Topic 名稱對上。

### 3.3 誰在用（p.7）

Facebook Messenger（手機 App）、Amazon IoT（AWS）、Intel Edison 模組、英國鐵路號誌控制系統（IECC）、EVRYTHNG（IoT 平台）等。

### 3.4 服務品質 QoS（p.10–11）

| QoS | 名稱 | 教材說明 | 比喻（補充） |
|---|---|---|---|
| 0 | At most once 最多一次 | 只負責傳送，傳送過後就不管資料的傳送情況 | 平信：寄了就算，可能掉 |
| 1 | At least once 至少一次 | 確認資料交付 | 掛號：一定送到，但可能重複 |
| 2 | Exactly once 正好一次 | 保證資料交付成功 | 保證送到且只送一次，手續最多、最慢 |

### 3.5 安裝（p.8–9）

- 範例軟體：**mosquitto**（開放原始碼）。裝完就同時具備 Publish、Subscribe、Broker 三種功能。
- **配合資安政策，要使用 2.0.14 以上的版本。**
- 確認安裝：開命令提示字元進到安裝路徑，輸入 `mosquitto status` 查看版本。
- 重開電腦後，到工作管理員的「服務」頁確認 mosquitto（Mosquitto Broker）是「執行中」。

> 留意：p.9 的截圖裡，`mosquitto status` 其實先印出一行 `Error: Unknown option 'status'`，然後才顯示版本與說明。也就是說 `status` 不是正式的選項，只是剛好會帶出版本資訊。看得到版本號就達到目的了。
>
> 補充：mosquitto 2.0 之後預設只接受本機連線。如果要讓別台電腦連進來，需要在設定檔另外設定監聽的 Port 與驗證方式；連不上時可以先往這個方向查。

### 3.6 用指令收發訊息（p.10–12）

```
發布：mosquitto_pub.exe -h <Broker主機> -t "<主題>" -m "<訊息>"
訂閱：mosquitto_sub.exe -h <Broker主機> -t "<主題>"
```

| 參數 | 意思 |
|---|---|
| `-h` | Broker 的主機名稱或 IP |
| `-t` | Topic（主題） |
| `-m` | Message（訊息內容，發布時才需要） |

**p.12 的實作示範**

```
視窗一（訂閱）：mosquitto_sub.exe -h <Broker IP> -t "/PUB/Student/#"
視窗二（發布）：mosquitto_pub.exe -h <Broker IP> -t "/PUB/Student/<工號A>" -m "Msg from <工號A>"
視窗二（發布）：mosquitto_pub.exe -h <Broker IP> -t "/PUB/Student/<工號B>" -m "Msg from <工號B>"
```

結果：視窗一依序印出兩則訊息。

> 補充：Topic 用 `/` 分層，像資料夾路徑。`#` 是萬用字元，代表「這一層以下全部」，所以訂閱 `/PUB/Student/#` 就能收到所有學員發的訊息。另一個萬用字元 `+` 只代表「一層」。
>
> 留意：p.10 的發布範例主題寫 `"/ASEKHMQTTServer"`，p.11 的訂閱範例寫 `"/ASEKH/MQTTServer"`，兩者差了一個斜線，是不同的主題。**主題要完全對得上（或用萬用字元涵蓋）才收得到**；自己練習時發布和訂閱請用同一個主題。

### 3.7 用程式收發訊息（p.10–11）

引用 `M2Mqtt.Net.dll`：

| 動作 | 方法 | 重點 |
|---|---|---|
| 連線 | `client.Connect(clientId)` | 先建立與 Broker 的連線 |
| 發布 | `MqttClient.Publish(topic, message, qosLevel, retain)` | 訊息要先轉成 byte 陣列 |
| 訂閱 | `MqttClient.Subscribe(topics, qosLevels)` | 可一次訂閱多個主題，各自指定 QoS |

教材範例：發布用 QoS 0（at most once）、retain 為 true；訂閱用 QoS 2。

### 3.8 廠內應用實例（p.13）

```
EQP <--SECS/GEM--> EAP PC <--MQTT--> FA Server <--WebService--> MES
                                               <--DB Connect--> DB
```

| 區塊 | 內容 |
|---|---|
| EQP | 機台，用 SECS/GEM 與 EAP 溝通 |
| EAP PC | 上面跑著 EAP、Application-1、Application-2，以及一個**本機 Broker（127.0.0.1）** |
| FA Server（NLB） | Web service agent、**MQTT Cluster**、SQL Daemon、RabbitMQ agent |
| 後端 | MES（走 WebService）、DB（走 DB Connect） |

白話：

- 同一台 EAP PC 上的幾支程式，彼此透過本機 Broker 交換訊息（127.0.0.1 就是「本機」）。
- EAP PC 再透過 MQTT 和 FA Server 上的 MQTT Cluster 互通。
- FA Server 上的代理程式負責跟 MES、資料庫打交道，EAP 不必自己去連。

> 補充：FA＝Factory Automation。NLB＝Network Load Balancing，多台伺服器分擔流量，其中一台故障時服務不中斷。Cluster（叢集）也是同樣的目的。

---

## 4. RabbitMQ（p.14–24）

### 4.1 郵局比喻（p.16）

投影片用一組圖說故事：寄件人把信交給郵局 → 郵局分信 → 郵差送信 → 收件人收到。RabbitMQ 做的就是郵局的工作。

### 4.2 特色（p.17）

- 支援多種語言：Python、.NET、Java、C、PHP、AJAX 等。
- 支援多種作業系統：Windows、Linux／Unix、Mac OS X。
- 易用性、擴展性、可用性高。
- 是多個系統之間數據交換的溝通橋樑。

### 4.3 四個角色（p.18）

| 代號 | 名稱 | 教材說明 | 郵局比喻 |
|---|---|---|---|
| **P** | Producer | 數據的發送方 | 寄件人 |
| **X** | Exchange | 訊息交換；指定訊息依照規則，指派路由到指定佇列 | 分信中心 |
| （紅色長條） | Queue | 訊息佇列；每個訊息都會被投入到一個或多個佇列 | 信箱 |
| **C** | Consumer | 數據的接收方 | 收件人 |

流程：**Producer → Exchange → Queue → Consumer**。其中 Exchange 和 Queue 都在 Broker（伺服器）裡面。

### 4.4 Exchange 的三種分信規則（p.15）

| 類型 | 怎麼分 | 白話（補充） |
|---|---|---|
| **Direct** | 依 Binding Key 完全符合 | 指名寄給某個信箱 |
| **Topic** | 依 Routing Pattern 比對（圖例：`eu.de.*`、`us.#`） | 依主題樣式比對，符合的信箱都收到 |
| **Fanout** | 全部都送 | 廣播：綁在上面的每個信箱各收一份 |

### 4.5 和 MQTT 最大的差別（補充）

- **有信箱（Queue）**：收件人不在線上時，信會留在信箱裡等他，不會不見。
- **可以多人分工**：好幾個 Consumer 接同一個 Queue 時，每封信只會交給其中一個人處理，大家分攤工作量。這就是比較表裡的「Point to point」。
- **分信規則多**：這就是比較表裡的「Powerful message routing」。

### 4.6 安裝（p.19–21）

1. **先裝 Erlang**。RabbitMQ 是用 Erlang 這個程式語言寫的，所以要先裝，而且**要注意兩者的版本搭配**（p.19 右下有版本對照表）。
2. 再裝 RabbitMQ（官方網站下載）。
3. 設定環境變數：`ERLANG_HOME` 指向 Erlang 的安裝路徑（依實際版本與路徑而定），並把 Erlang 的 `bin` 與 RabbitMQ 的 `sbin` 加進 `Path`。

**確認安裝（p.20）**

- 開命令提示字元進到 RabbitMQ 安裝路徑的 `sbin`，輸入 `rabbitmqctl status`，看到一串執行中的元件清單就是正常。
- 如果出現錯誤：檢查 `C:\Windows\.erlang.cookie` 和 `C:\Users\<你的帳號>\.erlang.cookie` 這兩個檔案的**內容是否一致**；不一致就用其中一個覆蓋另一個。

> 補充：這個 cookie 像是通關密語。管理指令和 RabbitMQ 服務要拿著同一組密語才能互相溝通，所以兩個檔案內容必須相同。

**管理介面（p.21）**

- 輸入 `rabbitmq-plugins enable rabbitmq_management` 啟用管理套件。
- 用瀏覽器開 `http://127.0.0.1:15672/`，預設帳號密碼是 guest。
- 進去後有 Overview、Connections、Channels、Exchanges、Queues、Admin 等分頁，可以直接看到每個佇列裡排了多少訊息。

> 補充：guest 是眾所周知的預設帳號，只適合在自己電腦上練習；正式環境請依公司資安規定建立帳號。

### 4.7 用程式收發訊息（p.22–23）

引用 `RabbitMQ.Client.dll`。教材用的是官方最基本的 Hello World 範例。

**發送（BasicPublish）**

| 步驟 | 做什麼 |
|---|---|
| 1 | 建立連線（ConnectionFactory，指定 HostName） |
| 2 | 建立 channel |
| 3 | 宣告佇列 `QueueDeclare(queue: "hello", ...)` |
| 4 | 把文字轉成 byte 陣列 |
| 5 | `BasicPublish(exchange: "", routingKey: "hello", body: ...)` 送出 |

**接收（BasicConsume）**

| 步驟 | 做什麼 |
|---|---|
| 1–3 | 同上：連線、建立 channel、宣告同一個佇列 `"hello"` |
| 4 | 建立 consumer，並寫好「收到訊息時要做什麼」（Received 事件） |
| 5 | `BasicConsume(queue: "hello", autoAck: true, consumer: ...)` 開始接收 |

> 補充：範例裡 `exchange` 是空字串，代表使用預設的 Exchange，它會直接把訊息送到名稱等於 `routingKey` 的佇列，所以訊息會進到 `hello` 這個佇列。`autoAck: true` 表示訊息一送到就視為處理完成；如果希望處理失敗時能重新派送，要改成自己手動確認。

### 4.8 廠內應用實例：New SQLDaemon 架構（p.24）

圖上的說明：**來源＝Bumping EAP，目的＝Oracle DB**。

| 角色 | 是誰 |
|---|---|
| **Producer（P）** | 各廠區的 EAP 等程式（圖例列出 CIT、aGEMtalk…） |
| 橋接程式 | **TibcoToRabbitMQ**：把原本走 Tibco 的訊息轉進 RabbitMQ |
| Broker | 兩台 RabbitMQ 主機組成 **Cluster（叢集）** |
| **Consumer（C）** | 各廠區 AP 主機上的 **RabbitMQToSQL** 程式（圖上分為 Bumping、WBG、A3、MTL 四組，每組兩台） |
| 目的地 | 資料庫（SQL Server、Oracle） |
| 監控 | Rabbit Monitor、Tibco Monitor |

白話：EAP 產生的資料不是直接寫進資料庫，而是先當成訊息丟進 RabbitMQ 排隊，再由專門的 Consumer 程式把訊息一筆一筆寫進資料庫。

> 補充：這樣做的好處——資料庫一時變慢或維護時，訊息會留在佇列裡等，不會遺失，EAP 也不會被拖住；資料量變大時，多開幾個 Consumer 就能加快寫入。Tibco 是另一套商用的訊息中介軟體；從圖上看，走 Tibco 的訊息是透過橋接程式轉進 RabbitMQ。

---

## 5. 什麼時候用哪一個（補充整理）

| 情境 | 比較適合 |
|---|---|
| 裝置多、訊息小、只要即時通知 | MQTT |
| 想讓新加入的訂閱者馬上拿到最新狀態 | MQTT（保留最後一筆值） |
| 訊息不能掉，接收方不在線上時也要留著 | RabbitMQ（佇列） |
| 多支程式分攤處理同一批工作 | RabbitMQ（多個 Consumer 接同一個佇列） |
| 要依複雜規則把訊息分送到不同地方 | RabbitMQ（Exchange 路由） |

這也對應了教材的兩個廠內實例：EAP 與伺服器之間的即時訊息走 MQTT；大量資料排隊寫資料庫走 RabbitMQ。

---

## 6. 自我檢查

1. 什麼是 Message-Oriented Middleware？一句話說明。
2. MQTT 的 Publisher、Subscriber、Topic、Broker 各是什麼？
3. QoS 0、1、2 各代表什麼？
4. 教材要求 mosquitto 使用哪個版本以上？為什麼？
5. 訂閱 `/PUB/Student/#` 可以收到發到 `/PUB/Student/A001` 的訊息嗎？為什麼？
6. RabbitMQ 的 Exchange 和 Queue 各負責什麼？
7. 為什麼裝 RabbitMQ 之前要先裝 Erlang？
8. `rabbitmqctl status` 出錯時，教材建議先檢查什麼？
9. 廠內 MQTT 架構圖中，EAP PC 上 Broker 的位址是什麼？代表什麼意思？
10. New SQLDaemon 架構裡，Producer 和 Consumer 各是誰？資料最後到哪裡？

### 參考答案

1. 系統之間不直接互相呼叫，而是透過中間的 Broker 轉交訊息的軟體。
2. Publisher 發布訊息；Subscriber 訂閱訊息；Topic 是主題，雙方靠它對上；Broker 是居中轉交的中介軟體。
3. 0＝最多一次（送了就不管）；1＝至少一次（確認交付）；2＝正好一次（保證交付成功）。
4. 2.0.14 以上；配合資安政策。
5. 可以。`#` 是萬用字元，代表這一層以下全部。
6. Exchange 依規則決定訊息要送到哪些佇列；Queue 存放訊息，等 Consumer 來取。
7. RabbitMQ 是用 Erlang 寫的，而且要注意兩者版本的搭配。
8. 檢查 `C:\Windows` 和使用者資料夾下的兩個 `.erlang.cookie` 檔內容是否一致。
9. 127.0.0.1，也就是本機。代表同一台 EAP PC 上的程式先透過本機 Broker 互通，再和 FA Server 的 MQTT Cluster 連接。
10. Producer 是 EAP 等程式；Consumer 是 RabbitMQToSQL 程式；資料最後寫進資料庫（SQL Server、Oracle）。

---

## 參考資料（p.26 Appendix A）

mosquitto 官方的 `mosquitto_pub`、`mosquitto_sub` 指令說明；RabbitMQ 官方 .NET 教學（tutorial one）；educba 的 RabbitMQ vs MQTT 比較文章。
