'use strict'
function verifySave(v){
 const valid=ok=>{if(!ok)throw Error('存档字段无效')}
 const number=(x,lo=-1e12,hi=1e12)=>Number.isFinite(x)&&x>=lo&&x<=hi
 const int=(x,lo=0,hi=1e8)=>Number.isInteger(x)&&number(x,lo,hi)
 const arr=(x,n=1e5)=>Array.isArray(x)&&x.length<=n
 const obj=x=>x&&typeof x==='object'&&!Array.isArray(x)
 const text=(s,n=512)=>typeof s==='string'&&s.length<=n
 const kv=(d,fn)=>obj(d)&&Object.entries(d).every(([k,x])=>String(+k)===k&&int(+k)&&fn(x,+k))
 function checkOp(o){
  return obj(o)&&int(o.cars,2,12)&&int(o.gap,2,40)&&number(o.fare,1,880)&&int(o.hours,10,24)&&
   int(o.peak??4,2,40)&&int(o.pass??0,0,50)&&int(o.drive??1,0,2)&&int(o.care??1,0,2)&&int(o.dwell??40,20,90)&&
   (o.atStop==null||kv(o.atStop,(s,i)=>i<1e4&&int(s,20,90)))&&[o.auto,o.regen].every(x=>x==null||typeof x==='boolean')
 }
 valid(obj(v)&&(!Object.hasOwn(v,'world')||v.world==='metro-islands')&&[version,3].includes(v.version)&&keys.includes(v.city)&&int(v.month)&&int(v.serial)&&number(v.cash)&&number(v.debt,0))
 valid(arr(v.jobs,3000)&&arr(v.built,5000)&&arr(v.history,120)&&arr(v.news,120))
 valid(kv(v.ops,checkOp)&&kv(v.up,x=>int(x,0,3))&&v.history.every(a=>arr(a,12)&&a.every(x=>number(x))))
 valid(v.news.every(a=>arr(a,2)&&int(a[0])&&text(a[1])))
 valid(!v.ledger||kv(v.ledger,a=>arr(a,13)&&a.every(r=>arr(r)&&[7,14].includes(r.length)&&r.every(x=>number(x)))))
 const ids=new Set()
 for(const p of [...v.built,...v.jobs]){
  valid(obj(p)&&int(p.id,1,v.serial)&&!ids.has(p.id)&&text(p.name,64)&&/^#[0-9a-f]{6}$/i.test(p.color)&&int(p.mode,0,2)&&int(p.form,0,3)&&checkOp(p.op))
  ids.add(p.id)
  valid(int(p.months,1)&&int(p.left,0,p.months)&&number(p.due,0)&&number(p.km,0)&&number(p.cost,0)&&number(p.rushPaid||0,0))
  valid((p.rollingStock==null||int(p.rollingStock,1,1e9)))
  valid(arr(p.points,180)&&p.points.length>=2&&p.points.every(o=>obj(o)&&keys.includes(o.k)&&text(o.n,64)&&number(o.x,-180,180)&&number(o.y,-90,90)&&(o.sid==null||int(o.sid))))
  if(v.built.includes(p))valid(int(p.open,0,v.month)&&p.left===0)
  else valid(p.left>0)
  if(p.forecast)valid(Object.values(p.forecast).every(x=>number(x)))
 }
 if(v.version===3){
  const allowed=['month','city','cash','jobs','built','up','ops','news','history','serial','debt','ledger','originalDemandNames','policy']
  v=Object.fromEntries(allowed.filter(k=>Object.hasOwn(v,k)).map(k=>[k,v[k]]))
 }
 prepareState(v)
 function target(m,closed){
  const sample=o=>obj(o)&&sampleKeys.every(k=>number(o[k]))&&(!['mesh','relay'].includes(m.key)||int(o.joints)&&int(o.cycles)&&number(o.critical,0,1))&&
   (m.key!=='relay'||m.k===Relay.k&&int(o.isolated,0,375)&&number(o.budget,0))
  valid(obj(m)&&Object.hasOwn(campaigns,m.key)&&keys.includes(m.k)&&int(m.month,0,v.month)&&sample(m.base))
  const duration=campaigns[m.key].months
  valid(arr(m.samples,duration)&&m.samples.every(sample)&&int(m.bailouts,0,m.samples.length))
  if(closed)valid(int(m.finished,m.month,v.month)&&typeof m.abandoned==='boolean'&&m.finished===m.month+m.samples.length)
  else valid(m.month+m.samples.length===v.month&&m.samples.length<duration)
 }
 if(v.mission)target(v.mission,false)
 valid(arr(v.honors,8))
 for(const m of v.honors)target(m,true)
 valid(v.relay==null||typeof v.relay==='boolean')
 const challenge=[v.mission,...v.honors].filter(m=>m?.key==='relay')
 valid(!challenge.length||v.relay===true)
 if(v.relay){
  const original=v.built.filter(d=>d.id<=6),center=original[0]?.points[0]
  valid(original.length===6&&original.every(d=>d.open===0&&d.points.length===6&&
   d.points.every(p=>p.k===Relay.k)&&sameStop(center,d.points[0])))
  const old=original.flatMap(d=>d.points.slice(1))
  valid(old.every((p,i)=>!sameStop(p,center)&&!old.slice(0,i).some(q=>sameStop(p,q))))
  valid(v.month>=18&&challenge.every(m=>m.month===18&&m.base.isolated===375))
 }
 valid(int(v.noteSerial)&&arr(v.notebook,36)&&new Set(v.notebook.map(a=>a.id)).size===v.notebook.length&&
  v.notebook.every(a=>int(a.id,1,v.noteSerial)&&int(a.month,0,v.month)&&validDrawing(a.d)))
 const m=v.market,f=v.fund,b=v.cashBook
 valid(obj(m)&&int(m.seed,0,4294967295)&&number(m.business,.4,2)&&number(m.energy,.3,3)&&number(m.property,.1,4)&&number(m.annual,.004,.1)&&number(m.loanRate,.001,.2)&&number(m.pressure,0,1))
 valid(arr(m.stocks)&&m.stocks.length===issuers.length&&m.stocks.every(s=>number(s.price,.00001)&&number(s.eps)&&number(s.stress,0,1)&&number(s.div,0)&&arr(s.prices,61)&&s.prices.length&&s.prices.every(x=>number(x,.00001))))
 valid(obj(f)&&int(f.id)&&kv(f.shares,(h,i)=>i<issuers.length&&number(h.qty,0)&&number(h.basis,0)&&number(h.income,0))&&arr(f.bonds,300))
 valid(f.bonds.every(q=>int(q.id,1,f.id)&&int(q.start,0,v.month)&&number(q.face,0)&&number(q.coupon,0,.2)&&int(q.end,v.month+1,v.month+60)))
 valid(new Set(f.bonds.map(q=>q.id)).size===f.bonds.length&&[f.realized,f.dividends,f.interest,f.fees,v.retained].every(x=>number(x)))
 valid(arr(f.trades,100)&&f.trades.every(r=>arr(r,4)&&int(r[0])&&text(r[1])&&number(r[2])&&number(r[3])))
 valid(kv(v.health,x=>number(x,0,1))&&kv(v.platforms,x=>int(x,2,12))&&kv(v.stock,x=>int(x,0,1e9))&&kv(v.sites,s=>obj(s)&&Object.entries(s).every(([k,n])=>k==='staff'?int(n,0,2):k==='partner'?n===2:Object.hasOwn(civilWorks,k)&&int(n,0,civilWorks[k].max))))
 valid(arr(f.ventures,5000)&&number(f.partnerIncome,0)&&new Set(f.ventures.map(z=>z.sid)).size===f.ventures.length)
 for(const z of f.ventures){
  valid(int(z.sid)&&v.sites[z.sid]?.partner===2&&int(z.type,0,2)&&[.2,.3,.4].includes(z.share)&&[.35,.55,.7].includes(z.leverage))
  valid(['asset','debt','basis','impairment','dividends'].every(k=>number(z[k],0))&&number(z.cost,.01)&&number(z.rate,.001,.2)&&number(z.cash)&&int(z.pressure,0,2))
  valid(int(z.start,0,v.month)&&int(z.open,z.start,z.start+36)&&arr(z.history,36)&&z.history.every(r=>arr(r,8)&&r.length===8&&r.every(x=>number(x))))
 }
 valid(Object.entries(v.sites).every(([i,s])=>!s.partner||f.ventures.some(z=>z.sid===+i)))
 valid(arr(v.works)&&v.works.every(w=>int(w.sid)&&Object.hasOwn(civilWorks,w.key)&&int(w.open,v.month+1)&&number(w.cost,0)))
 valid(arr(v.capital)&&v.capital.every(w=>int(w.end,v.month+1)&&number(w.cost,0)&&int(w.life,1,360)))
 const book=x=>obj(x)&&Object.entries(x).every(([k,n])=>Object.hasOwn(flowNames,k)&&number(n))
 const notes=x=>arr(x,40)&&x.every(r=>arr(r,3)&&Object.hasOwn(flowNames,r[0])&&number(r[1])&&text(r[2]))
 valid(obj(b)&&book(b.items)&&number(b.start)&&notes(b.notes)&&Math.abs(v.cash-b.start-sum(Object.values(b.items)))<.00001)
 valid(arr(v.reports,120)&&v.reports.every(q=>int(q.m)&&book(q.items)&&notes(q.notes)&&['opening','closing','unrealized','realized','depreciation','operating','earnings','entries','pax','denied','wait','mark','booked','valuation','debt','service','power','station','staff','track','vehicles','pkm','over'].every(k=>number(q[k]))&&Math.abs(q.closing-q.opening-sum(Object.values(q.items)))<.00001))
 valid(arr(v.decisions,90)&&v.decisions.every(z=>int(z.month)&&text(z.why)&&number(z.amount)))
 const a=v.delegation
 if(a){
  valid(obj(a)&&keys.includes(a.k)&&Object.hasOwn(goals,a.goal)&&(a.layout==null||Object.hasOwn(layoutModes,a.layout))&&int(a.end)&&int(a.next)&&int(a.interval,1,36)&&int(a.cap,1,12)&&int(a.scope,0,2)&&int(a.size,4,12)&&int(a.technical,0,1)&&int(a.form,0,2))
  valid(number(a.topup,0,1)&&number(a.reserve,0)&&number(a.budget,0)&&number(a.added,0)&&number(a.spent,0)&&arr(a.recent,10)&&a.recent.every(k=>keys.includes(k))&&int(a.start)&&int(a.duration,1,240)&&int(a.count)&&int(a.sites))
  if(a.zone!=null)valid(obj(a.zone)&&a.zone.k===a.k&&a.scope===0&&text(a.zone.n,80)&&number(a.zone.x,-180,180)&&number(a.zone.y,-90,90)&&[.5,1,1.5,2,3,5].includes(a.zone.radius))
  if(a.queue!=null){
   const q=a.queue
   valid(obj(q)&&int(q.batch,1,Math.min(6,a.cap))&&int(q.initial,1,6)&&arr(q.pending,6)&&a.count+q.pending.length===q.initial)
   valid(a.build&&!a.works&&!a.ops&&!a.park&&!a.stationFund&&a.scope===0&&!a.topup&&!a.added&&a.spent<=a.budget+1e-6)
   valid((q.floor===null||number(q.floor,-100,100))&&new Set(q.pending.map(x=>x.id)).size===q.pending.length)
   valid(q.pending.every(r=>int(r.id,1,v.noteSerial)&&number(r.quote,0)&&validDrawing(r.d)&&r.d.points.length>=2&&r.d.points.every(p=>p.k===a.k)))
   valid(!a.active||q.pending.length&&q.pending.every(r=>{
    const saved=v.notebook.find(b=>b.id===r.id)
    return saved&&JSON.stringify(blueprint(saved.d))===JSON.stringify(blueprint(r.d))
   }))
  }
  valid([a.active,a.build,a.park,a.ops,a.works,a.stationFund??false,a.reuseRing??false].every(x=>typeof x==='boolean'))
 }
 return v
}
function installGame(value){
 const old=g,prepared=verifySave(value)
 try{
  g=prepared;g.world="metro-islands";rebuild()
  const sid=i=>Number.isInteger(i)&&S[i]?.[4]===1&&!!links[i]?.length
  for(const o of [...g.built,...g.jobs].flatMap(p=>p.points))if(o.sid!=null&&(!sid(o.sid)||!sameStop(o,stPoint(o.sid))))throw Error('站位失配')
  if(!Number.isFinite(tot.net)||!Number.isFinite(positions().gain)||g.works.some(w=>!sid(w.sid))||Object.keys(g.sites).some(i=>!sid(+i)))throw Error('账簿或站点不匹配')
  return migrateNames()
 }catch(e){g=old;rebuild();throw e}
}
function boot(){
 try{
  let raw=localStorage.getItem(saveKey)
  if(!raw&&!relayMode){raw=localStorage.getItem(legacyKey);fromLegacy=!!raw}
  if(raw){
   const game=JSON.parse(raw)
   if(!!game?.relay!==relayMode)throw Error('存档模式不匹配')
   return installGame(game)
  }
 }catch(e){loadError=true;saved=false;console.warn('已保留无法加载的本机存档',e.message)}
 if(relayMode&&!loadError)Relay.seed()
 else {g=blank();rebuild()}
 return 0
}
