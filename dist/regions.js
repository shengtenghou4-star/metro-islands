'use strict'
// City-group expansion uses the very same platforms for adjacent services.
// A short circuit of n cities has n links, no city has more than two neighbours.
const Regions=(()=>{
 const styles={cycle:'分段环网',through:'直通环线',chain:'串联快线'}
 function neighbours(k){
  return keys.filter(a=>a!==k&&outside(k)===outside(a)&&(!outside(k)||C[a][3]===C[k][3]))
   .map(a=>({k:a,km:dist(C[k],C[a])})).filter(q=>q.km>=22&&q.km<550)
   .sort((a,b)=>a.km-b.km).slice(0,15)
 }
 function order(points,loop=true){
  const n=points.length,all=(1<<n)-1,p=points.map(pointArr)
  const ds=p.map(a=>p.map(b=>dist(a,b)))
  let best=null
  function visit(path,mask,km,high){
   if(best&&km>=best.score)return
   const j=path.at(-1)
   if(mask===all){
    if(loop){const edge=ds[j][path[0]];km+=edge;high=Math.max(edge,high)}
    const score=km+high*.23
    if(!best||best.score>score+.000001)best={path,score,km,high}
    return
   }
   for(let i=0;i<n;i++)if(!(mask&(1<<i)))visit([...path,i],mask|(1<<i),km+ds[j][i],Math.max(high,ds[j][i]))
  }
  for(let start=0;start<(loop?1:n);start++)visit([start],1<<start,0,0)
  return best
 }
 function origin(k){
  const [,x,y]=C[k]
  return newPoint(k,x,y,cn(k)+'中心')
 }
 function gateway(k,preference='hub'){
  const axis=origin(k)
  const list=[...(localStops[k]||[])].map(stPoint)
  const planned=g.jobs.flatMap(t=>t.points.filter(p=>p.k===k))
  const intercity=g.jobs.concat(g.built).filter(l=>l.points.some(p=>p.k!==k)&&l.points.some(p=>p.k===k))
  function cost(p){
   const s=stationStats[p.sid],built=!!s
   const km=Planner.distance(axis,p),flow=s?Math.log1p((s.entry+s.transfer)/20000):0
   const mix=s?Math.min(2,s.site.mix-1):0
   const hub=s?s.site.a.hub:1,busy=s?Math.max(0,s.load-.82)*9:0
   const old=sum(intercity,l=>l.points.some(t=>sameStop(p,t))?1:0)
   return km*(preference==='core'?1.3:.22)-flow*.72-mix*1.14-hub*1.7+busy+old*4+(built?0:.85)
  }
  if(list.length||planned.length)return {...closest(list.length?list:planned,cost)}
  const choices=[]
  const add=(p,bonus)=>{
   if(!Terrain.cityContains(k,p.x,p.y)||Terrain.wet(p.x,p.y,outside(k)))return
   choices.push({p,score:Planner.distance(axis,p)-bonus})
  }
  add(axis,0)
  if(!outside(k)){
   const a=Math.floor(axis.x*10),b=Math.floor(axis.y*10)
   for(let i=a-1;i<=a+1;i++)for(let j=b-1;j<=b+1;j++)for(const q of CityAtlas.cell(i,j)){
    if(Planner.distance(axis,q)>5||q.name.length>12||/停车|出入口|收费站|高速|加油|大桥|公司|隧道|厂区|煤矿|墓园/.test(q.name))continue
    add(newPoint(k,q.x,q.y,''),q.kind===4?4:q.kind>=0?1.33:.69)
   }
  }
  if(!choices.length)for(let d=1;d<=10;d++)for(let a=0;a<24;a++){
   const v=Math.PI*a/12
   add(newPoint(k,axis.x+Math.cos(v)*d/111.2/Math.max(.24,Math.cos(axis.y*RAD)),axis.y+Math.sin(v)*d/111.2,''),0)
  }
  const found=closest(choices,t=>t.score)?.p
  if(!found)return null
  if(!found.n)Object.assign(found,chooseName(found,nameSet(k)))
  return found
 }
 function recommend(k,near=neighbours(k)){
  const candidates=near.slice(0,11).map(q=>q.k)
  if(candidates.length<=3)return [k,...candidates]
  let best=null
  for(let a=0;a<candidates.length;a++)for(let b=a+1;b<candidates.length;b++)for(let h=b+1;h<candidates.length;h++){
   const keys=[k,candidates[a],candidates[b],candidates[h]]
   const ps=keys.map(origin),q=order(ps),p=q.path.map(j=>ps[j])
   let area=0,min=Infinity
   for(let i=0;i<p.length;i++){
    const v=p[i],w=p.at(i-1)
    area+=(v.x-w.x)*(v.y+w.y-2*ps[0].y)
    min=Math.min(min,Planner.distance(v,w))
   }
   area=Math.abs(area*.5*Math.cos(ps[0].y*RAD))*111.2**2
   const compactness=4*Math.PI*area/(q.km*q.km)
   const size=sum(keys,k=>CityAtlas.size(k))
   const score=q.score/(.36+compactness)-size*15+Math.max(0,37-min)*1.4
   if(!best||score<best.score)best={score,keys}
  }
  return best.keys
 }
 function prepare(c){
  const group=unique(c.group||[])
  if(group.length<3||group.length>6||!group.includes(c.k)||group.some(k=>!C[k]))return {error:'请选 3 至 6 座城市，包含当前城市'}
  const points=group.map(k=>gateway(k,c.preference))
  if(points.includes(null))return {error:cn(group[points.indexOf(null)])+' 周边没有合适的站址，请换一座城市'}
  const loop=c.style!=='chain',result=order(points,loop),stops=result.path.map(j=>points[j])
  const legs=c.style==='cycle'?stops.map((p,i)=>[p,stops[(i+1)%stops.length]]):[stops]
  const drafts=[],reuse=[]
  for(const ps of legs){
   const ring=c.style==='through'
   const km=sum(ps,(p,i)=>i||ring?Planner.distance(ps.at(i-1),p)*1.07:0)
   const mode=c.train||((km/(ps.length-(ring?0:1)))>=115?2:1)
   const name=ring?cn(c.k)+'城市群环线':cn(ps[0].k)+'—'+cn(ps.at(-1).k)+(mode===2?'城际':'快线')
   const d=stockDraft({points:ps,mode,name:name.slice(0,26),loop:ring},c.form,true,g.serial+drafts.length)
   d.op.fare=intercityFare(km,mode)
   if(c.frequency===0)Object.assign(d.op,mode===1?{peak:12,gap:20,cars:4}:{peak:20,gap:36,cars:6})
   if(c.frequency===2)Object.assign(d.op,mode===1?{peak:6,gap:10,cars:8}:{peak:12,gap:20,cars:8})
   const overlap=conflict(d)
   if(overlap?.block&&ps.length===2&&overlap.r.points.every(p=>ps.some(t=>sameStop(t,p)))){
    reuse.push(overlap.r.name);continue
   }
   if(overlap)return {error:name+' 与 '+overlap.r.name+' 重合。可改换城市或枢纽。'}
   const err=buildIssue(d)
   if(err)return {error:err}
   const e=withPlanned(drafts.map(x=>x.d),()=>estimate(d))
   drafts.push({d,e})
  }
  if(!drafts.length)return {error:'所选区间已全部通车或在建'}
  return {stops,drafts,reuse,loop,cost:sum(drafts,o=>o.e.cost),km:sum(drafts,o=>o.e.km)}
 }
 function price(item,staged){
  const {d,e}=item
  return withPlanned(staged,()=>{
   const f=forecastPlan(d),facts=corridorFacts(d.points)
   const rec={mapped:d.points.filter(p=>p.sid==null&&CityAtlas.at(p.k,p.x,p.y).near.length).length,
    gaps:d.points.filter(p=>Planner.span(p,[...(localStops[p.k]||[])].map(stPoint).concat(g.jobs.flatMap(t=>t.points.filter(u=>u.k===p.k))),1.5)>=1.2).length,
    role:d.loop?'跨城环线':d.points.length>2?'多城直通':'城际联络',
    why:train[d.mode]+' · 票价 '+d.op.fare+' 元 · 复用 '+(facts.open.length+facts.pending.length)+' 座车站'}
   d.forecast={month:g.month,net:f.net,board:f.board,direct:f.direct,riders:f.riders}
   return {d,e,f,rec,choices:[],k:d.points[0].k}
  })
 }
 return {styles,neighbours,order,gateway,recommend,prepare,price}
})()


