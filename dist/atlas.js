'use strict'
const layoutHelp={
 mesh:'让新线在不同车站交叉换乘，已有交叉线的片区会让出优先级。',
 grid:'沿已有走向安排平行干线，再用横线接通，优先保留两端延伸空间。',
 bypass:'优先接通外围线路，减少绕回市中心的里程，适合补强放射状线网。',
 orbit:'先建一条双向闭合环线，再从环上不同车站接出新线。地形较窄时可缩短至 5 或 7 站。'
}
function layoutOptions(c){
 const ring=localPlayerRing(c.k)
 const routes=[
  [['M6 15H33Q39 15 43 19L52 28Q55 31 60 31H82','M20 5V25Q20 32 27 32H45Q52 32 52 25V6','M8 38L29 17Q32 14 37 14H81'],[[20,15],[52,28],[40,14]]],
  [['M5 12H81M5 31H81','M25 4V40M60 4V40'],[[25,12],[60,12],[25,31],[60,31]]],
  [['M3 34L27 10M79 34L55 10M42 39V22','M10 27L19 33Q22 35 29 35H55Q62 35 66 31L72 27','M20 17L29 11H54L63 18'],[[10,27],[42,35],[72,27],[20,17],[63,18]]],
  [['M7 9H26L50 33H80','M54 4V40','M32 8H54A13 13 0 0 1 54 34H32A13 13 0 0 1 32 8Z'],[[26,9],[54,8],[54,34],[50,33]]]
 ]
 return `<fieldset class="layout-select"><legend>线网形态</legend><div>${Object.entries(layoutModes).map(([id,title],i)=>{
  const [lines,hubs]=routes[i]
  return `<label><input type="radio" name="planLayout" value="${id}" ${id===(c.layout||'mesh')?'checked':''} onchange="$('layoutHelp').textContent=layoutHelp[this.value]"><span><svg viewBox="0 0 86 44" aria-hidden="true" fill="none" stroke-width="4" stroke-linecap="round" stroke-linejoin="round">${lines.map((d,j)=>`<path d="${d}" stroke="${railColors[j]}"/>`).join('')}${hubs.map(([x,y])=>`<circle cx="${x}" cy="${y}" r="3.25" fill="white" stroke="#163345" stroke-width="1.6"/>`).join('')}</svg>${title}</span></label>`
 }).join('')}</div><p id="layoutHelp">${layoutHelp[c.layout||'mesh']}</p>${ring?'<div class="reuse-ring">'+check('沿用 '+esc(ring.name),'reuseRing','环线与接驳方案会接入已有环线，取消勾选后先建新环。',c.reuseRing??true)+'</div>':''}</fieldset>`
}
function networkBenefit(rec){
 const m=rec?.mesh
 if(!m)return ''
 const cut=m.alternative
 const backup=m.backup
 let words=''
 if(m.link)words='在本市接通原本分离的轨道网。'
 else if(cut&&m.saved>.5){
  words=esc(cut.a)+' 至 '+esc(cut.b)+'，原线网'+(cut.via.length?'经 '+esc(cut.via.slice(0,2).join('、'))+(cut.via.length>2?' 等站':'')+' 换乘':'')+
   '约 '+cut.before.toFixed(1)+' km，新线直达 '+cut.after.toFixed(1)+' km。'
 }
 return `<div class="route-proof"><b>${esc(rec.role)}</b>${m.x?'接入 '+m.x+' 座换乘站':'开辟新走廊'}${cut&&m.saved>.5?' · 少绕 '+m.saved.toFixed(1)+' km':''}${words?'<small>'+words+'</small>':''}${backup?'<small>若 '+esc(backup.name)+' 中断，'+backup.restored+' 对车站可恢复连接。</small>':''}</div>`
}

