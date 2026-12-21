'use strict'
// Sparse, deterministic OD assignment. Times in minutes, money in RMB/day until
// the final conversion to 100 million RMB/month. An OD is one paid journey.
const carPrice=[.067,.092,.181]
function dwellAt(op,i){return op.atStop?.[i]??op.dwell}
function dwellDelta(op,stops,loop){
 if(!op.atStop)return 0
 let seconds=0
 for(const [id,n] of Object.entries(op.atStop)){
  if(+id>=stops)continue
  seconds+=(n-op.dwell)*(loop||(+id>0&&+id<stops-1)?1:.5)
 }
 return seconds
}
function dwellCapacity(seconds){return clamp(.98+(seconds-40)*.003,.84,1)}
function fleetNeeds(km,stops,loop,type,op){
 const turn=loop?0:6
 const mins=runTime(km,type,op)+Math.max(0,stops-(loop?0:1)-1)*op.dwell/60+dwellDelta(op,stops,loop)/60
 return {mins,fleet:Math.max(2,Math.ceil((mins+turn)*2/Math.min(op.peak,op.gap)*1.11))}
}
function fleetCars(l,op){return fleetNeeds(l.km,l.st.length,l.loop,l.type,op).fleet*op.cars}
function ownedCars(l){return g.stock[l.id]??l.project?.rollingStock??(l.p?l.p.fleet*l.p.op.cars:fleetCars(l,l.op))}
const Rail=(()=>{
 const horizon=15, EPS=1e-9

 function slotCost(l,op){
  return .5*(.46*op.peak+.54*op.gap)*1.55+Math.min(13,op.fare*.93)
 }
 function topology(lines){
  const nodes=[],byStop=new Map(),edges=[]
  for(const l of lines){
   const begin=nodes.length
   for(let i=0;i<l.st.length;i++){
    const s=l.st[i],index=nodes.length
    if(!byStop.has(s))byStop.set(s,[])
    byStop.get(s).push(index)
    nodes.push({s,l,i,adj:[],board:slotCost(l,l.op)})
   }
   const n=l.st.length
   for(let j=0;j<n-(l.loop?0:1);j++){
    const x=begin+j,y=begin+(j+1)%n
    const km=dist(S[l.st[j]],S[l.st[(j+1)%n]])*1.07
    const mean=(dwellAt(l.op,j)+dwellAt(l.op,(j+1)%n))*.5
    const mins=runTime(km,l.type,l.op)+(mean-l.op.dwell)/60,idx=edges.length
    const platform=dwellCapacity(mean)/dwellCapacity(l.op.dwell)
    const regional=!!l.project&&l.type>0&&km>=28*1.07&&S[nodes[x].s][3]!==S[nodes[y].s][3]
    edges.push({l,j,km,mins,platform,regional})
    nodes[x].adj.push({to:y,seg:idx,time:mins})
    nodes[y].adj.push({to:x,seg:idx,time:mins})
   }
  }
  const ids=[...byStop.keys()].sort((a,b)=>a-b),sites=new Map()
  for(const s of ids){
   const list=byStop.get(s),t=siteProfile(s,list.length)
   sites.set(s,t)
   for(const a of list)for(const b of list)if(a!==b)
    nodes[a].adj.push({to:b,time:1.38*t.walk+nodes[b].board+2.2,seg:-1})
  }
  return {nodes,byStop,edges,ids,sites,lines}
 }
 // Min-heap over stop/platform pairs. This keeps through-service separate
 // from changing trains even when two lines use the same station.
 function routeTree(net){
  const {nodes,byStop}=net,n=nodes.length,prev=new Int32Array(n),via=new Int32Array(n)
  const times=new Float64Array(n),heap=[],cost=[]
  let size=0
  function push(i,v,p,e){
   if(times[i]<=v)return
   times[i]=v;prev[i]=p;via[i]=e
   let a=size++
   while(a>0){const b=(a-1)>>1;if(cost[b]<=v)break;heap[a]=heap[b];cost[a]=cost[b];a=b}
   heap[a]=i;cost[a]=v
  }
  function from(s){
   times.fill(Infinity);size=0
   for(const i of byStop.get(s))push(i,nodes[i].board+(s*17+nodes[i].l.id*41+s*nodes[i].l.id*11)%37*.006,-1,-1)
   while(size){
    const id=heap[0],v=cost[0],item=heap[--size],val=cost[size]
    let i=0
    while(2*i+1<size){
     let b=2*i+1
     if(b+1<size&&cost[b+1]<cost[b])b++
     if(cost[b]>=val)break
     heap[i]=heap[b];cost[i]=cost[b];i=b
    }
    heap[i]=item;cost[i]=val
    if(v>times[id])continue
    // Explicit long-distance arcs draw from the city-pair pool below.
    // Do not also reallocate local commuters to remote work destinations.
    for(const a of nodes[id].adj)if(a.seg<0||!net.edges[a.seg].regional)push(a.to,v+a.time,id,a.seg)
   }
  }
  return {times,prev,via,from}
 }
 function trace(net,tree,to){
  let j=to,legs=[],leg,route=[],bound=net.nodes.length+1
  const {nodes,edges}=net
  while(tree.prev[j]!==-1&&--bound>0){
   const seg=tree.via[j],k=tree.prev[j]
   if(seg>=0){
    const e=edges[seg]
    if(!leg||leg.l!==e.l){leg={l:e.l,to:nodes[j].s,from:0,km:0,mins:0};legs.unshift(leg)}
    leg.km+=e.km;leg.mins+=e.mins;leg.from=nodes[k].s
    route.push(seg)
   }
   j=k
  }
  return {legs,route}
 }
 // A second, non-local market for explicitly built intercity services.
 // One pair of cities has one pool of travellers. They may take another
 // operator, road or air, so opening a duplicate cannot double this pool.
 function intercityTrips(net,samples){
  const pools=new Map(),legList=new Map()
  for(let e=0;e<net.edges.length;e++){
   const l=net.edges[e].l
   if(!l.project||l.type===0||l.km<30)continue
   if(!legList.has(l))legList.set(l,[])
   legList.get(l).push(e)
  }
  function mass(k){
   if(outside(k))return clamp(Math.sqrt((C[k][6]||480000)/4000000),.33,2.2)
   const size=CityAtlas.size(k),pot=cityScale[cn(k)]||.78
   return clamp(size**1.46*(.78+.22*pot),.34,2.15)
  }
  for(const [l,edges] of legList){
   const candidates=new Map(),op=l.op
   for(let i=0;i<l.st.length;i++){
    const sid=l.st[i],k=S[sid][3],z=net.sites.get(sid)
    const value=1.2*z.a.hub+Math.min(2,z.mix-1)*.32+.32*z.a.density+.34*(6.6-z.access)-.022*Math.min(37,z.a.center)
    if(!candidates.has(k)||candidates.get(k).value<value)candidates.set(k,{i,sid,z,value,k})
   }
   const stops=[...candidates.values()].sort((a,b)=>a.i-b.i)
   for(let i=0;i<stops.length;i++)for(let j=i+1;j<stops.length;j++){
    const a=stops[i],b=stops[j],d=dist(S[a.sid],S[b.sid])
    if(d<28)continue
    const pair=[a.k,b.k].sort().join('/')
    let route=edges.slice(a.i,b.i)
    if(l.loop){
     const other=edges.slice(b.i).concat(edges.slice(0,a.i))
     if(sum(route,e=>net.edges[e].mins)>sum(other,e=>net.edges[e].mins))route=other
    }
    const ride=sum(route,e=>net.edges[e].mins),km=sum(route,e=>net.edges[e].km)
    const border=outside(a.k)!==outside(b.k)||outside(a.k)&&C[a.k][3]!==C[b.k][3]
    const share=clamp((d-28)/57,.035,1)
    const travel=share*40500*(mass(a.k)*mass(b.k))**.72/(1+(d/710)**1.18)*(border?.36:1)
    if(!pools.has(pair))pools.set(pair,{travel,choices:[]})
    const ticket=op.fare*clamp(km/Math.max(1,l.km),.18,1),commuter=ticket*(1-op.pass*.01)
    const refFare=7+.35*d
    const alternative=Math.min(26+d*.814,87+d*.32,218+d*.088)
    const access=clamp(52-(a.value+b.value)*7,10,54)+(border?50:0)
    const relativeTime=(alternative-ride-access)/clamp(27+d*.074,29,124)
    const choice=(fare,gap)=>Math.exp(clamp(relativeTime+1.36*(1-fare/refFare)-.019*(gap-12),-9,3))*(op.hours/17)**.95
    pools.get(pair).choices.push({a,b,l,route,ride,km,ticket,commuter,peak:choice(commuter,op.peak),off:choice(ticket,op.gap)})
   }
  }
  // List one-change alternatives only at an identical physical platform.
  // They compete for the same pair demand as direct trains. Bound search
  // at busy stations and reject changes that double back through a city.
  const arrivals=new Map()
  for(const {choices} of pools.values())for(const d of choices){
   for(const reverse of [false,true]){
    const leg=reverse?{...d,a:d.b,b:d.a,route:[...d.route].reverse()}:d
    if(!arrivals.has(leg.b.sid))arrivals.set(leg.b.sid,[])
    arrivals.get(leg.b.sid).push(leg)
   }
  }
  for(const [via,legs] of arrivals){
   const near=legs.sort((a,b)=>a.ride-b.ride).slice(0,28)
   for(let i=0;i<near.length;i++)for(const out of near.slice(i+1)){
    const incoming=near[i],a=incoming.a,b=out.a
    if(incoming.l===out.l||a.k===b.k)continue
    const d=dist(S[a.sid],S[b.sid]),km=incoming.km+out.km
    if(d<28||km>1.9*d||incoming.route.some(e=>out.route.includes(e)))continue
    const pair=[a.k,b.k].sort().join('/')
    const ride=incoming.ride+out.ride,walk=net.sites.get(via).walk
    const ticket=incoming.ticket+out.ticket,commuter=incoming.commuter+out.commuter
    const border=outside(a.k)!==outside(b.k)||outside(a.k)&&C[a.k][3]!==C[b.k][3]
    const share=clamp((d-28)/57,.035,1)
    const travel=share*40500*(mass(a.k)*mass(b.k))**.72/(1+(d/710)**1.18)*(border?.36:1)
    if(!pools.has(pair))pools.set(pair,{travel,choices:[]})
    const transfer=walk*1.38+6
    const refFare=7+.35*d,alt=Math.min(26+d*.814,87+d*.32,218+d*.088)
    const access=clamp(52-(a.value+b.value)*7,10,54)+(border?50:0)
    const relative=(alt-ride-access-transfer)/clamp(27+d*.074,29,124)
    const op=incoming.l.op,op2=out.l.op
    const choice=(fare,gap)=>Math.exp(clamp(relative+1.36*(1-fare/refFare)-.019*(gap-12),-9,3))*(Math.min(op.hours,op2.hours)/17)**.95*.72
    const pk=op.peak+op2.peak,gap=op.gap+op2.gap
    const route=incoming.route.concat([...out.route].reverse())
    pools.get(pair).choices.push({a,b,incoming,out,via,route,ride,km,ticket,commuter,walk,pk,gap,peak:choice(commuter,pk),off:choice(ticket,gap)})
   }
  }
  for(const {travel,choices} of pools.values()){
   const peakTotal=1.34+sum(choices,o=>o.peak),offTotal=1.34+sum(choices,o=>o.off)
   for(const o of choices){
    const {a,b,l,route,ride,km,ticket,commuter}=o
    const peak=travel*.36*o.peak/peakTotal/2,off=travel*.64*o.off/offTotal/2
    for(const [from,to] of [[a.sid,b.sid],[b.sid,a.sid]]){
     let legs
     if(l)legs=[{l,from,to,share:1,weight:1,km,mins:ride}]
     else{
      const direct=from===a.sid?[o.incoming,o.out]:[o.out,o.incoming]
      legs=direct.map((d,i)=>({l:d.l,from:i?o.via:from,to:i?to:o.via,share:d.ticket/ticket,
       peakShare:d.commuter/commuter,weight:d.ticket,km:d.km,mins:d.ride}))
     }
     samples.push({from,to,legs,route,peak,off,commuter,ticket,km,ride,waitPeak:(l?l.op.peak:o.pk)/2,waitOff:(l?l.op.gap:o.gap)/2,
      walk:o.walk||0,projects:legs.map(leg=>leg.l.project),intercity:true})
    }
   }
  }
 }
 function build(lines){
  const net=topology(lines),{ids,byStop,nodes,sites}=net,tree=routeTree(net)
  const weights=new Float64Array(ids.length),targets=new Int32Array(ids.length)
  const samples=[]
  for(const from of ids){
   const origin=sites.get(from),a=S[from]
   tree.from(from)
   let total=0,compete=0,close=0,reachable=0
   for(let i=0;i<ids.length;i++){
    const to=ids[i]
    if(to===from){weights[i]=0;continue}
    let j=byStop.get(to)[0]
    for(const k of byStop.get(to))if(tree.times[k]<tree.times[j])j=k
    if(!Number.isFinite(tree.times[j])){weights[i]=0;continue}
    const b=S[to],t=sites.get(to),d=dist(a,b)
    if(d<1.5)compete+=Math.max(0,1-d/1.5)**1.45
    const impedance=tree.times[j]+.72*t.access
    const inter=a[3]!==b[3],travel=Math.min(1,d/2)
    const local=inter?clamp((125-d)/45,0,1):1
    const w=local*t.jobs*travel*Math.exp(-Math.min(25,impedance/(inter?42:27.5)))*(inter?.45:1)
    targets[i]=j;weights[i]=w;total+=w
    if(w>0)reachable++
    if(d<=12)close+=w
   }
   if(total<=0)continue
   const share=1/(1+.64*compete)
   const accessibility=.36+.64*(1-Math.exp(-(total+close*.15)/69000))
   const potential=origin.demand*share*accessibility*Math.exp((6.6-origin.access)*.046)
   // Systematic probability-proportional-to-size draw, no RNG state.
   const count=Math.min(horizon,reachable),all=reachable<=horizon
   let cursor=((from*0.61803398875+.241)%1)*total/count,running=0
   for(let i=0;i<ids.length;i++){
    if(!weights[i])continue
    running+=weights[i]
    let portion=0
    if(all)portion=weights[i]/total
    else while(cursor<running){portion+=1/count;cursor+=total/count}
    if(!portion)continue
    const to=ids[i],dest=sites.get(to),b=S[to]
    const {legs,route}=trace(net,tree,targets[i])
    if(!legs.length)continue
    const distance=dist(a,b),inter=a[3]!==b[3],transfers=legs.length-1
    let km=0,ride=0,waitPeak=0,waitOff=0,walk=0,hours=24,weightedFare=0,fareNorm=0,pass=0
    for(const leg of legs){
     const l=leg.l,op=l.op
     const w=Math.sqrt(leg.km+.3)
     leg.weight=w;km+=leg.km;ride+=leg.mins;hours=Math.min(hours,op.hours)
     waitPeak+=op.peak/2;waitOff+=op.gap/2
     if(leg.from!==from)walk+=sites.get(leg.from).walk
     weightedFare+=op.fare*w;fareNorm+=w
     pass+=(op.pass||0)*w
    }
    const unit=weightedFare/fareNorm
    const base=inter&&km>30?4+Math.min(km*.12,85):3.35+Math.min(2.4,km*.055)
    const mult=inter&&km>30?1:clamp(.54+.026*km,.59,1.4)
    const ticket=unit*mult,commuter=ticket*(1-pass/fareNorm*.01)
    const peakPart=clamp((origin.peak+dest.peak)*.5+.025*(origin.a.homes-dest.a.homes),.28,.69)
    const penalty=(ride+walk*1.38+transfers*2.2-Math.min(distance*2.05,135))
    const full=potential*portion*Math.exp(clamp(-.014*penalty,-1.9,.28))*(inter?1.04:1)
    const peak=full*peakPart*Math.exp(-.055*(waitPeak-2)-.72*(commuter/base-1))*(hours/17)**.24
    const off=full*(1-peakPart)*Math.exp(-.058*(waitOff-3.5)-.97*(ticket/base-1))*(hours/17)**1.11
    for(const leg of legs)leg.share=leg.weight/fareNorm
    samples.push({from,to,legs,route,peak,off,commuter,ticket,km,ride,waitPeak,waitOff,walk,
     projects:legs.some(z=>z.l.project)?legs.filter(z=>z.l.project).map(z=>z.l.project):null})
   }
  }
  intercityTrips(net,samples)
  net.samples=samples
  net.section=new Float64Array(net.edges.length*2)
  net.daily=new Float64Array(samples.length*2)
  net.gates=new Float64Array(S.length)
  return net
 }
 function compile(prev,changed){
  const lists=new Map(),markets=new Map()
  for(const l of L){
   const id=network[l.id]
   if(!lists.has(id))lists.set(id,[])
   lists.get(id).push(l)
  }
  for(const [id,lines] of lists){
   const old=prev?.get(id)
   if(old&&changed&&!changed.has(id)&&old.lines.length===lines.length&&old.lines[0]===lines[0])markets.set(id,old)
   else markets.set(id,build(lines))
  }
  return markets
 }
 const seasons=[.97,.99,.84,1.03,1.06,1.03,1,.96,.97,1.07,1.05,1.01]
 function climate(month){
  const m=g.market
  return {month,days:new Date(Date.UTC(2026,month+12,0)).getUTCDate(),
   business:m.business,energy:m.energy,property:m.property,
   demand:Math.min(1.27,1.001**month)*seasons[month%12]*m.business**.67*(scenarioAssumptions?.demand??1)}
 }
 function profile(l,op,eco){
  const health=g.health[l.id]??.96
  const reliable=clamp(.995-.22*(1-health)**1.5-[.022,.006,0][op.care]-Math.max(0,34-op.dwell)*.0013,.72,.998)
  const {mins,fleet}=fleetNeeds(l.km,l.st.length,l.loop,l.type,op)
  const peakTrips=2*Math.floor(240/op.peak),offTrips=2*Math.floor((op.hours-4)*60/op.gap)
  const kmDay=(peakTrips+offTrips)*l.km*reliable,cars=op.cars,unit=[196,161,113][l.type]*cars
  const handling=dwellCapacity(op.dwell)
  const peakCap=unit*peakTrips*reliable*.71*handling,offCap=unit*offTrips*reliable*.82*handling
  const factor=[1,1.23,1.81][l.type],fast=[.845,1,1.23][op.drive]
  const vehicle=kmDay*cars*factor,spare=Math.max(0,ownedCars(l)-fleet*cars)
  const energy=vehicle*2.49*fast*eco.energy*(op.regen?.81:1)
  const labor=(kmDay*(16+cars*1.38)*(op.auto?.46:1)+fleet*1040+op.hours*l.st.length*30)*factor
  const vehicles=spare*39+vehicle*4.6*[.76,1,1.23][op.care]+fleet*cars*163*[1.02,1,1.04][op.care]+(1-health)**2*vehicle*9
  const track=l.km*(l.project?[5400,7700,9900,18400][l.project.form]:8760)*factor*(.88+.12*op.hours/17)
  const energySeats=vehicle*2.49*fast
  return {op,health,reliable,peakCap,offCap,kmDay,peakTrips,offTrips,fleet,min:mins,unit,energy,labor,vehicles,track,energySeats,
   station:0,tickets:0,lease:0,subsidy:0,rev:0,cost:0,net:0,cap:0,load:0,pax:0,pkm:0,demand:0,peakPax:0,
   intercity:0,intercityTransfers:0,intercityTickets:0,entries:0,segments:[],wait:0,transfer:0,peakLoad:0,offLoad:0,bottleneck:0,gateLost:0}
 }
 function accounts(p,l,eco){
  const f=eco.days/1e8
  for(const k of ['tickets','lease','station','energy','labor','vehicles','track'])p[k]*=f
  const op=p.op
  const service=clamp(1-.048*Math.max(0,op.peak-6)-.026*Math.max(0,op.gap-10)-.07*Math.max(0,16-op.hours),.05,1)
  const fareGate=clamp(1-.20*Math.max(0,op.fare/fareBase[l.type]-1)*4,0,1)
  const reach=clamp(p.reliable/.985,.75,1)*clamp(1-.18*Math.max(0,p.load-1),.55,1)
  // Service purchased per track km plus an affordable ridership component,
  // capped independently of the operator's spend. No payment for unsold seats.
  p.subsidy=(Math.min(l.km*15600,p.kmDay*60)*service+Math.min(p.entries+.35*p.transfer,l.km*8500)*2.32)*fareGate*reach*f
  p.utilization=p.pkm/Math.max(1,p.kmDay*p.unit)
  // Existing services have a legacy contract. New concessions have an
  // additional utilization test so nearly empty branches cannot farm grants.
  if(l.project)p.subsidy*=clamp(.18+.82*p.utilization/.05,.18,1)
  if(l.project&&new Set(l.st.map(i=>S[i][3])).size>1){
   // Long-distance services cannot earn open-ended route-km compensation.
   const local=clamp((150-l.km)/90,0,1)
   p.subsidy*=local
  }
  p.subsidy*=scenarioAssumptions?.contract??1
  p.intercityTickets*=f
  p.cost=p.station+p.energy+p.labor+p.vehicles+p.track
  p.rev=p.tickets+p.lease+p.subsidy
  p.net=p.rev-p.cost
  p.cap=p.load>0?p.demand/p.load:p.peakCap+p.offCap
  p.wait/=p.pax||1
  return p
 }

 function run(markets,month,detail=true,isolated=false,record=null){
  const eco=climate(month),lines=[],stats=[]
  const tot={pax:0,entries:0,rev:0,tickets:0,lease:0,subsidy:0,cost:0,energy:0,labor:0,vehicles:0,track:0,station:0,kmDay:0,km:0,net:0,over:0,pkm:0,denied:0,personMins:0,wait:0}
  for(const net of markets.values()){
   const {sites,section,gates,samples,daily,edges}=net
   for(const l of net.lines)lines[l.id]=profile(l,l.op,eco)
   for(const [i,site] of sites)stats[i]={site,walk:site.walk,entry:0,exit:0,transfer:0,peak:0,load:0,denied:0}
   section.fill(0);gates.fill(0)
   let pos=0
   for(const s of samples){
    let scale=1
    if(!net.fixedRiders){
     scale=eco.demand
     for(const z of s.legs)scale*=Math.min(1,(lines[z.l.id].reliable/.987)**1.35)
     if(s.projects)for(const project of s.projects)scale=Math.min(scale,eco.demand*clamp(.46+(month-project.open)*.0375,.46,1))
    }
    const pk=s.peak*scale,off=s.off*scale
    daily[pos++]=pk;daily[pos++]=off
    gates[s.from]+=pk;gates[s.to]+=pk
    for(const z of s.legs)if(z.from!==s.from)gates[z.from]+=pk*.56
    for(let j=0;j<s.route.length;j++){
     const e=s.route[j]*2
     section[e]+=pk;section[e+1]+=off
    }
   }
   for(const [i,t] of sites){
    const st=stats[i]
    st.load=gates[i]/t.cap;st.peak=gates[i]
    gates[i]=st.load>1?1/st.load:1
   }
   for(let i=0;i<edges.length;i++){
    const e=edges[i],p=lines[e.l.id],a=section[2*i],b=section[2*i+1],pk=a/(p.peakCap*e.platform),low=b/(p.offCap*e.platform)
    p.peakLoad=Math.max(p.peakLoad,pk);p.offLoad=Math.max(p.offLoad,low)
    if(p.load<Math.max(pk,low)){p.load=Math.max(pk,low);p.bottleneck=e.j}
    if(detail)p.segments[e.j]={km:e.km,pk,low,peak:a,off:b,mins:e.mins,platform:e.platform}
    section[2*i]=pk>1?1/pk:1;section[2*i+1]=low>1?1/low:1
   }
   pos=0
   for(const s of samples){
    let x=daily[pos++],y=daily[pos++],share=1,quiet=1
    for(let j=0;j<s.route.length;j++){
     const e=s.route[j]*2
     if(section[e]<share)share=section[e]
     if(section[e+1]<quiet)quiet=section[e+1]
    }
    let gate=Math.min(gates[s.from],gates[s.to])
    for(const z of s.legs)if(gates[z.from]<gate)gate=gates[z.from]
    const missed=Math.max(0,share-gate)*x
    const pk=x*Math.min(share,gate),off=y*quiet,paid=pk*s.commuter+off*s.ticket
    const pax=pk+off
    if(record)record(s,pk,off,net)
    stats[s.from].entry+=pax;stats[s.from].denied+=x+y-pax
    stats[s.to].exit+=pax;tot.denied+=x+y-pax
    tot.personMins+=(s.ride+s.walk)*pax+pk*s.waitPeak+off*s.waitOff
    for(const leg of s.legs){
     const p=lines[leg.l.id]
     const receipt=leg.peakShare!=null?pk*s.commuter*leg.peakShare+off*s.ticket*leg.share:paid*leg.share
     if(s.intercity){p.intercity+=pax;if(s.legs.length>1)p.intercityTransfers+=pax;p.intercityTickets+=receipt}
     p.demand+=x+y;p.pax+=pax;p.pkm+=pax*leg.km;p.peakPax+=pk;p.gateLost+=missed
     p.tickets+=receipt;p.wait+=(pk*p.op.peak+off*p.op.gap)*.5
     if(leg.from===s.from)p.entries+=pax
     else{stats[leg.from].transfer+=pax;p.transfer+=pax}
    }
   }
   for(const [i,t] of sites){
    const flow=stats[i],a=flow.book=stationAccounts(t,flow,eco)
    for(const id of links[i]){
     const p=lines[id]
     p.lease+=a.rev/t.mix
     p.station+=a.cost/t.mix
    }
   }
   for(const l of net.lines){
    const p=accounts(lines[l.id],l,eco)
    for(const k of ['pax','entries','rev','cost','kmDay','net','pkm','tickets','lease','subsidy','energy','labor','vehicles','track','station'])tot[k]+=p[k]
    tot.wait+=p.wait*p.pax;tot.km+=l.km
    if(p.load>1)tot.over++
   }
  }
  tot.operation=tot.net
  tot.interest=isolated?0:g.debt*g.market.loanRate/12
  tot.net-=tot.interest;tot.wait/=tot.pax||1
  return {tot,lines,stats}
 }
 // Isolated recomputation never touches running service, ledger or cash.
 function trial(l,op,month=g.month){
  const net=markets.get(network[l.id])
  const key=month+'|'+l.id+'|'+JSON.stringify(op)
  if(forecastCache.has(key))return forecastCache.get(key)
  op={...op}
  const lines=net.lines.map(v=>v===l?{...l,op}:v)
  const res=run([build(lines)],month,true,true)
  const effect=res.tot.operation-sum(net.lines,v=>v.p.net)
  const change=res.tot.entries-sum(net.lines,v=>v.p.entries)
  const result={p:res.lines[l.id],effect,change,denied:sum(net.ids,i=>stationStats[i].denied)-res.tot.denied,
   support:res.tot.subsidy-sum(net.lines,v=>v.p.subsidy),energy:sum(net.lines,v=>v.p.energy)-res.tot.energy}
  if(forecastCache.size>28)forecastCache.clear()
  forecastCache.set(key,result);return result
 }
 // Fast schedule search uses local elasticities; final offers are repriced on
 // all affected OD paths before the player or a management mandate can apply.
 function proposal(l,op=l.op,target='balance'){
  const p=l.p,orig=l.op,e=climate(g.month)
  let best=op,score=-Infinity
  for(const peak of [2,3,4,5,6,8,10,12,15,20,orig.peak])
   for(const gap of [4,5,6,7,8,10,12,14,16,20,24,30,orig.gap])
    for(const cars of [2,4,6,8,10,12]){
     if(peak>gap||cars>carLimit(l)||gap>Math.max(12,orig.gap)||peak>Math.max(orig.peak,7))continue
     const o={...op,cars,gap,peak},q=profile(l,o,e)
     if(q.fleet*cars>ownedCars(l))continue
     const a=Math.exp(-.035*(peak-orig.peak)),b=Math.exp(-.037*(gap-orig.gap))
     const pl=p.peakLoad*p.peakCap/q.peakCap*a,ol=p.offLoad*p.offCap/q.offCap*b
     const load=Math.max(pl,ol)
     const change=(p.peakPax*a*Math.max(1,p.peakLoad)/Math.max(1,pl)+(p.pax-p.peakPax)*b*Math.max(1,p.offLoad)/Math.max(1,ol))/(p.pax||1)
     const receipts=(p.tickets+p.subsidy*.24)*change
     const cost=(q.energy+q.labor+q.vehicles+q.track)*e.days/1e8
     const weight=target==='profit'?.06:target==='service'?.75:.31
     const value=receipts-cost-(gap*.012+peak*.016+Math.max(0,load-.85)*1.6)*weight*(p.cost+.12)
     if(value>score){score=value;best=o}
    }
  return best
 }
 return {compile,build,run,trial,profile,accounts,climate,proposal,routeTree,trace}
})()
function carLimit(l){return Math.max(l.project?.op.cars||6,g.platforms[l.id]||0,l.op.cars)}
function opCapex(l,op){
 const extra=Math.max(0,op.cars-carLimit(l))
 const fleet=Math.max(0,fleetCars(l,op)-ownedCars(l))*carPrice[l.type]
 return fleet+extra*(.18*l.st.length+.0065*l.p.fleet)+(!l.op.auto&&op.auto?l.km*.24+1:0)+(!l.op.regen&&op.regen?.069*l.km+.45:0)
}
function commissionOps(l,op,capex=true){
 const price=opCapex(l,op)
 if(!capex&&price>1e-8)return false
 if(price>g.cash+1e-8)return false
 if(price)cashFlow('equipment',-price,l.name+' 运能改造')
 g.stock[l.id]=Math.max(ownedCars(l),fleetCars(l,op))
 g.platforms[l.id]=Math.max(carLimit(l),op.cars)
 l.op=g.ops[l.id]=normalOp(op,l.type)
 return true
}
