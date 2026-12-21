'use strict'
// A local land mask. Index polygon edges by latitude to avoid a full polygon
// scan for every candidate. This is deliberately not a civil survey.
const Terrain=(()=>{
 let land,lakes,rivers
 function index(polygons){
  const rows=new Map()
  for(const path of polygons){
   for(let i=0;i<path.length;i++){
    const [x,y]=path[i],[u,v]=path[(i+1)%path.length]
    if(y===v)continue
    const rec={x,y,u,v,path}
    for(let j=Math.floor(Math.min(y,v)*10);j<=Math.floor(Math.max(y,v)*10);j++){
     if(!rows.has(j))rows.set(j,[])
     rows.get(j).push(rec)
    }
   }
  }
  return rows
 }
 function inside(rows,x,y){
  const rings=new Set()
  for(const e of rows.get(Math.floor(y*10))||[]){
   if((e.y>y)===(e.v>y)||x>=Math.max(e.x,e.u))continue
   if(x<e.x+(e.u-e.x)*(y-e.y)/(e.v-e.y)){
    if(rings.has(e.path))rings.delete(e.path);else rings.add(e.path)
   }
  }
  return !!rings.size
 }
 // 0 = mapped land, 1 = inland water, 2 = outside the land mask.
 function surface(x,y,foreign=false){
  if(!land){
   land=index([...M.land,...M.province]);lakes=index(M.lakes)
   rivers=new Map()
   for(const [grade,ps] of M.rivers)for(let i=1;i<ps.length;i++){
    const [a,b]=ps[i-1],[u,v]=ps[i]
    for(let j=Math.floor(Math.min(b,v)*10)-1;j<=Math.floor(Math.max(b,v)*10)+1;j++){
     if(!rivers.has(j))rivers.set(j,[])
     rivers.get(j).push({a,b,u,v,r:grade===1?.0044:.0015})
    }
   }
  }
  if(!inside(land,x,y))return 2
  if(inside(lakes,x,y))return 1
  for(const e of rivers.get(Math.floor(y*10))||[]){
   const dx=e.u-e.a,dy=e.v-e.b
   if(x<Math.min(e.a,e.u)-e.r||x>Math.max(e.a,e.u)+e.r)continue
   const t=clamp(((x-e.a)*dx+(y-e.b)*dy)/(dx*dx+dy*dy||1),0,1)
   if((x-e.a-dx*t)**2+(y-e.b-dy*t)**2<e.r**2)return 1
  }
  return 0
 }
 const wet=(x,y,foreign=false)=>surface(x,y,foreign)>0
 const zones=new Map()
 function cityContains(k,x,y){
  if(!zones.has(k)){
   const polys=M.district.filter(d=>d[3]===k).flatMap(d=>d[4])
   zones.set(k,polys.length?index(polys):null)
  }
  return !zones.get(k)||inside(zones.get(k),x,y)
 }
 return {surface,wet,cityContains}
})()
const goals={balanced:'均衡发展',coverage:'扩大覆盖',relief:'疏解拥挤',profit:'经营优先'}
const railColors=['#1b66dc','#e1444e','#079677','#8455c2','#e77f13','#037e9d','#ba377b','#5b8932','#5652b3','#b45a30','#0f9fae','#aa4744']
function planningDefaults(k=g.city){
 return {k,goal:'balanced',layout:'mesh',size:k==='820000'?5:7,form:1,amount:3,budget:300,reserve:500,technical:0,cap:3}
}
function stockDraft(rec,form=1,efficient=false,serial=g.serial){
 const op=preset(rec.mode)
 if(efficient&&rec.mode===0){op.gap=9;op.peak=5;op.cars=4}
 if(efficient&&rec.mode===1){op.gap=12;op.peak=7;op.cars=4}
 return {name:rec.name,color:railColors[serial%railColors.length],points:rec.points.map(p=>({...p})),form,fast:false,loop:!!rec.loop,mode:rec.mode,op}
}
function localMarket(k){
 const id=byCity[k]||[]
 return new Set(id.map(i=>network[i]))
}
// Compute on a shadow network. Adding stations to the forecast must never
// change the live roster or consume a project number, month or market draw.
function splitMarkets(lines){
 // Preserve independent OD samples for disconnected networks in the
 // same city. A new, unconnected line must not reroll any local journeys.
 const root=new Map(lines.map(l=>[l,l])),station=new Map(),sets=new Map()
 function find(l){
  while(l!==root.get(l)){root.set(l,root.get(root.get(l)));l=root.get(l)}
  return l
 }
 for(const l of lines)for(const id of l.st){
  if(station.has(id))root.set(find(l),find(station.get(id)))
  else station.set(id,l)
 }
 for(const l of lines){
  const id=find(l)
  if(!sets.has(id))sets.set(id,[])
  sets.get(id).push(l)
 }
 return [...sets.values()].map(group=>{
  const net=markets.get(network[group[0].id])
  return net&&net.lines.length===group.length&&group.every((l,i)=>l===net.lines[i])?net:Rail.build(group)
 })
}
function expansionWorld(cities,plans,short=false,inspect=null){
 const stationList=S,linesAt=links
 const touched=new Set()
 for(const k of cities)for(const n of localMarket(k))touched.add(n)
 for(const p of plans)for(const o of p.points)if(o.sid!=null)for(const id of links[o.sid]||[])touched.add(network[id])
 const existing=[...touched].flatMap(n=>markets.get(n)?.lines||[])
 if(!plans.length){
  const net=[...touched].map(n=>markets.get(n))
  if(inspect)return inspect(net)
  return Rail.run(net,g.month,false,true)
 }
 const hypothetical=[],cells=new Map()
 S=stationList.slice();links=linesAt.slice()
 try{
  for(let h=0;h<plans.length;h++){
   const d=plans[h],id=L.length+h
   const st=d.points.map(o=>{
    if(o.sid!=null)return o.sid
    if(!cells.has(o.k))cells.set(o.k,[...(localStops[o.k]||[])])
    const list=cells.get(o.k)
    const found=list.find(i=>Math.abs(o.x-S[i][1])<.00008&&Math.abs(o.y-S[i][2])<.00008)
    if(found!=null)return found
    list.push(S.length);return S.push([o.n,o.x,o.y,o.k,1])-1
   })
   const l={id,name:d.name,st,ids:st,loop:d.loop,km:length(st,d.loop),project:{...d,open:g.month-18},type:d.mode,op:normalOp(d.op,d.mode)}
   l.km*=1.07;hypothetical.push(l)
   for(const sid of st)links[sid]=[...(links[sid]||[]),id]
  }
  const built=splitMarkets([...existing,...hypothetical])
  if(inspect)return inspect(built)
  const result=Rail.run(built,g.month,true,true)
  if(short){
   hypothetical.at(-1).project.open=g.month
   // The service assignment is unchanged, but a new corridor ramps up.
   result.initial=Rail.run(built,g.month,false,true).tot
  }
  return result
 }finally{S=stationList;links=linesAt}
}
function planningArea(points,jobs=g.jobs){
 const cities=new Set(points.map(p=>p.k)),visited=new Set()
 let selected=[]
 for(let prev=-1;prev!==cities.size;){
  prev=cities.size
  for(const k of cities)for(const id of localMarket(k))if(!visited.has(id)){
   visited.add(id)
   for(const peer of groups[id]||[])cities.add(peer)
  }
  selected=jobs.filter(j=>j.points.some(p=>cities.has(p.k)))
  for(const j of selected)for(const p of j.points)cities.add(p.k)
 }
 return {cities,selected}
}
function forecastPlan(d,{jobs=g.jobs,initial=false,base=null}={}){
 const {cities,selected}=planningArea(d.points,jobs)
 const raw=base||expansionWorld(cities,selected)
 const scenario=expansionWorld(cities,[...selected,d],initial)
 const net=scenario.tot,old=raw.tot,p=scenario.lines[L.length+selected.length]
 const e=estimate(d),delta=net.operation-old.operation,users=net.entries-old.entries
 const impact=[]
 let relief=0
 for(let id=0;id<L.length;id++){
  const prior=raw.lines[id],after=scenario.lines[id]
  if(!prior||!after)continue
  const riders=after.pax-prior.pax,net=after.net-prior.net,pressure=prior.load-after.load
  if(Math.abs(net)<1e-6&&Math.abs(riders)<1&&Math.abs(pressure)<.0001)continue
  const value=prior.pax*(Math.max(0,prior.load-.7)-Math.max(0,after.load-.7))
  relief+=value
  impact.push({id,riders,net,pressure,old:prior.load,load:after.load})
 }
 impact.sort((a,b)=>Math.abs(b.riders)-Math.abs(a.riders))
 const forecast={impact:impact.slice(0,5),relief,utilization:p.utilization,peakLoad:p.peakLoad,offLoad:p.offLoad,peakCap:p.peakCap,offCap:p.offCap,intercity:p.intercity,intercityTransfers:p.intercityTransfers,intercityTickets:p.intercityTickets,energy:net.energy-old.energy,variable:Math.max(0,(net.station-old.station)*.09),net:delta,riders:users,denied:old.denied-net.denied,board:p.pax,load:p.load,direct:p.net,diversion:delta-p.net,
  mean:net.personMins/(net.entries||1)-old.personMins/(old.entries||1),
  service:net.subsidy-old.subsidy,tickets:net.tickets-old.tickets,lease:net.lease-old.lease,cost:net.cost-old.cost,
  rate:delta*12/e.cost,hold:delta>0?e.cost/delta/12:null,assumed:selected.length,
  initial:scenario.initial?scenario.initial.operation-old.operation:null,
  stationLoads:p.segments.map(a=>Math.max(a.pk,a.low)),km:e.km}
 return forecast
}
const Planner=(()=>{
 const distance=(a,b)=>Math.hypot((a.x-b.x)*Math.cos((a.y+b.y)*RAD/2),a.y-b.y)*111.2
 const span=(p,others,limit=Infinity)=>{
  let best=limit,f=Math.cos(p.y*RAD)
  for(const q of others){
   const y=Math.abs(q.y-p.y)*111.2
   if(y>=best)continue
   const x=(q.x-p.x)*111.2*f
   if(x*x+y*y<best*best)best=Math.sqrt(x*x+y*y)
  }
  return best
 }
 function explore(k,config={},skip=null,history=[]){
  const goal=config.goal||'balanced',n=config.size||(k==='820000'?5:7)
  const current=[...(localStops[k]||[])].map(stPoint),pending=g.jobs.flatMap(j=>j.points.filter(p=>p.k===k)),all=[...current,...pending]
  const prior=[...history,...(skip?[skip]:[])],viewed=prior.flatMap(r=>r.points)
  const recent=[...g.built,...g.jobs,...prior].flatMap(d=>d.points.filter(p=>p.k===k))
  const city={k,x:C[k][1],y:C[k][2],n:cn(k)+'中心'}
  const row=p=>p.sid==null?0:Math.min(1.7,Math.max(stationStats[p.sid].load,...links[p.sid].map(j=>L[j].p.load)))
  const hubRank=p=>-distance(p,city)*.18+Math.min(2,links[p.sid]?.length||0)*1.21+(goal==='relief'?5.7:1.4)*row(p)-Math.max(0,4-span(p,recent,5))*1.96
  const ranked=all.map(p=>({p,s:hubRank(p)})).sort((a,b)=>b.s-a.s)
  const hubs=[]
  for(const {p} of ranked){
   if(!hubs.length||span(p,hubs)>(k==='820000'?.69:3.1))hubs.push(p)
   if(hubs.length===12)break
  }
  if(!hubs.length)hubs.push(city)
  const candidates=[],seen=new Set(),cos=Math.max(.28,Math.cos(city.y*RAD))
  const newMode=config.technical===1?1:0,spacing=k==='820000'?.81:newMode?3.25:1.73
  const angle=(p,q)=>Math.atan2(q.y-p.y,(q.x-p.x)*cos)
  const design=Mesh.survey(k,config,spacing,n,prior)
  function snap(p,max=.48){
   if(p.sid!=null)return p
   const a=closest(all,o=>distance(o,p))
   return a&&distance(p,a)<max?a:p
  }
  // Score broad coverage first. Refine stations on a bounded set of alignments.
  function fallbackShapes(){
   const shapes=[]
   for(const center of hubs){
    for(let step=0;step<16;step++)for(const pos of [0,Math.floor(n/2),n-1]){
     const dir=step*Math.PI/16
     let value=.55*hubRank(center)
     const ps=Array.from({length:n},(_,j)=>{
      if(j===pos)return center
      const d=(j-pos)*spacing
      const p=newPoint(k,center.x+Math.cos(dir)*d/(111.2*cos),center.y+Math.sin(dir)*d/111.2,'')
      const gap=span(p,all,4),r=span(p,recent,3)
      value+=Math.min(1,gap/1.35)*2.7-Math.max(0,.87-gap)*2.15-Math.max(0,2.55-r)*1.78
      value-=Math.max(0,distance(p,city)-11)*.19
      if(gap<.46)value+=goal==='relief'?3.8:1.42
      return p
     })
     shapes.push({ps,value,center,dir})
    }
   }
   const rough=shapes.filter(s=>s.ps.every(p=>p.sid!=null||Terrain.cityContains(k,p.x,p.y))).sort((a,b)=>b.value-a.value)
   const shortlist=[],byAnchor=new Map()
   for(const s of rough){
    if((byAnchor.get(s.center)||0)>=11)continue
    byAnchor.set(s.center,(byAnchor.get(s.center)||0)+1)
    shortlist.push(s)
    if(shortlist.length===68)break
   }
   return shortlist
  }
  function choices(p,straight=false){
   if(p.n||p.sid!=null)return [{p,rate:2}]
   const snapped=snap(p,k==='820000'?.4:.59)
   if(snapped!==p)return [{p:snapped,rate:3}]
   const a=Math.floor(p.x*10),b=Math.floor(p.y*10)
   const nodes=[]
   for(let i=a-1;i<=a+1;i++)for(let j=b-1;j<=b+1;j++)for(const q of CityAtlas.cell(i,j)){
    if(Math.abs(p.y-q.y)>.0077||q.name.length>10||/出入口|高速|停车|交叉口|公司|煤矿|墓园|水库|收费站|大桥$|隧道$|厂区|加油站/.test(q.name))continue
    const d=distance(p,q)
    if(d>(straight?.23:.79))continue
    nodes.push({p:newPoint(k,q.x,q.y,''),rate:(q.kind>=0?2.38:q.t===2?1.36:.87)-1.6*d})
   }
   nodes.sort((a,b)=>b.rate-a.rate)
   nodes.push({p,rate:straight?1.6:0})
   const ok=nodes.filter(o=>Terrain.cityContains(k,o.p.x,o.p.y)&&!Terrain.wet(o.p.x,o.p.y,outside(k))&&span(o.p,all,1)>(k==='820000'?.45:.54)).slice(0,5)
   if(!ok.length)for(let i=0;i<8;i++){
    const q=newPoint(k,p.x+.0065*Math.cos(i*Math.PI/4)/cos,p.y+.0065*Math.sin(i*Math.PI/4),'')
    if(Terrain.cityContains(k,q.x,q.y)&&!Terrain.wet(q.x,q.y,outside(k))&&span(q,all,1)>.58)ok.push({p:q,rate:-1.5})
   }
   return ok
  }
  // Dynamic programming picks a continuous sequence through nearby POI,
  // with penalties for zigzags, awkward stop spacing and parallel coverage.
  function refine(s){
   const interval=s.step||spacing
   let beam=[{ps:[],v:0,dir:s.dir}]
   for(const [i,p] of s.ps.entries()){
    const options=choices(p,s.kind==='lattice')
    if(!options.length)return null
    const layer=[]
    for(const {p:q,rate} of options)for(const path of beam){
     const last=path.ps.at(-1)
     const d=last?distance(last,q):interval
     if(d<interval*.61||d>interval*1.46||d<spacing*.57||d>spacing*1.56)continue
     const dir=last?angle(last,q):s.dir
     const bend=1-Math.cos(dir-path.dir-(s.loop&&i>=2?2*Math.PI/n:0))
     if(bend>(s.loop?.31:.49))continue
     const shift=s.design?distance(p,q):0
     const v=path.v+rate-1.65*Math.abs(d-interval)-(s.design?11:5.5)*bend-(s.kind==='lattice'?8:s.loop?4.8:2.3)*shift
     layer.push({ps:[...path.ps,q],v,dir})
    }
    if(!layer.length)return null
    beam=layer.sort((a,b)=>b.v-a.v).slice(0,7)
   }
   return beam[0]
  }
  function offer(ps,mode=0,number=1,bonus=0,curated=false,shape=null){
   if(ps.length!==n||design.ringFirst!==!!shape?.loop)return
   const points=ps.map(o=>({...snap(o,k==='820000'?.41:.48)})),plan={points,mode,loop:!!shape?.loop,number,curated}
   if(prior.some(o=>sameRoute(plan,o))||points.some((p,i)=>points.slice(0,i).some(q=>distance(p,q)<.48)))return
   const key=points.map(o=>[o.x.toFixed(3),o.y.toFixed(3)].join()).join(';')
   if(seen.has(key))return
   seen.add(key)
   const fresh=[],open=[],under=[]
   let demand=0,novel=0,mapped=0,capacity=0,repeated=0,water=0,unserved=0,gaps=0
   const components=new Set(),corridors=new Set()
   for(let i=0;i<points.length;i++){
    const p=points[i],known=p.sid!=null
    const t=CityAtlas.at(p.k,p.x,p.y,known?S[p.sid][0]:'')
    if(known){
     open.push(p);capacity+=row(p)
     for(const id of links[p.sid]){components.add(network[id]);corridors.add(id)}
    }else if(pending.some(o=>sameStop(o,p)))under.push(p)
    else{
     if(!Terrain.cityContains(k,p.x,p.y)||Terrain.wet(p.x,p.y,outside(k)))return
     if(k==='820000'&&!(t.near[0]?.d<.68))return
     const gap=span(p,all,4)
     fresh.push(p)
     if(t.near.length)mapped++
     if(gap>=1.2)gaps++
     unserved+=t.pot*clamp((gap-.5)/1.5,0,1)
     novel+=Math.min(1,gap/1.68)
     demand+=t.pot*clamp(gap/1.25,.18,1)
    }
    repeated+=Math.max(0,2.4-span(p,viewed,3))
    if(i||plan.loop){
     const q=points.at(i-1)
     if(Terrain.wet((p.x+q.x)/2,(p.y+q.y)/2,outside(k)))water++
    }
   }
   if(fresh.length<(plan.loop?1:2)||all.length&&!open.length&&!under.length)return
   const through=distance(points[0],points.at(-1))
   const length=sum(points,(p,j)=>j||plan.loop?distance(p,points.at(j-1)):0)
   if(!curated&&(!plan.loop&&length/through>1.27||water>2))return
   const rated=design.optimize(plan,shape)
   if(!rated)return
   const quality=goal==='coverage'?3.6:goal==='relief'?1:2
   const xfer=Math.min(3,open.length)+under.length*.43+Math.min(3,corridors.size)*.43
   const score=rated.mesh.rating*(goal==='profit'?1.98:3.45)+bonus+demand/(goal==='profit'?2400:3650)+quality*novel+.6*mapped+xfer*(goal==='relief'?3.12:2.43)+capacity*(goal==='relief'?7.2:1.5)+Math.max(0,components.size-1)*6-repeated*1.7-water*1.8-length*(goal==='profit'?1.14:.44)
   const transfers=[...open,...under].map(p=>p.n)
   const why='新设 '+fresh.length+' 站'+(transfers.length?'，接入 '+transfers.join('、'):'')+(under.length?'（含在建）':'')
   candidates.push({...plan,...rated,score,why,novel,mapped,water,curated,raw:demand,open:open.length,capacity,unserved,gaps})
  }
  if(k===jn&&!design.ringFirst&&config.technical!==1&&n===7)for(const [i,ps] of jnPlans.entries()){
   offer(ps.map(v=>newPoint(k,v[1],v[2],v[0])),config.technical??(i===0||i===3?1:0),i+1,2,true)
  }
  for(const s of design.seeds()){
   const fit=refine(s)
   if(fit)offer(fit.ps,newMode,1,fit.v*.27,false,s)
  }
  if(!design.ringFirst&&candidates.length<25)for(const s of fallbackShapes()){
   const fit=refine(s)
   if(fit)offer(fit.ps,newMode,1,fit.v*.25)
  }
  // Narrow urban areas can have no straight 11-stop corridor. Sweep two
  // adjoining segments through a hub and test both half-lines as one plan.
  // Geometry, station uniqueness, land and conflict checks still apply.
  if(!design.ringFirst&&!candidates.length&&n>=7){
   const bent=[]
   for(const center of hubs)for(const scale of [.88,.78,1,.72])for(let step=0;step<32;step++)for(const bend of [-.69,-.39,.39,.69]){
    const dir=step*Math.PI/16,mid=Math.floor(n/2),ps=[]
    let v=0
    for(let j=0;j<n;j++){
     const a=dir+(j>mid?bend:0),d=(j-mid)*spacing*scale
     const p=j===mid?center:newPoint(k,center.x+Math.cos(a)*d/(111.2*cos),center.y+Math.sin(a)*d/111.2,'')
     if(p.sid==null&&!Terrain.cityContains(k,p.x,p.y))break
     if(Terrain.wet(p.x,p.y,outside(k)))v-=3
     if(k==='820000')v-=3*Math.min(1,CityAtlas.at(k,p.x,p.y).near[0]?.d??1)
     v+=Math.min(1,span(p,all,2)/1.1)
     ps.push(p)
    }
    if(ps.length===n)bent.push({ps,dir,v,center})
   }
   for(const s of bent.sort((a,b)=>b.v-a.v).slice(0,280)){
    const fit=refine(s)
    if(fit)offer(fit.ps,newMode,1,fit.v*.25)
   }
  }
  const finalists=[]
  const ordered=candidates.sort((a,b)=>b.score-a.score)
  const short=ordered.filter(r=>r.mesh.substantial&&r.mesh.stack===0)
  const more=ordered.filter(r=>r.mesh.x===1&&r.mesh.stack===0&&r.mesh.extremity<1)
  const byValue=[...short].sort((a,b)=>b.raw-a.raw)
  // Reserve a few full OD evaluations for high-demand corridors. A
  // secondary centre with fewer junctions can otherwise be screened out
  // by several near-identical, very well connected corridors.
  const dense=ordered[0]?.mesh.mature&&goal==='balanced'
  const connections=dense?ordered.filter(a=>!a.mesh.stack&&a.mesh.owned&&a.mesh.x>=2):[]
  const catchment=a=>a.raw+Math.min(3,a.mesh.x)*2600+Math.min(1,a.mesh.owned)*3800-a.water*4200
  const demandOrder=(a,b)=>catchment(b)-catchment(a)
  const fresh=dense?ordered.filter(a=>!a.mesh.stack&&(a.mesh.substantial||a.mesh.extremity<1)).sort(demandOrder):[]
  const picks=dense?unique([...ordered.slice(0,2),...connections.sort(demandOrder).slice(0,2),...fresh.slice(0,2),...byValue.slice(0,3),...connections,...ordered]):
    unique([...ordered.slice(0,4),...byValue.slice(0,3),...more.slice(0,2),...ordered])
  for(const c of picks){
   if(conflict(c))continue
   const used=nameSet(k),added=new Set()
   for(const p of c.points){
    if(p.sid!=null||pending.some(o=>sameStop(o,p)))continue
    if(p.n&&(used.has(p.n)||added.has(p.n)))p.n=''
    if(!p.n)Object.assign(p,chooseName(p,used))
    used.add(p.n);added.add(p.n)
   }
   c.name=numbered(k,1)
   if(validateDraftNames(c)||new StopNames(c.points.map(o=>o.n)).size!==c.points.length)continue
   if(finalists.some(f=>c.points.filter(o=>span(o,f.points,2)<.98).length>=Math.ceil(n*.55)))continue
   finalists.push(c)
   if(finalists.length===6)break
  }
  return finalists
 }
 return {explore,distance,span}
})()