// Interpolating cubic segments keep every stop on the line. Rendering,
// picking and the animated trains all consume the same sampled polyline.
function railCurve(raw,loop=false,strength=1){
 const ps=raw.slice(),first=ps[0],end=ps.at(-1)
 if(ps.length<3)return ps
 if(loop&&first[0]===end[0]&&first[1]===end[1])ps.pop()
 const n=ps.length,pts=[ps[0]]
 if(n<3)return raw
 const len=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1])
 const tangent=ps.map((p,i)=>{
  const a=ps.at(i-1),b=ps[(i+1)%n],u=len(a,p),v=len(p,b)
  if(!loop&&(i===0||i===n-1)||Math.min(u,v)<.01)return [0,0]
  const x=(p[0]-a[0])/u+(b[0]-p[0])/v,y=(p[1]-a[1])/u+(b[1]-p[1])/v
  const mag=Math.hypot(x,y),s=Math.min(u,v)*strength*clamp((mag-.58)/1.25,0,1)/(mag||1)
  return [x*s,y*s]
 })
 for(let i=0;i<n-(loop?0:1);i++){
  const j=(i+1)%n,a=ps[i],b=ps[j],u=tangent[i],v=tangent[j]
  const count=clamp(Math.ceil(len(a,b)/7),3,18)
  for(let h=1;h<count;h++){
   const t=h/count,r=1-t,w=t*t*(3-2*t)
   pts.push([0,1].map(s=>a[s]+(b[s]-a[s])*w+u[s]*r*r*t-v[s]*r*t*t))
  }
  pts.push(b)
 }
 return pts
}
const Atlas=(()=>{
 const stateNames={pack:'拟建',job:'在建',open:'已建',base:'运营'}
 const routeBadge=(d,i)=>d.name.match(/(\d+)\s*号线/)?.[1]||d.name.match(/([A-Za-z]?\d+)/)?.[1]||String(i+1)
 const colorFor=t=>/^#[0-9a-f]{6}$/i.test(t.d.color)?t.d.color:railColors[t.index%railColors.length]
 const sNum=x=>Math.round(x*10)/10
 const coord=points=>points.map(p=>sNum(p[0])+','+sNum(p[1])).join(' ')
 const inRect=(p,r)=>p[0]>=r.x&&p[0]<=r.x+r.w&&p[1]>=r.y&&p[1]<=r.y+r.h
 const overlaps=(a,b)=>a.x<b.x+b.w&&a.x+a.w>b.x&&a.y<b.y+b.h&&a.y+a.h>b.y
 function collect(k,items=[],all=false,scope='auto'){
  const neighbours=new Set([k]),own=[...g.built,...g.jobs]
  const regional=own.filter(t=>t.points.some(p=>p.k!==t.points[0].k))
  const hasRegion=regional.some(t=>t.points.some(p=>p.k===k))
  const hasLocal=own.some(t=>t.points.length>1&&t.points.every(p=>p.k===k))
  const showRegion=hasRegion&&!items.length&&(scope==='region'||scope==='auto'&&!hasLocal)
  if(items.length){
   for(const x of items)if(x.k===k)for(const q of x.d.points)neighbours.add(q.k)
  }else if(showRegion){
   // Include the entire connected set, not just the two services that
   // happen to enter the selected city.
   for(let old=0;old!==neighbours.size;){
    old=neighbours.size
    for(const route of regional)if(route.points.some(o=>neighbours.has(o.k)))for(const q of route.points)neighbours.add(q.k)
   }
  }
  const cross=neighbours.size>1
  const net=Mesh.graph(cross?neighbours:k),before=Mesh.count(net)
  const current=[]
  for(const [j,x] of items.entries())if(x.k===k){
   const t=net.add(x.d,'pack',j)
   if(t)current.push(t)
  }
  const visible=net.paths.filter(t=>t.stops.length>1)
  const built=visible.filter(t=>t.own&&(showRegion?t.d.points.some(p=>p.k!==t.d.points[0].k):t.d.points.every(p=>p.k===k)))
  const main=current.length?current:built.length?built:visible
  const focus=all&&!cross?visible:main
  const stations=unique(main.flatMap(t=>t.stops))
  const hubs=stations.filter(q=>new Set([...q.via].map(t=>t.stage==='base'?t.d.name:t.index)).size>1)
  const among=hubs.filter(q=>[...q.via].filter(t=>main.includes(t)).length>1)
  const after=Mesh.count(net)
  const loops=after.cycles-before.cycles
  const peak=Math.max(0,...stations.map(q=>[...q.via].filter(t=>main.includes(t)).length))
  return {k,net,main,focus,stations,hubs,among,before,after,loops,peak,current,cross,hasRegion,showRegion,hasLocal:hasLocal||!!byCity[k]?.some(i=>L[i].st.filter(id=>S[id][3]===k).length>1),visible}
 }
 // Fit shared stations only once. For the diagram, gently relax runs toward
 // 45-degree axes while retaining spacing and keeping each junction unique.
 function layout(model,diagram,origin){
  const {net,focus,k,stations,cross}=model
  const root=origin||stations[0]?.p||{x:C[k][1],y:C[k][2]},cos=Math.max(.2,Math.cos(root.y*RAD))
  const plane=p=>[(p.x-root.x)*cos*111.2,(root.y-p.y)*111.2]
  let u=0,v=0
  for(const t of focus)for(let j=1;j<t.stops.length;j++){
   const a=plane(t.stops[j-1].p),b=plane(t.stops[j].p),d=Math.atan2(b[1]-a[1],b[0]-a[0])*4
   u+=Math.cos(d);v+=Math.sin(d)
  }
  const tilt=Math.atan2(v,u)/4
  const rot=diagram&&!cross&&Math.abs(tilt)<Math.PI*.12?tilt:0,ca=Math.cos(rot),sa=Math.sin(rot)
  const base=net.nodes.map(q=>{const [x,y]=plane(q.p);return [x*ca+y*sa,y*ca-x*sa]})
  const pos=base.map(p=>p.slice())
  if(diagram&&!cross){
   const runs=[],springs=[]
   for(const t of focus){
    const nodes=t.stops,len=nodes.length
    if(len<2)continue
    let run=null
    for(let i=0;i<len-(t.d.loop?0:1);i++){
     const a=nodes[i],b=nodes[(i+1)%len]
     const x=base[a.id],y=base[b.id]
     const p=base[nodes[t.d.loop?i:Math.max(0,i-1)].id],q=base[nodes[t.d.loop?(i+1)%len:Math.min(len-1,i+2)].id]
     const theta=Math.atan2(y[1]-x[1],y[0]-x[0])
     let angle=Math.round(Math.atan2(q[1]-p[1],q[0]-p[0])*4/Math.PI)*Math.PI/4
     if(Math.cos(theta-angle)<.755)angle=Math.round(theta*4/Math.PI)*Math.PI/4
     const dx=Math.cos(angle),dy=Math.sin(angle),r=Math.hypot(y[1]-x[1],y[0]-x[0])
     if(!run||Math.cos(angle-run.angle)<.99){
      run={angle,ps:[a],dx,dy,weight:t.d.loop?.31:1};runs.push(run)
     }
     run.ps.push(b);springs.push({a,b,r,dx,dy})
    }
   }
   const active=unique(focus.flatMap(t=>t.stops))
   // Rounding two different bearings to the same 45° axis can hide one
   // branch beneath another. Preserve their order around the interchange
   // and a minimum visible separation in the first section.
   const rays=new Map(),forks=[],clearances=[]
   for(const {a,b} of springs)for(const [q,end] of [[a,b],[b,a]]){
    if(!rays.has(q))rays.set(q,new Set())
    rays.get(q).add(end)
   }
   const bearing=(q,t,p)=>Math.atan2(p[t.id][1]-p[q.id][1],p[t.id][0]-p[q.id][0])
   const angle=(q,a,b,p)=>{
    const r=bearing(q,b,p)-bearing(q,a,p)
    return Math.atan2(Math.sin(r),Math.cos(r))
   }
   for(const [q,ends] of rays)for(const a of ends)for(const b of ends){
    if(a.id>=b.id)continue
    const theta=angle(q,a,b,base)
    if(Math.abs(theta)<1.34)forks.push({q,a,b,sign:theta<0?-1:1,minimum:clamp(Math.abs(theta)*.88,.57,.83)})
   }
   // Do not move a non-interchange station onto a nearby unrelated line.
   // Limit this extra pass to small and medium line diagrams.
   const gap=(q,a,b,ps)=>{
    const p=ps[q.id],x=ps[a.id],y=ps[b.id],dx=y[0]-x[0],dy=y[1]-x[1],d=Math.hypot(dx,dy)||1
    const u=((p[0]-x[0])*dx+(p[1]-x[1])*dy)/d**2
    return {u,r:((p[1]-x[1])*dx-(p[0]-x[0])*dy)/d,nx:-dy/d,ny:dx/d}
   }
   if(active.length<170)for(const q of active)for(const {a,b} of springs){
    if(q===a||q===b)continue
    const {u,r}=gap(q,a,b,base)
    if(u<-.24||u>1.24||Math.abs(r)>1.9||Math.abs(r)<.08)continue
    clearances.push({q,a,b,side:Math.sign(r),minimum:clamp(Math.abs(r)*.9,.36,.67)})
   }
   for(let iter=0;iter<18;iter++){
    const force=new Map(active.map(q=>[q,[0,0,0]]))
    function push(q,x,y,w){
     const f=force.get(q);f[0]+=x*w;f[1]+=y*w;f[2]+=w
    }
    for(const {ps,dx,dy,weight} of runs){
     const mean=sum(ps,q=>pos[q.id][1]*dx-pos[q.id][0]*dy)/ps.length
     for(const q of ps){
      const p=pos[q.id],err=mean-(p[1]*dx-p[0]*dy)
      push(q,-dy*err,dx*err,weight)
     }
    }
    for(const {a,b,dx,dy,r} of springs){
     const x=pos[a.id],y=pos[b.id]
     const delta=(y[0]-x[0])*dx+(y[1]-x[1])*dy
     const target=r<4?r*.78+.35:r
     const f=(delta-target)*.5,w=delta<target*.65?2.6:.23
     push(a,dx*f,dy*f,w);push(b,-dx*f,-dy*f,w)
    }
    for(const {q,a,b,sign,minimum} of forks){
     const theta=angle(q,a,b,pos)*sign
     if(theta>=minimum||theta< -1.2)continue
     for(const [p,k] of [[a,-sign],[b,sign]]){
      const v=pos[p.id],w=pos[q.id],d=(minimum-theta)*k*.52
      push(p,(w[1]-v[1])*d,(v[0]-w[0])*d,2)
     }
    }
    for(const {q,a,b,side,minimum} of clearances){
     const {u,r,nx,ny}=gap(q,a,b,pos),d=(minimum-r*side)*side
     if(u<0||u>1||r*side>=minimum||r*side< -1.15)continue
     push(q,d*nx,d*ny,1.18)
     push(a,-d*nx*(1-u),-d*ny*(1-u),.38)
     push(b,-d*nx*u,-d*ny*u,.38)
    }
    for(const q of active){
     const p=pos[q.id],o=base[q.id]
     push(q,o[0]-p[0],o[1]-p[1],.044)
     const [x,y,w]=force.get(q)
     p[0]+=x/w*.92;p[1]+=y/w*.92
     const max=1.16,r=Math.hypot(p[0]-o[0],p[1]-o[1])
     if(r>max){p[0]=o[0]+(p[0]-o[0])*max/r;p[1]=o[1]+(p[1]-o[1])*max/r}
    }
   }
  }
  if(diagram&&!cross&&focus.length>=7){
   // Squeeze long suburban tails to make space in the central interchanges.
   const rows=unique(focus.flatMap(t=>t.stops)).map(q=>pos[q.id])
   for(let dim=0;dim<2;dim++){
    const a=rows.map(p=>p[dim]).sort((a,b)=>a-b)
    const m=a[a.length>>1],scale=Math.max(2.8,(a[Math.floor(a.length*.75)]-a[Math.floor(a.length*.25)])*.42)
    for(const p of pos)p[dim]=m+scale*Math.asinh((p[dim]-m)/scale)
   }
  }
  return {pos,plane}
 }


 function plate(model,opt={}){
  const {net,focus,main}=model
  const {w=620,h=370,diagram=true,small=false,selection=-1,zoom=1,off=[0,0],interactive=false,names=true}=opt
  const tiny=w<440,selected=net.paths[selection],active=selected?[selected]:focus
  if(!active.length)return ''
  const on=new Set(active),keyStations=unique(active.flatMap(t=>t.stops))
  const {pos,plane}=opt.layout||layout(model,diagram,!diagram&&opt.zone||opt.origin)
  const bounds=opt.bounds?.map(plane)||keyStations.concat(opt.block?[opt.block]:[]).map(q=>pos[q.id])
  if(!diagram&&opt.zone){
   const [x,y]=plane(opt.zone),r=opt.zone.radius
   bounds.push([x-r,y-r],[x+r,y+r])
  }
  const x=bounds.map(p=>p[0]),y=bounds.map(p=>p[1])
  const midX=(Math.min(...x)+Math.max(...x))*.5,midY=(Math.min(...y)+Math.max(...y))*.5
  const padX=opt.thumbnail?32:small?25:tiny?33:63,padY=opt.thumbnail?24:small?20:tiny?38:49
  const z=zoom*Math.min((w-padX*2)/(Math.max(...x)-Math.min(...x)||.1),(h-padY*2)/(Math.max(...y)-Math.min(...y)||.1))
  const transform=([x,y])=>[w*.5+off[0]+(x-midX)*z,h*.5+off[1]+(y-midY)*z]
  const xy=pos.map(transform),range={x:-40,y:-40,w:w+80,h:h+80}
  const coords=q=>xy[q.id]
  const density=keyStations.length/(w*h*zoom*zoom)*1e5
  const width=opt.thumbnail?4.6:small?4.8:clamp((tiny?4.8:6.8)-Math.max(0,density-12)*.064,2.4,6.8)
  const ink='#153044',bg='#f7faf9'
  const font=opt.print?15:small?10:tiny?11.5:13.5,cap=opt.print?14:opt.thumbnail?10:small?8:tiny?10:12
  const sectorColor=id=>id==null?'#acbcc7':['#0674b7','#ca7535','#00947a','#9854bc','#dc4854','#83683b','#435b93'][id%7]
  let faint='',rails='',stops='',titles='',hit='',waters=''
  const occupied=interactive?[{x:0,y:h-40,w:tiny?190:256,h:40},{x:w-49,y:h-123,w:49,h:123}]:[],strokes=[],ends=new Set()
  const rect=(x,y,w,h)=>({x:x-w/2,y:y-h/2,w,h})
  const fits=(r,stroke=true)=>r.x>=3&&r.x+r.w<w-3&&r.y>3&&r.y+r.h<h-3&&!occupied.some(b=>overlaps(b,r))&&
   (!stroke||!strokes.some(p=>inRect(p,r)))
  const line=(pts,c,px,attributes='')=>`<polyline points="${coord(pts)}" stroke="${c}" stroke-width="${sNum(px)}" ${attributes}/>`
  const dot=(x,y,r,fill,stroke,sw=1)=>`<circle cx="${sNum(x)}" cy="${sNum(y)}" r="${sNum(r)}" fill="${fill}" stroke="${stroke}" stroke-width="${sNum(sw)}"/>`
  const caption=(x,y,str,size,fill,weight,attr='')=>`<text x="${sNum(x)}" y="${sNum(y+size*.35)}" text-anchor="middle" fill="${fill}" font-size="${size}" font-weight="${weight}" ${attr}>${esc(str)}</text>`
  if(!diagram&&opt.deferred)for(const d of opt.deferred){
   const pts=d.points.map(q=>transform(plane(q)))
   faint+=line(railCurve(pts,d.loop,opt.zone?0:d.loop?1.16:1),'#8198a4',2.4,'stroke-dasharray="5 6" opacity=".84"')
  }
  if(!diagram&&!small){
   const orient=p=>transform(plane({x:p[0],y:p[1]}))
   for(const [grade,path] of M.rivers){
    const points=path.map(orient)
    if(points.some(p=>inRect(p,range)))waters+=line(points,'#d2eaf1',clamp(z*(grade===1?.91:.19),1,62))
   }
   for(const path of M.lakes){
    const points=path.map(orient)
    if(points.some(p=>inRect(p,range)))waters+=`<polygon points="${coord(points)}" fill="#d2eaf1"/>`
   }
  }
  // Pale background tracks stop at city boundaries. Never draw a direct
  // connection over a skipped run of stations in an adjacent city.
  function runs(t){
   const rows=[]
   let row=[]
   for(const q of t.pts){
    if(q&&(!opt.outage||q!==opt.block))row.push(coords(q));else{if(row.length)rows.push(row);row=[]}
   }
   if(row.length)rows.push(row)
   if(t.d.loop&&rows.length>1&&t.pts[0]&&t.pts.at(-1)&&(!opt.outage||t.pts[0]!==opt.block&&t.pts.at(-1)!==opt.block))rows[0]=rows.pop().concat(rows[0])
   return rows
  }
  for(const t of net.paths){
   const primary=on.has(t),color=colorFor(t)
   if(primary&&!t.d.loop){ends.add(t.stops[0]);ends.add(t.stops.at(-1))}
   for(const raw of runs(t)){
    if(raw.length<2||!raw.some(p=>inRect(p,range))&&
      (raw.every(p=>p[0]<-40)||raw.every(p=>p[0]>w+40)||raw.every(p=>p[1]<-40)||raw.every(p=>p[1]>h+40)))continue
    const pts=railCurve(raw,t.d.loop&&raw.length===t.pts.length,!diagram&&opt.zone&&primary?0:t.d.loop?1.16:1)
    if(!primary||opt.detour&&(t.stage!=='pack'||t.key<(opt.extras||0))){
     const faded=selected&&focus.includes(t)
     faint+=line(pts,faded?color:opt.detour?'#8da5ae':t.own?'#b1c3c7':'#cbd9dc',faded?width*.76:opt.detour?3:t.own?2.4:1.7,faded?'opacity=".26"':'')
     continue
    }
    const hue=opt.sectors?sectorColor(opt.sectors.get(t.stops.find(q=>coords(q)===raw[0]))):color
    rails+=line(pts,'#fff',width+3.7)+line(pts,hue,width)
    if(t.stage==='job')rails+=line(pts,'#fff',Math.max(1,width*.26),'stroke-dasharray="1 7"')
    if(interactive)hit+=line(pts,'transparent',Math.max(14,width*2.8),`data-track="${t.index}" pointer-events="stroke"`)
    for(const p of pts)if(inRect(p,range))strokes.push(p)
   }
  }
  if(opt.outage&&opt.block){
   for(const {to} of opt.block.edges)faint+=line([coords(opt.block),coords(to)],'#d9aaa8',2.2,'stroke-dasharray="3 5"')
  }
  const palette=[]
  for(const q of keyStations){
   const [x,y]=coords(q)
   if(!inRect([x,y],range))continue
   const routes=[...q.via].filter(t=>on.has(t))
   const identities=ts=>unique(ts.map(t=>t.stage==='base'?t.d.name:t.index))
   const internal=identities(routes).length>1,hub=identities([...q.via]).length>1,end=ends.has(q)
   const color=colorFor(routes[0])
   const crowded=density>33
   const r=hub?(internal?crowded?1.08:1.25:1.02)*width:width*(end?.95:.51)
   const level=internal?5:hub?4:end?3:1
   palette.push({q,x,y,level,r,color,end,hub,internal})
   if(level>=3||density<65)occupied.push(rect(x,y,2*r+5,2*r+5))
  }
  palette.sort((a,b)=>b.level-a.level||b.q.via.size-a.q.via.size)
  if(density>28){
   const keep=[]
   for(const marker of palette){
    if(keep.some(p=>Math.hypot(p.x-marker.x,p.y-marker.y)<marker.r+p.r+1.1))marker.skip=true
    else keep.push(marker)
   }
  }
  for(const {x,y,internal,r,hub,color,q,end,skip} of [...palette].reverse()){
   if(skip||density>65&&!end&&!hub&&!selected)continue
   const join=hub?ink:opt.sectors?sectorColor(opt.sectors.get(q)):opt.detour&&!Array.from(q.via).some(t=>t.stage==='pack')?'#7997a3':color
   const sw=clamp(width*(hub?.4:.32),1.15,2.6)
   stops+=`<g><title>${esc(q.p.n)} · ${[...q.via].map(t=>esc(t.d.name)).join(' / ')}</title>${dot(x,y,r,'#fff',join,sw)}${internal?dot(x,y,r*.31,ink,'none',0):''}</g>`
   if(interactive)hit+=`<circle cx="${sNum(x)}" cy="${sNum(y)}" r="${Math.max(9,r+4)}" fill="transparent" data-stop="${q.id}" pointer-events="all"/>`
  }
  if(!small&&active.length<38&&!opt.detour&&!opt.markerOnly){
   for(const [i,t] of active.entries()){
    let pin=false
    const badge=routeBadge(t.d,t.key??i),bw=Math.max(cap*2,badge.length*cap*.72+8),bh=cap*1.65
    const color=colorFor(t)
    for(const index of t.d.loop?[0,Math.floor(t.stops.length/2)]:[0,t.stops.length-1]){
     if(t.stops.length<2)continue
     const [x,y]=coords(t.stops[index]),[x0,y0]=coords(t.stops[index?index-1:1])
     const dir=Math.atan2(y-y0,x-x0)
     for(const diff of [0,-.77,.77,-1.56,1.56,-2.28,2.28]){
      const u=x+Math.cos(dir+diff)*(cap+width+8),v=y+Math.sin(dir+diff)*(cap+width+8)
      const r=rect(u,v,bw+4,bh+4)
      if(!fits(r))continue
      occupied.push(r)
      titles+=`<rect x="${sNum(u-bw/2)}" y="${sNum(v-bh/2)}" width="${bw}" height="${bh}" rx="${bh*.34}" fill="${color}" stroke="white" stroke-width="1.4"/>`+
       caption(u,v,badge,cap,'#fff',750)
      pin=true;break
     }
     if(pin)break
    }
   }
  }
  let written=0
  if(names&&!small)for(const {q,x,y,r,level,internal,skip} of palette){
   if(skip)continue
   const size=level>=4?font:font-1
   if(!selected&&level<3&&keyStations.length>12&&zoom<2.2&&!(opt.print&&keyStations.length<=92))continue
   if(written>(opt.print?96:selected?60:tiny?9:18)*zoom)break
   const name=model.cross?cn(q.p.k):q.p.n
   const tw=sum([...name],ch=>ch.charCodeAt(0)<128?size*.64:size)+6
   const gap=r+7.4,dx=tw/2+gap,dy=size/2+gap
   for(const [u,v] of [[x+dx,y],[x-dx,y],[x,y-dy],[x,y+dy],[x+dx-3,y-dy+1],[x-dx+3,y-dy+1],[x+dx-3,y+dy-1],[x-dx+3,y+dy-1]]){
    const box=rect(u,v,tw+3,size+6)
    if(!fits(box))continue
    occupied.push(box)
    titles+=caption(u,v,name,size,level>=4?ink:'#415863',internal?750:level>=4?650:550,'stroke="#ffffff" stroke-width="3.6" paint-order="stroke"')
    written++;break
   }
  }
  if(!diagram&&opt.zone){
   const [u,v]=transform(plane(opt.zone))
   waters+=`<circle class="no-track-zone" cx="${sNum(u)}" cy="${sNum(v)}" r="${sNum(opt.zone.radius*z)}" fill="#ca3a4317" stroke="#c43d47" stroke-width="1.8" stroke-dasharray="5 4"/>`
   titles+=dot(u,v,small?3:5,'#cb3042','white',1.8)
  }
  if(opt.terminals)for(const [i,q] of opt.terminals.entries()){
   const [u,v]=coords(q)
   titles+=dot(u,v,10,'#153345','white',2.5)+caption(u,v,'AB'[i],12,'white',750)
  }
  if(opt.highlight){
   const [x,y]=transform(plane(opt.highlight))
   titles+=`<circle cx="${sNum(x)}" cy="${sNum(y)}" r="15" stroke="#e2910e" stroke-width="2" stroke-dasharray="4 3" fill="#ffc23126"/>`
  }
  if(opt.block){
   const [u,v]=coords(opt.block)
   titles+=dot(u,v,11,'#cf3445','white',2.5)+`<path d="M${u-3.5} ${v-3.5}l7 7m0 -7l-7 7" stroke="white" stroke-linecap="round" stroke-width="2.4"/>`
  }
  const city=cn(model.k)
  return `<svg class="net-art" role="img" aria-label="${esc(city)}${diagram?'线网示意':'线网地理'}图，${active.length} 条重点线路" viewBox="0 0 ${w} ${h}" fill="none" xmlns="http://www.w3.org/2000/svg" font-family="Microsoft YaHei, PingFang SC, sans-serif"><rect width="100%" height="100%" fill="${bg}"/><g stroke-linecap="round" stroke-linejoin="round">${waters}${faint}${rails}</g>${stops}${titles}<g>${hit}</g></svg>`
 }


 function ribbon(model){
  const {current,hubs,among,loops,after,stations,main}=model
  const values=current.length?[[hubs.length,'换乘站点'],[among.length,'本批共站'],['+'+Math.max(0,loops),'独立回路']]:
   [[main.length,'重点线路'],[stations.length,'覆盖车站'],[hubs.length,'换乘站点']]
  return `<div class="atlas-stats">${values.map(([v,text])=>`<div><b>${v}</b>${text}</div>`).join('')}</div>`
 }
 const tabs=(k,fn)=>unique(pack.map(x=>x.k)).length<2?'':`<div class="atlas-tabs">${unique(pack.map(x=>x.k)).map(key=>`<button onclick="${fn}('${key}')" class="${k===key?'picked':''}">${esc(cn(key))}</button>`).join('')}</div>`
 function routeRow(t,action,active,desc=''){
  const d=t.d,badge=routeBadge(d,t.key??t.index)
  return `<button class="atlas-route${active?' chosen':''}" data-route="${t.index}" onclick="${action}"><i style="--route:${colorFor(t)}">${esc(badge)}</i><span><b>${esc(d.name)}${d.loop?' · 环':''}</b><small>${desc||stateNames[t.stage]+' · '+d.points.length+' 站'}</small></span><strong>›</strong></button>`
 }
 function packPreview(k=pack[0].k){
  const model=collect(k,pack)
  const w=mob()?350:540,h=mob()?284:Math.max(330,model.current.length*49+150)
  const entries=model.current.map(t=>{
   const a=pack[t.key],r=a.rec
   return routeRow(t,'Atlas.open(true,\''+k+'\','+t.index+')',false,esc(r.role||'草案')+' · '+a.e.km.toFixed(1)+' km')
  }).join('')
  return `<section class="atlas-preview">${tabs(k,'Atlas.tab')}<div class="atlas-preview-inner">
   <button class="poster" onclick="Atlas.open(true,'${k}')" aria-label="放大整网图">${plate(model,{w,h,diagram:!planOptions.zone,zone:planOptions.zone,block:planOptions.avoid&&model.net.lookup(planOptions.avoid)})}<span class="atlas-caption">${esc(cn(k))} · ${planOptions.zone?'避让范围':'组网示意'}</span><em>放大 ↗</em></button>
   <div class="atlas-overview">${ribbon(model)}<div class="overview-list">${entries}</div><small>实心圆点标出本批共站，深色圈标出其他换乘。灰线为已有走向。</small></div></div></section>`
 }
 function tab(k){
  const preview=modal.querySelector('.atlas-preview')
  if(preview)preview.outerHTML=packPreview(k)
 }
 function strip(d,prior=-1){
  const k=d.points[0].k
  const staged=prior>0?pack.slice(0,prior).map(x=>x.d):[]
  const net=Mesh.graph(k,g.jobs.concat(staged))
  const t=net.add(d)
  if(t.stops.length<d.points.length){
   // Include the complete geometry of a cross-border draft without importing
   // every unrelated service into a thumbnail.
   const side=Mesh.graph(null,[...g.jobs,...staged],false)
   const outer=side.add(d)
   return plate({k,net:side,focus:[outer],main:[outer],stations:outer.stops,cross:true},{small:true,diagram:false,w:380,h:136})
  }
  return plate({k,net,focus:[t],main:[t],stations:t.stops,cross:false},{small:true,diagram:false,w:380,h:136})
 }
 let sceneState=null
 function previewText(model){
  const {current,after,before}=model
  const improved=current.length?'独立回路　'+before.cycles+' → '+after.cycles:(model.net.paths.some(t=>t.stage==='job')?'含在建共 ':'现有 ')+after.cycles+' 个独立回路'
  return `<div class="atlas-guide"><b>${improved}</b><p>按共站组网，同一区间只计一次。两站之间多一条独立走法，回路数加一。图上交叉处没有站圈就不能换乘。</p></div>`
 }
 function open(review=false,k=review?pack[0].k:g.city,selection=-1,scope='auto'){
  play(false)
  sceneState={review,k,selection,scope,all:false,diagram:!(review&&planOptions?.zone),zone:review?planOptions?.zone:null,names:true,zoom:1,off:[0,0],stop:null}
  populate()
 }
 function populate(){
  const s=sceneState,model=s.model=collect(s.k,s.review?pack:[],s.all,s.scope)
  const {net,main,focus,current}=model
  if(!focus.length)return toast('本市暂无可展示的线路')
  const selected=net.paths[s.selection],switchable=main.length!==model.visible.length&&!model.cross
  const sel=selected?.d,rows=focus.map(t=>routeRow(t,'Atlas.pick('+t.index+')',selected===t)).join('')
  const info=selected?`<div class="atlas-trace"><b>${esc(sel.name)}${sel.loop?' · 双向环线':''}</b>
    <small>${esc(sel.points[0].n)}　${sel.loop?'环行回到本站':'至 '+esc(sel.points.at(-1).n)}</small>
    ${selected.stage==='pack'?networkBenefit(pack[selected.key].rec):''}
    <div class="atlas-railorder">${sel.points.map((p,i)=>`<button onclick="Atlas.station(${selected.pts[i]?.id??-1})" ${selected.pts[i]?'':'disabled'}>${esc(p.n)}</button>`).join('<span>—</span>')}</div></div>`:''
  const action=selected?selected.stage==='pack'?btn('地图详看','reviewMap('+selected.key+')','gold'):
    selected.stage==='job'?btn('定位工程','modal.close();locateJob('+g.jobs[selected.key].id+')','gold'):
    btn('运营详情','modal.close();openLine('+selected.key+')','gold'):''
  const test=!s.review&&model.net.nodes.length>2?btn('中断推演','cutDesk()','light'):''
  const nav=s.review?btn('返回联审','showPack()','light'):btn('返回游戏','modal.close()','light')
  dlg(esc(cn(s.k))+' · '+(s.review?'拟建线网':'线路图'),`<section class="network-room">${s.review?tabs(s.k,'Atlas.switchCity'):''}
    <div class="atlas-tools">
     <div><button class="${s.diagram?'picked':''}" onclick="Atlas.diagram(true)">示意</button><button class="${s.diagram?'':'picked'}" onclick="Atlas.diagram(false)">地理</button></div>
     ${!s.review&&model.hasRegion&&model.hasLocal?'<button onclick="Atlas.scope()">'+(model.showRegion?'本市线网':'城市群')+'</button>':''}
     ${switchable?`<button class="${s.all?'picked':''}" onclick="Atlas.toggleAll()">${s.all?(s.review?'只看拟建':'只看自建'):'全部线路'}</button>`:''}
     <button onclick="PlanPrint.open()">导出图</button>
     <button class="${s.names?'':'picked'}" onclick="Atlas.labels()">${s.names?'隐藏站名':'显示站名'}</button>
     ${selected?'<button onclick="Atlas.pick(-1)">看全图</button>':''}
    </div>
    <div class="atlas-board">
     <div class="atlas-canvas"><div id="atlasArt"></div><div class="atlas-zoom"><button onclick="Atlas.scale(1.5)" aria-label="放大">+</button><button onclick="Atlas.scale(.666667)" aria-label="缩小">−</button><button onclick="Atlas.home()" aria-label="复位">◎</button></div><div id="atlasKey"></div></div>
     <div class="atlas-side">${ribbon(model)}${info}<div class="atlas-list">${rows}</div>${previewText(model)}</div>
    </div>
    <div class="stickybar">${nav}${test}${s.review?'':D.sch[s.k]?btn('原始线路图',"modal.close();view('sch')",'light'):''}
     ${action||(!s.review?btn('智能规划','planDesk()','gold grow'):btn('查看明细','showPack();document.querySelector(&quot;.cardgrid&quot;).scrollIntoView()','gold grow'))}
    </div></section>`,true)
  const el=$('atlasArt')
  const pt=ev=>{const r=el.getBoundingClientRect();return [ev.clientX-r.left,ev.clientY-r.top]}
  let origin=null,dragged=false
  const fingers=new Map(),span=()=>{const [a,b]=[...fingers.values()];return Math.hypot(a[0]-b[0],a[1]-b[1])}
  el.onpointerdown=e=>{
   const p=pt(e);fingers.set(e.pointerId,p);el.setPointerCapture(e.pointerId)
   origin={p,track:e.target.dataset.track,node:e.target.dataset.stop};dragged=fingers.size>1
  }
  el.onpointermove=e=>{
   if(!origin||!fingers.has(e.pointerId))return
   const p=pt(e),old=fingers.get(e.pointerId),prior=fingers.size===2&&span()
   fingers.set(e.pointerId,p)
   if(!dragged&&Math.hypot(p[0]-origin.p[0],p[1]-origin.p[1])<4)return
   dragged=true
   if(prior){
    const [a,b]=[...fingers.values()]
    scale(span()/prior,[(a[0]+b[0])*.5,(a[1]+b[1])*.5])
   }else{
    for(let j=0;j<2;j++)s.off[j]+=p[j]-old[j]
    queue()
   }
  }
  el.onpointerup=e=>{
   fingers.delete(e.pointerId)
   if(!dragged&&origin){
    if(origin.node!=null)station(+origin.node)
    else if(origin.track!=null)pick(+origin.track)
    else{ s.stop=null;caption() }
   }
   if(!fingers.size)origin=null
  }
  el.onpointercancel=()=>{fingers.clear();origin=null}
  el.onwheel=e=>{e.preventDefault();scale(e.deltaY<0?1.16:1/1.16,pt(e))}
  if(selected){
   const list=modal.querySelector('.atlas-list'),item=list.querySelector('.chosen')
   if(item&&!mob())list.scrollTop=item.offsetTop-list.offsetTop-6
  }
  s.layout=null
  render();caption()
 }


 function render(){
  const s=sceneState,el=$('atlasArt')
  if(!s||!el||!modal.open)return
  s.w=el.clientWidth;s.h=el.clientHeight
  s.layout??=layout(s.model,s.diagram,!s.diagram&&s.zone)
  el.innerHTML=plate(s.model,{...s,interactive:true})
 }
 function queue(){
  const s=sceneState
  if(s.busy)return
  s.busy=requestAnimationFrame(()=>{s.busy=null;if(s===sceneState)render()})
 }
 function caption(){
  const s=sceneState,q=s.model.net.nodes[s.stop],el=$('atlasKey')
  if(!el)return
  el.classList.toggle('active',!!q)
  el.innerHTML=q?`<b>${esc(q.p.n)}</b><small>${[...q.via].map(t=>esc(t.d.name)+' · '+stateNames[t.stage]).join('　')}</small>${!s.review&&!s.model.cross&&q.p.k===g.city?'<button class="plan-outside" onclick="Atlas.exclude()">绕开本站规划</button>':''}<button onclick="Atlas.station(-1)" aria-label="关闭车站">×</button>`:
   `<small>${s.diagram?'示意':'北向上'} · ${mob()?'':s.review?'灰线为原有走向 · ':s.model.main.some(t=>t.stage==='job')?'点划线为在建 · ':''}点线路或车站查看</small>`
 }
 function exclude(){
  const s=sceneState,q=s?.model.net.nodes[s?.stop]
  if(!q||s.review||s.model.cross||q.p.k!==g.city)return
  const {n,x,y,k}=q.p
  planOptions={...planningDefaults(k),layout:'bypass',scope:0,zone:{k,n,x,y,radius:1.5}}
  pack=[];packMonth=-1;layoutReview=phaseStudy=null
  planDesk(true)
 }
 function station(id){sceneState.stop=id===sceneState.stop?-1:id;caption()}
 function scale(r,pt){
  const s=sceneState
  const zoom=clamp(s.zoom*r,.6,9),factor=zoom/s.zoom
  s.off=s.off.map((x,i)=>x*factor+(pt?pt[i]-(i?s.h:s.w)/2:0)*(1-factor))
  s.zoom=zoom;queue()
 }
 function home(){sceneState.zoom=1;sceneState.off=[0,0];render()}
 function set(changes){Object.assign(sceneState,{zoom:1,off:[0,0],stop:null},changes);populate()}
 function pick(id){set({selection:id===sceneState.selection?-1:id})}
 function diagram(v){set({diagram:v})}
 function labels(){const s=sceneState;set({names:!s.names,zoom:s.zoom,off:s.off})}
 function scope(){set({scope:sceneState.model.showRegion?'local':'region',all:false,selection:-1})}
 function toggleAll(){set({all:!sceneState.all,selection:-1})}
 function switchCity(k){set({k,selection:-1})}
 window.addEventListener('resize',()=>{if(sceneState&&$('atlasArt')){queue();caption()}})
 return {collect,layout,plate,packPreview,strip,tab,open,pick,station,exclude,diagram,labels,scope,toggleAll,switchCity,scale,home,
  current:()=>sceneState,redraw:populate,colorFor,routeBadge,stateNames}
})()

