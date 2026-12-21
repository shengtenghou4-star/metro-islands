'use strict'
// Plans refer to the coordinates of stops even if no station ID exists yet.
function samePlace(a,b,tolerance=.065){
 return (a.sid!=null&&a.sid===b.sid)||(Math.abs(a.y-b.y)<.001&&dist(pointArr(a),pointArr(b))<tolerance)
}
function sameRoute(a,b,eq=samePlace){
 let n=a.points.length
 if(n!==b.points.length||!!a.loop!==!!b.loop||n<2)return false
 for(let step of [1,-1]){
  for(let start=0;start<n;start++){
   if(!a.loop&&start!==(step===1?0:n-1))continue
   if(a.points.every((p,i)=>eq(p,b.points[(start+i*step+n)%n])))return true
  }
 }
 return false
}
let knownLines,knownList,knownJobs,knownCount
function registered(){
 if(knownLines!==L||knownJobs!==g.jobs||knownCount!==g.jobs.length){
  knownLines=L;knownJobs=g.jobs;knownCount=g.jobs.length
  knownList=L.map(l=>({name:l.name,points:l.ids.map(stPoint),loop:l.loop,line:l,project:l.project,status:'已通车'}))
  for(let p of g.jobs)knownList.push({...p,project:p,status:'在建'})
 }
 return knownList
}
// Match every adjacent interval, including the closing interval of a loop.
// Latitude buckets keep station comparisons cheap on the nationwide network;
// samePlace remains the final test, including station ID matches.
const intervalIndexes=new WeakMap()
function matchingStops(ps,p){
 let idx=intervalIndexes.get(ps)
 if(!idx){
  idx={lat:new Map(),sid:new Map()}
  const put=(m,k,v)=>{let bucket=m.get(k);if(bucket)bucket.push(v);else m.set(k,[v])}
  ps.forEach((q,j)=>{put(idx.lat,Math.floor(q.y*100),j);if(q.sid!=null)put(idx.sid,q.sid,j)})
  intervalIndexes.set(ps,idx)
 }
 let b=Math.floor(p.y*100)
 return [...(idx.sid.get(p.sid)||[]),...(idx.lat.get(b)||[]),...(idx.lat.get(b-1)||[]),...(idx.lat.get(b+1)||[])]
}
function sharedIntervals(d,r){
 let ps=r.points,n=d.points.length,total=n-1+(d.loop?1:0),shared=0
 for(let i=0;i<total;i++){
  let a=d.points[i],b=d.points[(i+1)%n]
  if(matchingStops(ps,a).some(j=>samePlace(a,ps[j])&&[-1,1].some(step=>{
   let h=j+step;if(r.loop)h=(h+ps.length)%ps.length
   return ps[h]&&samePlace(b,ps[h])
  })))shared++
 }
 return {shared,total}
}
function conflict(d){
 if(d.points.length<2)return null
 const a=d.points[0],b=d.points.at(-1),n=d.points.length
 let warning=null
 for(let r of registered()){
  if(sameRoute(d,r))return {r,block:true,why:'与该线站位和走向完全相同'}
  if(r.line&&!r.project&&r.line.st.length!==r.line.ids.length&&sameRoute(d,{points:r.line.st.map(stPoint),loop:r.loop}))return {r,block:true,why:'与该线运营站序相同'}
  if(warning||r.points.length<2)continue
  let ps=r.points
  if(!r.loop&&!d.loop&&((samePlace(a,ps[0])&&samePlace(b,ps.at(-1)))||(samePlace(a,ps.at(-1))&&samePlace(b,ps[0])))){
   warning={r,why:'起终点相同，中间设站不同'};continue
  }
  let {shared,total}=sharedIntervals(d,r)
  if(shared>0&&shared/total>=.6)warning={r,why:'已有 '+shared+' 个区间重合，共 '+total+' 个区间'}
 }
 return warning
}
function conflictDialog(c){
 const r=c.r
 let body=note(esc(r.name)+' · '+r.status+'<br>'+c.why+'。此次未扣款。')+line('已有线路',esc(r.points[0].n)+' → '+esc(r.points.at(-1).n))+'<p>需要更多运力时，可直接调整原线班次和编组。也可以改站或选择另一条推荐。</p>'
 dlg('已拦截重复建设',body+`<div class="flex">${btn('返回改线','modal.close()')}${btn('换条推荐','modal.close();starter()','gold')}</div>`)
}
const jn='370800'
const jnPlans=[
 [['澜桥站',116.594,35.392],['运河城',116.592,35.409],['新世纪广场',116.619,35.415],['高新区',116.671,35.424],['王因',116.724,35.46],['兖州南',116.787,35.519],['兖州站',116.839,35.557]],
 [['北湖',116.568,35.336],['太白湖新区',116.579,35.363],['澜桥站',116.594,35.392],['澜桥中心',...C[jn].slice(1,3)],['金宇路',116.589,35.437],['任城新区',116.594,35.458],['澜桥北站',116.599,35.508]],
 [['澜桥西',116.505,35.412],['运河西岸',116.545,35.406],['太白楼',116.574,35.405],['运河城',116.592,35.409],['市体育馆',116.605,35.432],['任城东',116.628,35.451]],
 [['兖州站',116.839,35.557],['兖州东',116.886,35.566],['曲阜西',116.942,35.58],['曲阜城区',116.986,35.59],['曲阜东站',117.069,35.557]]
]
function numbered(k,i){
 let names=new Set(registered().filter(r=>r.points.some(p=>p.k==k)).map(r=>r.name.replace(/\s/g,'')))
 for(const entry of g.notebook||[])if(entry.d.points.some(p=>p.k===k))names.add(entry.d.name.replace(/\s/g,''))
 const taken=new Set()
 for(const n of names)for(const m of n.matchAll(/(?:^|[^0-9])([0-9]+)号线/g))taken.add(+m[1])
 while(taken.has(i))i++
 return cn(k)+' '+i+' 号线'
}
function suggestCity(k,skip,history=[]){
 const stored=(g.notebook||[]).filter(b=>b.d.points.length>1&&b.d.points[0].k===k).map(r=>r.d)
 const candidates=Planner.explore(k,{},skip,[...stored,...history])
 if(candidates.length<2)return candidates[0]
 // Keep the quick-preview fare and construction defaults. Rank alternatives
 // by repricing those same defaults, not by a different auto-sized timetable.
 return candidates.slice(0,3).map(rec=>{
  const d=stockDraft(rec,1,false),f=forecastPlan(d),e=estimate(d)
  return {rec,score:planScore(rec,f,e,'balanced')}
 }).sort((a,b)=>b.score-a.score)[0].rec
}
let recommendationTour=null,lastSuggestion
function defaultRecommendation(k){
 const source=registered()
 if(lastSuggestion?.k!==k||lastSuggestion.source!==source||lastSuggestion.notes!==g.notebook?.length)lastSuggestion={k,source,notes:g.notebook?.length,item:suggestCity(k)}
 return lastSuggestion.item
}
function starter(k=g.city){
 const history=draft&&recommendationTour?.draft===draft&&recommendationTour.k===k?recommendationTour.items:[]
 let rec=draft?suggestCity(k,draft,history):defaultRecommendation(k)
 if(!rec&&history.length)rec=suggestCity(k,draft)

 if(!rec)return toast('附近暂无合适的新走向，请手动选址或跨城延伸')
 g.city=k;plan();Object.assign(draft,{points:rec.points.map(p=>({...p})),name:rec.name,mode:rec.mode,loop:!!rec.loop,op:preset(rec.mode)})
 recommendationTour={k,draft,items:[...history,rec].slice(-8)}
 mode='geo';focusedDraft=draft;buildPanel();expand(false);focusMap()
 if(!mob())toast(rec.name+' · '+rec.why)
}
function jining(){starter(jn)}
function nextCity(a){
 let used=new Set(g.jobs.flatMap(p=>p.points.map(o=>o.k)))
 return closest(domestic.filter(k=>k!==a&&!served.has(k)&&!used.has(k)),k=>dist(C[a],C[k]))||
 closest(keys.filter(k=>k!==a&&!served.has(k)&&!used.has(k)),k=>dist(C[a],C[k]))||
 closest(keys.filter(k=>k!==a),k=>dist(C[a],C[k]))
}
// A near miss on the map does not make an interchange. Use the same
// station-ID / coordinate rules as rebuild() when checking planned stops.
function corridorFacts(points){
 const facts={fresh:0,open:[],pending:[],networks:0},components=new Set()
 for(let p of points){
  const sid=p.sid!=null?p.sid:[...(localStops[p.k]||[])].find(i=>sameStop(p,stPoint(i)))
  if(sid!=null&&S[sid]&&S[sid][4]===1){
   const ids=unique(links[sid]||[])
   ids.forEach(i=>components.add(network[i]))
   facts.open.push({name:S[sid][0],lines:unique(ids.map(i=>L[i].name))})
   continue
  }
  const jobs=g.jobs.filter(j=>j.points.some(q=>(p.sid!=null&&p.sid===q.sid)||sameStop(p,q)))
  if(jobs.length)facts.pending.push({name:jobs.flatMap(j=>j.points).find(q=>sameStop(p,q)||p.sid!=null&&p.sid===q.sid)?.n||p.n,lines:unique(jobs.map(j=>j.name))})
  else facts.fresh++
 }
 facts.networks=components.size
 return facts
}
function corridorReadout(points,expanded=false){
 const c=corridorFacts(points),fmt=s=>esc(s.name)+(s.lines.length?'（'+s.lines.map(esc).join('、')+'）':'')
 const tags='新设 '+c.fresh+' 站 · 接入运营站 '+c.open.length+' 座 · 共用在建站 '+c.pending.length+' 座'
 let details=[]
 if(c.open.length)details.push('可换乘：'+c.open.map(fmt).join('；'))
 if(c.pending.length)details.push('待相关工程通车：'+c.pending.map(fmt).join('；'))
 if(c.networks>1)details.push('可把 '+c.networks+' 个目前互不连通的运营线网连接起来。')
 else if(!c.open.length&&!c.pending.length)details.push('这段走廊尚未接入现有或在建线路。')
 else if(!c.open.length)details.push('没有即时换乘；接续服务取决于在建线路的通车时间。')
 return '<details class="corridor-facts"'+(expanded?' open':'')+'><summary>'+tags+'</summary><div>'+details.map(x=>'<p>'+x+'</p>').join('')+'</div></details>'
}
function projectNotice(k){
 const item=defaultRecommendation(k)
 if(!item)return ''
 const draftDefaults={...item,form:1,fast:false,op:preset(item.mode)}, e=estimate(draftDefaults)
 return `<section class="rec"><small>${esc(item.role||'推荐走廊')} · 模拟选址</small><b>${esc(item.name)}　${esc(item.points[0].n)} → ${esc(item.points.at(-1).n)}</b>${corridorReadout(item.points,true)}<p>按默认高架方案：${e.km.toFixed(1)} km，总投资 ${money(e.cost,2)}；首付 ${money(e.cost*.3,2)}，工期 ${e.months} 个月。</p>${btn('预览推荐方案','starter()','gold wide')}</section>`

}


