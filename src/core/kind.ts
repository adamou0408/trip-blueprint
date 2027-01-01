/** 從名字猜是哪一種事：吃、移動、住、休息、討論，其他都是去玩。 */
export const guess = (t: string) => (/餐|吃|市場|夜市/.test(t) ? 'food' : /火車|飛|搭|開車|機場|公車|車站|回家|出發|入境|領行李/.test(t) ? 'move' : /入住|退房|旅館|民宿|住處/.test(t) ? 'stay' : /休息|午睡/.test(t) ? 'rest' : /明天|家長會/.test(t) ? 'chat' : 'main')
