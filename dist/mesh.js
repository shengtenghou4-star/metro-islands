'use strict'
// Physical adjacency, independent of times or service frequencies. Same identity
// rule as rebuild(): a line crossing the tracks is NOT a passenger interchange.
const layoutModes={mesh:'多中心织网',grid:'纵横干线',bypass:'外围联络',orbit:'环线与接驳'}
const Mesh=(()=>{
 const tau=2*Math.PI
 const distance=(a,b)=>Math.hypot((a.x-b.x)*Math.cos((a.y+b.y)*RAD/2),a.y-b.y)*111.2
 function graph(k,jobs=g.jobs,live=true){
  const nodes=[],paths=[],sid=new Map(),bins=new Map()
  function lookup(p){
   if(p.sid!=null)return sid.get(p.sid)
   const v=Math.floor(p.y*1000)
   for(let i=v-1;i<=v+1;i++){
    const t=bins.get(i)?.find(n=>sameStop(n.p,p))
    if(t)return t
   }
  }
  function addNode(p){
   const found=lookup(p)
   if(found)return found
   const n={id:nodes.length,p,via:new Set(),edges:[]}
   nodes.push(n)
   const b=Math.floor(p.y*1000)
   if(!bins.has(b))bins.set(b,[])
   bins.get(b).push(n)
   if(p.sid!=null)sid.set(p.sid,n)
   return n
  }
  function add(d,stage='pack',key=null){
   const pts=d.points.map(p=>(!k||(k instanceof Set?k.has(p.k):p.k===k))?addNode(p):null)
   const stops=pts.filter(Boolean)
   if(!stops.length)return
   const t={d,stage,key,stops,pts,own:stage!=='base',index:paths.length}
   paths.push(t)
   for(let i=0;i<pts.length;i++){
    const a=pts[i],b=i||d.loop?pts.at(i-1):null
    if(!a)continue
    a.via.add(t)
    if(!b||b===a)continue
    const km=dist(pointArr(a.p),pointArr(b.p))*1.07
    a.edges.push({to:b,route:t,km})
    b.edges.push({to:a,route:t,km})
   }
   return t
  }
  if(live)for(const id of k instanceof Set?unique([...k].flatMap(city=>byCity[city]||[])):k?byCity[k]||[]:L.map(l=>l.id)){
   const l=L[id]
   add({name:l.name,points:l.st.map(stPoint),loop:l.loop,color:l.color,mode:l.type,op:l.op},l.project?'open':'base',id)
  }
  jobs.forEach((j,i)=>add(j,'job',i))
  // A multi-source expansion of purely physical track lengths. Cache only
  // within the current graph because planning temporarily stages new jobs.
  function distances(root,avoid=null){
   const km=new Float64Array(nodes.length).fill(Infinity),prev=[],heap=[]
   function put(n,d,before){
    if(km[n.id]<=d||n===avoid)return
    km[n.id]=d;prev[n.id]=before
    let i=heap.length
    while(i&&heap[(i-1)>>1][0]>d){heap[i]=heap[(i-1)>>1];i=(i-1)>>1}
    heap[i]=[d,n]
   }
   put(root,0,null)
   while(heap.length){
    const [d,n]=heap[0],v=heap.pop()
    if(heap.length){
     let i=0
     while(i*2+1<heap.length){
      let j=i*2+1
      if(heap[j+1]?.[0]<heap[j][0])j++
      if(heap[j][0]>=v[0])break
      heap[i]=heap[j];i=j
     }
     heap[i]=v
    }
    if(d!==km[n.id])continue
    for(const edge of n.edges)put(edge.to,d+edge.km,{at:n,edge})
   }
   return {km,prev}
  }
  return {k,nodes,paths,add,lookup,distances}
 }
 // Report independent, undirected circuits (E - V + components), deduping
 // tracks used by multiple services. Ignore isolated stations outside the city.
 function count(net,omit=null){
  const seen=new Set(),sizes=[]
  let edges=0,pairs=0
  for(const n of net.nodes){
   if(seen.has(n)||n===omit)continue
   const q=[n];seen.add(n)
   for(const p of q){
    const next=new Set(p.edges.map(e=>e.to))
    next.delete(omit);edges+=next.size
    for(const v of next)if(!seen.has(v)){seen.add(v);q.push(v)}
   }
   pairs+=q.length*(q.length-1)/2;sizes.push(q.length)
  }
  return {groups:sizes.length,vertices:seen.size,pairs,cycles:edges/2-seen.size+sizes.length,edges:edges/2}
 }
 // Articulation test over physical stations, not the number of lines sharing
 // a platform. Lost pairs exclude the failed station and unrelated components.
 // Iterative DFS keeps this bounded even on large user-built networks.
 function cuts(net,limit=net.nodes.length){
  const n=net.nodes.length,seen=new Int32Array(n),low=new Int32Array(n),parent=new Int32Array(n).fill(-1)
  const span=new Int32Array(n),separated=Array.from({length:n},()=>[]),risks=[]
  let stamp=0
  for(const root of net.nodes){
   if(seen[root.id])continue
   const group=[],stack=[]
   function enter(q){
    seen[q.id]=low[q.id]=++stamp;span[q.id]=q.id<limit?1:0
    group.push(q);stack.push({q,j:0})
   }
   enter(root)
   while(stack.length){
    const top=stack.at(-1),u=top.q.id
    if(top.j<top.q.edges.length){
     const v=top.q.edges[top.j++].to
     if(!seen[v.id]){parent[v.id]=u;enter(v)}
     else if(v.id!==parent[u])low[u]=Math.min(low[u],seen[v.id])
     continue
    }
    stack.pop()
    const p=parent[u]
    if(p!==-1){
     span[p]+=span[u];low[p]=Math.min(low[p],low[u])
     if(low[u]>=seen[p])separated[p].push(span[u])
    }
   }
   for(const q of group){
    const branches=separated[q.id].filter(Boolean),remaining=span[root.id]-(q.id<limit?1:0),rest=remaining-sum(branches)
    if(rest)branches.push(rest)
    if(branches.length<2)continue
    const pairs=remaining*(remaining-1)/2
    const lost=pairs-sum(branches,b=>b*(b-1)/2)
    if(lost)risks.push({node:q,lost,branches:branches.sort((a,b)=>b-a),share:lost/pairs,area:group.length})
   }
  }
  return risks.sort((a,b)=>b.lost-a.lost||b.branches.length-a.branches.length||b.node.via.size-a.node.via.size)
 }
 // Exact number of originally connected station pairs that a bypass would
 // reconnect. New stations and the failed platform itself are never counted.
 function splitAt(net,node,limit=net.nodes.length){
  const branch=new Map(),sizes=[]
  for(const e of node.edges){
   if(branch.has(e.to)||e.to===node)continue
   const id=sizes.length,q=[e.to]
   branch.set(e.to,id)
   let size=0
   for(const u of q){
    if(limit instanceof Set?limit.has(u.id):u.id<limit)size++
    for(const {to} of u.edges){
     if(to===node||branch.has(to))continue
     branch.set(to,id);q.push(to)
    }
   }
   sizes.push(size)
  }
  function regained(list){
   const groups=unique(list.map(q=>branch.get(q)).filter(i=>i!=null))
   let pairs=0,prior=0
   for(const i of groups){pairs+=sizes[i]*prior;prior+=sizes[i]}
   return pairs
  }
  return {node,branch,sizes,regained,lost:regained([...branch.keys()])}
 }
 function degree(net){
  const graph=net.nodes.filter(n=>new Set([...n.via].map(t=>t.stage==='base'?t.d.name:t.index)).size>=2)
  return graph.length
 }
 function distanceToTrack(p,ps,loop=false){
  const c=Math.cos(p.y*RAD)
  let closest=1e5
  for(let i=loop?0:1;i<ps.length;i++){
   const a=ps.at(i-1),b=ps[i],x=(a.x-p.x)*c,y=a.y-p.y,u=(b.x-a.x)*c,v=b.y-a.y
   const h=clamp(-(x*u+y*v)/(u*u+v*v||1),0,1)
   closest=Math.min(closest,Math.hypot(x+u*h,y+v*h)*111.2)
  }
  return closest
 }

 function inspect(net,d,cache=new Map()){
  const through=[]
  let km=0
  for(const [i,p] of d.points.entries()){
   if(i)km+=dist(pointArr(p),pointArr(d.points[i-1]))*1.07
   const node=net.lookup(p)
   if(node)through.push({node,km,i})
  }
  if(d.loop)km+=dist(pointArr(d.points[0]),pointArr(d.points.at(-1)))*1.07
  let saved=0,shortest=null,link=0
  for(let i=0;i<through.length-1;i++){
   const a=through[i]
   if(!cache.has(a.node))cache.set(a.node,net.distances(a.node))
   const old=cache.get(a.node)
   for(const b of through.slice(i+1)){
    const before=old.km[b.node.id],segment=b.km-a.km,after=d.loop?Math.min(segment,km-segment):segment
    if(!Number.isFinite(before)){link++;continue}
    if(before-after>saved+.00001){
     saved=before-after
     let at=b.node,via=[],last=null
     while(old.prev[at.id]){
      const e=old.prev[at.id]
      if(last&&last!==e.edge.route)via.unshift(at.p.n)
      at=e.at;last=e.edge.route
     }
     shortest={a:a.node.p.n,b:b.node.p.n,before,after,via}
    }
   }
  }
  return {through,saved,shortest,link}
 }
 // Angles in local kilometres; the circular turn test also excludes kinks at
 // the last/first segment. Reject self-intersections, including loop closure.
 function geometry(ps,loop,dx){
  const n=ps.length,m=n-1+(loop?1:0)
  let max=0,waste=0,heading=0,longest=0,shortest=1e6
  const bearing=(a,b)=>Math.atan2(b.y-a.y,(b.x-a.x)*dx)
  const side=(a,b,c)=>(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x)
  for(let i=0;i<m;i++){
   const a=ps[i],b=ps[(i+1)%n]
   const len=distance(a,b)
   longest=Math.max(longest,len);shortest=Math.min(shortest,len)
   if(i||loop){
    const v=bearing(a,b)-bearing(ps.at(i-1),a)
    const t=Math.atan2(Math.sin(v),Math.cos(v))
    max=Math.max(max,Math.abs(t));waste+=t*t;heading+=t
    if(loop&&t<.065)return null
   }
   for(let j=i+2;j<m;j++){
    if(loop&&i===0&&j===n-1)continue
    const u=ps[j],v=ps[(j+1)%n]
    if(Math.max(a.x,b.x)<Math.min(u.x,v.x)||Math.min(a.x,b.x)>Math.max(u.x,v.x)||
       Math.max(a.y,b.y)<Math.min(u.y,v.y)||Math.min(a.y,b.y)>Math.max(u.y,v.y))continue
    if(side(a,b,u)*side(a,b,v)<=0&&side(u,v,a)*side(u,v,b)<=0)return null
   }
  }
  if(loop&&(max>Math.max(1.38,tau/n+.46)||Math.abs(heading-tau)>.01||longest/shortest>1.87))return null
  return {max,waste:Math.max(0,waste-(loop?tau*tau/n:0)),longest,shortest}
 }


 function survey(k,c,spacing,n,prior){
  const mode=c.layout||'mesh',net=graph(k),cache=new Map()
  const series=net.paths.filter(l=>l.own),last=series.at(-1)
  const priority=c.avoid?net.lookup(c.avoid):cuts(net).find(u=>u.branches.length>=3&&u.share>.32&&u.area>=8&&u.node.via.size>=2)?.node
  const failed=priority?splitAt(net,priority,c.oldIDs):null
  const blocked=c.avoid?c.avoid:null
  const grid=mode==='grid',orbit=mode==='orbit',outer=mode==='bypass'
  const zone=c.zone?.k===k?c.zone:null
  const core={k,x:C[k][1],y:C[k][2]},cos=Math.max(.22,Math.cos(core.y*RAD))
  const at=(p,dx,dy)=>newPoint(k,p.x+dx/(111.2*cos),p.y+dy/111.2,'')
  const along=(p,dir,s,t=0)=>at(p,s*Math.cos(dir)-t*Math.sin(dir),s*Math.sin(dir)+t*Math.cos(dir))
  const ang=(a,b)=>Math.atan2(b.y-a.y,(b.x-a.x)*cos)
  const align=(a,b)=>Math.abs(Math.sin((a-b)*2))
  const centerRadius=k==='820000'?1.65:5+Math.min(5,Math.sqrt(net.nodes.length)*.18)
  const ringFirst=orbit&&!c.ringDone
  const inner=k==='820000'?.47:.9,peri=spacing*(n-1)
  let a4=0,b4=0
  for(const t of series.length?series:net.paths){
   for(let i=1;i<t.stops.length;i++){
    const v=4*ang(t.stops[i-1].p,t.stops[i].p)
    a4+=Math.cos(v);b4+=Math.sin(v)
   }
  }
  const axis=Math.atan2(b4,a4)/4
  // Each family of primary services supplies a reference bearing. Existing
  // rings and through services with only one local stop have no grid axis.
  const corridors=grid?series.filter(t=>!t.d.loop&&t.stops.length>1).map(t=>{
   const a=t.stops[0].p,b=t.stops.at(-1).p
   return {a,b,t,bearing:ang(a,b),km:distance(a,b)}
  }):[]
  const exchange=net.nodes.filter(q=>q.via.size>1)
  const priorPts=prior.flatMap(t=>t.points).filter(p=>p.k===k)
  const anchors=net.nodes.map(q=>{
   q.own=[...q.via].filter(l=>l.own)
   q.urban=distance(q.p,core)
   q.active=q.p.sid!=null?Math.min(1.7,stationStats[q.p.sid]?.load||0):0
   q.flow=q.p.sid!=null?Math.log1p((stationFlow[q.p.sid]||0)/15000):0
   q.dir=q.edges.map(e=>ang(q.p,e.to.p))
   q.hub=q.via.size>1
   let nearest=10
   for(const v of exchange)if(v!==q)nearest=Math.min(nearest,distance(q.p,v.p))
   const ownWeight=q.own.length===1?3:0
   q.rank=ownWeight+Math.min(1,q.flow*.6)+q.active*(c.goal==='relief'?2:.45)-
     Math.max(0,q.urban-centerRadius*1.72)*.115-Math.abs(q.urban-centerRadius*(outer?1.5:.9))*.09-
     (q.via.size-1)*3.6-Math.max(0,inner*1.7-nearest)*1.4
   return q
  }).sort((a,b)=>b.rank-a.rank)
  // A spatially balanced selection avoids enumerating all station pairs in
  // megacities. Keep secondary district and branch termini in the sample.
  const pool=[]
  for(const q of anchors){
   if(pool.length>=135)break
   if(zone&&distance(zone,q.p)<zone.radius)continue
   if(!q.own.length&&pool.some(o=>distance(q.p,o.p)<(k==='820000'?.45:spacing*.66)))continue
   if(pool.length>=55&&q.own.length&&pool.some(o=>o.own.length&&distance(q.p,o.p)<spacing*.73))continue
   pool.push(q)
  }
  const roots=pool.slice(0,68)
  // Once a district has its own pair of intersecting corridors, lower
  // the value of another parallel addition nearby. Use moving catchments
  // rather than a prescribed order of compass quadrants.
  const mature=net.paths.length-series.length>=4
  const cluster=mature&&series.length>=(outer?2:orbit?4:3)&&!grid
  const territory=series.map(l=>l.stops[Math.floor(l.stops.length/2)].p)
  const backbone=orbit&&!ringFirst&&series.filter(l=>l.d.loop&&l.stops.length>=3&&l.stops.length===l.pts.length).at(-1)
  const tiesToRing=backbone?backbone.stops.filter(q=>q.own.length>1).length:0
  const centerLoop=backbone?{k,x:sum(backbone.stops,q=>q.p.x)/backbone.stops.length,y:sum(backbone.stops,q=>q.p.y)/backbone.stops.length}:null
  const rLoop=centerLoop?sum(backbone.stops,q=>distance(centerLoop,q.p))/backbone.stops.length:0
  function pressure(p){
   if(!cluster)return 0
   let hits=0
   for(const a of territory){
    const r=distance(p,a)/Math.max(5.2,peri)
    if(r<1.15)hits+=1-r/1.15
   }
   return Math.min(3.8,Math.max(0,hits-.57))
  }
  const sinCross=(q,d)=>q.dir.length?Math.min(...q.dir.map(v=>Math.abs(Math.sin(d-v)))):1
  function pairScore(a,b,dir,r){
   const common=[...a.via].some(v=>b.via.has(v))
   const bridge=failed?.regained([a,b])||0
   if(common&&!bridge||blocked&&!bridge)return -100
   const center={x:(a.p.x+b.p.x)/2,y:(a.p.y+b.p.y)/2}
   const angle=sinCross(a,dir)+sinCross(b,dir)
   const urban=distance(center,core),tangent=Math.abs(Math.sin(dir-ang(core,center)))
   const emergency=bridge?(blocked?11:4.2)*(1+bridge/failed.lost):0
   return emergency+a.rank+b.rank+angle*(grid?6:4)-align(dir,axis)*(grid?5:1.3)+
    tangent*(outer?5:1.9)+Math.min(1,urban/centerRadius)*(outer?3:1.25)-Math.abs(.59-r/peri)*5-pressure(center)*(outer?5.3:3.4)
  }
  const shapes=[]
  function post(ps,s,step,key,loop=false,kind=''){
   if(ps.some(p=>p.sid==null&&!Terrain.cityContains(k,p.x,p.y)))return
   if(zone&&distanceToTrack(zone,ps,loop)<zone.radius-.81)return
   let wet=0,exposed=0
   for(const p of ps){
    if(!p.n&&Terrain.wet(p.x,p.y,outside(k)))wet++
    if(priorPts.length&&Planner.span(p,priorPts,1.26)<1.01)exposed++
   }
   if(wet>Math.ceil(n*.46))return
   shapes.push({ps,s:s-wet*2.5-exposed*1.27,step,key,loop,kind,dir:ang(ps[0],ps[1]),design:true})
  }
  // First trunk: vary both axis and offset. It need not cross the civic
  // centre (some centres even fall in holes in the district polygons).
  function foundation(){
   const h=(n-1)/2
   const areaPoints=M.district.filter(a=>a[3]===k).map(d=>({k,x:d[1],y:d[2]}))
     .filter(q=>distance(q,core)<16).sort((a,b)=>distance(a,core)-distance(b,core))
   const bases=[core,...areaPoints.slice(0,3)]
   for(const [bi,base] of bases.entries())for(let j=0;j<16;j++)for(const shift of bi?[0]:[-1.45,-.77,.77,1.45,0]){
    const dir=j*Math.PI/16
    const ps=Array.from({length:n},(_,v)=>along(base,dir,(v-h)*spacing,(shift+(grid?0:.34)*Math.cos((v-h)*Math.PI/(n-1)))*spacing))
    const s=3-(grid?5:1.7)*align(dir,axis)-Math.abs(Math.abs(shift)-.88)-bi*.32
    post(ps,s,spacing,'f'+j,false,grid?'lattice':'')
   }
  }
  // Traverse a line well away from its existing interchange(s), retaining
  // a useful tail on both sides of the crossing. A spur is a fallback.
  function transverse(){
   const positions=unique([Math.max(1,Math.round((n-1)*.29)),Math.floor(n/2),Math.round((n-1)*.71)])
   for(const q of roots){
    const start=q.dir[0]??axis
    for(const dev of [0,.245,-.245,.51,-.51]){
     const dir=start+Math.PI/2+dev
     const cross=sinCross(q,dir)
     if(cross<.43)continue
     for(const v of positions){
      const ps=Array.from({length:n},(_,j)=>along(q.p,dir,(j-v)*spacing))
      ps[v]=q.p
      const s=q.rank+cross*2.5-(grid?4:1.2)*align(axis,dir)+
       Math.min(distance(core,q.p)/centerRadius,1)*.96+
       Math.abs(Math.sin(ang(core,q.p)-dir))*(outer?4:1.55)
      post(ps,s,spacing,'t'+q.id)
     }
    }
   }
  }
  // Two fixed interchanges on different lines. Place an integer number of
  // calls between them. Sideways variants use a shallow parabolic arc and
  // tangent extensions; the optimizer below may move only free stations.
  function chords(){
   const pairs=[]
   for(let i=0;i<pool.length;i++)for(const b of pool.slice(i+1)){
    const a=pool[i],r=distance(a.p,b.p)
    if(r<spacing*1.54||r>peri*1.15)continue
    const dir=ang(a.p,b.p),v=pairScore(a,b,dir,r)
    if(v<-50)continue
    const h=clamp(Math.round(r/spacing),2,n-1)
    const s=v-Math.abs(r/spacing-h)*2.2+(backbone&&tiesToRing<3&&(a.via.has(backbone)||b.via.has(backbone))?5:0)
    pairs.push({a,b,r,dir,s,h})
   }
   const perStop=new Map()
   let trials=0
   for(const {a,b,r,dir,s,h} of pairs.sort((a,b)=>b.s-a.s)){
    if((perStop.get(a)||0)>=7||(perStop.get(b)||0)>=7)continue
    for(const q of [a,b])perStop.set(q,(perStop.get(q)||0)+1)
    const count=n-h-1,step=r/h
    const offsets=unique([Math.floor(count/2),Math.ceil(count/2),Math.max(0,Math.floor(count*.19)),Math.floor(count*.81)])
    const bends=grid?[0]:[0,outer?.112:.078,outer?-.112:-.078]
    for(const v of offsets)for(const bend of bends){
     const ps=Array.from({length:n},(_,j)=>{
      if(j===v)return a.p
      if(j===h+v)return b.p
      const u=(j-v)/h
      const dy=r*bend*4*(u<0?u:u>1?1-u:u*(1-u))
      return along(a.p,dir,(j-v)*step,dy)
     })
     post(ps,s-(v===0||v+h===n-1?1.1:0)-(bend?.36:0),step,'c'+a.id+'/'+b.id,false,'chord')
    }
    if(++trials>=165)break
   }
  }


  // Build a transverse service through a single crossing. This lets a
  // third line run parallel to the first rather than forcing it to meet
  // BOTH earlier lines. Candidate phase is locked to an actual station.
  function lattice(){
   for(const q of roots){
    for(const dir of [axis,axis+Math.PI/2]){
     const cross=sinCross(q,dir)
     if(cross<.55)continue
     for(const i of unique([Math.floor(n/2),1,n-2,Math.round((n-1)*.32),Math.round((n-1)*.68),0,n-1])){
      const ps=Array.from({length:n},(_,j)=>i===j?q.p:along(q.p,dir,(j-i)*spacing))
      const center=ps[(n-1)/2]
      const s=q.rank+cross*4-(i===0||i===n-1?2.6:0)-distance(core,center)*.12
      post(ps,s,spacing,'g'+q.id+'-'+Math.round(dir*10),false,'lattice')
     }
    }
   }
  }
  function gridFit(ps){
   const a=ps[0],b=ps.at(-1),dir=ang(a,b)
   const cosD=Math.cos(dir),sinD=Math.sin(dir)
   const xy=p=>[(p.x-a.x)*(111.2*cos),(p.y-a.y)*111.2]
   const alongP=([x,y])=>x*cosD+y*sinD
   const acrossP=([x,y])=>-x*sinD+y*cosD
   const km=distance(a,b)
   let margin=0,parallel=0,orthogonal=0
   for(const t of corridors){
    const v=Math.abs(Math.sin(dir-t.bearing))
    if(v>.85){orthogonal++;continue}
    if(v>.51)continue
    parallel++
    const x=xy(t.a),y=xy(t.b),u=alongP(x),w=alongP(y)
    const start=Math.max(0,Math.min(u,w)),end=Math.min(km,Math.max(u,w))
    if(end<=start||!t.km)continue
    const left=acrossP(x),right=acrossP(y)
    const dev=pos=>Math.abs(left+(right-left)*(pos-u)/(w-u))
    const target=spacing*(n===5?1.5:1.9)
    const gap=Math.min(dev(start),dev(end),dev((start+end)*.5))
    // Close parallel runs serve nearly identical catchments. The penalty
    // applies only along their common projection, never to extensions.
    margin+=Math.max(0,1-gap/target)*Math.min(1,(end-start)/(spacing*2.8))
   }
   return {parallel,orthogonal,margin}
  }

  // Use offset chords through separated stations on the ring. For a
  // feeder beyond the ring, join a free station to the outer end of a
  // different service. Both endpoints retain their actual identities.
  function feeders(){
   const qs=backbone.stops
   for(let i=0;i<qs.length;i++){
    const a=qs[i]
    if(a.own.length>1)continue
    for(let j=i+1;j<qs.length;j++){
     const b=qs[j]
     if(b.own.length>1)continue
     const gap=Math.min(j-i,qs.length-j+i)
     if(gap<2||gap/qs.length>.44)continue
     const chord=distance(a.p,b.p),d=ang(a.p,b.p)
     const span=clamp(Math.round(chord/spacing),2,n-1)
     const interval=chord/span,end=n-1-span
     if(interval<.7*spacing||interval>1.42*spacing)continue
     for(const off of unique([Math.floor(end/2),Math.ceil(end/2),Math.max(0,Math.floor(end/2)-1),Math.ceil(end/2)+1])){
      if(off>end)continue
      const ps=Array.from({length:n},(_,l)=>l===off?a.p:l===off+span?b.p:along(a.p,d,(l-off)*interval))
      post(ps,6+a.rank+b.rank-2*Math.abs(end/2-off),interval,'e'+i+'/'+j,false,'feeder')
     }
    }
   }
  }
  // Inscribed, counter-clockwise loops. For every anchor pair solve the
  // circle for a discrete number of stops, then check closure after snapping.
  function circles(){
   const R=spacing/(2*Math.sin(Math.PI/n))
   function insert(center,r,a,key,locked,s){
    const ps=Array.from({length:n},(_,i)=>locked[i]||along(center,a+tau*i/n,r))
    const nearby=ps.filter(p=>!p.n&&anchors.some(q=>distance(p,q.p)<Math.min(.46,spacing*.24))).length
    post(ps,s+Math.min(nearby,3)*1.38-Math.abs(r/R-1)*6,r*2*Math.sin(Math.PI/n),key,true,'ring')
   }
   if(!pool.length){
    for(const angle of [0,.17,.31,.5,.64])for(let j=0;j<9;j++)for(const f of [1,.87,1.21,1.09]){
     const center=along(core,j*Math.PI/4,j===8?0:.64*R)
     insert(center,R*f,angle,'r'+j,{},2+(f-1)*10)
    }
    return
   }
   const loopPairs=[]
   for(let i=0;i<pool.length;i++)for(const b of pool.slice(i+1)){
    const a=pool[i],r=distance(a.p,b.p)
    if(r<R*.92||r>R*2.34)continue
    const v=ang(a.p,b.p)
    for(let j=2;j<=n-2;j++){
     const alpha=Math.PI*j/n,rad=r/(2*Math.sin(alpha))
     if(rad<.8*R||rad>1.18*R)continue
     const center=along(a.p,v,r*.5,rad*Math.cos(alpha))
     const dir=ang(center,a.p)
     const rank=a.rank+b.rank+2.85*(sinCross(a,dir+Math.PI/2)+sinCross(b,dir+alpha*2+Math.PI/2))+
       ([...a.via].some(t=>b.via.has(t))?.4:3.5)-Math.abs(rad/R-1)*6
     loopPairs.push({center,rad,dir,a,b,j,rank})
    }
   }
   for(const {center,rad,dir,a,b,j,rank} of loopPairs.sort((a,b)=>b.rank-a.rank).slice(0,290)){
    insert(center,rad,dir,'o'+a.id+'/'+b.id,{0:a.p,[j]:b.p},rank)
   }
   const radial=roots.length<6?48:12
   for(const q of roots.slice(0,25))for(let j=0;j<radial;j++)for(const scale of roots.length<6?[1,.84,1.14,.76,.92]:[1]){
    const a=j*tau/radial,r=R*scale
    insert(along(q.p,a,-r),r,a,'r'+q.id,{0:q.p},q.rank+sinCross(q,a+Math.PI/2)*2)
   }
  }
  function seeds(){
   if(ringFirst)circles()
   else if(!pool.length)foundation()
   else{
    if(backbone)feeders()
    if(grid)lattice()
    if(net.paths.length>1)chords()
    transverse()
   }
   const chosen=[],keys=new Map()
   const sorted=shapes.sort((a,b)=>b.s-a.s)
   function take(list,limit,cap){
    let count=0
    for(const f of list){
     const uses=keys.get(f.key)||0
     if(uses>=cap)continue
     keys.set(f.key,uses+1);chosen.push(f)
     if(++count>=limit)break
    }
   }
   if(!ringFirst&&pool.length){
    if(backbone)take(sorted.filter(q=>q.kind==='feeder'),46,3)
    if(grid)take(sorted.filter(q=>q.kind==='lattice'),102,5)
    take(sorted.filter(q=>q.kind==='chord'),grid?40:85,2)
    take(sorted.filter(q=>q.kind!=='chord'&&q.kind!=='lattice'&&q.kind!=='feeder'),chosen.length?24:78,5)
   }else take(sorted,ringFirst?116:80,ringFirst&&pool.length&&pool.length<10?Math.ceil(100/pool.length):ringFirst?3:6)
   return chosen
  }
  function optimize(d,shape){
   const ps=d.points,t=geometry(ps,d.loop,cos)
   if(!t||!d.loop&&t.max>(d.curated?1.32:1.04))return null
   if(d.loop!==ringFirst)return null
   const setback=zone?distanceToTrack(zone,ps,d.loop):null
   if(zone&&setback<zone.radius)return null
   const {through,saved,shortest,link}=inspect(net,d,cache)
   if(anchors.length&&!through.length)return null
   const rescued=failed?.regained(through.map(x=>x.node))||0
   const clearance=priority?distanceToTrack(priority.p,ps,d.loop):null
   if(blocked&&(!failed||!rescued||clearance<Math.min(1.12,spacing*.43)))return null
   const dirs=new Set(),own=new Set()
   let central=0,adjacent=0,extremity=0,orthogonal=0,stack=0,continuity=0
   let spread=0,echo=0,dense=0
   for(const {node:q,i} of through){
    const prev=ps.at(i-1),next=ps[(i+1)%n]
    const dir=i===0&&!d.loop?ang(ps[0],ps[1]):i===n-1&&!d.loop?ang(prev,ps[i]):ang(prev,next)
    const cross=sinCross(q,dir)
    orthogonal+=cross*cross
    const terminal=!i||i===n-1
    if(!d.loop&&terminal)extremity++
    for(const t of q.via){
     if(dirs.has(t))echo++
     dirs.add(t)
     if(t.own)own.add(t)
    }
    if(last&&q.via.has(last))continuity=1
    if(q.via.size>1)stack+=q.via.size-1
    for(const b of through)spread=Math.max(spread,distance(q.p,b.node.p))
    if(q.own.length){
     const others=exchange.filter(o=>o!==q&&o.own.length)
     if(others.length){
      const nearest=Math.min(...others.map(o=>distance(q.p,o.p)))
      adjacent+=Math.max(0,1.43-nearest/spacing)
     }
     if(!d.loop&&[...q.via].some(l=>!l.d.loop&&(l.stops[0]===q||l.stops.at(-1)===q)))extremity+=.65
    }
   }
   let gridDrift=0,innerMost=1e4
   for(let i=d.loop?0:1;i<n;i++){
    const a=ps.at(i-1),b=ps[i],dir=ang(a,b)
    gridDrift+=align(dir,axis)
    for(const r of [.25,.75]){
     const p={x:a.x+r*(b.x-a.x),y:a.y+r*(b.y-a.y)}
     const d0=distance(p,core)
     innerMost=Math.min(innerMost,d0)
     // Discourage bundles and lines converging *near* an existing hub too.
     for(const q of exchange)if(q.own.length||q.via.size>2){
      const gap=distance(p,q.p)
      if(gap<inner*1.25)dense+=1-gap/(inner*1.25)
     }
     if(d0<centerRadius*.58)central+=1-d0/(centerRadius*.58)
    }
   }
   const axisFit=1-gridDrift/(d.loop?n:n-1)
   const from=ps[0],to=ps.at(-1),middle=ps[Math.floor(n/2)]
   const tangent=Math.abs(Math.sin(ang(core,middle)-ang(from,to)))
   const x=through.length,newHubs=through.filter(a=>a.node.via.size===1).length
   const throughBonus=Math.min(1,spread/(peri*.58))
   const substantial=dirs.size>=2&&x>=2&&spread>=spacing*1.35
   const crowded=pressure(middle)
   // Contacts with just the base network can seed a fresh pair elsewhere.
   const completePairs=cluster&&series.length%(outer?2:3)===0
   const drawFrom=completePairs?(outer?1.4:2.7):outer?2.6:4.65
   const owned=own.size
   const extension=(owned?drawFrom:0)+(owned>=2?1.55:0)+continuity*.72+
    (backbone&&own.has(backbone)&&tiesToRing<3?5:0)
   const alternative=Math.min(1.7,saved/(peri*.6))
   const spine=net.paths.length===1
   // Topology is an explicit term in the final operating score too: a
   // cheaper terminal spur cannot undo the whole-network shortlist.
   let rating=(substantial?4.8:0)+Math.min(2,x)*.46+Math.min(3,newHubs)*.63+
     extension-crowded*(outer?4.9:3.5)+throughBonus*1.12+Math.min(1,link)*1.14+
     (outer?3.2:1.85)*alternative+(outer?2.3:1.07)*tangent+
     Math.min(1,innerMost/centerRadius)*(outer?2:.86)-central*(outer?.86:.3)-
     4.2*stack-2*adjacent-2.55*dense-1.64*echo-(d.loop?0:1.24)*extremity+
     (x?orthogonal/x:0)*(grid||spine?3.7:1.55)+(grid?4.8:.95)*axisFit-
     (d.loop?2.2:3.2)*t.waste
   if(spine&&x===1&&!d.loop){
    const anchor=through[0],q=anchor.node
    const l=net.paths[0],at=l.stops.indexOf(q)
    if(!l.d.loop)rating-=Math.abs(Math.min(at,l.stops.length-1-at)/(l.stops.length-1||1)-.27)*6
    rating-=Math.abs(Math.min(anchor.i,n-1-anchor.i)/(n-1)-.3)*6
   }
   if(!x)rating=(grid?5:1.35)*axisFit-3*t.waste
   if(backbone&&!d.loop&&rLoop>.2){
    const meet=through.filter(x=>x.node.via.has(backbone)&&x.node.own.length===1).length
    const target=Math.min(backbone.stops.length-1,Math.ceil(backbone.stops.length*.7))
    const offset=distanceToTrack(centerLoop,ps,false)/rLoop
    // A second passage through the same station is not a new ring access.
    // Keep the centre clear and let the outer connectors complete the mesh.
    if(tiesToRing<target)rating+=Math.min(meet,2)*(tiesToRing<2?5.1:3.5)
    else if(meet)rating+=1.8
    if(meet>=2)rating+=3.1-2*Math.abs(offset-.54)
    if(offset<.38)rating-=(.38-offset)*14
    if(offset>.94&&!meet)rating+=Math.min(1,offset-1)*1.2
    if(own.has(backbone)&&!meet)rating-=4
    if(!meet&&tiesToRing<target)rating-=.75
   }
   if(grid){
    const {parallel,orthogonal:across,margin}=gridFit(ps)
    const balanced=clamp(across-parallel,-1,1)
    const alignment=align(ang(from,to),axis)
    rating+=4.2*axisFit-9.3*alignment-16*margin-3.1*t.waste+
      (x?orthogonal/x:0)*4+balanced*2.4+Math.min(3,owned)*1.4
    // Joining two existing perpendicular services with a diagonal forces
    // the rest of the network into a fan. Keep that as a fallback only.
    if(substantial&&alignment>.42)rating-=5
   }
   const backup=rescued&&clearance>Math.min(1.1,spacing*.42)?{name:priority.p.n,restored:rescued,exposed:failed.lost,clearance}:null
   if(backup)rating+=(blocked?11:outer?8:3.3)*(1+rescued/failed.lost)
   const role=d.loop?'环线':backup?'分流联络':!x?'首条骨干':link?'跨网联通':substantial?(saved>=2?'跨线直达':'横向联络'):x>1?'片区贯通':
     extremity>=1?'接驳延伸':'交叉骨干'
   const info={x,newHubs,owned,setback,mature:mature&&mode==='mesh'&&!blocked,links:dirs.size,stack,spread,backup,crowded,alternative:shortest,link:!!link,saved,rating,axisFit,substantial,extremity}
   return {role,mesh:info}
  }
  return {seeds,optimize,ringFirst,axis,net}
 }
 return {graph,count,cuts,splitAt,degree,distanceToTrack,inspect,geometry,survey}
})()

