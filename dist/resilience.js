'use strict'
// Structural and service disruption analyses use the same station identities.
// Planning never mutates live routes, cash, timetable, or passenger samples.
const Resilience=(()=>{
 function structure(k,items=[]){
  const net=Mesh.graph(k)
  for(const [i,x] of items.entries())net.add(x.d,'pack',i)
  const count=Mesh.count(net),risks=Mesh.cuts(net),top=risks[0]
  return {k,net,count,risks,top,worst:top?.lost||0,ratio:(top?.lost||0)/Math.max(1,count.pairs),
   exposure:sum(risks,q=>q.lost),joints:Mesh.degree(net)}
 }
 function components(net){
  const group=new Int32Array(net.nodes.length).fill(-1),sizes=[]
  for(const from of net.nodes){
   if(group[from.id]>=0)continue
   const q=[from],n=sizes.length
   group[from.id]=n
   for(const v of q)for(const {to} of v.edges)if(group[to.id]<0){
    group[to.id]=n;q.push(to)
   }
   sizes.push(q.length)
  }
  return {group,sizes}
 }
 // Compare identical, previously reachable pairs. Joining two components
 // must not reinterpret their newly possible journeys as prior exposure.
 function overlap(before,after){
  const {net}=after
  const {group}=components(before.net),limit=before.net.nodes.length
  const fixed=r=>{
   if(!r)return 0
   const cut=Mesh.splitAt(net,r.node)
   const counts=new Map()
   let lost=0
   for(const [point,branch] of cut.branch){
    if(point.id>=limit)continue
    const g=group[point.id]
    if(!counts.has(g))counts.set(g,{n:0,parts:[]})
    const a=counts.get(g)
    lost+=a.n++-(a.parts[branch]||0)
    a.parts[branch]=(a.parts[branch]||0)+1
   }
   return lost
  }
  const old=new Map(before.risks.map(r=>[r.node.id,r.lost]))
  const next=new Map(after.risks.map(r=>[r.node.id,r]))
  const rows=unique([...old.keys(),...next.keys()]).map(id=>{
   const prior=old.get(id)||0,now=next.get(id)
   const same=fixed(now)
   return {p:net.nodes[id].p,id,prior,same,lost:now?.lost||0,restored:prior-same,
    created:id>=limit,branches:now?.branches||[]}
  }).sort((a,b)=>b.lost-a.lost||b.prior-a.prior)
  return {rows,before,after,originalWorst:Math.max(0,...rows.map(r=>r.same)),originalTotal:sum(rows,r=>r.same)}
 }
 // Include only journeys previously served entirely within this city.
 // Intercity travel has a different fare / capacity model. Confirm the
 // actual traversed stops, not just the two ends, are inside the boundary.
 function capture(k,nets){
  const journeys=[]
  let riders=0,paid=0
  Rail.run(nets,g.month,false,true,(s,pk,off,net)=>{
   if(s.intercity||S[s.from][3]!==k||S[s.to][3]!==k||pk+off<=1e-8)return
   for(const index of s.route){
    const e=net.edges[index],st=e.l.st
    if(S[st[e.j]][3]!==k||S[st[(e.j+1)%st.length]][3]!==k)return
   }
   const mins=s.walk+s.ride
   const item={from:s.from,to:s.to,peak:pk,off,ticket:s.ticket,commuter:s.commuter,
    high:mins+s.waitPeak,low:mins+s.waitOff,changes:s.legs.length-1}
   riders+=pk+off;paid+=pk*s.commuter+off*s.ticket;journeys.push(item)
  })
  return {journeys,riders,paid,k}
 }
 function services(k,nets){
  const byID=new Map()
  const list=nets.map(source=>{
   // Work from independent adjacency arrays. Isolating a platform must
   // also eliminate all through movement, including the closing ring arc.
   const nodes=source.nodes.map(v=>({...v,adj:v.adj.filter(e=>S[source.nodes[e.to].s][3]===k&&S[v.s][3]===k)}))
   const net={...source,nodes,samples:[],fixedRiders:true,
    gates:new Float64Array(S.length),section:new Float64Array(source.edges.length*2)}
   for(const sid of source.ids)if(S[sid][3]===k)byID.set(sid,net)
   return net
  })
  return {list,byID}
 }
 function stationId(all,p){
  if(!p)return -1
  if(p.sid!=null&&all.byID.has(p.sid))return p.sid
  for(const i of all.byID.keys())if(Math.abs(S[i][1]-p.x)<.00008&&Math.abs(S[i][2]-p.y)<.00008)return i
  return -1
 }
 function reassignFixed(demand,nets,p=null){
  const {k,journeys,riders,paid}=demand
  const all=services(k,nets),failed=stationId(all,p),trees=new Map()
  const out={riders,paid,endpoint:0,cut:0,capacity:0,served:0,lost:0,delay:0,long:0,more:0,time:0,
   fare:0,exposure:0,over:[],affected:[],failed,peak:0}
  const reasons=new Map()
  function add(from,to,pax,issue,mins=0){
   if(pax<=1e-8)return
   const key=[from,to,issue].join('|')
   let row=reasons.get(key)
   if(!row)reasons.set(key,row={from:S[from][0],to:S[to][0],issue,pax:0,mins:0})
   row.pax+=pax;row.mins+=pax*mins
  }
  for(const net of all.list){
   if(failed>=0)for(const node of net.nodes){
    node.adj=node.s===failed?[]:node.adj.filter(e=>net.nodes[e.to].s!==failed)
   }
   trees.set(net,{tree:Rail.routeTree(net),origin:-1})
  }
  for(const s of journeys){
   const {from,to,peak,off}=s,n=peak+off
   if(from===failed||to===failed){out.endpoint+=n;continue}
   const net=all.byID.get(from)
   if(!net||net!==all.byID.get(to)){out.cut+=n;add(from,to,n,'断路');continue}
   const a=trees.get(net),tree=a.tree
   if(a.origin!==from){tree.from(from);a.origin=from}
   const dest=net.byStop.get(to)
   let h=dest[0]
   for(const i of dest)if(tree.times[i]<tree.times[h])h=i
   if(!Number.isFinite(tree.times[h])){out.cut+=n;add(from,to,n,'断路');continue}
   const {legs,route}=Rail.trace(net,tree,h)
   let ride=0,walk=0,waitPeak=0,waitOff=0
   const norm=sum(legs,z=>Math.sqrt(z.km+.3))
   for(const z of legs){
    const op=z.l.op
    z.share=Math.sqrt(z.km+.3)/norm
    ride+=z.mins;waitPeak+=op.peak/2;waitOff+=op.gap/2
    if(z.from!==from)walk+=net.sites.get(z.from).walk
   }
   net.samples.push({...s,route,legs,ride,walk,waitPeak,waitOff})
  }
  for(const net of all.list)net.daily=new Float64Array(net.samples.length*2)
  const world=Rail.run(all.list,g.month,true,true,(s,pk,off)=>{
   const count=pk+off,mins=s.ride+s.walk,hi=mins+s.waitPeak,low=mins+s.waitOff
   const highDelta=hi-s.high,lowDelta=low-s.low
   const denied=Math.max(0,s.peak+s.off-count)
   out.served+=count;out.capacity+=denied;out.fare+=pk*s.commuter+off*s.ticket
   out.time+=hi*pk+low*off
   out.delay+=Math.max(0,highDelta)*pk+Math.max(0,lowDelta)*off
   out.long+=(highDelta>=10?pk:0)+(lowDelta>=10?off:0)
   if(s.legs.length-1>s.changes)out.more+=count
   add(s.from,s.to,denied,'运力不足')
   if(highDelta>=10||lowDelta>=10)add(s.from,s.to,(highDelta>=10?pk:0)+(lowDelta>=10?off:0),'绕行',
     (Math.max(0,highDelta)*pk+Math.max(0,lowDelta)*off)/Math.max(1e-6,count))
  })
  for(const net of all.list){
   for(const l of net.lines){
    const status=world.lines[l.id]
    out.peak=Math.max(out.peak,status.load)
    if(status.load<=1.000001)continue
    const j=status.bottleneck
    out.over.push({id:l.id,name:l.name,title:S[l.st[j]][0]+' — '+S[l.st[(j+1)%l.st.length]][0],ratio:status.load})
   }
   for(const i of net.ids){
    if(S[i][3]!==k)continue
    const a=world.stats[i]
    if(a.load>1.000001)out.over.push({name:S[i][0],title:'站厅',ratio:a.load})
   }
  }
  out.over.sort((a,b)=>b.ratio-a.ratio)
  out.affected=[...reasons.values()].sort((a,b)=>b.pax-a.pax).slice(0,6)
  out.lost=out.endpoint+out.cut+out.capacity
  out.exposure=Math.max(0,paid-out.fare)
  if(Math.abs(riders-out.lost-out.served)>.00001)throw Error('中断出行核对失败')
  return out
 }
 function disruption(k,items,p){
  const area=planningArea([{k}])
  const base=expansionWorld(area.cities,area.selected,false,nets=>{
   const demand=capture(k,nets)
   return {demand,normal:reassignFixed(demand,nets),failed:reassignFixed(demand,nets,p)}
  })
  const result=items.length?expansionWorld(area.cities,area.selected.concat(items.map(t=>t.d)),false,nets=>({
   normal:reassignFixed(base.demand,nets),failed:reassignFixed(base.demand,nets,p)
  })):base
  return {before:base.failed,after:result.failed,normal:base.normal,future:result.normal}
 }
 return {structure,components,overlap,capture,reassignFixed,disruption}
})()


