'use strict'
function beginSite(sid,key){
 if(!links[sid]?.length||!Object.hasOwn(civilWorks,key))return '车站或项目不可用'
 const q=siteQuote(sid,key),title=S[sid][0]+' · '+civilWorks[key].name
 if(q.why)return q.why
 if(q.cost>g.cash)return '可用现金不足'
 cashFlow('site',-q.cost,title)
 g.works.push({sid,key,cost:q.cost,open:g.month+q.months})
 eventLog(title+' 已开工，计划 '+dateOf(g.month+q.months)+' 投用')
 return ''
}
function stationChange(sid,key,value){
 const id=network[links[sid][0]],net=markets.get(id),old=g.sites[sid]
 const newValue=value??((old?.[key]||0)+1)
 try{
  g.sites[sid]={...old,[key]:newValue}
  const result=Rail.run([Rail.build(net.lines)],g.month,true,true)
  return {flow:result.stats[sid],denied:sum(net.ids,i=>stationStats[i].denied)-result.tot.denied,
   energy:(stationStats[sid].book.energy-result.stats[sid].book.energy)*Rail.climate(g.month).days/1e8,delta:result.tot.operation-sum(net.lines,l=>l.p.net),
   riders:result.tot.entries-sum(net.lines,l=>l.p.entries),service:result.tot.subsidy-sum(net.lines,l=>l.p.subsidy)}
 }finally{if(old)g.sites[sid]=old;else delete g.sites[sid]}
}
function changeStaff(sid,n){
 if(!links[sid]?.length||![0,1,2].includes(n))return
 ;(g.sites[sid]??={}).staff=n
 reassign(new Set([network[links[sid][0]]]))
}
function startRail(d,{allowLoan=false,manual=false,mandate=false}={}){
 const why=buildIssue(d)
 if(why)return {error:why}
 const c=conflict(d)
 if(c?.block||c&&!manual)return {error:c.why}
 const e=estimate(d)
 if(!(e.cost>0&&Number.isFinite(e.cost)&&e.months>=2))return {error:'造价或工期无效'}
 const first=e.cost*.30,need=Math.max(0,first-g.cash)
 if(need&&!allowLoan)return {error:'首付不足'}
 if(need)loanPayment(need,d.name+' 首款融资')
 const project={id:++g.serial,name:d.name,color:d.color,mode:d.mode,form:d.form,fast:!!d.fast,loop:!!d.loop,
  points:d.points.map(p=>({...p})),op:{...d.op},...e,approved:g.month,managed:mandate}
 if(d.forecast)project.forecast={...d.forecast}
 cashFlow('start',-first,project.name)
 g.jobs.push(project)
 eventLog(project.name+' 获批，投资 '+e.cost.toFixed(2)+' 亿')
 return {project}
}
function buildIssue(d){
 if(!d?.points||d.points.length<2||d.points.length>180)return '请设置 2 至 180 站'
 if(d.name?.length>64||d.points.some(p=>p.n?.length>64))return '线路和站名请控制在 64 个字符内'
 if(!d.name?.trim()||d.points.some(p=>!p.n?.trim()||generatedName(p)))return '请填写线路及车站名称'
 if(d.points.some((p,i)=>i&&dist(pointArr(p),pointArr(d.points[i-1]))<.15)||d.loop&&dist(pointArr(d.points.at(-1)),pointArr(d.points[0]))<.15)return '相邻站点间至少 150 米'
 if(d.points.some((p,i)=>d.points.slice(0,i).some(q=>samePlace(p,q,.12))))return '方案内有重复车站'
 return validateDraftNames(d)
}
function refurbishment(l){
 return (l.km*.071+l.op.cars*.049)*(.58+1-(g.health[l.id]??.96))
}
function overhaul(l){
 if(!l||(g.health[l.id]??.96)>=.95)return '车况良好，暂不需要大修'
 const cost=refurbishment(l)
 if(g.cash<cost)return '资金不足'
 cashFlow('overhaul',-cost,l.name+' 大修');g.health[l.id]=1
 eventLog(l.name+' 设备大修完成')
 forecastCache.clear();evaluate()
 return ''
}
function settle(){
 const m=g.month,f=g.fund,b=g.cashBook
 const arrived=[],impact=new Set()
 const d=tot
 const priorMark=g.reports[0]?.unrealized||0,priorRealized=g.reports[0]?.realized||0
 for(const l of L){
  const a=g.ledger[l.id]??=[],p=l.p,op=l.op
  a.unshift([m,Math.round(p.pax),+p.net.toFixed(6),+(p.pax/Math.max(1,p.kmDay)).toFixed(2),op.gap,op.cars,op.fare,op.peak,
   +p.tickets.toFixed(6),+p.lease.toFixed(6),+p.subsidy.toFixed(6),+p.cost.toFixed(6),Math.round(p.entries),+p.load.toFixed(4)])
  if(a.length>13)a.pop()
  const wear=.0038*(.59+.41*(p.peakTrips+p.offTrips)/340)*[.9,1,1.21][op.drive]
  const health=clamp(p.health-wear+[.00015,.0035,.008][op.care],.34,1)
  if(health<.75&&p.health>=.75)eventLog(l.name+' 设备状态跌破 75%，可安排大修或提高检修等级')
  g.health[l.id]=health
 }
 for(const key of ['tickets','subsidy','lease','cost','interest'])cashFlow(key,d[key]*(['cost','interest'].includes(key)?-1:1))
 const out=sum(g.jobs,p=>p.due)
 cashFlow('work',-out)
 fiscalStep(g.market,d.rev,d.net,g.debt,g.cash)
 const jointIncome=settleVentures(impact)
 const fund=settleFund()
 let depreciation=0
 for(const p of g.built)if(m-p.open<420)depreciation+=(p.cost+(p.rushPaid||0))/420
 if(b.items.equipment)g.capital.push({cost:-b.items.equipment,end:m+180,life:180})
 for(const a of g.capital)depreciation+=a.cost/a.life
 g.capital=g.capital.filter(a=>a.end>m+1)
 g.month++
 for(const p of g.jobs){
  p.left--
  if(!p.left){
   p.open=g.month;g.built.push(p);arrived.push(p.name)
   eventLog(p.name+' 通车 · '+p.points[0].n+' 至 '+p.points.at(-1).n+' · '+p.km.toFixed(1)+' km')
  }
 }
 if(arrived.length)g.jobs=g.jobs.filter(p=>p.left>0)
 for(const w of g.works){
  if(w.open!==g.month)continue
  const spec=g.sites[w.sid]??={}
  spec[w.key]=(spec[w.key]||0)+1
  const life=['home','office'].includes(w.key)?360:180
  g.capital.push({cost:w.cost,end:g.month+life,life})
  impact.add(network[links[w.sid][0]])
  eventLog(S[w.sid][0]+' · '+civilWorks[w.key].name+' 投用')
 }
 g.works=g.works.filter(w=>w.open>g.month)
 const operating=d.net
 const emergency=!scenarioAssumptions&&g.cash<-.000001
 if(emergency){
  const need=Math.ceil(-g.cash/10)*10
  loanPayment(need,'月末流动性补足');eventLog('月末缺口触发应急贷款 '+need+' 亿，已暂停托管')
  if(g.delegation)g.delegation.active=false
 }
 const pos=positions(),mark=pos.unrealized-priorMark,realized=f.realized-priorRealized
 const earnings=operating+jointIncome+fund.income+realized+mark+(b.items.fees||0)+(b.items.overhaul||0)-depreciation
 g.retained+=earnings
 const end=b.start+sum(Object.values(b.items))
 if(!Number.isFinite(end+earnings)||Math.abs(g.cash-end)>.00001)throw Error('现金分录不平 '+dateOf(m))
 const record={m,opening:b.start,closing:g.cash,items:b.items,notes:b.notes,valuation:pos.value,unrealized:pos.unrealized,realized:f.realized,
  mark,booked:realized,earnings,depreciation,operating,debt:g.debt,entries:d.entries,pax:d.pax,denied:d.denied,pkm:d.pkm,over:d.over,
  service:d.subsidy,power:d.energy,staff:d.labor,track:d.track,station:d.station,vehicles:d.vehicles,wait:d.wait}
 g.reports.unshift(record);if(g.reports.length>120)g.reports.pop()
 g.history.unshift([m,d.rev,d.cost,out,g.cash,-(b.items.interest||0),d.pax]);if(g.history.length>120)g.history.pop()
 g.cashBook={start:g.cash,items:{},notes:[]}
 forecastCache.clear()
 if(arrived.length)rebuild()
 else if(impact.size)reassign(impact)
 else evaluate()
 if(g.mission)campaignStep(emergency)
 if(g.delegation?.active)manageMonth(record)
 return arrived
}
function incomeForecast(){
 const coupons=sum(g.fund.bonds,b=>b.face*b.coupon/12)
 const principal=sum(g.fund.bonds,b=>b.end===g.month+1?b.face:0)
 return {coupons,principal,total:tot.net-reserveMonths(1)+coupons+principal}
}
