'use strict'
// Explore a real, shared stop where two unapproved projects cross. Never
// edit a commissioned platform, a pending project or a third line.
const Junctions=(()=>{
 const distance=(a,b)=>Planner.distance(a,b)
 function crossing(a,b,c,d){
  const x=b.x-a.x,y=b.y-a.y,u=d.x-c.x,v=d.y-c.y
  const det=x*v-y*u,dx=c.x-a.x,dy=c.y-a.y
  const sine=det/(Math.hypot(x,y)*Math.hypot(u,v)||1)
  if(Math.abs(sine)<.4)return null
  const t=(dx*v-dy*u)/det,s=(dx*y-dy*x)/det
  if(t<-.00001||t>1.00001||s<-.00001||s>1.00001)return null
  return newPoint(a.k,a.x+t*x,a.y+t*y,'')
 }
 function options(items,block=null){
  const original=items.map(x=>x.d),found=[],seen=new Set()
  const ids=unique(original.flatMap(r=>r.points.map(p=>p.k)))
  const listed=g.jobs.flatMap(d=>d.points).concat(ids.flatMap(k=>[...(localStops[k]||[])].map(stPoint)))
  const held=original.flatMap(r=>r.points),named=new Map()
  function editable(i,p){
   return !p.custom&&p.sid==null&&!listed.some(q=>sameStop(q,p))&&
    !original.some((t,j)=>j!==i&&t.points.some(q=>sameStop(q,p)))
  }
  function eligible(d){
   return d.mode<2&&d.points.length<180&&!d.op.atStop&&d.points.every(p=>p.k===d.points[0].k)
  }
  function option(i,j,a,b,p){
   const x=original[i],y=original[j]
   const k=p.k,min=k==='820000'?.38:.73
   const near=(d,z,idx)=>{
    const pair=[z,(z+1)%d.points.length]
    const r=closest(pair,h=>distance(p,d.points[h]))
    const point=d.points[r],gap=distance(p,point)
    const locked=!editable(idx,point)||!d.loop&&(r===0||r===d.points.length-1)
    return {r,point,gap,locked,z,idx}
   }
   const pair=[near(x,a,i),near(y,b,j)]
   const [m,n]=pair.slice().sort((a,b)=>a.gap-b.gap)
   if(sameStop(m.point,n.point))return
   // Keep the nearer station. The other line can gain a new stop or move
   // one free intermediate stop a short distance, shown before committing.
   if(m.gap<.25||m.gap<min&&m.locked){
    if(!editable(m.idx,m.point))return
    p={...m.point}
   }else{
    if(!Terrain.cityContains(k,p.x,p.y)||Terrain.wet(p.x,p.y,outside(k)))return
    if(!named.has(k))named.set(k,nameSet(k,held))
    Object.assign(p,chooseName(p,named.get(k)))
   }
   if(!p.n||Planner.span(p,listed,1)<min||block&&distance(block,p)<1.15)return
   if(original.some((r,z)=>z!==i&&z!==j&&r.points.some(o=>distance(o,p)<min)))return
   const signature=i+'|'+j+'|'+p.x.toFixed(4)+'|'+p.y.toFixed(4)
   if(seen.has(signature))return
   let extra=0
   const changes=[],revised=original.slice()
   for(const {r,point,gap,locked,z,idx} of pair){
    const d=original[idx]
    if(sameStop(p,point)){changes.push({idx,key:'keep',before:point.n});continue}
    const ps=d.points.map(o=>({...o}))
    if(distance(point,p)<min){
     if(locked||distance(point,p)>Math.min(.75,min))return
     ps[r]={...p}
     changes.push({idx,key:'move',before:point.n,shift:distance(point,p)})
    }else{
     if(Planner.span(p,ps,1.5)<min)return
     ps.splice(z+1,0,{...p});extra++
     changes.push({idx,key:'add'})
    }
    const g=Mesh.geometry(ps,d.loop,Math.cos(p.y*RAD))
    if(!g||!d.loop&&g.max>1.05||g.shortest<min*.93)return
    if(block&&Mesh.distanceToTrack(block,ps,d.loop)<.68)return
    revised[idx]={...d,points:ps}
   }
   if(!changes.some(t=>t.key!=='keep'))return
   seen.add(signature)
   found.push({i,j,p,changes,extra,revised})
  }
  for(let i=0;i<original.length;i++)for(let j=i+1;j<original.length;j++){
   const x=original[i],y=original[j]
   if(!eligible(x)||!eligible(y)||x.points[0].k!==y.points[0].k)continue
   for(let a=0;a<x.points.length-(x.loop?0:1);a++)for(let b=0;b<y.points.length-(y.loop?0:1);b++){
    const p=crossing(x.points[a],x.points[(a+1)%x.points.length],y.points[b],y.points[(b+1)%y.points.length])
    if(p)option(i,j,a,b,p)
   }
  }
  return found
 }
 function evaluate(items,c,choice){
  const proposed=choice.revised.map((d,i)=>({id:items[i].blueprintId,d:blueprint(d)}))
  const result=reviewDrawingSet(proposed)
  if(result.issue)return result
  const before=items,after=result.items
  for(const [i,item] of after.entries()){
   const touched=choice.changes.some(t=>t.idx===i)
   const evidence=Mesh.graph(item.k,g.jobs.concat(after.slice(0,i).map(t=>t.d)))
   const info=Mesh.inspect(evidence,item.d)
   item.rec.role=touched?'共站换乘':items[i].rec.role
   item.rec.mesh={x:info.through.length,link:!!info.link,saved:info.saved,alternative:info.shortest}
  }
  const diff=fn=>sum(after,fn)-sum(before,fn)
  const problem=validateBatch(c,after)
  return {after,problem,cost:diff(x=>x.e.cost),net:diff(x=>x.f.net),riders:diff(x=>x.f.riders),
   load:Math.max(...after.map(x=>x.f.load)),previous:Math.max(...before.map(x=>x.f.load)),denied:diff(x=>x.f.denied)}
 }
 return {options,evaluate,crossing}
})()

