'use strict'
function ticker(k){
 const s=g.market.stocks[k],a=s.prices
 return s.price/(a.at(-2)||s.price)-1
}
function tickerPill(x){
 return `<b class="${x>=0?'good':'bad'}">${x>0?'+':''}${ratio(x,2)}</b>`
}
function portfolioPanel(){
 const x=positions(),m=g.market,f=g.fund,r=tradeRoom()
 return `<div class="banner"><small>投资资产 · 含联营权益</small><b>${money(x.value,2)}</b><small>累计投资盈亏 ${profit(x.gain)}　持仓浮盈 ${profit(x.unrealized)}</small></div>`+
 stat([['股票市值',money(x.equity,2)],['债券市值',money(x.bonds,2)],['累计分红 | 票息',money(f.dividends,2)+' | '+money(f.interest,2)],['已实现价差',profit(f.realized)]])+
 group('市场与可用资金',line('基准年利率',ratio(m.annual,2))+line('经济景气',Math.round(m.business*100))+line('楼市指数',Math.round(m.property*100))+line('电价指数',Math.round(m.energy*100))+line('剩余股权额度',money(r.equity,2))+line('固定收益可买',money(r.bonds,2))+line('累计交易费用',money(f.fees,2))+'<p>指数以 100 为基准。交易后预留未来一年工程款、现金缓冲和短期亏损，每次买入后股票和联营权益合计不得超过扣除借款及一年工程款的资金净额的 32%。</p>')+
 Reinvest.shortcut()+action('持仓与现金压力试算','riskPlan()')+ventureRows()+subhead('股权市场',tag('模拟行情'))+
 issuers.map((a,k)=>{
  const s=m.stocks[k],h=f.shares[k]
  return `<button class="row quote" onclick="stockDesk(${k})"><div class="grow"><b>${a.name}</b><small>${h?'持仓 '+money(s.price*h.qty,2):a.sector}</small></div>${s.prices.length>1?curve(s.prices.slice(-24),ticker(k)>=0?'#098071':'#c34f36',93):''}<div class="right"><strong>¥${s.price.toFixed(2)}</strong><small>${tickerPill(ticker(k))}</small></div>${ico('next',14)}</button>`
 }).join('')+
 subhead('固息债券',btn('认购','bondDesk()','link'))+
 (f.bonds.length?f.bonds.slice().sort((a,b)=>a.end-b.end).map(b=>`<button class="row" onclick="bondHolding(${b.id})"><div class="grow"><b>${dateOf(b.end)} 到期</b><small>面额 ${money(b.face,2)} · 票息 ${ratio(b.coupon,2)}</small></div><div class="right">${money(bondValue(b),2)}<small>${profit(bondValue(b)-b.face)}</small></div>${ico('next',14)}</button>`).join(''):'<p>暂无债券。可以用闲置资金建立分批到期的债券组合。</p>')+
 note('虚构公司与证券，价格随模拟月份变化。估值会下跌，股息也可能停派。投资损失由集团承担。','blue')
}
function tradeHistory(){
 const f=g.fund
 dlg('投资流水',line('已实现价差（费前）',profit(f.realized))+line('股息与利息',money(f.dividends+f.interest,2))+line('手续费',money(f.fees,2))+
 '<h3>证券交易 · 最近 100 笔</h3>'+(f.trades.length?f.trades.map(([m,n,amt,net])=>`<div class="line"><span>${esc(n)}<small>${dateOf(m)}</small></span><b class="right">${profit(amt)}<small>净价差 ${profit(net)}</small></b></div>`).join(''):'<p>尚未买卖证券。</p>')+'<p>价差扣除本笔费用，含每次买入时单列的费用。分红和利息见每月结算单。</p>')
}
function orderEntry(type,id,available){
 const max=Math.floor(available*100)/100
 return `<label for="capitalAmount">金额（亿元） · 可买 ${money(max,2)}</label>
 <div class="flex"><input id="capitalAmount" type="number" min="0.01" max="${max}" inputmode="decimal" step=".01" value="${Math.min(10,max)}" oninput="orderPreview('${type}',${id})">
 ${btn('上限',"$('capitalAmount').value="+max+";orderPreview('"+type+"',"+id+")",'light shrink')}</div>
 <div id="orderPreview"></div>
 ${btn('核对订单',"reviewOrder('"+type+"',"+id+")",'gold wide')}`
}
function orderPreview(type,id){
 const value=+$('capitalAmount').value
 const fee=value*(type==='bond'?.0002:.001)
 $('orderPreview').innerHTML=!Number.isFinite(value)||value<=0||value>+$('capitalAmount').max?note('金额需大于零，且不超过可买额度。'):
  line('预计交易费用',money(fee,2))+line('成交后现金',money(g.cash-value-fee,2))+
  (type==='bond'?line('月票息',money(value*bondRate(id)/12,2))+line('到期收回本金',money(value,2)):line('购入股数',num(value/g.market.stocks[id].price*1e8)+' 股'))
}
function stockDesk(k){
 play(false)
 const a=issuers[k],s=g.market.stocks[k],h=g.fund.shares[k]
 const history=s.prices.slice(-36)
 dlg(a.name+' · '+a.sector,`<div class="ticker"><strong>¥${s.price.toFixed(2)}</strong>${tickerPill(ticker(k))} ${tag(s.stress>.55?'偿付承压':s.eps<0?'亏损':'经营中')}</div>
 ${history.length>1?curve(history,ticker(k)>=0?'#08786e':'#cc5231',85)+'<small>'+dateOf(g.month-history.length+1)+' 至 '+dateOf(g.month)+' · 每月收盘价</small>':''}`+
 note(a.why,'blue')+stat([['模拟每股年收益','¥'+s.eps.toFixed(2)],['市盈率',s.eps>0?(s.price/s.eps).toFixed(1)+' 倍':'亏损'],['上月每股股息','¥'+s.div.toFixed(4)],['负债率假设',pct(a.leverage)]])+
 (h?'<h3>集团持仓</h3>'+line('持仓市值',money(h.qty*s.price,2))+line('每股成本','¥'+(h.basis/h.qty).toFixed(3))+line('未实现盈亏',profit(h.qty*s.price-h.basis))+exitChoices('sell',k):'')+
 '<h3>按当前价买入</h3>'+orderEntry('buy',k,tradeRoom().equity)+'<p>买卖各收千分之一交易费。模拟按金额成交，允许碎股，收益按实际成交量计算。</p>')
 orderPreview('buy',k)
}
function exitChoices(type,k){
 return '<div class="flex">'+[.25,.5,1].map(x=>btn(x===1?'全部卖出':'卖出 '+pct(x),"reviewOrder('"+type+"',"+k+','+x+')','light grow')).join('')+'</div>'
}
function bondDesk(term=24){
 play(false)
 dlg('固息债认购',note('按面值购买，每月付息，到期归还本金。提前卖出按剩余本息折现，市场利率上升会压低价格。','blue')+
 '<div class="nav">'+[6,24,60].map(n=>`<button class="${n===term?'on':''}" onclick="bondDesk(${n})">${n} 个月</button>`).join('')+'</div>'+
 stat([['固定年票息',ratio(bondRate(term),2)],['到期时间',dateOf(g.month+term)]])+orderEntry('bond',term,tradeRoom().bonds)+'<p>认购费万分之二，提前卖出费千分之一。模拟固息债不设违约，按月付息。</p>')
 orderPreview('bond',term)
}
function bondHolding(id){
 play(false)
 const b=g.fund.bonds.find(q=>q.id===id)
 if(!b)return
 dlg('固息债 #'+id,line('买入 / 到期',dateOf(b.start)+' / '+dateOf(b.end))+line('票面本金',money(b.face,2))+line('年票息',ratio(b.coupon,2))+
 line('每月付息',money(b.face*b.coupon/12,2))+line('剩余期限',b.end-g.month+' 月')+line('同期限市场年息',ratio(bondRate(b.end-g.month),2))+line('目前市值',money(bondValue(b),2))+line('账面价差',profit(bondValue(b)-b.face))+
 note('持有至到期按面额还本。现在卖出将以市场折现价结算并支付交易费用。')+exitChoices('redeem',id))
}
function reviewOrder(type,id,amount=0){
 const adding=['buy','bond'].includes(type),stock=['buy','sell'].includes(type)
 const h=g.fund.shares[id],b=g.fund.bonds.find(b=>b.id===id)
 if(adding){
  const input=$('capitalAmount');amount=+input.value
  if(!input.checkValidity()||amount<.01||amount>+input.max)return toast('请核对购买金额，最小单位为 0.01 亿')
 }
 const name=stock?issuers[id].name:type==='bond'?id+' 个月固息债':'固息债 #'+id
 const value=adding?amount:stock?amount*h.qty*g.market.stocks[id].price:bondValue(b)*amount
 const fee=value*(type==='bond'?.0002:.001)
 const change=adding?-value-fee:value-fee
 dlg((adding?'确认认购':'确认卖出')+' · '+name,line('成交金额',money(value,2))+line('交易费用',money(fee,2))+line('本次现金变化',profit(change))+line('成交后可用现金',money(g.cash+change,2))+
  (!adding?line('扣费后处置损益',profit(change-amount*(stock?h.basis:b.face))):'')+
  note(stock?'股权不保本，分红随盈利和偿付压力变化。':'固息债按月付息，提前卖出可能亏损。')+
  '<div class="flex">'+btn('取消','modal.close()','light grow')+btn('确认成交',"tradeNow('"+type+"',"+id+','+amount+')','gold grow')+'</div>')
}
function tradeNow(type,id,amount){
 const why=executeTrade(type,id,amount)
 if(why)return toast(why)
 save();modal.close();metrics();renderHome(true);toast('交易完成，已记入当月流水')
}
function ventureRows(){
 const f=g.fund
 return subhead('站城联营',btn('选择车站参股','ventureList()','link'))+
  (f.ventures.length?line('持有权益账面额',money(sum(f.ventures,ventureBook),2))+line('累计收到分红',money(f.partnerIncome,2))+f.ventures.map(v=>{
   const phase=v.pressure?'资金告急':g.month<v.open?'建设中 · '+(v.open-g.month)+' 月':'运营中'
   return `<button class="row" onclick="venturePanel(${v.sid})"><div class="grow"><b>${esc(S[v.sid][0])} · ${ventureTypes[v.type].name}</b><small>${phase}　持股 ${pct(v.share)}</small></div><div class="right">${profit(ventureBook(v)-v.basis+v.dividends)}<small>累计损益</small></div>${ico('next',15)}</button>`
  }).join(''):'<p>参股沿线住宅、办公或商业项目。分担利润和减值，项目交付后带来新客流。</p>')
}
function ventureList(){
 play(false)
 const ids=[...(localStops[g.city]||[])].sort((a,b)=>stationFlow[b]-stationFlow[a])
 dlg(esc(cn(g.city))+' · 选址参股','<p>按日乘次排列，也可以从任意车站详情进入。项目需占用 2 格用地。</p>'+
  (ids.length?'<input id="siteQuery" placeholder="查找车站名称" oninput="filterSites(this.value)"><div id="ventureList"></div>':note('本市没有运营站，可以先建设线路。')))
 if(ids.length)filterSites('')
}
function filterSites(q){
 const ids=[...(localStops[g.city]||[])].filter(i=>S[i][0].includes(q.trim())).sort((a,b)=>stationFlow[b]-stationFlow[a])
 $('ventureList').innerHTML=ids.slice(0,55).map(i=>{
  const a=baseSite(i),plots=a.plots-landUsed(siteLevels(i,true))
  return `<button class="row" onclick="venturePanel(${i})"><span class="grow"><b>${esc(S[i][0])}</b><small>${a.name}型 · ${num(stationFlow[i])} 乘次 / 日</small></span>${tag(ventureAt(i)?'已参股':'余 '+plots+' 格')}${ico('next',15)}</button>`
 }).join('')||'<p>未找到符合条件的车站。</p>'
}
function venturePanel(i){
 play(false)
 const v=ventureAt(i)
 if(v)return ventureDetail(v)
 const free=baseSite(i).plots-landUsed(siteLevels(i,true))
 const name=esc(S[i][0])+' · 战略参股'
 if(free<2)return dlg(name,note('本站用地不足 2 格，请另选车站。')+btn('另选车站','ventureList()','light wide'))
 dlg(name,`<p>项目公司单独融资并持有物业。集团以现金认缴股本，参与分红和亏损，不保证收回本金。</p>
 ${formSelect('项目类型','partnerType',[0,1,2],ventureTypes.map(t=>t.name),0)}
 <div class="two">${formSelect('集团持股','partnerShare',[20,30,40],['20%','30%','40%'],30)}
 ${formSelect('初始项目负债率','partnerDebt',[35,55,70],['35%','55%','70%'],55)}</div>
 <div id="partnerTerms"></div>${btn('确认出资','startPartner('+i+')','gold wide')}`)
 for(const el of modal.querySelectorAll('select'))el.onchange=()=>partnerTerms(i)
 partnerTerms(i)
}
function readTerms(i){return ventureAssumption(i,+$('partnerType').value,+$('partnerShare').value/100,+$('partnerDebt').value/100)}
function partnerTerms(i){
 const v=readTerms(i),t=ventureTypes[v.type],test=ventureTerms(v,v.open+18)
 const shock=ventureTerms(v,v.open+18,{...g.market,business:g.market.business*.91,property:g.market.property*.76})
 $('partnerTerms').innerHTML=note(t.why,'blue')+
  stat([['集团出资',money(v.basis,2)],['总投资',money(v.cost,2)],['预计开业',dateOf(v.open)],['项目年息',ratio(v.rate,2)]])+
  line('稳定期月租金估算',money(test.rent,2))+line('集团月应占利润',profit(test.profit*v.share))+line('经营承压时应占利润',profit(shock.profit*v.share))+
  line('可用股权额度',money(tradeRoom().equity,2))+
  '<p>占用 2 格用地。锁定至开业满 12 个月。估算采用当前客流和稳定出租率，承压假设楼市下跌 24%、景气回落 9%，未计减值。连续 3 个月资金不足会被清算。</p>'
}
function startPartner(i){
 const v=readTerms(i),why=investVenture(i,v.type,v.share,v.leverage)
 if(why)return toast(why)
 finishPartner(i)
}
function finishPartner(i){
 save();metrics()
 if(scene==='home')renderHome(true)
 if(scene==='stop')stopInfo(true)
 if(ventureAt(i))venturePanel(i);else modal.close()
}
function ventureDetail(v){
 const i=v.sid,t=ventureTypes[v.type],r=ventureTerms(v)
 const hist=v.history.map(([m,occ,rent,p,net,imp,div,book])=>line(dateOf(m)+' · 出租 '+pct(occ),profit(p*v.share)+'<small>分红 '+money(div,2)+'</small>')).join('')
 dlg(esc(S[i][0])+' · '+t.name,
  (v.pressure?note('连续 '+v.pressure+' 个月现金不足，若再缺口 '+(3-v.pressure)+' 个月，将按折价清算。集团可选择补资。'):'')+
  `<div class="banner"><small>${v.open>g.month?dateOf(v.open)+' 预计交付':'已开业'}　·　持股 ${pct(v.share)}</small><b>${money(ventureBook(v),2)}</b><small>权益账面额　累计损益 ${profit(ventureBook(v)-v.basis+v.dividends)}</small></div>`+
  stat([['实际投入',money(v.basis,2)],['累计分红',money(v.dividends,2)],['预计月应占利润',profit(r.profit*v.share)],['本期应收分红',money(r.dividend*v.share,2)]])+
  subhead('项目公司账簿',tag('集团外单独核算'))+
  line('物业净值',money(v.asset,2))+line('现金储备',money(v.cash,2))+line('项目贷款',money(v.debt,2))+line('累计减值',money(v.impairment,2))+
  line('出租率',ratio(r.occupancy))+line('月租金收入',money(r.rent,2))+line('维护与管理费用',money(r.upkeep,2))+line('月利息 / 偿还本金',money(r.interest,2)+' / '+money(r.repay,2))+line('折旧及本期减值',money(r.depreciation+r.impairment,2))+
  group('历月应占利润与实际分红',hist||'<p>推进一个月后可查账。</p>')+
  note('每月以可分配利润的 70% 为分红上限，须留足项目现金。分红同步冲减权益，不重复确认收入。转让和清算价格按模拟市况折算，最高损失为已出资额。','blue')+
  (topUpCost(v)>0?btn('补资 '+money(topUpCost(v),2),'confirmPartner('+i+",'topup')",'light wide'):'')+
  (g.month>=v.open+12?btn('转让股权 · '+money(ventureBid(v),2),'confirmPartner('+i+",'sell')",'ink wide'):line('可转让月份',dateOf(v.open+12))))
}
function confirmPartner(i,kind){
 const v=ventureAt(i)
 dlg(kind==='sell'?'转让股权':'追加投资',kind==='sell'?line('转让回款',money(ventureBid(v),2))+line('含历次分红总损益',profit(ventureBid(v)+v.dividends-v.basis)):
  line('集团出资',money(topUpCost(v),2))+note('合作方同比例出资，集团持股比例不变。补资不保证扭亏。')+
  line('补资后项目现金',money(v.cost*.055,2)))
 modal.insertAdjacentHTML('beforeend',btn('确认执行',"doPartner("+i+",'"+kind+"')",'gold wide'))
}
function doPartner(i,kind){
 const issue=ventureAction(i,kind)
 if(issue)return toast(issue)
 finishPartner(i)
}