// Supplemental services connect existing platforms on separated branches.
// The baseline is held constant while all candidates are screened. A
// cheaper chord that merely moves the main bottleneck is penalised.
const Connectors=(()=>{
 const priorities={safety:'优先降低中断影响',value:'优先每亿投资的改善',income:'优先月经营净增益'}
 function find(c,items=[],pin=null){
  const k=c.k,base=Resilience.structure(k,items)
  if(items.length>=6)return {base,rows:[],why:'每批最多六条，开工后可在新线网继续检查。'}
  if(!base.top)return {base,rows:[],why:'单站停运不会切断其他站点之间的连接。'}
  const money=Math.min(c.budget,freeCapital(c.reserve))-sum(items,x=>x.e.cost)
  if(money<=0)return {base,rows:[],why:'已无剩余额度，请先调整预算。'}
  const net=base.net,zone=c.zone?.k===k?c.zone:null
  const first=pin&&net.lookup(pin),pinned=base.risks.find(q=>q.node===first)
  const targets=pinned?[pinned]:base.risks.slice(0,6)
  const min=k==='820000'?.68:1.12,step=c.technical===1?3.25:k==='820000'?.9:1.78
  const limit=Math.min(24,step*((c.size||7)-1)*1.25),held=items.map(x=>x.d)
  const seen=new Set(),pairs=[]
  const byValue=c.priority==='value',byIncome=c.priority==='income',varied=byValue||byIncome||c.noLoss
  for(const t of targets){
   const core=t.node,split=Mesh.splitAt(net,core),groups=new Map(),distance=net.distances(core).km
   for(const [q,i] of split.branch){
    if(Planner.distance(q.p,core.p)>limit*1.65||q.via.size>=3)continue
    if(!groups.has(i))groups.set(i,[])
    groups.get(i).push(q)
   }
   const ends=[]
   for(const group of groups.values()){
    const picks=group.slice().sort((a,b)=>a.via.size-b.via.size||b.edges.length-a.edges.length||distance[b.id]-distance[a.id])
    const chosen=[]
    // Keep outer stations and a few intermediate stops around each cut.
    for(const x of picks){
     if(!chosen.some(q=>Planner.distance(q.p,x.p)<step*.82))chosen.push(x)
     if(chosen.length>=22)break
    }
    ends.push(...chosen)
   }
   for(let i=0;i<ends.length;i++)for(const b of ends.slice(i+1)){
    const a=ends[i]
    if(split.branch.get(a)===split.branch.get(b))continue
    const key=Math.min(a.id,b.id)+'-'+Math.max(a.id,b.id)
    if(seen.has(key))continue
    const d=Planner.distance(a.p,b.p)
    if(d<min||d>limit)continue
    const ps=[a.p,b.p],gap=Mesh.distanceToTrack(core.p,ps)
    if(gap<min*.73||zone&&Mesh.distanceToTrack(zone,ps)<zone.radius)continue
    if(c.avoid&&Mesh.distanceToTrack(c.avoid,ps)<.76)continue
    const via=q=>Math.min(...q.edges.map(e=>{
     const direction=p=>Math.atan2(p.y-q.p.y,(p.x-q.p.x)*Math.cos(q.p.y*RAD))
     return Math.abs(Math.sin(direction(q===a?b.p:a.p)-direction(e.to.p)))
    }))
    const crossing=via(a)+via(b)
    // The only direct way between two stops may be the very line passing
    // through the failed station. Avoid shadowing either side of that line.
    if(crossing<.52)continue
    const km=distance[a.id]+distance[b.id],gain=Math.max(0,(km-d*1.07)/km)
    const catchment=(q)=>(q.p.sid==null?0:stationStats[q.p.sid]?.entry||0)
    const rough=4.8*split.regained([a,b])/Math.max(1,base.worst)+gain*3.2+crossing*1.6+
     Math.min(1,gap/(step*1.95))*2.8-Math.max(0,d/step-2)*.33-
     (a.via.size+b.via.size-2)*4.1+Math.log1p((catchment(a)+catchment(b))/15000)*.45
    seen.add(key);pairs.push({a,b,rough,d,key,p:core.p,
     low:rough/(2.8+d),near:Math.abs(d/step-2),activity:catchment(a)+catchment(b)})
   }
  }
  const rows=[],uses=new Map(),cache=new Map()
  const approval=items.map(x=>({d:x.d,e:x.e}))
  withPlanned(held,()=>{
   const serial=g.serial+items.length,name=numbered(k,1)
   pairs.sort((a,b)=>b.rough-a.rough)
   // Keep near skips and inexpensive links in the shortlist even when
   // a long chord would protect more stops in a single build.
   const variants=varied?unique([
    ...pairs.slice(0,18),...pairs.slice().sort((a,b)=>b.low-a.low).slice(0,22),
    ...pairs.slice().sort((a,b)=>a.near-b.near||b.activity-a.activity).slice(0,24),
    ...pairs.slice().sort((a,b)=>a.d-b.d).slice(0,14),...pairs]):pairs
   for(const pair of variants){
    const {a,b,d,p}=pair
    if((uses.get(a)||0)>=7||(uses.get(b)||0)>=7)continue
    const raw=stockDraft({name,mode:c.technical||0,points:[a.p,b.p]},c.form??1,true,serial)
    const fill=d<step*1.5?{plan:raw,maxGap:d}:connectWaypoints(raw,step,c.goal==='coverage'?'coverage':'balanced')
    if(fill.error||fill.maxGap>step*1.82)continue
    const line=fill.plan,ps=line.points
    if(ps.length>(c.size||7)||buildIssue(line)||conflict(line))continue
    const t=Mesh.geometry(ps,false,Math.cos(a.p.y*RAD))
    if(!t||t.max>.93||t.shortest<min*.62)continue
    if(zone&&Mesh.distanceToTrack(zone,ps)<zone.radius||Mesh.distanceToTrack(p,ps)<min*.64)continue
    if(c.avoid&&Mesh.distanceToTrack(c.avoid,ps)<.72)continue
    // Neither an existing three-way junction nor the same batch's
    // third service through a single platform is a decentralisation.
    if(ps.some(q=>{
     const node=net.lookup(q)
     return node&&(node.via.size>2||[...node.via].filter(l=>l.stage==='pack').length>=2)
    }))continue
    const e=estimate(line)
    if(e.cost-e.breakdown.fleet>money)continue
    const next=Mesh.graph(k)
    next.add(line)
    const risks=Mesh.cuts(next),worst=risks[0]?.lost||0
    const tracked=Mesh.cuts(next,net.nodes.length),peak=tracked[0]?.lost||0,total=sum(tracked,q=>q.lost)
    const critical=next.lookup(p),focus=net.lookup(p)
    const preserved=Mesh.splitAt(net,focus).lost-Mesh.splitAt(next,critical,net.nodes.length).lost
    if(preserved<=0)continue
    // Existing exposure cannot increase if an added edge only connects two
    // old stations, but new intermediate stops can create new critical tails.
    const largest=(base.worst-peak)/Math.max(base.worst,1),average=(base.exposure-total)/Math.max(base.exposure,1)
    const share=worst/Math.max(1,Mesh.count(next).pairs)
    const structural=largest*5+average*4.2+preserved/base.worst*1.8+(1-share/Math.max(1e-7,base.ratio))*2.6
    if(structural<=0||peak>base.worst||share>base.ratio+1e-7||total>=base.exposure)continue
    const rank=structural*4.8+pair.rough*.5-.045*e.cost-t.waste*2
    rows.push({line,p,e,rank,structural,worst,total,target:preserved})
    for(const u of [a,b])uses.set(u,(uses.get(u)||0)+1)
    if(rows.length>=(varied?84:56))break
   }
  })
  const sorted=rows.sort((a,b)=>b.rank-a.rank),chosen=[]
  // Include low-capital options even if their absolute gain is smaller.
  const short=unique([...sorted.slice(0,5),...sorted.slice().sort((a,b)=>b.structural/b.e.cost-a.structural/a.e.cost).slice(0,3),...sorted])
  const byCost=sorted.slice().sort((a,b)=>b.structural/b.e.cost-a.structural/a.e.cost)
  const lean=sorted.filter(t=>t.line.points.length===3)
  const shortlist=varied?unique([
   ...byCost.slice(0,3),...lean.slice(0,4),...short.slice(0,3),
   ...sorted.slice().sort((a,b)=>a.e.cost-b.e.cost).slice(0,2),...lean,...byCost]):short
  withPlanned(held,()=>{
   if(!shortlist.length)return
   const area=planningArea([{k}]),baseline=expansionWorld(area.cities,area.selected)
   for(const r of shortlist){
    let d=r.line,e=r.e,f=forecastPlan(d,{base:baseline})
    const size=openingService({d,e,f},byIncome||c.noLoss?'profit':c.goal||'balanced',money)
    if(size){
     const change=estimate(size),result=forecastPlan(size,{base:baseline})
     if(change.cost<=money&&((result.net>=f.net||!byIncome&&!c.noLoss&&result.load<Math.min(1,f.load))&&result.load<=Math.max(.95,f.load)||e.cost>money)){
      d=size;e=change;f=result
     }
    }
    if(e.cost>money)continue
    const info=Mesh.inspect(net,d,cache)
    const facts=corridorFacts(d.points)
    const fresh=d.points.filter(q=>!net.lookup(q))
    const rec={role:'绕行短线',gaps:fresh.filter(q=>Planner.span(q,net.nodes.map(x=>x.p),1.5)>=1.2).length,
     mapped:fresh.filter(q=>CityAtlas.at(k,q.x,q.y).near.length).length,
     why:'接入 '+info.through.map(o=>o.node.p.n).join('、')+'，新设 '+facts.fresh+' 座',
     mesh:{x:info.through.length,link:!!info.link,saved:info.saved,alternative:info.shortest,
      backup:{name:r.p.n,restored:r.target,exposed:Mesh.splitAt(net,net.lookup(r.p)).lost}}}
    d.forecast={month:g.month,board:f.board,direct:f.direct,riders:f.riders,net:f.net}
    const item={k,d,e,f,rec,choices:[]}
    const score=r.rank+clamp(f.riders/1e4,-1,3)*.7+clamp(f.net*42,-2.2,1.5)-Math.max(0,f.load-1)*4
    chosen.push({item,score,anchor:r.p,structural:r.structural,target:r.target})
    if(chosen.length>=(varied?12:6))break
   }
  })
  const offers=chosen.filter(r=>(!c.noLoss||r.item.f.net>=0)&&!validateBatch(c,[...approval,r.item]))
  offers.sort((a,b)=>byIncome?b.item.f.net-a.item.f.net||b.score-a.score:
   byValue?b.structural/b.item.e.cost-a.structural/a.item.e.cost||b.score-a.score:b.score-a.score)
  for(const x of offers)x.after=Resilience.structure(k,items.concat(x.item))
  return {base,rows:offers,why:offers.length?'':c.noLoss&&chosen.length?'本轮备选均未通过经营净增益与审批门槛，已停止追加。':'暂时找不到同时满足预算、站距和中断改善要求的短线。'}
 }
 return {find,priorities}
})()


