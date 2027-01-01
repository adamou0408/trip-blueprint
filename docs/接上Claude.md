# 接上真的 Claude：到電腦前做四件事

大約用到兩個網站和那台放試用網站的電腦。金鑰不要貼到對話、訊息或程式庫。

1. **領每月 200 美元額度**
   打開 claude.ai 的「Settings > Billing」，在「API credits」選一個 Claude Console 組織，按同意。選了以後自己不能換。剛訂閱的要滿七天才能領。
2. **設上限**
   到 [Workspaces](https://platform.claude.com/settings/workspaces) 開一個新的，名字打「旅行藍圖」。再到 [Spend limits](https://platform.claude.com/spending/spend-limits) 選它，Monthly spend limit 設 200。
   「Auto-reload」（自動加值）保持關閉。這樣用完就停，不會多扣錢。
3. **做一把金鑰**
   在 [API keys](https://platform.claude.com/settings/keys) 新增一把，workspace 選「旅行藍圖」，複製起來。它只會出現一次。
4. **放進電腦**
   在放試用網站的那台 Windows 電腦，用平常登入的那個帳戶，按開始，搜尋「環境變數」，打開「編輯您的帳戶的環境變數」，按「新增」：
   - 變數名稱：`TRIP_CLAUDE_KEY`
   - 變數值：貼上金鑰

   存好後把電腦重新開機，再登入 Windows。要登入，網站才會啟動。（網站之後搬到 Render，就填在 Render 後台同名的欄位。）

**怎麼知道好了：** 打開一趟存在雲端的旅行，AI 對話框下面會寫「真的 Claude」。
也可以打開 試用網站的網址後面加 `/api/health` ，看到 `"ai":true` 就是金鑰放好了。

**想停用：** 刪掉那個變數再重新開機，或在 API keys 頁把金鑰停掉。網站會自動換回模擬的，行程不受影響。
