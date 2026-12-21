'use strict'
const policyOptions=['只管当前城市','从当前城市向周边扩展','优先覆盖空白城市']
function planCities(c,history=[]){
 if(!c.scope)return [c.k]
 const unserved=domestic.filter(k=>k!==c.k&&!served.has(k)&&!g.jobs.some(j=>j.points.some(p=>p.k===k)))
 const candidates=(c.scope===2?unserved:catalog.filter(k=>k!==c.k))
 const ordered=candidates.map(k=>({k,v:dist(C[c.k],C[k])+(history.includes(k)?1e4:0)})).sort((a,b)=>a.v-b.v)
 return unique([...(c.scope===1&&!history.includes(c.k)?[c.k]:[]),...ordered.slice(0,5).map(a=>a.k),c.k])
}
function withPlanned(staged,fn){
 if(!staged.length)return fn()
 const jobs=g.jobs
 g.jobs=jobs.concat(staged)
 try{return fn()}finally{g.jobs=jobs}
}
function freeCapital(reserve){
 const loss=Math.max(0,-tot.net*6)
 return Math.max(0,g.cash-reserve-reserveMonths(1e8)-loss)
}
function planScore(rec,f,e,goal){
 const gain=f.net*12/e.cost
 const access=f.riders/1e4
 const score=goal==='coverage'?access*1.3+rec.novel*.93+gain*40+(rec.gaps||0)*.77+(rec.unserved||0)/5e4:
  goal==='relief'?f.denied/1600+clamp(f.relief/6200,-6,6)+rec.capacity*.9+access*.86+gain*48:
  goal==='profit'?gain*310+f.net*11+access*.14:
  gain*96+access*.89+rec.novel*.29+rec.capacity*.66+f.denied/9000
 // In an established city a bridge can use operating services at both
 // ends. Reward one connection to earlier projects, then let forecast
 // demand and operating margin choose between the well connected routes.
 const m=rec.mesh
 if(m?.mature&&goal==='balanced'){
  const value=m.rating*.188+Math.min(1,m.owned)*1.18+(m.substantial?.72:0)-m.stack*2.1
  return score+value+access*.29+f.net*8-rec.water*.46-Math.max(0,f.load-.93)*3
 }
 const geometry=(rec.mesh?.rating||0)*(goal==='profit'?.14:goal==='relief'?.39:goal==='coverage'?.55:.42)
 return score+geometry-rec.water*.46-Math.max(0,f.load-.93)*3+(rec.curated&&goal==='balanced'?1.1:0)
}
// Screen purchase and service plans against the initial segment demand.
// Refits are then repriced with OD redistribution. Approximate scores alone
// can never cause a new service to be awarded or approved.
function openingService(x,goal,budget){
 const {d,e,f}=x,t=d.mode
 if(t===2)return null
 const metro=t===0,relief=goal==='relief',profit=goal==='profit'
 const peakChoices=metro?[3,4,5,6]:[4,6,7,8,10]
 const flatChoices=metro?[5,6,7,8,9,10]:[7,9,10,12,14,16]
 const ceiling=relief?.73:profit?.94:.85
 const carrier={km:e.km,st:d.points,project:{...d,rollingStock:0},id:-1,op:d.op,type:t,loop:d.loop}
 const climate=Rail.climate(g.month),base=Rail.profile(carrier,d.op,climate)
 let best=null
 for(const peak of peakChoices)for(const gap of flatChoices)for(const cars of [2,4,6,8]){
  if(peak>gap||gap>3*peak||relief&&(peak>(metro?5:8)||gap>(metro?8:12)))continue
  const op={...d.op,peak,gap,cars}
  const p=Rail.profile(carrier,op,climate)
  const cap=e.cost-e.breakdown.fleet+p.fleet*cars*carPrice[t]
  if(cap>budget)continue
  const high=f.peakLoad*base.peakCap/p.peakCap*Math.exp((d.op.peak-peak)*.035)
  const low=f.offLoad*base.offCap/p.offCap*Math.exp((d.op.gap-gap)*.034)
  const load=Math.max(high,low)
  const cash=(p.energy+p.labor+p.vehicles+p.track)*climate.days/1e8
  const serviceBuffer=(peak*1.5+gap)*(.00016+Math.min(140000,f.board)*.000000009)
  const score=cash+cap*.0045+(profit?.23:relief?2.6:1)*serviceBuffer+
   Math.max(0,load-ceiling)*(.26+p.track*.0000012)+Math.max(0,load-1)*2+Math.max(0,.48-load)*.005
  if(!best||score<best.score)best={op,load,score}
 }
 if(!best||['peak','gap','cars'].every(k=>d.op[k]===best.op[k]))return null
 return {...d,op:best.op}
}
function proposalSet(config,staged=[],budget=Infinity){
 return withPlanned(staged,()=>{
  const c=config,k=c.k,offers=Planner.explore(k,c)
  const options=[]
  for(const rec of offers){
   const d=stockDraft(rec,c.form,true,g.serial+staged.length)
   const e=estimate(d)
   if(e.cost-e.breakdown.fleet>budget+1e-7||buildIssue(d))continue
   options.push({rec,d,e})
  }
  if(!options.length)return []
  const area=planningArea([{k}])
  const base=expansionWorld(area.cities,area.selected)
  const finalists=[]
  for(const x of options){
   const first=x.f=forecastPlan(x.d,{base})
   x.score=planScore(x.rec,first,x.e,c.goal)
   const change=openingService(x,c.goal,budget)
   if(change){
    const e=estimate(change),f=forecastPlan(change,{base})
    const score=planScore(x.rec,f,e,c.goal)
    const servedBetter=c.goal==='relief'&&first.load>.9&&f.load<first.load&&f.riders>=first.riders*.98
    if(e.cost<=budget&&(x.e.cost>budget||score>x.score||servedBetter)){
     x.sizing={prior:x.d.op,net:f.net-first.net,load:first.load,capital:e.cost-x.e.cost}
     Object.assign(x,{d:change,e,f,score})
    }
   }
   if(x.e.cost>budget+1e-7)continue
   const f=x.f
   x.d.forecast={month:g.month,net:f.net,board:f.board,direct:f.direct,riders:f.riders}
   finalists.push(x)
  }
  return finalists.sort((a,b)=>b.score-a.score)
 })
}
function localPlayerRing(k){
 return [...g.built,...g.jobs].filter(d=>d.loop&&d.points.length>=3&&d.points.every(p=>p.k===k)).at(-1)
}
function batchStep(c,items,managed=false){
 const held=sum(items,x=>x.e.cost)
 const remaining=Math.min(c.budget,freeCapital(c.reserve))-held
 if(remaining<9)return {error:'剩余预算或扣除预留后的现金不足'}
 const used=items.map(o=>o.k).concat(c.recent||[])
 let reason=c.zone?'暂无能同时满足避让范围、造价及共站要求的线路，请缩小半径或调整站数':'未找到满足预算和地理约束的走廊'
 for(const k of planCities(c,used).slice(0,c.scope?3:1)){
  const ringDone=c.layout==='orbit'&&(items.some(x=>x.k===k&&x.d.loop)||(c.reuseRing||managed&&c.count>0)&&!!localPlayerRing(k))
  let oldIDs
  if(c.avoid){
   const net=Mesh.graph(k),q=net.lookup(c.avoid)
   if(!q)return {error:'当前城市找不到指定的避让车站，请更新线网分析'}
   oldIDs=new Set([...Mesh.splitAt(net,q).branch.keys()].map(n=>n.id))
   for(const item of items)net.add(item.d)
   if(!Mesh.splitAt(net,q,oldIDs).lost)return {error:'本次补线后，受影响的片区已可互达'}
   reason='暂无可绕开指定车站的联络线，可调整站数、制式或预算'
  }
  const set=proposalSet({...c,k,ringDone,oldIDs},items.map(x=>x.d),remaining)
  if(c.layout==='orbit'&&!ringDone&&!set.length&&!c.zone)reason='这里暂无符合站数、地形与预算的闭合环线'
  for(const x of set){
   const target=c.goal==='profit'?0:c.goal==='coverage'?-.062:-.025
   if(managed&&(x.f.rate<target||x.f.riders<1500||x.f.load>1.31)){
    reason=x.f.rate<target?'预测经营回报低于授权下限':x.f.riders<1500?'新增客流不足':'高峰运力不足'
    continue
   }
   return {...x,k,choices:set}
  }
 }
 return {error:reason}
}
function validateBatch(c,items){
 if(!items.length)return '请至少选择一条线路'
 let cost=0,staged=[]
 for(const {d,e} of items){
  if(c.zone&&(d.points.some(p=>p.k!==c.zone.k)||Mesh.distanceToTrack(c.zone,d.points,d.loop)<c.zone.radius))return d.name+' 进入了指定避让范围'
  const err=withPlanned(staged,()=>{
   const why=buildIssue(d)||conflict(d)?.why
   if(why)return why
   const quote=estimate(d)
   if(e&&Math.abs(quote.cost-e.cost)>.000001)return '工程条件变化，请重新核价'
   cost+=quote.cost
  })
  if(err)return d.name+' · '+err
  staged.push(d)
 }
 if(cost>c.budget+1e-7)return '工程总额超过本次授权'
 if(cost>freeCapital(c.reserve)+1e-7)return '已为未付工程、现金底线和短期亏损预留资金，可用额度不足'
 return ''
}
function approveBatch(c,items,managed=false){
 const issue=validateBatch(c,items)
 if(issue)return issue
 const checkpoint={jobs:g.jobs.slice(),cash:g.cash,serial:g.serial,cashBook:structuredClone(g.cashBook),news:g.news.slice()}
 try{
  for(const {d} of items){
   const r=startRail(d,{mandate:managed})
   if(r.error)throw Error(r.error)
  }
 }catch(e){Object.assign(g,checkpoint);return e.message}
 return ''
}
function policyDefaults(k=g.city){
 return {...planningDefaults(k),duration:36,budget:350,cap:3,interval:4,scope:0,topup:.25,ops:true,works:true,build:true,park:false,stationFund:false}
}
function mandate(c){
 return {...c,active:true,start:g.month,end:g.month+c.duration,next:g.month+1,used:0,added:0,spent:0,sites:0,count:0,recent:[],last:''}
}
function logDecision(why,amount=0){
 const a=g.delegation
 a.last=why
 g.decisions.unshift({month:g.month,why,amount})
 g.decisions.length=Math.min(90,g.decisions.length)
}
// Compare a proposed set on the exact same network. No automatic price rises,
// capital upgrades, securities sales or changes outside the mandate.
function scheduleOffer(ids,goal='balanced'){
 const pick=new Set(ids),choice={},changed=new Map()
 for(const id of pick){
  const l=L[id]
  const op=Rail.proposal(l,l.op,goal==='relief'?'service':goal)
  if(op.gap===l.op.gap&&op.peak===l.op.peak&&op.cars===l.op.cars)continue
  choice[id]=op
  changed.set(network[id],markets.get(network[id]))
 }
 let before=0,after=0,pax=0,entries=0,denied=0,over=0
 const kept={},rejected=[]
 for(const [n,net] of changed){
  const lines=net.lines.map(l=>choice[l.id]?{...l,op:choice[l.id]}:l)
  const current=Rail.run([net],g.month,false,true).tot
  const test=Rail.run([Rail.build(lines)],g.month,false,true).tot
  const diff=test.operation-current.operation
  const service=test.denied-current.denied
  const acceptable=goal==='profit'?diff>0&&service<=current.entries*.02:
   goal==='relief'?service<0&&diff>-.04*net.lines.length||service<=0&&diff>0&&test.over<=current.over:
   diff>0&&service<=Math.max(180,current.entries*.004)&&test.entries>=current.entries*.965&&test.over<=current.over+1
  if(!acceptable){rejected.push(n);continue}
  for(const l of lines)if(choice[l.id])kept[l.id]=l.op
  before+=current.operation;after+=test.operation;pax+=test.pax-current.pax
  entries+=test.entries-current.entries;denied+=service;over+=test.over-current.over
 }
 return {proposal:kept,size:Object.keys(kept).length,gain:after-before,pax,entries,denied,over,rejected}
}
function adoptSchedule(quote){
 const changed=new Set()
 for(const [id,op] of Object.entries(quote.proposal)){
  const l=L[id];if(!l||opCapex(l,op)>1e-7)continue
  commissionOps(l,op,false);changed.add(network[id])
 }
 if(changed.size)reassign(changed)
}
function stationInvestment(k,available){
 // One economic project per review. Rank by local need, then verify the
 // finalists using the same station counterfactuals as the player.
 const types=['retail','access','transfer','bus','solar','park'],tested=[]
 const stops=[...(localStops[k]||[])].filter(i=>!g.works.some(w=>w.sid===i))
 if(!stops.length)return null
 for(const key of types){
  let best=null
  for(const i of stops){
   const t=stationStats[i],site=t.site,q=siteQuote(i,key)
   if(q.why||q.cost>available)continue
   const preview={retail:Math.min(62000,t.entry+t.exit+t.transfer*.65)*site.rent*t.book.occ*(t.load>.93?.38:1),
    access:t.entry*(1+.45*t.load),transfer:t.transfer*Math.min(t.walk,4),bus:t.entry*(1.4-site.a.activity),
    solar:t.book.energy,park:Math.min(6500,t.entry)*Math.max(0,1.2-site.a.density)}
   const score=preview[key]/q.cost
   if(score>0&&(!best||score>best.score))best={i,score}
  }
  if(!best)continue
  const v=stationCase(best.i,key)
  if(!v)continue
  const worth=decisionValue(v)
  if(worth>0&&v.riders>=-50&&v.relief>=-50&&v.after<=Math.max(.95,v.before))
   tested.push({i:best.i,...v,worth})
 }
 return tested.sort((a,b)=>b.worth-a.worth)[0]||null
}
function financingGuard(){
 const recent=g.reports.slice(0,3)
 const interest=-sum(recent,r=>r.items.interest||0)
 const margin=sum(recent,r=>r.operating)
 const cover=interest>1e-6?(margin+interest)/interest:null
 const losses=recent.length===3&&recent.every(r=>r.operating<0)
 const poor=cover!==null&&cover<1.15
 const why=losses?'连续三个月经营净额为负':poor?'近月经营现金对利息的覆盖仅 '+cover.toFixed(2)+' 倍':''
 return {cover,losses,poor,why,months:recent.length}
}
function manageMonth(record){
 const a=g.delegation
 if(!a?.active)return
 if(g.month>=a.end){a.active=false;logDecision('授权期满，已停止新增委托');return}
 if(record){
  const positive=Math.max(0,record.operating+Math.min(0,record.items.overhaul||0))
  a.added+=positive*a.topup
 }
 if(g.month<a.next)return
 a.next=g.month+a.interval
 if(g.market.pressure>.5||g.cash<a.reserve||g.debt>Math.max(1,tot.rev*12)*1.5){
  logDecision('杠杆或现金触及风控线，本轮不新增支出');return
 }
 let notes=[],expense=0
 if(a.ops&&byCity[a.k]?.length){
  const ids=byCity[a.k].filter(i=>L[i].routes.every(k=>k===a.k))
  const offer=scheduleOffer(ids,a.goal)
  if(offer.size&&offer.denied<=Math.max(150,sum(ids,i=>L[i].p.entries)*.002)){
   adoptSchedule(offer);notes.push('调整 '+offer.size+' 条线，预计月净额变化 '+(offer.gain*1e4).toFixed(0)+' 万')
  }
 }
 const guard=financingGuard()
 if(guard.why){
  notes.push(guard.why+'，暂停新增工程与证券投资')
  logDecision(notes.join('、'))
  return
 }
 const room=()=>Math.max(0,Math.min(a.budget+a.added-a.spent,freeCapital(a.reserve)))
 if(a.queue)return Pipeline.run(a,room())
 if(a.build){
  if(g.jobs.length>=a.cap)notes.push('全网在建数已达上限')
  else{
   const c={...a,budget:room()}
   const x=batchStep(c,[],true)
   const err=x.error||approveBatch(c,[x],true)
   if(err)notes.push(err)
   else{
    a.count++;a.spent+=x.e.cost;expense+=x.e.cost
    a.recent=[x.k,...a.recent].slice(0,6)
    notes.push('开工 '+x.d.name+'（'+x.rec.role+'），锁定 '+x.e.cost.toFixed(2)+' 亿')
   }
  }
 }
 if(a.works&&room()>.15){
  const ids=[...(localStops[a.k]||[])].sort((u,v)=>stationStats[v].load-stationStats[u].load)
  for(const i of ids){
   if(stationStats[i].load<.9)break
   const q=siteQuote(i,'gate')
   if(!q.why&&q.cost<=room()&&!beginSite(i,'gate')){
    a.spent+=q.cost;a.sites++;expense+=q.cost;notes.push(S[i][0]+' 扩容闸机');break
   }
  }
 }
 if(a.stationFund&&room()>.15){
  const offer=stationInvestment(a.k,Math.min(room(),3))
  if(offer&&!beginSite(offer.i,offer.key)){
   a.spent+=offer.cost;a.sites++;expense+=offer.cost
   notes.push(S[offer.i][0]+' '+offer.name+'，估计十年净现值 '+Math.round(offer.worth*1e4)+' 万')
  }else notes.push('本轮没有通过投资门槛的站区改造')
 }
 if(a.park&&record&&record.operating>0){
  const amount=Math.floor(Math.min(room()/1.0002,tradeRoom().bonds,record.operating*.2,20)*100)/100
  if(amount>=.1&&!executeTrade('bond',6,amount)){
   notes.push('买入半年债 '+amount.toFixed(2)+' 亿')
   a.spent+=amount*1.0002;expense+=amount*1.0002
  }
 }
 logDecision(notes.join('；')||'没有通过本轮门槛的调整，维持原方案',expense)
}
