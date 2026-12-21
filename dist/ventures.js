'use strict'
// Strategic equity with a separate balance sheet. A project owns the property
// and services its debt. The operator records its share of net book assets;
// a dividend reduces the book asset by exactly the amount received in cash.
const ventureTypes=[
 {name:'长租住区',size:16,months:16,rent:.091,fee:.21,res:.76,shock:.48,why:'住房出租率相对稳定，早晚通勤增加，租金对楼市较敏感。'},
 {name:'商务园区',size:28,months:24,rent:.119,fee:.24,res:.14,shock:.88,why:'就业岗位吸引力强，景气转弱时招商困难，空置风险较大。'},
 {name:'枢纽商场',size:20,months:18,rent:.134,fee:.31,res:.31,shock:.65,why:'依赖进出站和换乘客流，繁忙枢纽租金高，日常运营也较贵。'}
]
function ventureAt(sid){return g.fund.ventures.find(v=>v.sid===sid)}
function ventureBook(v){return Math.max(0,(v.asset+v.cash-v.debt)*v.share)}
function ventureAccess(i){
 const v=ventureAt(i)
 return v&&v.open<=g.month?ventureTypes[v.type]:null
}
function ventureAssumption(sid,type,share,leverage){
 const t=ventureTypes[type],a=baseSite(sid)
 const cost=t.size*(.72+.3*a.intensity)*(.68+.32*g.market.property)
 return {sid,type,share,leverage,cost,debt:cost*leverage,asset:cost*.925,cash:cost*.075,
  rate:creditRate()+.007+.026*(leverage-.45),open:g.month+t.months,start:g.month,
  basis:cost*(1-leverage)*share,dividends:0,impairment:0,pressure:0,history:[]}
}
function ventureTerms(v,month=g.month,m=g.market){
 const a=ventureTypes[v.type],flow=stationStats[v.sid],local=flow.site.a
 const calls=flow.entry+flow.exit+.52*flow.transfer
 const traffic=clamp(Math.log1p(calls/24000)/Math.log(3),.05,1.36)
 const age=month-v.open,ready=age>=0
 const occupancy=ready?clamp(.5+age*.042,0,1)*clamp(.67+.16*local.intensity+.13*traffic+
  (m.business-1)*(v.type===1?1.95:.8)+(m.property-1)*a.shock,.21,.983):0
 const value=v.cost*(.6+.31*local.intensity)*Math.max(.27,1+(m.property-1)*a.shock*1.6+.32*(m.business-1))
 const price=clamp(.775+.155*local.intensity+.16*traffic,.65,1.34)*(.35+.65*m.property)
 const rent=ready?v.cost*a.rent/12*occupancy*price*(v.type===2?.49+.61*traffic:1):0
 const upkeep=ready?v.cost*.009/12+rent*a.fee:v.cost*.0017/12
 const interest=v.debt*v.rate/12
 const repay=ready?Math.min(v.debt,v.cost*v.leverage/300):0
 const depreciation=ready?Math.min(v.asset,v.cost*.925/480):0
 const impairment=ready&&age%12===11?Math.max(0,v.asset-depreciation-value):0
 const profit=rent-upkeep-interest-depreciation-impairment
 const net=rent-upkeep-interest-repay
 const dividend=Math.max(0,Math.min(profit*.7,v.cash+net-v.cost*.04))
 return {occupancy,value,rent,upkeep,interest,repay,depreciation,impairment,profit,net,dividend}
}
function investVenture(sid,type,share,leverage){
 if(!links[sid]?.length||!ventureTypes[type]||![.2,.3,.4].includes(share)||![.35,.55,.7].includes(leverage))return '投资条款无效'
 if(ventureAt(sid))return '本站已有合作项目'
 if(landUsed(siteLevels(sid,true))+2>baseSite(sid).plots)return '需要 2 格可用站区用地'
 const v=ventureAssumption(sid,type,share,leverage)
 if(v.basis>tradeRoom().equity)return '可投资额度不足'
 const name=S[sid][0]+' · '+ventureTypes[type].name
 cashFlow('participation',-v.basis,name);tradeLog('参股 '+name,-v.basis)
 g.fund.ventures.push(v)
 ;(g.sites[sid]??={}).partner=2
 eventLog('参股 '+name+'，持有 '+Math.round(100*share)+'% 权益')
 return ''
}
function topUpCost(v){return Math.max(0,.055*v.cost-v.cash)*v.share}
function ventureBid(v,forced=false){
 const t=ventureTerms(v)
 return Math.max(0,(t.value*(forced?.64:.94)+v.cash-v.debt)*v.share)
}
function ventureAction(sid,kind){
 const v=ventureAt(sid)
 if(!v)return '项目已结束'
 const name=S[sid][0]+' · '+ventureTypes[v.type].name
 if(kind==='topup'){
  const cost=topUpCost(v)
  if(cost<=0||cost>tradeRoom().equity)return '无需补资或余额不足'
  v.basis+=cost;v.cash+=cost/v.share;v.pressure=0
  cashFlow('participation',-cost,'补资 '+name);tradeLog('补资 '+name,-cost)
 }else if(kind==='sell'||kind==='liquidate'){
  const forced=kind==='liquidate'
  if(!forced&&g.month<v.open+12)return '锁定期内无法转让'
  const proceeds=ventureBid(v,forced),gain=proceeds-v.basis
  g.fund.realized+=gain
  cashFlow('disposal',proceeds,name);tradeLog((forced?'清算 ':'转让 ')+name,proceeds,gain)
  g.fund.ventures=g.fund.ventures.filter(x=>x!==v)
  delete g.sites[sid].partner
  eventLog(name+(forced?' 清算':' 转让')+'，收回 '+proceeds.toFixed(2)+' 亿')
  if(!forced)reassign(new Set([network[links[sid][0]]]))
 }else return '无效操作'
 return ''
}
function settleVentures(impact){
 let income=0
 for(const v of [...g.fund.ventures]){
  const t=ventureTerms(v)
  const id=network[links[v.sid][0]],name=S[v.sid][0]+' · '+ventureTypes[v.type].name
  v.cash+=t.net-t.dividend
  v.debt=Math.max(0,v.debt-t.repay)
  v.asset=Math.max(0,v.asset-t.depreciation-t.impairment)
  v.impairment+=t.impairment
  const div=t.dividend*v.share
  v.dividends+=div;income+=div;g.fund.partnerIncome+=div
  cashFlow('distribution',div,name)
  v.history.unshift([g.month,t.occupancy,t.rent,t.profit,t.net,t.impairment,div,ventureBook(v)])
  if(v.history.length>36)v.history.pop()
  if(t.impairment>0)eventLog(name+' 计提减值，集团分担 '+(v.share*t.impairment).toFixed(2)+' 亿')
  if(v.open===g.month+1){impact.add(id);eventLog(name+' 交付，站点客流结构已调整')}
  v.pressure=v.cash<0?v.pressure+1:0
  if(v.pressure===1)eventLog(name+' 资金告急，再有两个月负现金将触发清算')
  if(v.pressure>=3||ventureBook(v)<=0){impact.add(id);ventureAction(v.sid,'liquidate')}
 }
 return income
}