function inspectJob(id,k){
 const i=g.jobs.findIndex(p=>p.id===id)
 if(i<0)return
 const p=g.jobs[i]
 const city=k||p.points[0].k
 const scope=p.points.some(o=>o.k!==city)?'region':'local'
 const graph=Atlas.collect(city,[],false,scope).net,t=graph.paths.find(o=>o.stage==='job'&&o.key===i)
 if(!t)return
 Atlas.open(false,city,t.index,scope)
}

// Station-outage rehearsal uses the same graph as the planner, including
// unfinished projects. It never edits a route or runs a financial settlement.
let cutStudy=null
// Recompute only after a project list or the underlying operating lines
// change. A busy, well-connected interchange does not warrant a warning.
let cutTip=null
function jointWarning(k){
 if(!g.jobs.length&&!g.built.length)return ''
 if(cutTip&&cutTip.k===k&&cutTip.lines===L&&cutTip.jobs===g.jobs&&cutTip.serial===g.serial&&cutTip.n===g.jobs.length)return cutTip.html
 let html=''
 if([...g.jobs,...g.built].some(d=>d.points.some(p=>p.k===k))){
  const net=Mesh.graph(k)
  const cases=Mesh.cuts(net),i=cases.findIndex(v=>v.branches.length>=3&&v.share>.35&&v.area>=8&&v.node.via.size>=2)
  if(i>=0){
   const r=cases[i]
   html=`<button class="single-hub" onclick="cutDesk(${i})"><span><b>${esc(r.node.p.n)} 中断会分成 ${r.branches.length} 片</b>
    <small>含在建线路，${num(r.lost)} 对车站将失联</small></span><strong>规划绕行 ›</strong></button>`
  }
 }
 cutTip={k,lines:L,jobs:g.jobs,n:g.jobs.length,serial:g.serial,html}
 return html
}
function cutDesk(selected=0,refresh=true){
 play(false)
 if(refresh){
  const model=Atlas.collect(g.city,[],true,'local')
  if(model.cross){
   const local=Mesh.graph(g.city)
   Object.assign(model,{net:local,main:local.paths,focus:local.paths,cross:false,stations:local.nodes})
  }
  cutStudy={model,cases:Mesh.cuts(model.net)}
 }
 const {model,cases}=cutStudy
 const risk=cases[selected]
 const rules='<p>假定本市运营与在建线路都开通，只让某一站及相邻区间停运。其余车站中，原本相通、现已断开的两站算一对。忽略市外绕行，站对数不等于受影响乘客数。推演不改变游戏进度。</p>'
 if(!risk)return dlg('单站中断推演',note(model.net.nodes.length<=2?'至少需要三座彼此连通的车站。':'在这张线网上，任意一站中断都不会切断其他原本相通的车站。','blue')+rules+btn('查看线路图','Atlas.open()','light wide')+(model.net.nodes.length?btn('全网体检','RiskDesk.open()','ink wide'):''))
 const q=risk.node,p=q.p,diagram=Atlas.plate(model,{w:mob()?336:655,h:mob()?244:288,block:q,names:true,outage:true})
 const options=cases.map((v,i)=>`<option value="${i}" ${selected===i?'selected':''}>${esc(v.node.p.n)}　·　${v.lost.toLocaleString()} 对</option>`).join('')
 const ranks=cases.slice(0,5).map((s,j)=>`<button class="cut-rank ${j===selected?'chosen':''}" onclick="cutDesk(${j},false)"><span>${j+1}　${esc(s.node.p.n)}</span><b>${s.lost.toLocaleString()} 对</b></button>`).join('')
 dlg(esc(cn(g.city))+' · 单站中断推演',`<div class="cut-picker"><label for="cutStation">模拟中断</label><select id="cutStation" onchange="cutDesk(+this.value,false)">${options}</select></div>
  <section class="failure-map">${diagram}</section>
  <div class="cut-text"><b>${esc(p.n)} 中断，原网络分成 ${risk.branches.length} 块</b>
  <p>还有 ${risk.area-1} 座车站，分组规模为 ${risk.branches.join('、')} 站。${risk.lost.toLocaleString()} 对车站失去连接，约占原网其余站对的 ${ratio(risk.share,1)}。</p></div>
  <div class="cut-list">${ranks}</div>${rules}
  <div class="stickybar cut-actions">${btn('返回线路图','Atlas.open()')}${btn('全网体检','RiskDesk.open(false,'+selected+')','ink')}${btn('规划绕行联络线','avoidStation('+selected+')','gold grow')}</div>`,true)
}
function avoidStation(index){
 const r=cutStudy.cases[index],p=r.node.p
 pack=[];packMonth=-1
 planOptions={...planningDefaults(g.city),scope:0,avoid:{...p},layout:'bypass',amount:clamp(r.branches.length-1,1,6)}
 if(g.mission?.key==='relay'&&g.city===Relay.k)planOptions.budget=Math.max(0,Math.floor((210-Relay.measure().budget)*100)/100)
 planDesk(true)
}
function clearAvoidance(){
 const c=readOptions(planOptions,false)
 if(!c)return
 delete c.avoid;planOptions=c;planDesk(true)
}
function cutResult(c,items){
 if(!c.avoid)return ''
 const model=Mesh.graph(c.k),q=model.lookup(c.avoid)
 if(!q)return ''
 const before=Mesh.splitAt(model,q),ids=new Set([...before.branch.keys()].map(n=>n.id))
 for(const x of items)model.add(x.d)
 const after=Mesh.splitAt(model,q,ids)
 return `<div class="cut-result"><b>绕开 ${esc(q.p.n)}　${before.lost.toLocaleString()} → ${after.lost.toLocaleString()} 对</b>
  <small>单站中断时，${(before.lost-after.lost).toLocaleString()} 对原有车站恢复互通。只计规划前的车站，含已在建工程。</small>${btn('对比绕行前后','bypassCompare()','light')}</div>`
}


