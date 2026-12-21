'use strict'
// All balances in 亿元. Opening balances and intra-month flows reconcile to cash.
const issuers=[
 {name:'城筑置业',sector:'地产开发',base:8.6,beta:1.9,vol:.105,div:.034,leverage:.72,pe:8,why:'高杠杆开发商。销售收缩时回款紧张，可能停派、减值或重组。'},
 {name:'轨联装备',sector:'车辆装备',base:18.2,beta:1.25,vol:.069,div:.023,leverage:.37,pe:15,why:'设备订单受基建投资和原料电价影响，订单周期较长。'},
 {name:'江湾商业',sector:'商业运营',base:12.4,beta:1.16,vol:.06,div:.031,leverage:.46,pe:13,why:'消费景气、客流和沿线出租率共同影响租金。'},
 {name:'远川电力',sector:'公用事业',base:5.2,beta:.61,vol:.038,div:.049,leverage:.43,pe:11,why:'现金流较稳定，售电价格上行时受益，利率上行会压低估值。'},
 {name:'东枢物流',sector:'仓储物流',base:9.8,beta:1.04,vol:.071,div:.026,leverage:.32,pe:16,why:'货运受经济周期影响，能源涨价侵蚀利润。'}
]
function newMarket(){
 return {seed:7321841,annual:.022,loanRate:.036,pressure:0,energy:1,business:1,property:1,
  stocks:issuers.map(a=>({price:a.base,eps:a.base/a.pe,stress:0,div:0,prices:[a.base]}))}
}
function prepareState(v){
 v.market??=newMarket()
 v.fund??={shares:{},bonds:[],id:0,realized:0,dividends:0,interest:0,fees:0,trades:[]}
 v.fund.ventures??=[];v.fund.partnerIncome??=0
 v.sites??={};v.platforms??={};v.stock??={};v.health??={};v.works??=[];v.capital??=[];v.reports??=[]
 v.ledger??={};v.cashBook??={start:v.cash,items:{},notes:[]}
 v.mission??=null;v.honors??=[];v.notebook??=[];v.noteSerial??=0;v.delegation??=null;v.decisions??=[];v.retained??=0
 v.version=version
 return v
}
const flowNames={tickets:'票款',lease:'租金与广告',subsidy:'公共服务补偿',cost:'运营付现',interest:'贷款付息',start:'工程首款',work:'工程进度款',rush:'赶工费',site:'站区投资',equipment:'设备改造',overhaul:'大修支出',borrow:'新增贷款',repay:'偿还本金',refund:'工程退款',purchase:'购入证券',sale:'卖出回款',mature:'到期还本',dividends:'股票分红',coupons:'债券利息',fees:'交易费用',participation:'战略参股出资',disposal:'股权转让收回',distribution:'联营分红'}
function cashFlow(key,amount,note=''){
 if(!Number.isFinite(amount)||!flowNames[key])throw Error('无效分录 '+key)
 if(!amount)return
 const b=g.cashBook
 b.items[key]=(b.items[key]||0)+amount
 if(note){b.notes.unshift([key,amount,note]);b.notes.length=Math.min(40,b.notes.length)}
 g.cash+=amount
}
function reserveMonths(n=12){return sum(g.jobs,p=>p.due*Math.min(p.left,n))}
function loanPayment(n,reason='主动融资'){
 if(!Number.isFinite(n)||!n)return 0
 if(n<0)n=-Math.min(-n,g.cash,g.debt)
 if(n===0)return 0
 const prior=g.debt
 if(n>0)g.market.loanRate=(g.market.loanRate*prior+n*creditRate())/(prior+n)
 g.debt+=n
 cashFlow(n>0?'borrow':'repay',n,reason)
 if(typeof tot!=='undefined'&&tot){tot.interest=g.debt*g.market.loanRate/12;tot.net=tot.operation-tot.interest}
 return n
}
function creditRate(){return clamp(g.market.annual+.014+g.market.pressure*.047,.019,.112)}
function bondRate(term){
 const curve=term<=6?-.002:term<=24?-.002+.004*(term-6)/18:.002+.004*(term-24)/36
 return g.market.annual+curve
}
function bondValue(b){
 const n=Math.max(0,b.end-g.month),rate=bondRate(n)/12
 if(!n)return b.face
 const disc=(1+rate)**(-n)
 return b.face*(disc+b.coupon/12*(1-disc)/rate)
}
function positions(){
 const f=g.fund,m=g.market
 const equity=sum(Object.entries(f.shares),([k,h])=>h.qty*m.stocks[k].price)
 const joint=sum(f.ventures,ventureBook),bonds=sum(f.bonds,bondValue),basis=sum(f.ventures,z=>z.basis)+sum(Object.values(f.shares),h=>h.basis)+sum(f.bonds,b=>b.face)
 return {equity,bonds,joint,value:equity+bonds+joint,basis,unrealized:equity+bonds+joint-basis,
  gain:equity+bonds+joint-basis+f.partnerIncome+f.realized+f.dividends+f.interest-f.fees}
}
function tradeRoom(){
 const x=positions(),safety=Math.max(100,g.delegation?.active?g.delegation.reserve:0,Math.max(0,-tot.net*6))
 const cash=Math.max(0,g.cash-reserveMonths()-safety)
 const limit=Math.max(0,(g.cash+x.value-g.debt-reserveMonths())*.32-x.equity-x.joint)
 return {cash,safety,limit,equity:Math.max(0,Math.min(cash/1.001,limit/1.00032)),bonds:Math.max(0,cash/1.0002)}
}
function tradeLog(name,amount,profit=0){
 g.fund.trades.unshift([g.month,name,amount,profit])
 g.fund.trades.length=Math.min(100,g.fund.trades.length)
}
function executeTrade(type,id,amount){
 const fund=g.fund,market=g.market,room=tradeRoom()
 if(!Number.isFinite(amount)||amount<=0||!Number.isInteger(id))return '请输入有效金额'
 let value=0,fee=0,gain=0,name=''
 if(type==='buy'||type==='sell'){
  if(!issuers[id])return '未找到证券'
  const s=market.stocks[id],h=fund.shares[id]||{qty:0,basis:0,income:0}
  if(type==='buy'){
   if(amount>room.equity+1e-9)return '超出可用现金或股票仓位上限'
   value=-amount;name='买入 '+issuers[id].name
   h.qty+=amount/s.price;h.basis+=amount;fund.shares[id]=h
  }else{
   if(!(amount<=1&&h.qty>0))return '持仓不足'
   value=h.qty*amount*s.price;gain=value-h.basis*amount
   h.qty*=1-amount;h.basis*=1-amount
   if(!h.qty)delete fund.shares[id]
   name='卖出 '+issuers[id].name
  }
  fee=Math.abs(value)*.001
 }else if(type==='bond'){
  if(![6,24,60].includes(id)||amount>room.bonds+1e-9)return '超出可用资金或期限无效'
  const coupon=bondRate(id)
  const same=fund.bonds.find(b=>b.start===g.month&&b.end===g.month+id&&b.coupon===coupon)
  if(same)same.face+=amount
  else fund.bonds.push({face:amount,start:g.month,end:g.month+id,coupon,id:++fund.id})
  name='认购 '+id+' 个月期固息债';value=-amount;fee=amount*.0002
 }else if(type==='redeem'){
  const b=fund.bonds.find(q=>q.id===id)
  if(!b||amount>1)return '该债券已到期或面额不足'
  value=bondValue(b)*amount;fee=value*.001;gain=value-b.face*amount
  b.face*=1-amount
  if(!b.face)fund.bonds.splice(fund.bonds.indexOf(b),1)
  name='提前卖出债券 #'+id
 }else return '交易类型无效'
 cashFlow(value<0?'purchase':'sale',value,name);cashFlow('fees',-fee)
 fund.fees+=fee;fund.realized+=gain
 tradeLog(name,value-fee,gain-fee)
 return ''
}
function rng(m){
 // Saved simulation PRNG. Opening a screen, rerolling plans and forecasting
 // never draw a sample or consume a dividend.
 m.seed=(Math.imul(1664525,m.seed)+1013904223)>>>0
 return (m.seed+.5)/4294967296
}
function noise(m){return (rng(m)+rng(m)+rng(m)+rng(m)-2)*Math.sqrt(3)}
// The smoothed pressure trigger and maturity-weighted interest channel are
// adapted from Open Historia, fiscalRule.js and economyEngine.js (MIT).
// Use railway debt / annual receipts and the funded cash gap instead of GDP.
function smoothPressure(x,lo,hi){
 const t=clamp((x-lo)/(hi-lo),0,1)
 return t*t*(3-2*t)
}
function fiscalStep(m,receipts,balance,debt,cash){
 const leverage=debt/Math.max(1,12*receipts)
 const gap=(-balance+reserveMonths()/12-Math.max(0,cash-100)/12)/Math.max(1,receipts)
 const pressure=Math.max(smoothPressure(leverage,.55,2.85),smoothPressure(gap,.05,.66))
 m.pressure+=(pressure-m.pressure)*(1-Math.exp(-1/9))
 // Only a fraction of outstanding loans reprices each month.
 const target=creditRate()
 m.loanRate=clamp(m.loanRate+(target-m.loanRate)/(12*3),.015,.12)
}
function nextMarkets(m){
 const cycle=noise(m),policy=noise(m),property=noise(m)
 m.business=clamp(m.business+.082*(1-m.business)+.013*cycle-.15*(m.annual-.022),.77,1.22)
 m.annual=clamp(m.annual+.086*(.022-m.annual)+.004*(m.business-1)+.0013*policy,.008,.063)
 m.energy=clamp(m.energy+.095*(1-m.energy)+.043*noise(m)+.008*cycle,.67,1.71)
 m.property=clamp(m.property+.035*(1-m.property)+.026*property+.011*cycle-.6*(m.annual-.022),.53,1.58)
 const attr=[1+5.9*(m.property-1)+2.1*(m.business-1),1+3*(m.business-1)-.58*(m.energy-1),1+3*(m.business-1)+1.2*(m.property-1),1+.9*(m.energy-1),1+2.8*(m.business-1)-.69*(m.energy-1)]
 for(let i=0;i<issuers.length;i++){
  const a=issuers[i],s=m.stocks[i],base=a.base/a.pe
  const shock=noise(m)
  const target=base*(attr[i]-a.leverage*19*(m.annual-.022))
  s.eps=clamp(.79*s.eps+.21*target+base*.12*shock,-base*2.5,base*3)
  const risk=smoothPressure(-s.eps/base,-.18,.64)
  s.stress=clamp(.87*s.stress+risk*(.13+.1*a.leverage),0,1)
  const fair=Math.max(a.base*.11,a.base*.33+.67*s.eps*a.pe)*Math.exp((.022-m.annual)*10)
  const move=.094*Math.log(fair/s.price)+a.vol*(.84*shock+.36*a.beta*cycle)-.049*s.stress
  const previous=s.price
  s.div=Math.min(Math.max(0,s.eps*.57/12),a.base*a.div/12)*Math.max(0,1-s.stress*1.9)
  const crisis=s.stress>.57&&rng(m)<.08
  if(crisis){
   s.stress*=.7;s.div=0
   if(g.fund.shares[i])eventLog(a.name+' 资金紧张，重组折价并停派股息')
  }
  s.price=clamp(previous*Math.exp(clamp(move,-.33,.28))*(crisis?.59:1)-s.div,a.base*.035,a.base*5)
  s.prices.push(s.price);if(s.prices.length>61)s.prices.shift()
 }
}
function settleFund(){
 const f=g.fund,m=g.market
 
 const dividendsBefore=f.dividends,couponBefore=f.interest
 if(!scenarioAssumptions)nextMarkets(m)
 for(const [i,h] of Object.entries(f.shares)){
  const d=scenarioAssumptions?0:h.qty*m.stocks[i].div
  h.income+=d;f.dividends+=d;cashFlow('dividends',d)
 }
 for(const b of f.bonds){
  const paid=b.face*b.coupon/12
  f.interest+=paid;cashFlow('coupons',paid)
  if(b.end===g.month+1){
   cashFlow('mature',b.face,'债券 #'+b.id+' 到期')
   tradeLog('债券 #'+b.id+' 到期',b.face)
   eventLog('固息债 #'+b.id+' 到期，收回本金 '+b.face.toFixed(2)+' 亿')
  }
 }
 f.bonds=f.bonds.filter(b=>b.end>g.month+1)
 return {income:f.dividends-dividendsBefore+f.interest-couponBefore}
}
