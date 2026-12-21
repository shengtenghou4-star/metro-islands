'use strict'
// A draft is a geometry and initial service only. It carries no cash,
// authorization, forecast or in-construction object into the game.
const autoDrawing=saveKey+'_drawing'
function blueprint(d){
 const points=d.points.map(p=>{
  const o={k:p.k,n:p.n,x:p.x,y:p.y}
  if(p.sid!=null)o.sid=p.sid
  if(['fiction','local','manual'].includes(p.origin))o.origin=p.origin
  if(p.custom)o.custom=true
  if(Number.isFinite(p.meters))o.meters=p.meters
  return o
 })
 return {name:d.name,color:d.color,mode:d.mode,form:d.form,loop:!!d.loop,fast:!!d.fast,op:{...d.op},points}
}
function validDrawing(d){
 const integer=(v,a,b)=>Number.isInteger(v)&&v>=a&&v<=b
 const text=(v,len)=>typeof v==='string'&&v.length<=len
 const o=d?.op
 return d&&typeof d==='object'&&text(d.name,80)&&/^#[0-9a-f]{6}$/i.test(d.color)&&integer(d.mode,0,2)&&integer(d.form,0,3)&&
  Array.isArray(d.points)&&d.points.length>0&&d.points.length<=180&&
  d.points.every(p=>p&&keys.includes(p.k)&&text(p.n,64)&&Number.isFinite(p.x)&&Math.abs(p.x)<=180&&Number.isFinite(p.y)&&Math.abs(p.y)<=90&&(p.sid==null||integer(p.sid,0,1e8)))&&
  o&&integer(o.peak,2,40)&&integer(o.gap,o.peak,40)&&integer(o.cars,2,12)&&integer(o.fare,1,880)&&integer(o.hours,10,24)&&
  integer(o.drive,0,2)&&integer(o.care,0,2)&&integer(o.dwell,20,90)&&integer(o.pass,0,50)&&typeof o.auto==='boolean'&&typeof o.regen==='boolean'&&
  !o.atStop&&typeof d.loop==='boolean'&&typeof d.fast==='boolean'
}
function rebaseDrawing(d){
 if(!validDrawing(d))return null
 const out=blueprint(d)
 for(let i=0;i<out.points.length;i++){
  const q=out.points[i]
  if(q.sid!=null){
   if(!links[q.sid]?.length||!sameStop(q,stPoint(q.sid)))return null
   out.points[i]=stPoint(q.sid)
  }else{
   const existing=[...(localStops[q.k]||[])].find(s=>sameStop(q,stPoint(s)))
   if(existing!=null)out.points[i]=stPoint(existing)
  }
 }
 return out
}
function rememberDrawing(){
 if(scene!=='build'||!draft||viewingPackage||loadError||!draft.points.length)return
 const d=blueprint(draft)
 if(!validDrawing(d))return
 try{localStorage.setItem(autoDrawing,JSON.stringify({d,month:g.month,id:draft.notebookId||0}))}catch{}
}
function recoverDrawing(){
 try{
  const raw=localStorage.getItem(autoDrawing)
  if(!raw||raw.length>160000)return null
  const record=JSON.parse(raw),d=rebaseDrawing(record.d)
  if(!d||record.month>g.month||!Number.isInteger(record.month))return null
  if(g.notebook.some(r=>r.id===record.id))d.notebookId=record.id
  return d
 }catch{return null}
}
function forgetDrawing(){
 try{localStorage.removeItem(autoDrawing)}catch{}
}
function exitDrawing(){
 if(!viewingPackage)forgetDrawing()
 home(0)
}
function archive(d){
 const proposal=blueprint(d)
 if(!validDrawing(proposal))return '请设至少一站，并确认站点和调度参数'
 const prior=g.notebook.find(r=>r.id===d.notebookId)
 if(g.notebook.some(b=>b!==prior&&proposal.points.length>1&&sameRoute(b.d,proposal)))return '方案库已有同一走向，请直接编辑已存方案'
 if(prior){prior.d=proposal;prior.month=g.month;Pipeline.pauseOnEdit(prior.id);return ''}
 if(g.notebook.length>=36)return '方案库已存放 36 条，请先整理'
 g.notebook.push({id:++g.noteSerial,month:g.month,d:proposal})
 return ''
}
function fileDrawing(){
 if(!draft)return
 const issue=archive(draft)
 if(issue)return toast(issue)
 if(!viewingPackage)forgetDrawing()
 const ok=save()
 home(1)
 toast(ok?'已存入方案库，可勾选多条联审':'本机存储不可用，记得导出存档')
}
function drawingHub(){
 const resume=recoverDrawing()
 return (resume?`<button class="row" onclick="editDrawing(0)"><span class="grow"><b>继续上次草稿</b><small>${esc(resume.name)} · ${resume.points.length} 站</small></span>${ico('next')}</button>`:'')+
  (g.notebook.length?btn('方案库 · '+g.notebook.length+' 条　选择多线联审','drawingList()','ink wide'):'')
}
function editDrawing(id){
 const d=id?rebaseDrawing(g.notebook.find(r=>r.id===id)?.d):recoverDrawing()
 if(!d)return toast('草稿站址与当前线网不匹配，无法继续')
 if(id)d.notebookId=id
 modal.close()
 g.city=d.points[0].k
 plan()
 draft=d;mode='geo';focusedDraft=draft
 buildPanel();expand(d.points.length<=1);focusMap()
}
function drawingList(){
 play(false)
 if(!g.notebook.length){modal.close();return home(1)}
 const rows=g.notebook.map(({id,d,month})=>{
  const rebased=rebaseDrawing(d),issue=rebased?buildIssue(rebased):'站点已变动'
  const ready=!issue&&!conflict(rebased)
  const amount=rebased&&rebased.points.length>=2?money(estimate(rebased).cost,2):''
  return `<article class="scheme stored">
    <label class="check"><input class="chooseDrawing" type="checkbox" value="${id}" ${ready?'':'disabled'} onchange="drawingCount()"><span><b>${esc(d.name)} · ${d.points.length} 站</b>
    <small>${pointName(d.points[0].n,d.points.at(-1).n)}　${amount}</small><small>${Pipeline.scheduled(id)?'已列入托管 · ':''}${dateOf(month)} 暂存 · ${ready?'可以联审':esc(issue||'与在建或已通车线路重合')}</small></span></label>
    <div class="flex">${btn('继续编辑','editDrawing('+id+')','link')}${btn('移除','removeDrawing('+id+')','link')}</div>
   </article>`
 }).join('')
 dlg('方案库 · '+g.notebook.length+' 条',note('可以勾选 1 至 6 条手绘或推荐线路。按保存顺序评估分流与换乘，批准时才支付首款。可单独打开不完整的草案继续编辑。','blue')+
  '<div class="cardgrid">'+rows+'</div>'+formNumber('最低预留现金（亿）','drawingReserve',Math.min(500,Math.floor(g.cash*.25)),0,1e6,.01)+
  '<div class="stickybar"><b id="drawingCount">已选 0 条</b>'+btn('托管选中线路','Pipeline.fromLibrary()','ink')+btn('联审选中方案','reviewDrawings()','gold grow')+'</div>',true)
}
function drawingCount(){
 $('drawingCount').textContent='已选 '+modal.querySelectorAll('.chooseDrawing:checked').length+' 条'
}
function removeDrawing(id,confirm=false){
 const a=g.notebook.find(r=>r.id===id)
 if(!a)return
 if(!confirm)return dlg('移除草案',note(esc(a.d.name)+' 将从方案库移除。已建和在建线路不受影响。'+(Pipeline.scheduled(id)?'该线路已被指定托管，移除后原托管暂停。':''))+'<div class="flex">'+btn('返回','drawingList()')+btn('确认移除','removeDrawing('+id+',true)','gold')+'</div>')
 g.notebook=g.notebook.filter(r=>r.id!==id);Pipeline.pauseOnEdit(id);save();renderHome(true);drawingList()
}
function reviewDrawingSet(chosen){
 const items=[]
 for(const choice of chosen){
  const d=rebaseDrawing(choice.d),previous=items.map(x=>x.d)
  if(!d)return {issue:'草稿与当前线网站位不匹配'}
  const item=withPlanned(previous,()=>{
   const issue=buildIssue(d)||conflict(d)?.why
   if(issue)return {issue:d.name+' · '+issue}
   const facts=corridorFacts(d.points),e=estimate(d),f=forecastPlan(d)
   const fresh=d.points.filter(p=>p.sid==null&&!g.jobs.some(j=>j.points.some(q=>sameStop(p,q))))
   const mapped=fresh.filter(p=>CityAtlas.at(p.k,p.x,p.y).near.length>0).length
   const gaps=fresh.filter(p=>{
    const stations=[...(localStops[p.k]||[])].map(stPoint).concat(g.jobs.flatMap(job=>job.points.filter(q=>q.k===p.k)))
    return Planner.span(p,stations,2)>=1.2
   }).length
   const rec={why:'新设 '+facts.fresh+' 座，运营站 '+facts.open.length+' 座，在建站 '+facts.pending.length+' 座',mapped,gaps}
   d.forecast={month:g.month,net:f.net,board:f.board,direct:f.direct,riders:f.riders}
   return {k:d.points[0].k,choices:[],d,e,f,rec,blueprintId:choice.id}
  })
  if(item.issue)return item
  items.push(item)
 }
 return {items}
}
function reviewDrawings(){
 const ids=[...modal.querySelectorAll('.chooseDrawing:checked')].map(el=>+el.value)
 if(!ids.length||ids.length>6)return toast('请选择 1 至 6 条')
 if(!$('drawingReserve').reportValidity())return
 const reserve=+$('drawingReserve').value
 const choices=g.notebook.filter(a=>ids.includes(a.id))
 const r=reviewDrawingSet(choices)
 if(r.issue)return toast(r.issue)
 planOptions={...planningDefaults(r.items[0].k),reserve,fromNotebook:true,amount:ids.length,budget:sum(r.items,x=>x.e.cost)}
 pack=r.items;packMonth=g.month;showPack()
}
if(typeof window!=='undefined')window.addEventListener('pagehide',rememberDrawing)