let jointTrial=null,lastJoin=null
function joinTools(){
 if(pack.length<2||planOptions.region||planOptions.avoid)return ''
 const opts=Junctions.options(pack)
 const undo=lastJoin?.next===pack
 if(!opts.length&&!undo)return ''
 return `<div class="join-tools">${undo?btn('撤销共站调整','undoJoint()','light grow'):''}${opts.length?btn('补设换乘 · '+opts.length+' 处','joinQuote()','ink grow'):''}</div>`
}
async function joinQuote(index=0){
 const list=Junctions.options(pack),choice=list[index],c=planOptions
 if(!choice)return toast('交叉点已变化，请重新联审')
 const current=pack,id=++requestId
 dlg('补设换乘',note('按新站位逐条重算客流、造价和分流。关闭即可停止。','blue'))
 await paintSoon()
 if(!modal.open||id!==requestId)return
 const delta=Junctions.evaluate(current,c,choice)
 if(delta.issue)return dlg('调整未通过',note(esc(delta.issue))+btn('返回联审','showPack()','gold wide'))
 jointTrial={current,delta,choice}
 const links=list.length<2?'':`<div class="atlas-tabs">${list.map((a,j)=>`<button class="${j===index?'picked':''}" onclick="joinQuote(${j})">${esc(a.p.n)}</button>`).join('')}</div>`
 const station=esc(choice.p.n)
 const rows=choice.changes.map(t=>line(esc(pack[t.idx].d.name),
  t.key==='add'?'增设 '+station:t.key==='keep'?'利用原定 '+station:esc(t.before)+' 移 '+Math.round(t.shift*1000)+' 米至 '+station)).join('')
 const {after,problem,riders,cost,net,load,previous,denied}=delta
 const isolate=entries=>[entries[choice.i],entries[choice.j]]
 const preview=(items,title)=>{
  const group=Atlas.collect(choice.p.k,isolate(items))
  const art=Atlas.plate(group,{w:342,h:226,diagram:false,highlight:choice.p})
  return `<figure><figcaption>${title}</figcaption>${art}</figure>`
 }
 dlg('补设换乘 · '+station,links+`<div class="joint-maps">${preview(current,'原走向')}${preview(after,'方案调整后')}</div>`+
 rows+stat([['造价变化',signedMoney(cost)],['全网月净额变化',profit(net)],['日进站变化',deltaRiders(riders)],['最紧区间',pct(previous)+' → '+pct(load)]])+
 line('未满足出行减少 / 日',signed(denied))+
 '<p>仅调整本批待批站位。已有线路和在建项目原样保留。共站后多一处换乘，也可能减少步行覆盖或增加停车时间。用同一月份和班次重算，采用后保留本次组合，可撤销。</p>'+
 (problem?note(esc(problem)):'')+
 '<div class="stickybar">'+btn('保留原走向','showPack()')+(!problem?btn('采用共站方案','applyJoint()','gold grow'):'')+'</div>',true)
}
function signedMoney(value){return (value>0?'+':'')+money(value,2)}
function deltaRiders(value){return (value>0?'+':'')+Math.round(value).toLocaleString()+' 人次'}
function applyJoint(){
 if(!jointTrial||jointTrial.current!==pack||packMonth!==g.month)return toast('联审版本变化，请重新试算')
 const {after}=jointTrial.delta
 const issue=validateBatch(planOptions,after)
 if(issue)return toast(issue)
 lastJoin={prev:pack,next:after,earlier:lastJoin?.next===pack?lastJoin:null}
 pack=after;jointTrial=null;showPack()
}
function undoJoint(){
 if(lastJoin?.next!==pack)return
 pack=lastJoin.prev;lastJoin=lastJoin.earlier;jointTrial=null;showPack()
}

