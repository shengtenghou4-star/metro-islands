'use strict'
const campaigns={
  network:{name:'织密本城',scope:true,months:36,about:'新增车站和实际进站客流，同时保持可靠的运力。',action:'规划新线',go:"planDesk()"},
  efficient:{name:'降本保客',scope:true,months:12,about:'降低每人公里成本，守住客流和服务水平。',action:'本市调度',go:'optimize(true)'},
  frontier:{name:'开拓新城',scope:false,months:60,about:'把铁路带到更多空白城市，同时控制长期债务。',action:'托管授权',go:'delegationPanel()'},
  mesh:{name:'多中心成网',scope:true,months:36,about:'分散换乘，连出替代路径，在本城搭起不依赖单一枢纽的线网。',action:'组网规划',go:'planDesk()'},
  relay:{name:'单中心改造',scope:true,months:36,about:'在预算内恢复六片城区间的连接，并增加进站量。',action:'分析中断',go:'relaySurvey()'},
  treasury:{name:'以盈养路',scope:false,months:36,about:'配置债券、股票或站城权益，让投资回报为新工程提供资金。',action:'投资账户',go:'home(4)'}
}
const sampleKeys=['stops','cities','entry','satisfaction','perKm','debt','cash','held','gain','built','annual','funded']
function sampleNetwork(k){
 const net=Mesh.graph(k,[])
 const c=Mesh.count(net)
 const pressure=(Mesh.cuts(net)[0]?.lost||0)/Math.max(1,c.pairs)
 return {joints:Mesh.degree(net),cycles:c.cycles,critical:pressure}
}
function companySample(k,key=g.mission?.key){
 const local=[...(localStops[k]||[])],ls=(byCity[k]||[]).map(i=>L[i]),eco=Rail.climate(g.month),p=positions()
 const entry=sum(local,i=>stationStats[i].entry),denied=sum(local,i=>stationStats[i].denied)
 const annual=tot.rev*12
 const unit=sum(ls,l=>l.p.cost)*1e8/eco.days/Math.max(1,sum(ls,l=>l.p.pkm))
 return {...(['mesh','relay'].includes(key)?sampleNetwork(k):{}),...(key==='relay'?Relay.measure():{}),stops:local.length,cities:domestic.filter(c=>served.has(c)).length,entry:entry/eco.demand,
  satisfaction:entry+denied>0?entry/(entry+denied):1,perKm:unit*eco.demand,
  debt:g.debt,cash:g.cash,held:p.basis,gain:p.gain,built:g.built.length,annual,
  funded:g.cash+p.value-g.debt-reserveMonths(1e8)}
}
function beginCampaign(key,k=g.city){
 if(g.mission||!Object.hasOwn(campaigns,key)||!keys.includes(k)||key==='relay'&&(!g.relay||k!==Relay.k))return false
 const start=companySample(k,key)
 if(key==='efficient'&&(!start.stops||!start.entry))return false
 g.mission={key,k,month:g.month,base:start,samples:[],bailouts:0}
 eventLog('启动经营目标 · '+campaigns[key].name)
 return true
}
function campaignMetrics(m){
 const a=m.base,key=m.key,data=m.samples.length?m.samples:[a],end=data.at(-1)
 const window=data.slice(-3),avg=k=>sum(window,x=>x[k])/window.length
 const left=campaigns[key].months-m.samples.length
 const rules=[]
 function threshold(label,v,n,unit,limit=false){
  const pass=limit?v<=n+1e-8:v>=n-1e-8
  rules.push({label,v,n,unit,limit,pass})
 }
 if(key==='network'){
  threshold('本城新增运营站',end.stops-a.stops,8,'站')
  threshold('日进站净增 · 调整季节后',avg('entry')-a.entry,Math.max(10000,Math.round(a.entry*.015)),'人次')
  threshold('本城出行满足率',avg('satisfaction'),Math.max(0,Math.min(.985,a.satisfaction-.002)),'比例')
 }else if(key==='relay'){
  threshold('运河中心停运后原有站对失联',end.isolated,0,'对',true)
  threshold('最不利单站中断影响占比',end.critical,.20,'比例',true)
  threshold('可比日进站净增',avg('entry')-a.entry,30000,'人次')
  threshold('本市新线承诺投资',end.budget,210,'亿元',true)
 }else if(key==='mesh'){
  threshold('本市新增运营换乘站',end.joints-a.joints,4,'座')
  threshold('本市新增独立回路',end.cycles-a.cycles,2,'个')
  threshold('最不利单站中断影响占比',end.critical,Math.max(.25,a.critical*.87),'比例',true)
  threshold('可比日进站净增',avg('entry')-a.entry,12000,'人次')
 }else if(key==='efficient'){
  threshold('单位成本较开局降低',1-avg('perKm')/Math.max(1e-9,a.perKm),.06,'比例')
  threshold('可比进站量保留率',avg('entry')/Math.max(1,a.entry),.97,'比例')
  threshold('本城出行满足率',avg('satisfaction'),Math.min(.99,a.satisfaction),'比例')
 }else if(key==='frontier'){
  threshold('新增运营城市',end.cities-a.cities,3,'城')
  threshold('集团新增通车项目',end.built-a.built,3,'条')
  threshold('期末贷款 / 年化收入',end.debt/Math.max(1,end.annual),.65,'比例',true)
 }else{
  threshold('期间投资净收益',end.gain-a.gain,2,'亿元')
  threshold('月均在投本金',sum(data,x=>x.held)/data.length,30,'亿元')
  threshold('新增通车项目',end.built-a.built,1,'条')
  threshold('扣除借款及工程承诺后净资金增长',end.funded-a.funded,0,'亿元')
 }
 threshold('应急融资',m.bailouts,0,'次',true)
 const success=rules.every(r=>r.pass)
 const gold=key==='relay'&&success&&end.budget<=150+1e-8&&avg('entry')-a.entry>=50000
 return {rules,left,passed:rules.filter(r=>r.pass).length,success,gold}
}
function closeCampaign(abandoned=false){
 const m=g.mission
 if(!m)return
 const score=campaignMetrics(m)
 g.honors.unshift({...m,abandoned,finished:g.month})
 g.honors.length=Math.min(8,g.honors.length)
 g.mission=null
 eventLog(campaigns[m.key].name+' · '+(abandoned?'提前结束':score.success?'达标':'未达标')+'，完成 '+score.passed+' / '+score.rules.length+' 项')
}
function campaignStep(emergency){
 const m=g.mission
 if(!m||scenarioAssumptions)return
 if(emergency)m.bailouts++
 m.samples.push(companySample(m.k))
 if(m.samples.length>=campaigns[m.key].months)closeCampaign()
}
function missionTile(compact=false){
 const m=g.mission||g.honors[0]
 if(!m)return compact?'':action('选择经营目标','missionDesk()')
 const s=campaignMetrics(m),a=campaigns[m.key]
 const title=g.mission?'还剩 '+s.left+' 个月':m.abandoned?'已结束':s.gold?'金章达成':s.success?'已达标':'查看复盘'
 return `<button class="missionTile" onclick="missionDesk()"><span><b>${a.name} · ${s.passed}/${s.rules.length}</b><small>${title}</small></span>${bar(s.passed/s.rules.length,'#0c877a')}${ico('next',16)}</button>`
}
function missionSheet(m){
 const a=campaigns[m.key],s=campaignMetrics(m)
 const render=(v,u)=>u==='亿元'?money(v,2):u==='比例'?ratio(v,2):num(v)+' '+u
 const status=m.preview?'目标预览':m.abandoned?'提前结束':m===g.mission?'还剩 '+s.left+' 个月':s.success?'全部达标':'未全部达标'
 const items=s.rules.map(t=>`<div class="target"><div class="flex"><b>${t.label}</b>${tag(t.pass?'达标':'未达标')}</div>
 <small>${render(t.v,t.unit)}　目标 ${t.limit?'≤':'≥'} ${render(t.n,t.unit)}</small></div>`).join('')
 const guide='客流、单位成本和满足率用最近三次月初快照平均，少于三次按已有月份算。进站量除以全网需求系数，单位成本乘回同一系数，近似扣除季节、景气和长期需求趋势。线路成本与人公里按关联交路统计。'
 const finance='投资收益扣除交易费，包含已实现价差、估值变动、股息、债息和联营权益。净资金为现金及投资估值减贷款本金和全部工程尾款。'
 return `<div class="banner"><small>${a.scope?esc(cn(m.k)):'全域'} · ${dateOf(m.month)} 至 ${dateOf(m.finished??(m.month+a.months))}</small><b>${a.name} · ${status}</b><small>当前满足 ${s.passed} / ${s.rules.length} 项</small></div>`+
  items+group('如何核算',`<p>${m.key==='relay'?'原有站对只计入六条起始线路的 30 座外围站。最不利情形按本市运营网任意一站停运后失联的站对数占原可达站对数的比例计算。日进站按最近三个月扣除市场变化后的均值计算。新线按所有涉及澜桥的新项目全价及赶工附加费计，含在建，站区与调度另计。全部达标且投资不超过 150 亿、日增进站不少于 5 万可获金章。':m.key==='mesh'?'只看本市运营线。共站换乘按不同线路统计，基础线网的同名交路合并。独立回路按区间数减站数加相互独立的网络数计算。最不利单站中断影响占比为中断造成的最大失联站对数除以全市原可达站对数，失联数不计中断站自身。目标是压到 25% 以下，开局依赖较重时至少相对下降 13%。进站量按最近三个月扣除全网需求变化的均值计。':a.scope?guide:m.key==='treasury'?finance:'按群岛城市的实际通车覆盖计算。跨城线按一个开通项目统计。'}授予目标前已经开工、在考核期内投运的项目也计入。月结后、下一轮托管前记录，期满时判定。</p>`)
}
function missionDesk(){
 play(false)
 const m=g.mission
 const recent=g.honors.map((h,i)=>group(dateOf(h.finished)+' · '+campaigns[h.key].name+' · '+(h.abandoned?'中止':campaignMetrics(h).success?'达标':'未达标'),missionSheet(h))).join('')
 let body=''
 if(m){
  const a=campaigns[m.key],cmd=(a.scope&&g.city!==m.k?"go('"+m.k+"');":'')+a.go
  body=missionSheet(m)+'<div class="flex">'+btn('提前结束','abandonMission()','light grow')+btn(a.action,'modal.close();'+cmd,'gold grow')+'</div>'
 }else{
  body=note('自选一项挑战，期满查看成绩。挑战不会发放额外现金、代替你做决策或改变托管设置。','blue')+
   '<div class="cardgrid">'+Object.entries(campaigns).filter(([key])=>key!=='relay').map(([key,a])=>`<article class="scheme">
    <div class="flex"><b>${a.name}</b>${tag(a.months+' 个月')}</div><p>${a.scope?esc(cn(g.city)):'全域'} · ${a.about}</p>
    ${key==='efficient'&&!localStops[g.city]?.size?'<small>本城通车后可选</small>':btn('查看目标',"previewMission('"+key+"')",'light wide')}</article>`).join('')+'</div>'
 }
 dlg('经营目标',body+(recent?'<h3>往期复盘</h3>'+recent:''),true)
}
function previewMission(key){
 const sim={key,k:g.city,preview:true,month:g.month,samples:[],base:companySample(g.city,key),bailouts:0}
 dlg('目标预览',missionSheet(sim)+'<div class="flex">'+btn('返回','missionDesk()','light grow')+btn('接受目标',"takeMission('"+key+"')",'gold grow')+'</div>')
}
function takeMission(key){
 if(!beginCampaign(key))return toast('当前无法开启此目标')
 save();if(scene==='home')renderHome(true);missionDesk()
}
function abandonMission(){
 dlg('提前结束目标',note('本期将记为中止。资产、工程和托管设置都会保留。')+'<div class="flex">'+btn('继续挑战','missionDesk()','light grow')+btn('确认结束','finishEarly()','gold grow')+'</div>')
}
function finishEarly(){
 closeCampaign(true);save();if(scene==='home')renderHome(true);missionDesk()
}
