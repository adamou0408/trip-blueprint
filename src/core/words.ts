export const AGE_WORD = { adult: '大人', elder: '長輩', kid: '小孩' } as const
/** 還沒接上真的東西的地方。換成真的就從這裡拿掉。 */
export const SIMULATED: { what: string; now: string; real: string; /** 存到伺服器的旅行已經是真的 */ local?: true; /** 伺服器接上真的 Claude 之後就是真的 */ ai?: true }[] = [
  { what: 'AI 對話', now: '只認得幾種說法', real: 'Claude', ai: true },
  { what: 'AI 先填草稿', now: '入境規定是查好的，景點借用範例，行程照規則排', real: 'Claude 上網查', ai: true },
  { what: '看截圖和網頁', now: '文字照規則拆、地圖連結讀得到名字；截圖用範例示範，網頁還讀不到', real: 'Claude 看圖、讀網頁' },
  { what: '交通和住宿的選項', now: '示範的名字和價格，不算進花費', real: 'Claude 上網查，附來源', ai: true },
  { what: '省錢建議', now: '只用手上查好的房價和票價估', real: 'Claude 上網查這趟的價格' },
  { what: '怎麼移動的推薦', now: '照距離、人數、長輩小孩和月份判斷；票價只有台北、東京、京都', real: 'Claude 查班次、票價和末班車', ai: true },
  { what: '每一餐的店', now: '虛構的店名和價格，不算進花費；評價點出去看', real: 'Claude 上網查，附來源', ai: true },
  { what: '下雨、累了怎麼改', now: '照規則，從行程裡的備案和景點挑', real: 'Claude 看現場狀況提議' },
  { what: '邀請家人', now: '在這支手機上切換身分', real: '存到雲端就能傳連結', local: true },
  { what: '分享連結', now: '只能在這裡預覽', real: '存到雲端就能傳連結', local: true },
  { what: '手機提醒', now: '只畫出樣子', real: '真的通知' },
  { what: '登入、換手機', now: '只存在這支手機', real: '存到雲端就能用號碼接上另一台；正式登入之後再做', local: true },
  { what: '各國資料、節慶日期', now: '2027-01-01 的草稿', real: '定期重查' },
]
export const WISH_WORD = { food: '美食小吃', city: '城市逛街', culture: '古蹟老街', nature: '山和湖', sea: '海邊', snow: '看雪滑雪', park: '遊樂園', animal: '看動物', spa: '溫泉放鬆' } as const
export const COST_NAME = { food: '吃飯', wear: '衣物', stay: '住宿', move: '交通', ticket: '門票', other: '其他' } as const
/** 食衣住行，一個字就認得 */
export const COST_CHAR = { food: '食', wear: '衣', stay: '住', move: '行', ticket: '玩', other: '雜' } as const