// Keep every user-selected point in order. Between successive waypoints
// search a fan of nearby rail stops, places and city centres for feasible
// intermediate calls. Different spacings also cover periurban/express lines.
function connectWaypoints(d,spacing,priority='balanced'){
 const locked=d.points.map(p=>({...p})),used=new Map(),result=[],added=[]
 const known=new Map()
 if(!Number.isFinite(spacing)||spacing<.65||spacing>150||locked.length<2)return {error:'请先选起点和终点'}
 function register(k){
  if(known.has(k))return known.get(k)
  const ps=[...(localStops[k]||[])].map(stPoint).concat(g.jobs.flatMap(p=>p.points.filter(q=>q.k===k)))
  known.set(k,ps);used.set(k,nameSet(k,locked));return ps
 }
 const close=(p,list,r)=>Planner.span(p,list,r+.05)<r
 function candidates(a,b,j,n){
  const u=j/n,cos=Math.max(.27,Math.cos((a.y+b.y)/2*RAD))
  const origin={x:a.x+(b.x-a.x)*u,y:a.y+(b.y-a.y)*u}
  const mixed=a.k!==b.k
  let k=a.k
  if(mixed){
   const key=nearestCity(['',origin.x,origin.y])
   if(!outside(a.k)&&!outside(b.k)&&outside(key))return []
   if(![a.k,b.k].includes(key)&&dist(['',origin.x,origin.y],C[key])>Math.max(15,spacing*.8))return []
   k=key
  }
  const next=[],reference=register(k)
  const interval=Planner.distance(a,b)/n,limit=Math.min(interval*.44,d.mode===0?.94:d.mode===1?2.5:16)
  const consider=(p,kind,bonus)=>{
   const drift=Planner.distance(p,origin)
   if(drift>limit||close(p,locked,.4)||close(p,added,.35))return
   const known=kind==='转乘'||kind==='在建'
   if(!known&&(!Terrain.cityContains(k,p.x,p.y)||Terrain.wet(p.x,p.y,outside(k))||close(p,reference,.51)))return
   if(next.some(o=>Planner.distance(o.p,p)<.1))return
   const area=CityAtlas.at(k,p.x,p.y)
   if(!known&&k==='820000'&&!(area.near[0]?.d<.68))return
   const gap=Planner.span(p,reference,2)
   const traffic=p.sid!=null?Math.min(1.45,Math.max(...links[p.sid].map(l=>L[l].p.load))):0
   const coverage=Math.min(1,gap/1.35)
   const score=area.intensity*2+area.activity+.48*area.hub+bonus+(priority==='coverage'?4:1.3)*coverage+
    (priority==='relief'?3.7:1)*traffic-1.85*drift/(limit||1)
   next.push({p:{...p},score,kind})
  }
  for(const q of reference)consider(q,q.sid==null?'在建':'转乘',priority==='coverage'?1.55:3.05)
  if(mixed&&![a.k,b.k].includes(k))consider(newPoint(k,C[k][1],C[k][2],cn(k)+'中心'),'城市',3.5)
  if(!outside(k)){
   const i=Math.floor(origin.x*10),h=Math.floor(origin.y*10)
   let pool=[]
   for(let u=i-1;u<=i+1;u++)for(let v=h-1;v<=h+1;v++)for(const q of CityAtlas.cell(u,v)){
    if(/高速|收费站|停车|出入口|水库|桥$|隧道|陵园|公司/.test(q.name))continue
    const radius=Planner.distance(q,origin)
    if(radius<limit)pool.push({q,v:radius/limit-(q.kind>=0?.5:0)})
   }
   for(const {q} of pool.sort((a,b)=>a.v-b.v).slice(0,9))consider(newPoint(k,q.x,q.y,''),'地名',q.kind>=0?1.26:.69)
  }
  if(d.mode!==2||!mixed){
   consider(newPoint(k,origin.x,origin.y,''),'插站',0)
   if(!next.length)for(let j=0;j<6;j++)consider(newPoint(k,origin.x+.82*limit*Math.cos(j*Math.PI/3)/111.2/cos,origin.y+.82*limit*Math.sin(j*Math.PI/3)/111.2,''),'调整',-.5)
  }
  return next.sort((a,b)=>b.score-a.score).slice(0,7)
 }
 let skips=0,maxGap=0
 for(let h=0;h<locked.length-(d.loop?0:1);h++){
  const a=locked[h],b=locked[(h+1)%locked.length],len=Planner.distance(a,b)
  result.push(a)
  const count=Math.max(1,Math.round(len/spacing))
  if(count===1||Math.abs(a.x-b.x)>180)continue
  if(result.length+count+locked.length-h-1>181)return {error:'中间站超过 180 站上限，请加大站距或分段规划'}
  const interval=len/count
  let beam=[{v:0,points:[a],j:0}]
  for(let j=1;j<=count;j++){
   const opts=j===count?[{p:b,score:0,kind:'终'}]:candidates(a,b,j,count)
   const next=[]
   for(const c of opts)for(const path of beam){
    const last=path.points.at(-1),before=path.points.at(-2),dist=Planner.distance(last,c.p)
    if(j!==count&&dist<interval*.55)continue
    const bend=before?(Planner.distance(before,last)+dist)/Math.max(.01,Planner.distance(before,c.p))-1:0
    if(bend>.17)continue
    const v=path.v+c.score-2.8*Math.abs(dist/interval-(j-path.j))-28*bend
    next.push({v,points:[...path.points,c.p],j})
   }
   if(next.length)beam=next.sort((a,b)=>b.v-a.v).slice(0,12)
   else if(j<count)skips++
   else beam=[{points:[a,b],v:0}]
  }
  for(const p of beam[0].points.slice(1,-1)){
   register(p.k)
   const names=used.get(p.k)
   const shared=p.sid!=null||known.get(p.k).some(o=>sameStop(o,p))
   if(!shared&&(!p.n||names.has(p.n)))Object.assign(p,chooseName(p,names))
   if(!p.n)continue
   names.add(p.n);added.push(p);result.push(p)
  }
 }
 if(!d.loop)result.push(locked.at(-1))
 if(!added.length)return {error:'没有可补的站点，请缩短目标站距或检查站址及水域。'}
 const plan={...d,points:result}
 const why=buildIssue(plan)
 if(why)return {error:why}
 for(let j=d.loop?0:1;j<result.length;j++)maxGap=Math.max(maxGap,Planner.distance(result.at(j-1),result[j]))
 return {plan,added,skips,maxGap}
}
function constructionSurvey(d){
 const points=d.points
 if(points.length<2||typeof M==='undefined')return {dense:0,crossing:0,sea:0,uncertain:0}
 let dense=0,crossing=0,sea=0,uncertain=0
 for(const p of points){
  const info=CityAtlas.at(p.k,p.x,p.y)
  dense+=clamp((info.density-.58)/.64,0,1)
  if(p.sid==null&&info.confidence==='稀少')uncertain++
 }
 for(let i=d.loop?0:1;i<points.length;i++){
  const a=points.at(i-1),b=points[i],km=dist(pointArr(a),pointArr(b))
  if(km<.01)continue
  // Price the same land and water as the siting engine, even headlessly.
  // The coast is approximate. Short sea gaps are treated as bridges.
  // Only long continuous offshore runs use the subsea rate.
  const long=km>28
  const samples=long?Math.min(2200,Math.ceil(km/.32)):Math.min(54,Math.max(4,Math.ceil(km/.2)))
  const dx=b.x-a.x,step=km/samples,foreign=outside(a.k)
  const delta=dx>180?dx-360:dx< -180?dx+360:dx
  let water=0
  const flush=()=>{
   if(long&&water>=12)sea+=water*1.07
   else crossing+=water
   water=0
  }
  for(let j=0;j<samples;j++){
   const u=(j+.5)/samples,x=a.x+delta*u
   const surface=Terrain.surface(x>180?x-360:x< -180?x+360:x,a.y+(b.y-a.y)*u,foreign)
   if(long&&surface===2)water+=step
   else{
    if(water)flush()
    if(surface)crossing+=step
   }
  }
  if(water)flush()
 }
 return {dense:dense/points.length,crossing,sea,uncertain}
}
function discountedOutcome(f,e,config={}){
 // Nominal scenario analysis, not the monthly cash ledger. No terminal value.
 const capex=(config.capex??1)*e.cost,days0=Rail.climate(g.month).days
 const months=e.months+(config.delay||0),rate=(1+(config.discount??.04))**(1/12)-1
 const demand=config.demand??1,power=config.energy??1,contract=config.contract??1
 const fixed=f.cost-(f.variable||0),variable=(f.variable||0)
 const driver=1/(1+rate)
 let pv=-.3*capex,cash=pv,payback=null,owner=0
 for(let m=1;m<=months;m++){
  const payment=m<=e.months?.7*capex/e.months:0
  pv-=payment*driver**m;cash-=payment
 }
 for(let y=1;y<=360;y++){
  const factor=clamp(.46+(y-1)*.0375,.46,1)*demand
  const inflow=(f.tickets*factor+f.lease*(.45+.55*factor)+f.service*contract*(.6+.4*factor))
  const outflow=fixed+variable*factor+f.energy*(power-1)
  const net=(inflow-outflow)*365.2425/(12*days0)
  cash+=net;pv+=net*driver**(months+y)
  if(y<=12)owner+=net
  if(cash>=0&&payback==null)payback=(months+y)/12
 }
 return {pv,payback,firstYear:owner,rate,months,cash}
}
// Explicit gateway choices allow a player to trade the shortest capital
// alignment for a city-centre terminal or an established interchange.
function gatewayPlans(a,b){
 if(a===b)return []
 function terminals(k,dest){
  let choices=[...(localStops[k]||[])].map(stPoint)
  if(!choices.length)choices=g.jobs.flatMap(j=>j.points.filter(o=>o.k===k).map(o=>({...o})))
  if(!choices.length)choices.push(newPoint(k,C[k][1],C[k][2],cn(k)+'中心'))
  const rated=choices.map(p=>{
   const s=stationStats[p.sid],city=dist(C[k],pointArr(p)),near=dist(C[dest],pointArr(p))
   const reach=s?2.1*Math.min(3,s.site.mix-1)+1.45*s.site.a.hub+Math.log1p((s.entry+s.transfer)/12000):0
   const spare=s?Math.max(0,s.load-.87)*8:0
   return {p,city,near,reach,spare,lines:s?.site.mix||0}
  })
  const shortlist=new Set()
  for(const score of [v=>v.city,v=>v.near,v=>-v.reach+v.spare+v.city*.09]){
   for(const v of [...rated].sort((u,v)=>score(u)-score(v)).slice(0,9))shortlist.add(v)
  }
  return [...shortlist]
 }
 const origin=terminals(a,b),destination=terminals(b,a),pairs=[]
 for(const x of origin)for(const y of destination){
  const km=dist(pointArr(x.p),pointArr(y.p)),core=x.city+y.city
  if(km<.15)continue
  const reach=x.reach+y.reach-x.spare-y.spare
  pairs.push({points:[x.p,y.p],km,core,reach,links:x.lines+y.lines})
 }
 const variants=[]
 for(const [label,rank] of [['枢纽优先',q=>q.km*.08+q.core*.12-q.reach],['缩短里程',q=>q.km],['接近中心',q=>q.core+q.km*.04-q.reach*.16]]){
  for(const q of [...pairs].sort((a,b)=>rank(a)-rank(b)).slice(0,7)){
   if(variants.some(v=>sameRoute(v,q))||conflict(q)?.block)continue
   const mode=q.km>120?2:1
   const d=stockDraft({...q,mode,name:cn(a)+'—'+cn(b)+'线'})
   d.op.fare=intercityFare(q.km,mode)
   variants.push({...q,d,label,e:estimate(d)})
   break
  }
 }
 return variants
}