// Compare the same old stations before and after construction. Find concrete
// shortest-distance itineraries among endpoints of the separated branches.
function bypassCompare(selected=0){
 const {k,avoid}=planOptions
 if(!avoid||!pack.length)return
 const original=Atlas.collect(k,[],true,'local'),added=Atlas.collect(k,pack,true,'local')
 const qs=[original,added].map(m=>m.net.lookup(avoid))
 if(qs.some(q=>!q))return showPack()
 const before=Mesh.splitAt(original.net,qs[0])
 const ids=new Set(Array.from(before.branch.keys(),q=>q.id))
 const after=Mesh.splitAt(added.net,qs[1],ids)
 const baseline=original.net.distances(qs[0])
 const endpoints=[]
 for(const [q,branch] of before.branch){
  const prev=endpoints[branch]
  if(!prev||baseline.km[q.id]>baseline.km[prev.id])endpoints[branch]=q
 }
 const tips=endpoints.sort((a,b)=>baseline.km[b.id]-baseline.km[a.id]).slice(0,14)
 const journeys=[]
 for(let i=0;i<tips.length-1;i++){
  const a=added.net.nodes[tips[i].id],tree=added.net.distances(a,qs[1])
  for(const q of tips.slice(i+1)){
   const b=added.net.nodes[q.id],km=tree.km[b.id]
   if(!Number.isFinite(km))continue
   const legs=[]
   for(let v=b;v!==a;){
    const {at,edge}=tree.prev[v.id]
    if(legs[0]?.track===edge.route)legs[0].from=at
    else legs.unshift({track:edge.route,from:at,to:v})
    v=at
   }
   journeys.push({a,b,km,legs,prior:baseline.km[a.id]+baseline.km[b.id]})
  }
 }
 const routes=journeys.sort((a,b)=>a.legs.length-b.legs.length||b.prior-a.prior)
 const route=routes[selected]
 const bounds=added.net.nodes.filter(q=>ids.has(q.id)||q===qs[1]||q.id>=original.net.nodes.length).map(q=>q.p)
 const maps=[original,added].map((model,i)=>{
  const terminals=route?[route.a,route.b].map(q=>model.net.nodes[q.id]):[]
  const art=Atlas.plate(model,{w:422,h:314,outage:true,detour:true,diagram:false,names:false,block:qs[i],bounds,origin:avoid,terminals})
  const lost=(i?after:before).lost
  return `<figure><figcaption>${i?'联络线通车后':'原线网'}<b>${lost.toLocaleString()} 对失联</b></figcaption>${art}</figure>`
 }).join('')
 const trace=route?`<div class="bypass-trip"><label for="bypassEndpoints">恢复互通的站对示例</label>
  <select id="bypassEndpoints" onchange="bypassCompare(+this.value)">${routes.map((r,j)=>`<option value="${j}" ${j===selected?'selected':''}>A　${esc(r.a.p.n)}　→　B　${esc(r.b.p.n)}　·　${r.km.toFixed(1)} km</option>`).join('')}</select></div>
  <div class="bypass-route">${route.legs.map(({track,from,to})=>`<div><i class="dot" style="--c:${track.d.color}"></i><b>${esc(track.d.name)}</b><span>${esc(from.p.n)} → ${esc(to.p.n)}</span></div>`).join('')}</div>`:''
 dlg(esc(cn(k))+' · 绕行对比',`<div class="bypass-summary">假设 <b>${esc(avoid.n)}</b> 停运，补入 ${pack.length} 条联络线可恢复 <b>${(before.lost-after.lost).toLocaleString()}</b> 对车站的连接。</div>
  <div class="joint-maps bypass-maps">${maps}</div>
  ${trace}
  <p>两图同尺度，灰线表示原有线路，彩色为拟建。红叉站和相邻虚线区间停止使用。示例按轨道距离最短计算，未计候车、换乘时间和运力限制。</p>
  ${btn('返回联审','showPack()','ink wide')}`,true)
}

