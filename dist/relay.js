'use strict'
// An optional, separately saved scenario. Inherited assets are open at the
// start, so entering it never enters a cost in the player's normal ledger.
const Relay=(()=>{
 const k='370800',centerName='运河中心',deadline=36
 function seed(){
  g=blank();g.city=k;g.month=18;g.relay=true
  rebuild()
  const [,x,y]=C[k],used=nameSet(k),plans=[]
  used.add(centerName)
  for(let j=0;j<6;j++){
   const angle=j*Math.PI/3,points=[]
   for(let i=0;i<6;i++){
    const p=newPoint(k,x+i*.019*Math.cos(angle),y+i*.0155*Math.sin(angle),i?'':centerName)
    if(i){Object.assign(p,chooseName(p,used));used.add(p.n)}
    points.push(p)
   }
   const d=stockDraft({mode:0,name:'澜桥 '+(j+1)+' 号线',points},1,true,j)
   const price=withPlanned(plans,()=>estimate(d))
   plans.push({...d,...price,id:++g.serial,open:0,left:0,managed:false})
  }
  g.built=plans
  rebuild()
  if(Object.hasOwn(campaigns,'relay'))beginCampaign('relay',k)
 }
 // Count reconnections only among the original 30 non-centre stations.
 // Losing a station cannot improve the score by shrinking the denominator.
 function measure(proposals=null){
  const net=Mesh.graph(k,proposals?g.jobs.concat(proposals.map(x=>x.d)):[]),original=g.built.filter(d=>d.id<=6)
  const budget=sum([...g.built,...g.jobs].filter(d=>d.id>6&&d.points.some(p=>p.k===k)),d=>d.cost+(d.rushPaid||0))+sum(proposals||[],x=>x.d.points.some(p=>p.k===k)?x.e.cost:0)
  const core=original[0]&&net.lookup(original[0].points[0])
  const kept=new Set(original.flatMap(d=>d.points.slice(1).map(p=>net.lookup(p))).filter(Boolean))
  if(!core||kept.size!==30)return {isolated:375,budget}
  let connected=0
  const seen=new Set([core])
  for(const v of kept){
   if(seen.has(v))continue
   const group=[v];seen.add(v)
   let n=0
   for(const q of group){
    if(kept.has(q))n++
    for(const e of q.edges)if(!seen.has(e.to)){seen.add(e.to);group.push(e.to)}
   }
   connected+=n*(n-1)/2
  }
  return {isolated:Math.max(0,435-connected),budget}
 }
 return {seed,measure,k,centerName,deadline}
})()


