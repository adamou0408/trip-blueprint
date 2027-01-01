# 旅行藍圖

從挑國家到出門前確認，一站一站把旅行排好的手機網站。範例旅程都是虛構的。沒接伺服器時，資料只存在使用者的瀏覽器。

```sh
npm install
npm run dev
```

一個指令試用（網頁、伺服器、資料庫一起，需要 Node 22）：

```sh
npm ci
npm run try
```

打開 http://localhost:3000 ，範例旅程可以直接點。要存到伺服器，就在首頁填終端機顯示的測試通行碼。資料放在 `.data/`，刪掉就重來。`PORT` 可以換埠號；要讓同一個網路的手機也能開，加上 `HOST=0.0.0.0`。Windows 也能用。

正式接上伺服器：先用 `server/setup.sql` 開資料庫和帳號，再 `npm run build`，設定 `DATABASE_URL` 和 `TEST_CODE` 後 `npm start`。Render 的設定在 `render.yaml`。

接上真的 Claude：伺服器設定環境變數 `TRIP_CLAUDE_KEY`（Claude API 金鑰），重新啟動。沒有設定就是模擬的 AI，其他都一樣。用量記在 `ai_usage`，每月 200 美元、每人每天 5 美元，到了就換回模擬的。

各國資料是 2027-01-01 的草稿，尚未確認，出發前請查官方網站。
