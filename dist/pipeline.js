'use strict'
// Finite construction mandates. Each entry remains a saved drawing until
// an ordinary batch approval commits. No automatic route substitutions.
const Pipeline=(()=>{
 let desk=null
 const selected=id=>g.notebook.find(v=>v.id===id)
 const immutable=r=>JSON.stringify(blueprint(r.d))
 const remaining=a=>a.queue.pending.length
 function mismatch(a){
  for(const x of a.queue.pending){
   const saved=selected(x.id)
   if(!saved||immutable(saved)!==immutable(x))
    return x.d.name+' 的草案已移除或修改，请重新选线授权'
  }
  return ''
 }
 function order(k,choices){
  // All projects touch the active/committed network in approval order.
  // Resolve missing links first, retaining the player's order on ties.
  const graph=Mesh.graph(k),list=choices.slice(),ranked=[]
  while(list.length){
   const i=!graph.nodes.length?0:list.findIndex(x=>x.d.points.some(p=>graph.lookup(p)))
   if(i===-1)return {issue:list[0].d.name+' 缺少接入点，请同时选择联络线或先以普通联审开工'}
   const [next]=list.splice(i,1)
   ranked.push(next);graph.add(next.d)
  }
  return {ranked}
 }
 function quote(ids){
  if(!Array.isArray(ids)||!ids.length||ids.length>6||unique(ids).length!==ids.length)return {issue:'请选择 1 至 6 条不同的草案'}
  const list=ids.map(selected)
  if(list.some(x=>!x||!validDrawing(x.d)))return {issue:'找不到所选草案'}
  const k=list[0].d.points[0].k
  if(list.some(x=>x.d.points.some(p=>p.k!==k)))return {issue:'指定线路托管限单个城市，请改用联审或分城市勾选'}
  const sorted=order(k,list)
  if(sorted.issue)return sorted
  const result=reviewDrawingSet(sorted.ranked)
  if(result.issue)return result
  const items=result.items,amount=sum(items,x=>x.e.cost)
  const land=sum(items,x=>x.e.breakdown.land*(x.d.fast?1.22:1))
  return {k,items,amount,land,ids:sorted.ranked.map(x=>x.id),pending:sorted.ranked.map((x,i)=>({id:x.id,d:blueprint(x.d),quote:items[i].e.cost}))}
 }
 function create(info,{budget,reserve,cap,batch,interval,duration,floor=null}){
  const whole=(n,hi)=>Number.isInteger(n)&&n>=1&&n<=hi
  const money=x=>Number.isFinite(x)&&x>=0&&x<=1e6
  if(info.issue)return info
  if(!money(budget)||!money(reserve)||!whole(cap,12)||!whole(batch,6)||!whole(interval,36)||!whole(duration,120)||duration<=1||
   floor!==null&&(!Number.isFinite(floor)||floor< -100||floor>100))return {issue:'请检查工期、现金底线和授权上限'}
  if(budget<info.amount-1e-7)return {issue:'总额低于当前整批核价。可减少条数或提高授权。'}
  if(batch>cap)return {issue:'每轮条数不能超过全网在建上限'}
  const current=quote(info.ids)
  if(current.issue)return current
  if(JSON.stringify(current.pending)!==JSON.stringify(info.pending))return {issue:'草案或造价已变化，请重新选择'}
  const queue={pending:current.pending,batch,floor,initial:current.pending.length}
  return {value:mandate({...policyDefaults(info.k),build:true,ops:false,park:false,works:false,stationFund:false,scope:0,topup:0,
    duration,budget,reserve,cap,interval,queue})}
 }
 function stop(a,reason){
  a.active=false
  logDecision('指定线路托管暂停。'+reason)
 }
 function run(a,available){
  const q=a.queue
  if(!remaining(a))return stop(a,'全部指定线路均已开工')
  const changed=mismatch(a)
  if(changed)return stop(a,changed)
  const n=Math.min(q.batch,a.cap-g.jobs.length,remaining(a))
  if(n<=0)return logDecision('全网已有 '+g.jobs.length+' 条在建，等待施工名额')
  const list=q.pending.slice(0,n),ordered=order(a.k,list)
  if(ordered.issue||ordered.ranked.some((r,i)=>r.id!==list[i].id))
   return stop(a,ordered.issue||'线网已变化，原顺序无法接入')
  const review=reviewDrawingSet(list)
  if(review.issue)return stop(a,review.issue)
  // Don't skip an unaffordable link. If the whole batch fails a cash or
  // income test, try smaller prefixes, from largest to smallest.
  const c={...a,budget:available}
  let reason=''
  for(let size=n;size>0;size--){
   const items=review.items.slice(0,size),cost=sum(items,x=>x.e.cost),net=sum(items,x=>x.f.net)
   if(cost>a.budget-a.spent+1e-7){reason='剩余授权不足，建议重新核价后授权';continue}
   if(cost>available+1e-7){reason='预留现金和全部尾款后暂时不足，等待下轮';continue}
   if(q.floor!==null&&net<q.floor-1e-9){
    reason='本轮预计月净增益 '+Math.round(net*1e4)+' 万，低于 '+Math.round(q.floor*1e4)+' 万门槛';continue
   }
   const issue=approveBatch(c,items,true)
   if(issue)return stop(a,issue)
   const done=new Set(q.pending.splice(0,size).map(r=>r.id))
   g.notebook=g.notebook.filter(x=>!done.has(x.id))
   a.count+=size;a.spent+=cost
   if(!remaining(a))a.active=false
   const label=items.map(x=>x.d.name).join('、')
   logDecision('按指定顺序开工 '+size+' 条 · '+label+'，预计月经营净增益 '+Math.round(net*1e4)+' 万。'+
    (remaining(a)?'待建 '+remaining(a)+' 条':'全部指定线路已开工，托管结束'),cost)
   return
  }
  logDecision(reason)
 }
 function pauseOnEdit(id){
  const a=g.delegation
  if(!a?.active||!a.queue?.pending.some(r=>r.id===id))return
  const reason=mismatch(a)
  if(reason)stop(a,reason)
 }
 function scheduled(id){
  const a=g.delegation
  return a?.queue&&a.end>g.month&&a.queue.pending.some(r=>r.id===id)
 }
 function panel(a){
  const q=a.queue,remainingLines=remaining(a)
  const guard=financingGuard(),bad=mismatch(a),ended=a.end<=g.month,amount=Math.max(0,a.budget-a.spent)
  const state=!remainingLines?'全部指定线路已开工':ended?'授权已到期':a.active?'按计划托管中':'已暂停'
  const slots=clamp(a.cap-g.jobs.length,0,q.batch)
  const lines=q.pending.map((x,i)=>`<div class="pipeline-line">
    <i class="dot" style="--c:${x.d.color}"></i><div><b>${a.count+i+1}. ${esc(x.d.name)}</b>
    <small>${pointName(x.d.points[0].n,x.d.points.at(-1).n)} · ${x.d.points.length} 站</small></div>
    <span>${money(x.quote,2)}<small>${a.active&&i<slots?'下轮复核':'等待'}</small></span></div>`).join('')
  const steps=[['剩余授权',money(amount,2)],['已承诺工程',money(a.spent,2)],['指定线路开工',a.count+' / '+q.initial+' 条'],['全网在建',g.jobs.length+' / '+a.cap+' 条']]
  dlg('指定线路托管 · '+esc(cn(a.k)),`<div class="banner"><small>每 ${a.interval} 个月复核 · 每轮最多 ${q.batch} 条</small>
   <b>${state}</b><small>${dateOf(a.start)} 至 ${dateOf(a.end)}　${a.active?'下次 '+dateOf(a.next):''}</small></div>`+
   stat(steps)+line('现金底线',money(a.reserve,2))+line(a.active?'可用于指定线路':'当前可执行额度',money(a.active?Math.max(0,Math.min(amount,freeCapital(a.reserve))):0,2))+
   line('每批月净增益下限',q.floor===null?'不限制':Math.round(q.floor*1e4)+' 万')+
   (bad?note(esc(bad)):guard.why?note(guard.why+'，暂不新增工程。'):'')+
   (lines?'<h3>待建次序 · 授权时估价</h3>'+lines:'')+
   '<p>每轮按届时的站点、市场和造价复核。资金不足会缩小本批或等候，不更换路线、不自动借款、不代买证券。已开工的工程照常施工。</p>'+
   '<div class="flex">'+(remainingLines&&!ended&&!bad?btn(a.active?'暂停托管':'恢复托管','switchMandate()','ink grow'):'')+
   (remainingLines&&!bad?btn('调整此队列','Pipeline.revise()','light grow'):'')+
   btn('改用常规托管','editMandate()','light grow')+'</div>'+
   (g.notebook.length?btn('前往方案库','drawingList()','light wide'):'')+
   (a.active?btn('推进一年并查看记录','modal.close();tick(12,true)','gold wide'):'')+
   '<h3>决策记录</h3>'+g.decisions.slice(0,24).map(z=>`<div class="decision"><small>${dateOf(z.month)} ${z.amount?' · '+money(z.amount,2):''}</small>${esc(z.why)}</div>`).join(''))
 }

 function fromLibrary(){
  const rs=$('drawingReserve')
  if(!rs.reportValidity())return
  const ids=[...modal.querySelectorAll('.chooseDrawing:checked')].map(el=>+el.value)
  open(ids,+rs.value)
 }
 function revise(){
  const a=g.delegation
  if(!a?.queue||!remaining(a))return
  open(a.queue.pending.map(x=>x.id),a.reserve,a)
 }
 function open(ids,reserve=500,current=null){
  play(false)
  const info=quote(ids)
  if(info.issue)return toast(info.issue)
  const {k,items,amount}=info,total=items.length,a=current
  const cap=a?.cap||Math.min(12,Math.max(3,g.jobs.length+Math.min(total,2)))
  const batch=Math.min(total,a?.queue.batch||2,cap)
  const authorization=Math.ceil((a?Math.max(amount,a.budget-a.spent):amount+info.land*.2)*100-1e-7)/100
  const model=Atlas.collect(k,items,true,'local')
  const map=Atlas.plate(model,{w:416,h:205,thumbnail:true,diagram:false,names:false})
  const rows=items.map(({d,e,f},i)=>`<div class="pipeline-line">
    <i class="dot" style="--c:${d.color}"></i><div><b>${i+1}. ${esc(d.name)}</b>
    <small>${pointName(d.points[0].n,d.points.at(-1).n)} · ${d.points.length} 站</small></div>
    <span>${money(e.cost,2)}<small>月增益 ${profit(f.net)}</small></span></div>`).join('')
  const replace=g.delegation&&g.delegation.end>g.month&&(!g.delegation.queue||remaining(g.delegation))
  desk={info,state:JSON.stringify(g)}
  const floor=a?.queue.floor
  dlg('指定线路托管 · '+esc(cn(k)),`<section class="pipeline">
   <div class="risk-hero"><figure>${map}<figcaption>彩色为指定项目 · 仅按下列顺序建设</figcaption></figure>
   <div><b>计划开工 ${total} 条</b>${line('工程总估价',money(amount,2))}${line('预计日增进站',signed(sum(items,x=>x.f.riders)))}
    ${line('预计月净增益',profit(sum(items,x=>x.f.net)))}${line('全网在建',g.jobs.length+' 条')}
    <p>按当前市场的稳定运营情况预估。授权时不扣款。</p></div></div>
   <h3>建设顺序</h3>${rows}
   <p>优先接入已通车或在建线路。仅复核这批草案，全部开工后停止，不自动借款或买入证券。暂停和到期不影响已开工项目。</p>
   <div class="two">
   ${formNumber('最多每轮开工（条）','queueBatch',batch,1,total)}
   ${formNumber('全网同时在建上限','queueCap',cap,1,12)}
   ${formSelect('复核间隔','queueInterval',[1,3,6,12],['每月','每季','每半年','每年'],a?.interval||3)}
   ${formSelect('托管期限','queueDuration',[12,36,60,120],['1 年','3 年','5 年','10 年'],a?.duration||36)}
   ${formNumber('累计工程授权（亿）','queueBudget',authorization,0,1e6,.01)}
   ${formNumber('最低预留现金（亿）','queueReserve',reserve,0,1e6,.01)}</div>
   <div class="two">
    ${formSelect('每轮收益要求','queueGuard',[0,1],['不限制经营增益','设定月净增益下限'],floor==null?0:1)}
    <div id="floorBox" ${floor==null?'hidden':''}>${formNumber('全网月净增益下限（万）','queueFloor',Math.round((floor??0)*1e4),-1e6,1e6)}</div></div>
   <p>当前估价中征地 ${money(info.land,2)}。可为地价波动留出额度，仅按开工时报价扣减。${a?'':'初始上限按征地费用上浮 20% 预填。'}</p>
   <div class="flex">${btn('按现价','Pipeline.buffer(0)','light grow')}${btn('征地加 20%','Pipeline.buffer(.2)','light grow')}${btn('征地加 50%','Pipeline.buffer(.5)','light grow')}</div>
   <p id="queueTiming"></p>
   ${replace?note('签署后将替换原托管及其剩余额度，原有在建项目和未选草案保留。'):''}
   ${group('开工门槛与限制','<p>下月首次复核，按指定间隔重算每批全网日进站和月经营净增益。适用现金、杠杆、利息与连续亏损风控。保留已承诺的全部尾款、现金底线和六个月预计经营亏损。若有收益下限，仅以本轮线路合计月经营净增益筛选，不含建设成本与融资。</p><p>指定线路不受常规托管自动选线的客流和回报门槛限制。授权按工程全价消耗，每批开工时付三成，余额按月结算。承诺额度或可用资金不足时缩小本批或等待。若修改、删除待建草案，原托管暂停，须重新授权。</p>')}
   <div class="stickybar queue-sign"><small id="queueSummary"></small>${btn('返回方案库','drawingList()')}${btn(replace?'替换授权并托管这 '+total+' 条':'只托管这 '+total+' 条','Pipeline.sign()','gold grow')}</div></section>`,true)
  for(const id of ['queueBatch','queueGuard','queueCap','queueInterval','queueDuration','queueReserve','queueBudget','queueFloor'])$(id).oninput=timing
  timing()
 }
 function buffer(v){
  $('queueBudget').value=Math.ceil((desk.info.amount+desk.info.land*v)*100-1e-7)/100
  timing()
 }
 function read(){
  const val=id=>+$(id).value
  return {budget:val('queueBudget'),reserve:val('queueReserve'),cap:val('queueCap'),interval:val('queueInterval'),
   duration:val('queueDuration'),batch:val('queueBatch'),floor:val('queueGuard')?val('queueFloor')/1e4:null}
 }
 function timing(){
  const c=read()
  $('floorBox').hidden=c.floor===null
  $('queueFloor').disabled=c.floor===null
  const n=Math.max(0,Math.min(c.batch,c.cap-g.jobs.length,desk.info.items.length))
  const soon=n?'若通过复核，首轮最多开工 '+n+' 条。':'现有在建数已到上限，需等待施工名额。'
  const rounds=Math.ceil((c.duration-1)/c.interval)
  const warning=rounds*Math.min(c.cap,c.batch)<desk.info.items.length?'按当前间隔和期限无法全部开工。':''
  $('queueSummary').textContent='上限 '+money(c.budget,2)+' · 储备 '+money(c.reserve,2)
  $('queueTiming').textContent='首次复核 '+dateOf(g.month+1)+'。'+soon+'扣除尾款和预留后，目前可安排 '+
   money(Math.max(0,Math.min(c.budget,freeCapital(c.reserve))),2)+'。'+warning
 }
 function sign(){
  if(!desk||desk.state!==JSON.stringify(g))return toast('进度已更新，请重新选择')
  for(const el of modal.querySelectorAll('input[type=number]'))if(!el.disabled&&!el.reportValidity())return
  const result=create(desk.info,read())
  if(result.issue)return toast(result.issue)
  const a=g.delegation=result.value
  logDecision('仅托管 '+cn(a.k)+' 指定的 '+remaining(a)+' 条线，首次复核 '+dateOf(a.next))
  desk=null
  const stored=save();metrics();if(scene==='home')renderHome(true)
  delegationPanel()
  if(!stored)toast('本地存储不可用，记得导出存档')
 }
 return {quote,create,run,remaining,scheduled,pauseOnEdit,mismatch,fromLibrary,open,panel,sign,revise,buffer}
})()