function relayButton(){
 if(relayMode)return `<div class="relay-menu"><b>澜桥 · 改造挑战</b><small>挑战进度单独保存。返回后可再来继续。</small>
  <div class="flex">${btn('挑战进度','relayIntro()','light grow')}${btn('返回主存档','relaySwap(false)','ink grow')}</div></div>`
 return `<button class="relay-menu" aria-label="单中心改造挑战" onclick="relayInvite()"><span><b>单中心改造挑战</b>
  <small>澜桥 · 六条支线，共用一座枢纽　独立存档</small></span>${ico('next')}</button>`
}
function relaySwap(enter,confirmed=false){
 if(enter===relayMode)return
 if(!enter&&!confirmed&&(pack.length||scene==='build'))return dlg('返回主存档',
  note('未暂存的联审和编辑内容可能丢失。已开工的项目和已存草案会保留。')+
  '<div class="flex">'+btn('继续挑战','modal.close()','light grow')+btn('确认返回','relaySwap(false,true)','gold grow')+'</div>')
 rememberDrawing()
 if(!loadError&&!save())return toast('未能存档，请先导出进度')
 const address=new URL(location.href)
 if(enter)address.searchParams.set('play','junction')
 else address.searchParams.delete('play')
 location.assign(address.href)
}
function relayInvite(){
 let prior=false
 try{prior=!!localStorage.getItem('metro_islands_challenge_v1')}catch{}
 dlg('单中心改造挑战',`<section class="relay-invite"><div class="banner">
 <small>虚构局面　·　澜桥　·　36 个月</small><b>所有换乘都挤在运河中心</b>
 <small>接手六条已经通车的支线。在 210 亿额度内让六片城区绕开中心站也能互达。</small></div>
 <p>挑战和主线用两个存档，互不扣款。可从菜单随时返回。</p>
 ${pack.length||scene==='build'?note('切换时会离开当前页面，未暂存的联审与编辑内容可能丢失。'):''}
 <div class="flex">${btn('返回菜单','systemPanel()')}${btn(prior?'继续挑战':'进入挑战','relaySwap(true)','gold grow')}</div></section>`)
}
function relaySurvey(){
 if(g.city!==Relay.k)go(Relay.k)
 const net=Mesh.graph(Relay.k),q=net.lookup(g.built.find(d=>d.id===1).points[0])
 const i=Mesh.cuts(net).findIndex(r=>r.node===q)
 cutDesk(Math.max(0,i))
}
function relayProjection(items){
 if(g.mission?.key!=='relay'||!items.some(x=>x.d.points.some(p=>p.k===Relay.k)))return ''
 const q=Relay.measure(items),s=campaignMetrics(g.mission)
 const time=items.some(x=>x.d.points.some(p=>p.k===Relay.k)&&x.e.months>s.left)
 const okay=q.budget<=210.00000001
 return note('挑战试算　新线累计 '+money(q.budget,2)+' / 210 亿　全通后运河中心中断仍有 '+q.isolated+' 对原站失联。'+
  (okay?'':'超出挑战目标，试试分期或缩短线路。')+(time?'部分线路预计无法在到期前通车。':''),okay&&!time?'blue':'')
}
// Reconstruct the operating network as of the score date. Later projects
// and work in progress cannot improve previously earned results.
function relayGraphic(month,started=false,extra={}){
 const net=Mesh.graph(Relay.k,[],false)
 for(const d of g.built)if(d.open<=month&&(!started||d.id<=6)){
  net.add(d,d.id<=6?'open':'pack')
 }
 const main=net.paths.filter(t=>t.stops.length>1)
 if(!main.length)return ''
 const model={net,k:Relay.k,main,focus:main,stations:net.nodes,cross:false}
 const core=net.lookup(g.built.find(d=>d.id===1).points[0])
 return Atlas.plate(model,{w:380,h:238,names:started,thumbnail:true,block:core,outage:true,
  detour:!started&&net.paths.length>6,diagram:false,...extra})
}
function relayIntro(){
 const m=g.mission
 if(!m||m.key!=='relay'){
  const record=g.honors.find(v=>v.key==='relay')
  return record?relayFinish(record):missionDesk()
 }
 play(false)
 const s=campaignMetrics(m),done=Relay.measure(),projection=Relay.measure([])
 const first=!m.samples.length&&g.serial===6
 const headline=first?'运河中心若停运，六片城区将失去联系。':'让原有 30 座外围站绕开中心也能互达。'
 const goals=first?`<p>保留老线，补建联络线或环线。中心站停运时，让 375 对失联车站重新互通。</p>
   <p>全市任一站中断，失联站对占比不超过 20%。日进站净增至少 3 万，全程不触发应急借款。</p>`:
  `${line('当前仍失联',done.isolated+' 对')}${line('全部在建通车后',projection.isolated+' 对')}${line('已承诺新线投资',money(done.budget,2))}
  ${line('预计剩余额度',money(210-done.budget,2))}`
 dlg('单中心改造挑战',`<section class="relay">
 <div class="relay-band"><span>澜桥　·　虚构运营网</span><b>还剩 ${s.left} 个月</b><span>新线额度 210 亿</span></div>
 <div class="relay-stage"><div>${relayGraphic(g.month,first)}<small>模拟运河中心停运 · 当前运营线路</small></div>
 <div><b>${headline}</b>${goals}</div></div>
 <div class="relay-gold"><b>金章</b>达标后，同时将投资控制在 150 亿内、日增进站达到 5 万。</div>
 <p>目标按期末实际运营线网核算。投资包含涉及本市的在建工程和赶工费。这里单独存档，可通过菜单返回主存档。</p>
 <div class="stickybar">${btn('挑战指标','missionDesk()')}${btn('自由经营','modal.close()')}${btn('推演中断','relaySurvey()','gold grow')}</div>
 </section>`,true)
}

function relayFinish(m){
 play(false)
 const s=campaignMetrics(m),out=m.samples.at(-1)||m.base
 const title=m.abandoned?'提前结束':s.gold?'金章达成':s.success?'改造达标':'尚未达标'
 const bounds=g.built.filter(d=>d.open<=m.finished).flatMap(d=>d.points.filter(p=>p.k===Relay.k))
 const opt={bounds,origin:bounds[0],names:false}
 const score=s.rules.map(t=>`<div class="relay-score"><span>${t.label}</span><b>${t.unit==='比例'?ratio(t.v,2):t.unit==='亿元'?money(t.v,2):num(t.v)+' '+t.unit}</b>${tag(t.pass?'达标':'未达标')}</div>`).join('')
 dlg('单中心改造 · '+title,`<section class="relay">
  <div class="relay-band"><span>澜桥　·　${dateOf(m.finished)}</span><b>${s.passed} / ${s.rules.length} 项达标</b><span>${s.gold?'金章':'改造复盘'}</span></div>
  <div class="relay-outcome"><div><b>接手时　375 对失联</b>${relayGraphic(m.month,true,opt)}</div>
  <div><b>结束时　${out.isolated} 对失联</b>${relayGraphic(m.finished,false,opt)}</div></div>
  <p>同一比例尺下模拟运河中心停运。只比较原有站对，未完工的项目不提供通行。</p>
  ${score}${s.success&&!s.gold?'<p>投资控制在 150 亿内且可比日进站净增 5 万，可获金章。</p>':''}
  <div class="stickybar">${btn('返回主存档','relaySwap(false)')}${btn('重试','resetAsk()')}${btn('继续经营','modal.close()','gold grow')}</div>
 </section>`,true)
}