// Only identical stops are eligible for refunds. A nearby or parallel service
// may be intentional and is never removed by the repair.
function repairCandidates(){
 const tracks=registered().filter(r=>r.project),kept=[],out=[]
 const identical=(a,b)=>a.sid!=null&&a.sid===b.sid||a.k===b.k&&Math.abs(a.x-b.x)<.000001&&Math.abs(a.y-b.y)<.000001
 for(let r of tracks){
  let keep=kept.find(x=>sameRoute(x,r,identical))
  if(!keep){kept.push(r);continue}
  let p=r.project
  let refund=Math.max(0,p.cost-p.left*p.due)+(p.rushPaid||0)
  out.push({keep,r,refund})
 }
 return out
}
const backupKey=saveKey+'_before_merge'
function mergeBanner(k){
 let matches=repairCandidates().filter(x=>!k||x.r.points.some(o=>o.k===k))
 if(!matches.length)return ''
 let {r,refund}=matches[0]
 return `<button class="dupe" onclick="reviewMerge(${r.project.id})"><span>${esc(r.name)} · 重复建设<small>可退还 ${money(refund,2)} 工程款</small></span><b>查看合并 ›</b></button>`
}
function reviewMerge(id){
 play(false)
 let entry=repairCandidates().find(x=>x.r.project.id===id)
 if(!entry)return
 let {keep,r,refund}=entry
 let detail=(x,n)=>`<div class="line"><b><i class="dot" style="--c:${x.project.color}"></i> ${n} · ${esc(x.name)}</b><span>${x.line?dateOf(x.project.open)+' 通车':'在建'}</span></div>`
 dlg('合并重复线路',note(esc(r.points[0].n)+' → '+esc(r.points.at(-1).n)+' · '+r.points.length+' 站完全重合')+detail(keep,'保留')+detail(r,'合并')+line('退回已付工程款',money(refund,2))+line('合并后可用资金',money(g.cash+refund,2))+'<p>保留先通车线路的调度及账簿，共用车站、站区开发和其他线路不变。原有贷款和往期收支不追溯调整。合并前自动保存一份备份。</p>'+btn('确认合并并退款','mergeLine('+id+')','gold wide'))
}
function mergeLine(id){
 let entry=repairCandidates().find(x=>x.r.project.id===id)
 if(!entry)return
 let {keep,r,refund}=entry,old=g,oldStops=S
 try{
  localStorage.setItem(backupKey,JSON.stringify(old))
  g=JSON.parse(JSON.stringify(old))
  if(r.line){
   const remove=r.line.id
   g.built.splice(remove-D.lines.length,1)
   for(let key of ['ops','ledger','health','platforms','stock']){
    let next={}
    for(let [n,v] of Object.entries(g[key]||{}))if(+n!==remove)next[+n>remove?+n-1:+n]=v
    g[key]=next
   }
  }else g.jobs=g.jobs.filter(p=>p.id!==id)
  cashFlow('refund',refund,r.name)
  eventLog('合并重复工程 '+r.name+'，保留项目 #'+keep.project.id+'，退回 '+money(refund,2))
  rebuild()
  if(S.length!==oldStops.length||S.some((s,i)=>s[1]!==oldStops[i][1]||s[2]!==oldStops[i][2])||!Number.isFinite(tot.net))throw Error()
  localStorage.setItem(saveKey,JSON.stringify(g))
 }catch{
  g=old;rebuild();modal.close();toast('未能安全备份或核对站点，原存档已保留');return
 }
 modal.close();tripFrom=null;metrics();home(0);toast('已合并 · 已退回 '+money(refund,2))
}
function backupButton(){
 try{if(localStorage.getItem(backupKey))return btn('导出合并前备份','downloadSave(true)','light wide')}catch{}
 return ''
}

