'use strict'
// Compare opening timetables on a fully connected package, including
// redistribution on other lines. Only the selected draft may be changed.
const ServicePlan=(()=>{
 function valid(op){
  return Number.isInteger(op.peak)&&op.peak>=2&&op.peak<=30&&Number.isInteger(op.gap)&&op.gap>=op.peak&&op.gap<=40&&
   Number.isInteger(op.cars)&&op.cars>=2&&op.cars<=12&&op.cars%2===0
 }
 const key=op=>[op.peak,op.gap,op.cars].join('/')
 function picks(op){
  const rows=[],seen=new Set()
  function add(label,peak=op.peak,gap=op.gap,cars=op.cars){
   const test={...op,peak,gap,cars}
   if(!seen.has(key(test))&&valid(test)){
    rows.push({label,op:test});seen.add(key(test))
   }
  }
  add('原方案')
  add('高峰加密',op.peak-1)
  add('平峰加密',op.peak,Math.max(op.peak,op.gap-2))
  add('加长编组',op.peak,op.gap,op.cars+2)
  const peak=Math.max(2,Math.floor(op.peak*.7)),gap=Math.max(peak,Math.round(op.gap*.7))
  add('全天加密',peak,gap)
  add('短编密发',peak,gap,op.cars-2)
  add('节省配车',op.peak+1,Math.max(op.peak+1,op.gap+1))
  return rows
 }
 function study(c,items,index,p=null){
  const chosen=items[index],drafts=items.map(t=>t.d),k=c.k,op=chosen.d.op
  const cost=sum(items,t=>t.e.cost),area=planningArea([{k}]),offset=L.length+area.selected.length
  const base=expansionWorld(area.cities,area.selected,false,nets=>({
   demand:p?Resilience.capture(k,nets):null,normal:Rail.run(nets,g.month,false,true).tot}))
  const cache=new Map()
  function test(values){
   const {peak,gap,cars}=values
   if(!valid({peak,gap,cars}))return {issue:'请选 2 至 12 节偶数编组，高峰间隔 2 至 30 分钟，平峰不短于高峰且至多 40 分钟'}
   const t={...op,peak,gap,cars}
   if(cache.has(key(t)))return cache.get(key(t))
   const d={...chosen.d,op:t},e=withPlanned(drafts.slice(0,index),()=>estimate(d))
   const plans=drafts.slice();plans[index]=d
   const assessed=expansionWorld(area.cities,area.selected.concat(plans),false,nets=>{
    const failed=base.demand?.riders?Resilience.reassignFixed(base.demand,nets,p):null
    const result=Rail.run(nets,g.month,true,true)
    const line=result.lines[offset+index],tot=result.tot
    const active=failed?.over.find(x=>x.id===offset+index)
    const net=tot.operation-base.normal.operation
    const out={op:t,e,cost:cost+e.cost-chosen.e.cost,net,active,board:line.pax,
     tickets:tot.tickets,lease:tot.lease,service:tot.subsidy,operating:tot.cost,power:tot.energy,
     entries:tot.entries-base.normal.entries,denied:tot.denied,high:line.peakLoad,off:line.offLoad,
     riders:tot.entries,failed,wait:line.wait,peakCap:line.peakCap,offCap:line.offCap,
     trips:line.peakTrips+line.offTrips,bottleneck:line.bottleneck,forecast:line.net}
    return out
   })
   const limit=Math.min(c.budget,freeCapital(c.reserve))
   assessed.problem=assessed.cost>limit+1e-7?'超过本次授权或现金上限 '+(assessed.cost-limit).toFixed(2)+' 亿':''
   cache.set(key(t),assessed)
   return assessed
  }
  const anchor=test(op)
  return {test,index,c,items,k,p,offset,op,anchor,options:picks(op)}
 }
 function replace(info,result){
  if(result.issue||result.problem)return {issue:result.issue||result.problem}
  const {items,index,c}=info,copy=items.slice(0,index)
  for(let i=index;i<items.length;i++){
   const old=items[i],d={...old.d,op:{...old.d.op}}
   if(i===index)Object.assign(d.op,{peak:result.op.peak,gap:result.op.gap,cars:result.op.cars})
   const item=withPlanned(copy.map(v=>v.d),()=>{
    const issue=buildIssue(d)||conflict(d)?.why
    if(issue)return {issue}
    const e=estimate(d),f=forecastPlan(d)
    d.forecast={month:g.month,net:f.net,riders:f.riders,board:f.board,direct:f.direct}
    return {...old,d,e,f,sizing:null,choices:[]}
   })
   if(item.issue)return item
   copy.push(item)
  }
  const issue=validateBatch(c,copy)
  if(issue)return {issue}
  if(Math.abs(sum(copy,t=>t.f.net)-result.net)>.00001||Math.abs(sum(copy,t=>t.e.cost)-result.cost)>.00001||
   Math.abs(sum(copy,t=>t.f.riders)-result.entries)>.02)return {issue:'市场或走向已变化，请重新试算'}
  return {items:copy}
 }
 return {study,picks,key,replace,valid}
})()

