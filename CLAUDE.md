# CIM

親友用的網頁聊天室（Cloudflare Workers + Durable Objects）。沒有打包工具，`public/` 裡的檔案直接部署。

## 開發規則

1. 新功能在自己的分支做，commit 訊息用中文。
2. 不能弄壞現有聊天功能。改到既有檔案（app.js、chatserver.js、index.js、index.html、style.css、sw.js、wrangler.jsonc）時，回報改了哪些函式、為什麼。
3. 遵守現有 CSP；不用 CDN、不用打包工具；要加任何函式庫先問我，並放進專案內。
4. 測試方法：wrangler dev，兩個瀏覽器（一般視窗＋無痕視窗）登入兩個帳號。手機用瀏覽器開發者工具的手機模擬，能的話用真手機連區網測。
5. 部署前一定先問我。資料庫結構變更要有轉移方式（開新的 SCHEMA_V 版本），不能清掉現有聊天資料。
6. 不確定的事先問我，不要自己猜。

## 補充

- 雲端工作階段只能推被指定的分支，以當次指定的為準。
- 家族牧場、晴耕谷已在 2026-12-08 移除（資料庫 SCHEMA_V34 刪掉牧場的表、wrangler 遷移 v3 刪掉 FarmRoom）；要查舊程式請看這之前的 git 歷史。
