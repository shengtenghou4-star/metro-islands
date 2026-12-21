'use strict'
// Lists of actual operating counterfactuals. Opening the comparison has
// no effect on the service, time, simulation RNG or capital commitments.
function serviceVariants(l,manual=null){
 const o=l.op,results=[],used=new Set()
 const key=op=>Object.keys(o).map(k=>op[k]).join('/')
 used.add(key(o))
 function add(name,patch,why){
  const op={...o,...patch}
  op.gap=Math.max(op.gap,op.peak)
  if(used.has(key(op)))return
  used.add(key(op))
  results.push({name,op,why})
 }
 if(manual)add('当前滑块方案',manual,'保留你正在试算的参数')
 add('现有车辆调班',Rail.proposal(l,o,'balance'),'保持目前的票制、驾驶和设备')
 add('服务优先试排',Rail.proposal(l,o,'service'),'优先为满载区间留出运力')
 add('高峰加密',{peak:Math.max(2,o.peak-Math.ceil(o.peak*.2))},'缩短高峰候车，可能需要购车')
 add('加长编组',{cars:Math.min(12,o.cars+2)},'增加每列车容量，检查站台长度')
 add('平峰减班',{gap:Math.min(40,o.gap+Math.max(1,Math.round(o.gap*.18)))},'降低行车成本，检查平峰流失')
 add('延长服务',{hours:Math.min(24,o.hours+2)},'早开晚收，增开平峰列车')
 add('通勤优惠',{pass:Math.min(40,o.pass+10)},'仅高峰票价优惠增加 10 个百分点')
 add('普遍降价',{fare:Math.max(1,Math.min(o.fare-1,Math.round(o.fare*.85)))},'下调标价，观察新增乘客能否抵消降价')
 add('提高票价',{fare:Math.min(fareLimit(l.type),Math.max(o.fare+1,Math.round(o.fare*1.15)))},'考虑流失乘客及公共服务补偿的变化')
 add('节能行车',{drive:0},'以旅时换电费，注意车底周转')
 add('制动回收',{regen:true},'加装回收装置，降低牵引用电')
 add('自动驾驶',{auto:true},'减少行车人力，保留站务与检修支出')
 return results
}
function serviceCase(l,v){
 const r=Rail.trial(l,v.op)
 return {...v,cost:opCapex(l,v.op),months:0,net:r.effect,riders:r.change,relief:r.denied,energy:r.energy,support:r.support,
  after:r.p.load,before:l.p.load,wait:r.p.wait,own:r.p.net-l.p.net}
}
function stationCase(i,key){
 const w=civilWorks[key],q=siteQuote(i,key)
 if(q.why)return null
 const r=stationChange(i,key)
 const f=r.flow,t=stationStats[i]
 return {name:w.name,why:w.why,key,months:w.months,cost:q.cost,net:r.delta,riders:r.riders,relief:r.denied,energy:r.energy,
  support:r.service,before:t.load,after:f.load,walk:f.walk,entered:f.entry-t.entry,land:w.land}
}
function decisionValue(v){
 // Ten-year NPV, effective annual discount of 4%, no residual value.
 const rate=1.04**(1/12)-1,discount=1/(1+rate)
 const monthly=v.net*365.2425/(12*Rail.climate(g.month).days)
 return -v.cost+monthly*(discount**v.months-discount**120)/rate
}
const sortLabels={worth:'十年净现值',riders:'增加进站',relief:'减少滞留',net:'月净增益',energy:'节省电费'}
function sortChoices(arr,by){
 const value=v=>by==='worth'?decisionValue(v):v[by]
 return [...arr].sort((a,b)=>value(b)-value(a)||a.cost-b.cost)
}
let comparison=null
async function compareOperations(){
 const l=L[selected]
 if(!l||scene!=='line')return
 const variants=serviceVariants(l,opTemp)
 await compareScenarios('line',l.id,l.name,variants,v=>serviceCase(l,v))
}
async function compareImprovements(){
 const sid=selected
 if(!stationStats[sid]||scene!=='stop')return
 const options=Object.keys(civilWorks).filter(key=>!siteQuote(sid,key).why)
 if(!options.length)return toast('本站暂无可以开工的项目')
 await compareScenarios('stop',sid,S[sid][0],options,key=>stationCase(sid,key))
}
async function compareScenarios(kind,id,name,options,test){
 play(false)
 const token=++requestId,items=[]
 dlg('正在比较 · '+esc(name),'<div id="compareProgress"></div><p>逐项重算受影响线网的换乘、收入和拥挤。关闭可停止。</p>')
 for(let j=0;j<options.length;j++){
  if(!modal.open||!$('compareProgress')||requestId!==token)return
  $('compareProgress').innerHTML=line('评估方案',j+1+' / '+options.length)+bar(j/options.length)
  await paintSoon()
  if(!modal.open||!$('compareProgress')||requestId!==token)return
  const r=test(options[j])
  if(r)items.push(r)
 }
 comparison={kind,id,name,items,stamp:g.month}
 showComparison()
}
function showComparison(by='worth'){
 const c=comparison,isLine=c.kind==='line'
 const best=sortChoices(c.items,by),f=best[0]
 const baseline=isLine?L[c.id].p:stationStats[c.id]
 const desc=isLine?'已生效调度':'本站当前状态'
 const detail=isLine?'现有 '+baseline.op.cars+' 节 · 高峰 / 平峰 '+baseline.op.peak+' / '+baseline.op.gap+' 分 · '+baseline.op.fare+' 元':'站厅负荷 '+pct(baseline.load)+' · 进站 '+num(baseline.entry)+' 人次 / 日'
 const cards=best.map((v,i)=>{
  const net=decisionValue(v),payback=v.net>0?(v.months/12+v.cost/(v.net*12)).toFixed(1):null
  const actionId=c.items.indexOf(v)
  return `<article class="scheme compact">
   <div class="flex"><b>${i+1}　${esc(v.name)}</b>${tag(v.cost?money(v.cost,2):'无需投资')}</div>
   <p>${esc(v.why)}</p>
   ${isLine?'<small>高峰 / 平峰 '+v.op.peak+' / '+v.op.gap+' 分 · '+v.op.cars+' 节 · '+v.op.fare+' 元 · '+v.op.hours+' 小时</small>':'<small>工期 '+v.months+' 月 · 占用地块 '+v.land+'</small>'}
   ${stat([['全网月增益',profit(v.net)],['新增进站 / 日',delta(v.riders)],['十年净现值',profit(net)],['少滞留 / 日',delta(v.relief)]])}
   ${line(isLine?'最紧区间':'站厅负荷',pct(v.before)+' → '+pct(v.after))}
   ${group('收益依据',line('公共服务补偿变化',profit(v.support))+line(isLine?'全网牵引电费节省':'本站电费节省',profit(v.energy))+
    (isLine?line('本线月净增益',profit(v.own))+line('其他线路合计',profit(v.net-v.own))+line('候车时间',v.wait.toFixed(1)+' 分钟'):line('本站进站变化 / 日',delta(v.entered))+line('换乘步行',v.walk.toFixed(1)+' 分钟'))+
    (v.cost?line('静态回收期',payback?payback+' 年':'未能回收'):''))}
   ${btn(isLine?'带入调度试算':'查看改造详情','useScenario('+actionId+')',i?'light wide':'ink wide')}
  </article>`
 }).join('')
 const controls=Object.entries(sortLabels).map(([key,n])=>`<button class="btn ${by===key?'ink':'light'}" onclick="showComparison('${key}')">${n}</button>`).join('')
 const lead=by==='worth'&&decisionValue(f)<=0?'十年内没有正净现值方案，保留现状也可行。':'按'+sortLabels[by]+'排序。排序首位为'+esc(f.name)+'。'
 dlg(esc(c.name)+' · '+(isLine?'调度':'改造')+'比选',
  `<div class="callout"><small>对照组 · ${desc}</small><b>${detail}</b><p>${lead}</p></div><div class="sortbuttons">${controls}</div>`+
  group('如何读这张表','<p>各项均与目前已投用的配置单独对照，未叠加在建和其他方案。十年净现值按当月运营换算平均日，扣除首次投资，在施工结束后开始收益，年折现率 4%，无残值、融资和市场变化。少滞留是原先未能出行的人次减去方案实施后的未满足人次，需求减少也可令此值上升，请同时看进站变化。</p>')+
  '<div class="cardgrid">'+cards+'</div>'+btn('保留现状','modal.close()','light wide'),true)
}
function useScenario(index){
 const c=comparison
 if(!c||c.stamp!==g.month||selected!==c.id||scene!==c.kind)return toast('现状已变化，请重新比较')
 const v=c.items[index]
 if(c.kind==='stop')return siteDetail(c.id,v.key)
 opTemp={...v.op};modal.close();openLine(c.id,false,0,true)
 toast('已带入方案。点击应用调度后生效。')
}