// A review is deliberately transient. Build authority is checked again by
// the normal approval page and never obtained from a resilience preview.
const RiskDesk=(()=>{
 let ctx=null,history=null
 const fmt=n=>Math.round(n).toLocaleString('zh-CN')
 const eligible=(c,items)=>items.length&&!c.region&&items.every(t=>t.k===c.k&&t.d.points.every(p=>p.k===c.k))
 function prompt(c,items){
  if(!eligible(c,items))return ''
  const next=Resilience.structure(c.k,items),q=next.top
  const line=q?`<b>最怕 ${esc(q.node.p.n)} 停运</b><small>届时全市 ${fmt(q.lost)} 对车站失联，占 ${ratio(next.ratio,1)}。点开查看客流和绕行。</small>`:
   '<b>单站中断后仍有路可走</b><small>可检查绕行时间、转乘和拥挤区间。</small>'
  return `<div class="safety-prompt"><div>${line}</div>${btn('全网体检','RiskDesk.open(true)','light')}</div>`+
   (history&&history.accepted===items?`<button class="btn link wide" onclick="RiskDesk.restore()">撤销本次补强 · 返回原方案</button>`:'')
 }
 function make(review,point=null){
  const items=review?pack:[],c=review?planOptions:{...planningDefaults(g.city),amount:6}
  if(!review&&g.mission?.key==='relay'&&c.k===Relay.k)c.budget=Math.max(0,Math.floor((210-Relay.measure().budget)*100)/100)
  const before=Resilience.structure(c.k),after=items.length?Resilience.structure(c.k,items):before
  const stats=Resilience.overlap(before,after)
  const pin=point||c.avoid||after.top?.node.p||before.top?.node.p||
   after.net.nodes.slice().sort((a,b)=>b.via.size-a.via.size)[0]?.p
  const target=pin&&after.net.lookup(pin)
  const rows=stats.rows.slice()
  // Offer every stop, including interchanges with detours that are too
  // long or too crowded even though a strictly physical path survives.
  const included=new Set(rows.map(r=>r.id))
  for(const q of after.net.nodes)if(!included.has(q.id))rows.push({p:q.p,id:q.id,lost:0,prior:0,same:0,restored:0,branches:[]})
  return {review,before,after,stats,items,c,rows,target:target?.id??0,k:c.k,month:g.month,state:JSON.stringify(g),cache:new Map()}
 }
 function open(review=false,selected=-1){
  play(false)
  if(review&&(!eligible(planOptions,pack)||packMonth!==g.month))return toast('请重新生成本市方案')
  ctx=make(review,selected>=0?cutStudy?.cases[selected]?.node.p:null)
  if(!ctx.rows.length)return toast('本市尚无可检查的车站')
  report()
 }
 function current(){
  return ctx&&ctx.month===g.month&&(!ctx.review||pack===ctx.items&&planOptions===ctx.c)&&ctx.state===JSON.stringify(g)
 }
 function reopen(p){
  if(!eligible(planOptions,pack)||packMonth!==g.month)return toast('请重新生成方案')
  ctx=make(true,p)
  report()
 }
 function configureService(){
  if(!current())return toast('进度已变化，请重新联审')
  const p=ctx.after.net.nodes[ctx.target].p
  const s=ctx.cache.get(ctx.target)?.after?.over.find(x=>x.id>=L.length)
  const offset=planningArea([{k:ctx.k}]).selected.length+L.length
  const index=s?.id-offset
  ServiceDesk.open(index>=0&&index<pack.length?index:0,p)
 }
 function home(){
  if(ctx.review)showPack()
  else Atlas.open(false,ctx.k,-1,'local')
 }
 function change(q){
  ctx.target=q;report()
 }
 function stationMap(state,id,height=262){
  const {net}=state,q=net.nodes[id]
  const main=net.paths.filter(t=>t.stops.length>1)
  const model={net,main,stations:net.nodes,focus:main,k:state.k,cross:false}
  return Atlas.plate(model,{w:411,h:height,thumbnail:true,outage:!!q,diagram:false,block:q,names:false,
   sectors:q?Mesh.splitAt(net,q).branch:null,markerOnly:true})
 }
 function report(){
  if(!current())return toast('线网已变化，请重新打开体检')
  const {k,c,review,before,after,stats,items,rows,cache,target}=ctx
  const r=rows.find(q=>q.id===target)||rows[0],compare=items.length>0
  if(!cache.has(r.id))cache.set(r.id,Resilience.disruption(k,items,r.p))
  const result=cache.get(r.id),o=result.before,n=result.after
  const opt=rows.map(z=>`<option value="${z.id}" ${z===r?'selected':''}>${esc(z.p.n)}　·　${z.lost?fmt(z.lost)+' 对失联':'仍可通行'}</option>`).join('')
  const leaders=rows.filter(z=>z.lost||z.prior).slice(0,5)
  if(!leaders.includes(r))leaders.unshift(r)
  const ranks=leaders.slice(0,5).map(z=>`<button class="risk-row" aria-pressed="${z===r}" onclick="RiskDesk.change(${z.id})">
   <span>${esc(z.p.n)}</span><span>${fmt(z.prior)}</span>${compare?`<span>${fmt(z.same)}</span><b>${fmt(z.lost)}</b>`:''}</button>`).join('')
  const ranking=compare?'<span>原站对</span><span>含新增</span>':''
  const mark=after.top,peakName=mark?esc(mark.node.p.n):'无断路站'
  const improvement=compare?(before.worst?'同一批原站对，最坏中断影响 '+fmt(before.worst)+' → '+fmt(stats.originalWorst)+' 对。':'原网未出现单站断路。'):''
  const major=compare&&mark&&before.top&&mark.node.id!==before.top.node.id?'最薄弱站从 '+esc(before.top.node.p.n)+' 转到 '+
    peakName+'。':compare&&mark?'含新增站，'+peakName+' 停运的影响最大。':''
  const exposure=compare&&r.prior>0&&r.restored>0?'恢复 '+fmt(r.restored)+' 对原有连接。':''
  const tip=`<p>${improvement}${major}${exposure}</p>`
  const measure=(text,key,unit='人次',fn=fmt)=>`<div class="risk-metric"><span>${text}</span>${compare?`<span>${fn(o[key])}</span>`:''}<b>${fn(n[key])} ${unit}</b></div>`
  const rowLabel=compare?'<span>原网</span>':''
  const riskMetrics=`<div class="risk-numbers ${compare?'':'solo'}">
   <div class="risk-metric headings"><b>中断一天 · 模拟</b>${rowLabel}<span>${compare?'建成后':'当前线网'}</span></div>
   ${measure('起终点停运','endpoint')}${measure('途中断路','cut')}${measure('运能或闸机不足','capacity')}
   ${measure('无法完成出行','lost')}${measure('原票款损失','exposure','元')}
   ${measure('多耗时 ≥ 10 分钟','long')}${measure('换乘次数增加','more')}</div>`
  const blocks=n.over.length?`<h3>绕行后超负荷</h3>${n.over.slice(0,5).map(x=>line(esc(x.name)+' · '+esc(x.title),pct(x.ratio))).join('')}`:''
  const stations=n.affected.length?group('受影响较大的出行方向',n.affected.map(z=>line(esc(z.from)+' → '+esc(z.to),z.issue+' · '+fmt(z.pax)+' 人次')).join('')):''
  const delta=compare?o.lost-n.lost:0
  const amount=Math.abs(delta)>.5?'与原网同站中断相比，'+(delta>0?'多完成 ':'少完成 ')+fmt(Math.abs(delta))+' 人次出行。':''
  const map=stationMap(after,r.id)
  const add=after.top&&items.length<6&&!c.fromNotebook&&!(review&&isPhased())
  dlg(esc(cn(k))+' · 全网体检',`<section class="risk-study">
   <div class="risk-title"><label for="riskPick">模拟停运</label><select id="riskPick" onchange="RiskDesk.change(+this.value)">${opt}</select>
   <button class="btn light" onclick="RiskDesk.change(${mark?.node.id??r.id})">最薄弱站</button></div>
   <div class="risk-hero"><figure>${map}<figcaption>红叉停运 · 不同颜色表示中断后的片区</figcaption></figure>
    <div><b>${esc(r.p.n)} · ${r.branches.length>1?fmt(r.lost)+' 对车站失联':'其余站对未断路'}</b>
    <div class="risk-table ${compare?'':'solo'}"><div class="risk-row"><span>模拟中断站</span><span>${compare?'原网':'失联 / 对'}</span>${ranking}</div>${ranks}</div>
    ${tip}</div></div>
   ${n.riders?`<div class="risk-traffic">${riskMetrics}<div>
   <h3>同一批 ${fmt(n.riders)} 人次</h3><p>${amount}${r.lost===0&&(n.capacity>.5||n.long>.5)?'站点仍连通，但绕行会影响服务。':''}</p>
   <p>正常运营时原有旅客为基准，起终点关闭的人次单列。按原票价估计未完成出行的票款。仅看本市，不含跨城。</p>${blocks}${stations}</div></div>`:
    note('本市原网尚无可作为基准的客流。本页仅比较线路连接，联审页另有新线进站预测。','blue')}
   ${group('统计口径与限制','<p>原网包括在建线通车后的状态。「原站对」只在原有互通车站中测算。「含新增」还计入新站和新连接。停运站本身不计入失联站对。各站独立模拟，不可相加。</p><p>固定原网在当前市场条件下的本地日出行及高平峰比例，按原班次重新找路，复核区间、站厅和换乘容量。多耗时和换乘增加均相对原网正常运行。同一人次可同时出现在这两项。暂不考虑外部交通、临时折返能力、跨市客流对运力的挤占和停运时的成本变化。结果仅供游戏比选，不会改动进度。</p>')}
   <div class="stickybar">${btn(review?'返回联审':'返回线路图','RiskDesk.home()')}
   ${review&&ServiceDesk.accessible(c,items)?btn('比选绕行运力','RiskDesk.configureService()','ink grow'):''}
   ${add?btn('自动补强','RiskDesk.configure()','gold grow'):''}
   </div></section>`,true)
 }

 function configure(){
  const {items,c,after,target}=ctx,q=after.net.nodes[target]
  const max=6-items.length,held=sum(items,x=>x.e.cost),left=Math.max(0,Math.floor((Math.min(freeCapital(c.reserve),c.budget)-held)*100)/100)
  const form=ctx.choice||{count:Math.min(3,max),budget:left,pin:false,form:c.form}
  const pin=after.risks.some(x=>x.node===q)
  dlg('自动补强 · '+esc(cn(c.k)),`<p>沿不同支线找可以直接接通的车站。每加一条，重新检查全市所有车站。全部方案先联审，确认前不扣款。</p>
   <div class="two">${formNumber('最多追加线路', 'addCount',form.count,1,max)}
   ${formNumber('补线总额上限（亿）','addBudget',Math.min(form.budget,left),0,left,.01)}
   ${formSelect('补线敷设方式','addForm',[0,1,2],tech.slice(0,3),form.form)}
   ${formNumber('最多站数 / 条','addStops',form.size||c.size||7,2,11)}</div>
   ${formSelect('补线取舍','addPriority',Object.keys(Connectors.priorities),Object.values(Connectors.priorities),form.priority||'safety')}
   ${check('只选月经营净增益非负的补线','noLoss','逐条复核全网月经营净额，低于补线前就跳过。不含建设投资、融资和大修支出。',form.noLoss)}
   ${pin?check('先处理 '+esc(q.p.n),'pinRisk','先接通本站停运时分隔的片区，之后重新挑选薄弱站。',form.pin):''}
   ${line('已选方案',items.length+' 条 · '+money(held,2))}${line('授权与可用资金交集扣除已选后',money(left,2))}
   ${line('保留最低现金',money(c.reserve,2))}
   <p>先筛查中断影响能否降低，再按偏好排序。投资效率综合看最坏站和其他薄弱站的改善，每条线至少两站。所有预测按当前市场、稳定运营估算。</p>
   <div class="flex">${btn('返回体检','RiskDesk.report()')}${left>0?btn('搜索联络线','RiskDesk.scan()','gold grow'):''}</div>`)
 }
 async function scan(){
  if(!current())return toast('条件已变化，请重新分析')
  for(const input of modal.querySelectorAll('input[type=number]'))if(!input.reportValidity())return
  const status=ctx,choice=ctx.choice={count:+$('addCount').value,budget:+$('addBudget').value,form:+$('addForm').value,size:+$('addStops').value,priority:$('addPriority').value,noLoss:$('noLoss').checked,pin:!!$('pinRisk')?.checked}
  const {items,c,after,target}=ctx,p=choice.pin?after.net.nodes[target].p:null
  const options={...c,budget:Math.min(c.budget,choice.budget+sum(items,x=>x.e.cost)),form:choice.form,size:choice.size,priority:choice.priority,noLoss:choice.noLoss,amount:items.length+choice.count}
  const extra=[],queue=[],first=after
  dlg('搜索联络线','<div id="discoverRoutes" aria-live="polite"></div>'+btn('返回体检','RiskDesk.report()','light wide'))
  const progress=$('discoverRoutes')
  let why=''
  for(let i=0;i<choice.count;i++){
   progress.innerHTML=bar(i/choice.count)+'<p>正在核对第 '+(i+1)+' 条的补强效果和造价。</p>'
   await paintSoon()
   if(!progress.isConnected||!modal.open||ctx!==status||!current())return
   const open=items.concat(extra),result=Connectors.find(options,open,i?null:p)
   if(!result.rows.length){why=result.why;break}
   const best=result.rows[0]
   extra.push(best.item)
   const report=Resilience.overlap(first,best.after)
   queue.push({report,added:extra.slice(),entry:sum(extra,x=>x.f.riders),net:sum(extra,x=>x.f.net),cost:sum(extra,x=>x.e.cost)})
   if(!best.after.worst)break
  }
  if(!extra.length)return dlg('自动补强',note(why)+(choice.pin?'<p>也可取消优先车站，改为全网搜索。</p>':'')+
    '<div class="flex">'+btn('返回体检','RiskDesk.report()')+btn('调整补线条件','RiskDesk.configure()','gold grow')+'</div>')
  ctx.proposal={options,queue,why}
  choose(queue.length-1)
 }
 function choose(i){
  const {k,items,after:before,proposal}=ctx
  const {queue,why}=proposal,q=queue[i],set=items.concat(q.added)
  const {report,cost,net,entry,added}=q
  const model=Atlas.collect(k,set,true,'local'),worst=report.after.top
  const v=report.after,center=before.top.node.p
  const fixed=report.rows.find(x=>x.id===before.top.node.id)?.same||0
  const bounds=model.net.nodes.map(q=>q.p)
  const map=Atlas.plate(model,{w:420,h:276,thumbnail:true,diagram:false,names:false,detour:true,bounds,origin:center,extras:items.length,block:model.net.lookup(center),outage:true})
  const phases=queue.map((t,j)=>`<button class="fix-row" aria-pressed="${j===i}" onclick="RiskDesk.choose(${j})">
   <b>加 ${j+1} 条</b><span>${fmt(t.report.originalWorst)} 对</span>
   <span>${ratio(t.report.after.ratio,1)}</span><span>${money(t.cost,1)}</span><b>${profit(t.net)}</b></button>`).join('')
  const head='<div class="fix-row"><span>追加</span><span>原网最坏</span><span>全市占比</span><span>投资</span><span>月增益</span></div>'
  const records=added.map(({d,e,f,rec})=>`<div class="fix-track"><i class="dot" style="--c:${d.color}"></i><div>
   <b>${esc(d.name)} · ${esc(d.points[0].n)} — ${esc(d.points.at(-1).n)}</b>
   <small>${d.points.length} 站　${e.km.toFixed(1)} km　绕开 ${esc(rec.mesh.backup.name)}</small></div><span>${money(e.cost,2)}<small>月增益 ${profit(f.net)}</small></span></div>`).join('')
  dlg('补强前后 · '+esc(cn(k)),`<section class="fix">
   <div class="risk-hero"><figure>${map}<figcaption>模拟 ${esc(center.n)} 中断 · 彩色为新增补线</figcaption></figure>
    <div><b>${esc(center.n)} 停运</b>
    ${line('原站对失联',fmt(before.worst)+' → '+fmt(fixed)+' 对')}
    ${line('全市最坏中断影响',ratio(before.ratio,1)+' → '+ratio(v.ratio,1))}
    ${line('建成后最薄弱站',worst?esc(worst.node.p.n):'无断路站')}
    ${line('追加投资',money(cost,2))}${line('日增进站',signed(entry))}
    </div></div>
   ${head}${phases}
   <p>${Connectors.priorities[proposal.options.priority]}${proposal.options.noLoss?' · 预计不减收':''}。每行都包含前面的补线。原网最坏只计补强前的站对，全市占比包含新站。月增益为正常运营时的追加收益。${esc(why)}</p>
   ${records}
   <div class="stickybar">${btn('调整条件','RiskDesk.configure()')}${btn('返回体检','RiskDesk.report()')}
    ${btn('加入联审 · '+added.length+' 条','RiskDesk.apply('+i+')','gold grow')}</div></section>`,true)
 }
 function apply(i){
  if(!current())return toast('原方案或进度已更新，请重新搜索')
  const {items,c,proposal,review}=ctx
  const added=proposal.queue[i].added
  const next=items.concat(added),options={...c,amount:next.length,budget:Math.min(c.budget,proposal.options.budget),reinforced:true}
  if(!review){options.form=proposal.options.form;options.size=proposal.options.size}
  const issue=validateBatch(proposal.options,next)||validateBatch(options,next)
  if(issue)return toast(issue)
  history={items,c,review,accepted:next}
  pack=next;planOptions=options;packMonth=g.month;showPack()
 }
 function restore(){
  if(!history||history.accepted!==pack||packMonth!==g.month)return toast('请重新生成方案')
  const {items,c,review}=history
  history=null
  pack=items;planOptions=c
  if(review)showPack()
  else open(false)
 }
 return {open,report,home,change,prompt,configure,scan,choose,apply,restore,reopen,configureService}
})()