const ServiceDesk=(()=>{
 let desk=null,backup=null
 const fmt=n=>Math.round(n).toLocaleString('zh-CN')
 const signMoney=v=>(v>0?'+':'')+Math.round(v*10000).toLocaleString('zh-CN')+' 万'
 const service=o=>o.peak+' / '+o.gap+' 分 · '+o.cars+' 节'
 const equal=(a,b)=>ServicePlan.key(a)===ServicePlan.key(b)
 function accessible(c,items){
  return !c.fromNotebook&&!c.region&&!isPhased()&&items.length&&items.every(x=>x.k===c.k&&x.d.points.every(q=>q.k===c.k)&&ServicePlan.valid(x.d.op))
 }
 function button(c,items){
  if(!accessible(c,items))return ''
  return '<div class="opening-tools">'+btn('比选开通班次','ServiceDesk.open()','light grow')+
   (backup&&backup.accepted===items?btn('撤销班次调整','ServiceDesk.undo()','link grow'):'')+'</div>'
 }
 function fresh(){
  return desk&&desk.items===pack&&desk.c===planOptions&&packMonth===g.month&&desk.state===JSON.stringify(g)
 }
 function open(index=0,p=null){
  play(false)
  if(!accessible(planOptions,pack)||packMonth!==g.month)return toast('请重新打开同城联审')
  desk={items:pack,c:planOptions,p,state:JSON.stringify(g)}
  load(index)
 }
 function goBack(){
  if(desk.p)RiskDesk.reopen(desk.p)
  else showPack()
 }
 async function load(index){
  if(!fresh())return toast('进度已更新，请重新打开联审')
  const token=desk
  dlg('比选开通班次','<div id="serviceProgress"></div>'+btn(desk.p?'返回体检':'返回联审','ServiceDesk.goBack()','light wide'))
  const busy=$('serviceProgress')
  busy.innerHTML=bar(.1)+'<p>正在核对整网的客流、换乘和配车。</p>'
  await paintSoon()
  if(!busy.isConnected||!modal.open||token!==desk||!fresh())return
  const info=ServicePlan.study(desk.c,pack,index,desk.p)
  const rows=[]
  for(const [i,r] of info.options.entries()){
   busy.innerHTML=bar((i+1)/info.options.length)+'<p>复核第 '+(i+1)+' 档 · '+esc(r.label)+'</p>'
   await paintSoon()
   if(!busy.isConnected||!modal.open||token!==desk||!fresh())return
   rows.push({name:r.label,...info.test(r.op)})
  }
  Object.assign(desk,{info,rows})
  const fields=pack.map((t,i)=>`<option value="${i}" ${i===index?'selected':''}>${esc(t.d.name)}　·　${esc(t.d.points[0].n)} — ${esc(t.d.points.at(-1).n)}</option>`).join('')
  dlg('比选开通班次',`<section class="service-plan">
   <label class="field">选择要调整的拟建线<select id="serviceLine" onchange="ServiceDesk.load(+this.value)">${fields}</select></label>
   <p>${desk.p?'模拟 '+esc(desk.p.n)+' 停运一天。断路和运力不足分开计算。':'整批线路同时通车，客流达到稳定期。'} 改动仅限所选线路，其余线路保持班次并重新分配客流。</p>
   <div id="serviceRows"></div>
   <details class="custom-service"><summary>自定编组和发车间隔</summary><div class="service-fields">
    ${formNumber('高峰（分）','svcPeak',info.op.peak,2,30)}
    ${formNumber('平峰（分）','svcGap',info.op.gap,2,40)}
    ${formNumber('编组（节）','svcCars',info.op.cars,2,12,2)}</div>
    ${btn('试算这组班次','ServiceDesk.custom()','light wide')}</details>
   <div id="svcCompared"></div>
   <div class="stickybar">${btn(desk.p?'返回体检':'返回联审','ServiceDesk.goBack()')}<button class="btn gold grow" id="adoptSvc" onclick="ServiceDesk.apply()">带入联审</button></div>
   </section>`,true)
  const top=rows.slice().sort((a,b)=>Number(!!a.problem)-Number(!!b.problem)||(desk.p?(a.failed?.capacity||0)-(b.failed?.capacity||0):0)||b.net-a.net)[0]
  choose(rows.indexOf(top))
 }

 function choose(i){
  const {info,rows,p}=desk,base=info.anchor,t=rows[i],disrupt=!!t.failed
  desk.selected=i
  const changed=!equal(base.op,t.op)
  const label=disrupt?'运力不足':'本线负荷'
  const format=r=>disrupt?fmt(r.failed.capacity)+' 人次':pct(Math.max(r.high,r.off))
  $('serviceRows').innerHTML=`<div class="svc-row"><span>方案 · 高峰 / 平峰</span><span>整批投资</span><span>月净增益</span><span>${label}</span></div>`+
   rows.map((r,j)=>`<button class="svc-row" aria-pressed="${j===i}" onclick="ServiceDesk.choose(${j})">
    <span><b>${r.name}</b>${r.problem?'<em>超额</em>':''}<small>${service(r.op)}</small></span>
    <span>${money(r.cost,2)}</span><b>${profit(r.net)}</b><span>${format(r)}</span></button>`).join('')
  const change=(k,fn=fmt,unit='')=>fn(base[k])+unit+' → '+fn(t[k])+unit
  const stress=(k,u=' 人次')=>fmt(base.failed[k])+u+' → '+fmt(t.failed[k])+u
  const calc=r=>r.e.rollingStock+' 节'
  const detail=disrupt?`<div><h3>${esc(p.n)} 停运 · 原有出行</h3>
   ${line('运力或闸机不足',stress('capacity'))}
   ${line('途中断路',stress('cut'))}
   ${line('多耗时 ≥ 10 分钟',stress('long'))}
   ${line('损失原票款',stress('exposure',' 元'))}
   ${line('超负荷区间或站厅',base.failed.over.length+' → '+t.failed.over.length+' 处')}
   <p>${t.active?'本线 '+esc(t.active.title)+' 负荷达 '+pct(t.active.ratio)+'。':''}固定原网 ${fmt(t.failed.riders)} 人次。${fmt(t.failed.endpoint)} 人次的起终点停运，增加运力也无法恢复。</p></div>`:''
  const finances=`<div><h3>正常运营 · 整批相对原方案</h3>
   ${line('工程投资变化',signMoney(t.cost-base.cost))}
   ${line('日进站变化',signed(t.entries-base.entries))}
   ${line('月票款变化',profit(t.tickets-base.tickets))}
   ${line('商业及补偿变化',profit(t.lease+t.service-base.lease-base.service))}
   ${line('运营成本节省',profit(base.operating-t.operating))}
   ${line('每月净额变化',profit(t.net-base.net))}</div>`
  const settings=`<div><h3>${esc(info.items[info.index].d.name)} · 开通配置</h3>
   ${line('配车总数',calc(base)+' → '+calc(t))}
   ${line('购车金额',money(base.e.breakdown.fleet,2)+' → '+money(t.e.breakdown.fleet,2))}
   ${line('每日双向班次',change('trips',fmt,' 班'))}
   ${line('高峰最大负荷',change('high',pct))}
   ${line('平峰最大负荷',change('off',pct))}
   ${line('平均候车',change('wait',n=>n.toFixed(1),' 分'))}</div>`
  $('svcCompared').innerHTML=(t.problem?note(t.problem):'')+
   `<div class="svc-cards">${detail}${finances}${disrupt?'':settings}</div>`+
   (disrupt?group('配车、购车和正常负荷',settings):'')+
   '<p>月净增益以本批全部线路开通前为基准，已计入票款分流、服务补偿和能耗，不含折旧、融资与工程还款。带入联审后仍需批准才开工。</p>'
  $('adoptSvc').disabled=!!t.problem||!changed
  $('adoptSvc').textContent=t.problem?'超出额度':changed?'带入联审':'当前班次'
 }
 function custom(){
  for(const el of modal.querySelectorAll('.service-fields input'))if(!el.reportValidity())return
  if(!fresh())return toast('进度已变化')
  const {rows,info}=desk
  const result=info.test({peak:+$('svcPeak').value,gap:+$('svcGap').value,cars:+$('svcCars').value})
  if(result.issue)return toast(result.issue)
  let i=rows.findIndex(r=>equal(r.op,result.op))
  if(i===-1){i=info.options.length;rows[i]={...result,name:'自定'}}
  choose(i)
 }
 function apply(){
  if(!fresh())return toast('进度或方案已变化，请重新联审')
  const {info,rows,selected}=desk,t=rows[selected]
  if(t.problem||equal(t.op,info.op))return
  const result=ServicePlan.replace(info,t)
  if(result.issue)return toast(result.issue)
  const keep=backup?.accepted===pack?backup.prior:pack
  backup={prior:keep,accepted:result.items,state:JSON.stringify(g)}
  pack=result.items
  showPack();toast('班次已带入联审，尚未付款')
 }
 function undo(){
  if(backup?.accepted!==pack||packMonth!==g.month||backup.state!==JSON.stringify(g))return toast('方案已变化，请重新联审')
  pack=backup.prior;backup=null;showPack()
 }
 return {open,accessible,button,load,goBack,choose,custom,apply,undo}
})()