// Player controls the city set, topology, timetable and spending limit.
// No money is reserved until the ordinary batch confirmation succeeds.
let regionForm=null
function regionalDesk(keep=false){
 play(false)
 const k=g.city,near=Regions.neighbours(k)
 if(near.length<2)return dlg('城市群组网',note('附近不足三座可选城市。可从城市互联指定两端站点。')+btn('指定城市','intercity()','gold wide'))
 const c=regionForm=keep&&planOptions?.region&&planOptions.k===k?{...planOptions,group:planOptions.group.slice()}:
  {...planningDefaults(k),region:true,style:'cycle',group:Regions.recommend(k,near),preference:'hub',train:0,form:0,frequency:0,budget:1500}
 const cities=near.map(({k,km})=>`<label><input type="checkbox" value="${k}" ${c.group.includes(k)?'checked':''} onchange="updateGroup(this)"><span>${esc(cn(k))}<small>${Math.round(km)} km</small></span></label>`).join('')
 dlg('城市群组网 · '+esc(cn(k)),`<div class="region-hub">
  <div class="flex"><b>从 ${esc(cn(k))} 出发，另选 2 至 5 座邻城</b>${btn('自动选城','regionalDesk()','light')}</div>
  <div class="place-picks">${cities}</div>
  <p>距离按城市参考点计算，线路按实际选中的站位计价。只列 550 公里内靠近本市的候选。</p>
  <div id="group-sketch"></div>
  <div id="region-fields" class="two">
   ${formSelect('组网方式','regionStyle',Object.keys(Regions.styles),Object.values(Regions.styles),c.style)}
   ${formSelect('枢纽偏好','regionPref',['hub','core'],['换乘和客流','靠近市区'],c.preference)}
   ${formSelect('车辆制式','regionTrain',[0,1,2],['按站距选车','市域快线','高速城际'],c.train)}
   ${formSelect('敷设方式','regionWay',[0,1,2],tech.slice(0,3),c.form)}
   ${formSelect('行车组织','regionService',[0,1,2],['节制开行','常规班次','高频大编组'],c.frequency)}
   ${formNumber('总造价上限（亿）','regionBudget',c.budget,0,100000,.01)}
   ${formNumber('最低现金储备（亿）','regionReserve',c.reserve,0,100000,.01)}
  </div>
  <div class="stickybar">${btn('本市规划','planDesk()')}${btn('试算城市群方案','regionalForecast()','gold grow')}</div>
 </div>`,true)
 $('region-fields').onchange=()=>updateGroup()
 updateGroup()
}
function regionSummary(c){
 return `<div class="cut-result"><b>${esc(Regions.styles[c.style])} · ${c.group.length} 城</b><small>${esc(c.tour.join(' → '))}${c.reuse.length?'　利用已有 '+esc(c.reuse.join('、')):''}</small></div>`
}
function updateGroup(input=null){
 const c=regionForm,k=c.k
 const list=()=>[k,...[...modal.querySelectorAll('.place-picks input:checked')].map(x=>x.value)]
 if(input&&list().length>6){input.checked=false;toast('一次最多选择六座城市')}
 const val=id=>+$(id).value
 Object.assign(c,{group:list(),style:$('regionStyle').value,preference:$('regionPref').value,train:val('regionTrain'),form:val('regionWay'),frequency:val('regionService'),budget:val('regionBudget'),reserve:val('regionReserve')})
 const r=Regions.prepare(c)
 if(r.error){$('group-sketch').innerHTML=note(esc(r.error));return r}
 const tour=r.stops.map(p=>cn(p.k))
 if(r.loop)tour.push(tour[0])
 c.tour=tour;c.reuse=r.reuse
 const model=Atlas.collect(k,r.drafts.map(x=>({...x,k})))
 const guide={cycle:'邻城之间各开一条线，最后闭环。两段间共用同一座换乘站。',through:'一条双向环线依次停靠各城，回到首城。',chain:'一条快线顺路串起各城，两端不闭合。'}
 const sea=sum(r.drafts,x=>x.e.sea),bridge=sum(r.drafts,x=>x.e.survey.crossing)
 const issue=r.cost>c.budget?'工程款超出预算':r.cost>freeCapital(c.reserve)?'扣除预留后资金不足':''
 $('group-sketch').innerHTML=`<div class="region-card"><div class="region-poster">${Atlas.plate(model,{w:mob()?330:410,h:246,diagram:false})}</div>
  <div><b>${esc(tour.join(' → '))}</b><p>${guide[c.style]}</p>
  ${line('开工 '+r.drafts.length+' 条',r.km.toFixed(0)+' km')}${line('总投资',money(r.cost,2))}${line('一次首付',money(r.cost*.3,2))}
  ${bridge?line('普通跨水约 '+bridge.toFixed(1)+' km · 追加',money(sum(r.drafts,x=>x.e.breakdown.bridge),2)):''}
  ${sea?line('跨海约 '+sea.toFixed(1)+' km · 含隧道',money(sum(r.drafts,x=>x.e.breakdown.subsea),2)):''}
  ${issue?note(issue):''}</div></div>
  <p>${r.stops.map(p=>esc(cn(p.k)+' · '+p.n)).join(' / ')}。跨城线路按里程逐步减少公共补偿。试算后可查看各线的经营压力，审批前不扣款。</p>`
 return r
}
async function regionalForecast(){
 for(const el of modal.querySelectorAll('input[type=number]'))if(!el.reportValidity())return
 const r=updateGroup()
 if(!r||r.error)return toast(r?.error||'请检查所选城市')
 const c=regionForm,amount=r.drafts.length
 const reason=validateBatch(c,r.drafts)
 if(reason)return toast(reason)
 const id=++requestId,items=[]
 for(const x of r.drafts){
  dlg('试算城市群 · '+(items.length+1)+' / '+amount,bar(items.length/amount)+note('正在核对城际换乘、票款分账和工程承诺。关闭即可停止计算。','blue'))
  await paintSoon()
  if(!modal.open||id!==requestId)return
  const q=Regions.price(x,items.map(o=>o.d))
  items.push({...q,k:c.k})
 }
 planOptions={...c,amount};packMonth=g.month;pack=items
 showPack()
}

