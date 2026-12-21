'use strict'
let planOptions=null,pack=[],mandateOptions=null,packMonth=-1,requestId=0,viewingPackage=false
const formSelect=(n,field,values,labels,value)=>`<label class="field">${n}<select id="${field}">${values.map((a,i)=>`<option value="${a}" ${a===value?'selected':''}>${labels[i]}</option>`).join('')}</select></label>`
const formNumber=(n,k,v,min,max,step=1)=>`<label class="field">${n}<input type="number" inputmode="decimal" id="${k}" min="${min}" max="${max}" step="${step}" value="${v}" required></label>`
const check=(name,id,desc,v)=>`<label class="check"><input type="checkbox" id="${id}" ${v?'checked':''}><span><b>${name}</b><small>${desc}</small></span></label>`
function zoneNote(c){
 return c?.zone?'绕开 '+esc(c.zone.n)+' 周边 '+c.zone.radius+' km':''
}
function planFields(c,auto){
 const zone=c.zone?`<div class="zone-fields"><div><b>避开 ${esc(c.zone.n)}</b><small>检查本市自动选线的站点和站间直线。已有线路不受影响。</small></div>
  ${formSelect('避让半径','zoneRadius',[.5,1,1.5,2,3,5,0],['500 米','1 公里','1.5 公里','2 公里','3 公里','5 公里','取消避让'],c.zone.radius)}</div>`:''
 return zone+layoutOptions(c)+`<div class="two">
 ${formSelect('规划目标','planGoal',Object.keys(goals),Object.values(goals),c.goal)}
 ${formSelect('建设范围','planScope',c.avoid||c.zone?[0]:[0,1,2],policyOptions,c.scope||0)}
 ${formSelect('单线站数','planSize',[5,7,9,11],['5 站 · 短接','7 站 · 标准','9 站 · 延伸','11 站 · 骨干'],c.size)}
 ${formSelect('车辆制式','planTech',[0,1],train.slice(0,2),c.technical)}
 ${formSelect('敷设方式','planForm',[0,1,2],tech.slice(0,3),c.form)}
 ${auto?formNumber('全网同时在建上限','planCap',c.cap,1,12):formNumber('最多建设几条','planAmount',c.amount,1,6)}
 ${formNumber(auto?'初始授权（亿）':'总造价上限（亿）','planBudget',c.budget,0,100000,.01)}
 ${formNumber('最低现金储备（亿）','planReserve',c.reserve,0,100000,.01)}
 </div>`
}
function readOptions(c,auto){
 for(const el of modal.querySelectorAll('input[type=number]'))if(!el.reportValidity())return
 const val=id=>+$(id).value
 const out={...c,reuseRing:$('reuseRing')?.checked||false,layout:modal.querySelector('input[name="planLayout"]:checked').value,goal:$('planGoal').value,scope:val('planScope'),size:val('planSize'),technical:val('planTech'),form:val('planForm'),budget:val('planBudget'),reserve:val('planReserve')}
 if(c.zone)out.zone=val('zoneRadius')?{...c.zone,radius:val('zoneRadius')}:null
 if(auto){
  Object.assign(out,{duration:val('duration'),interval:val('interval'),topup:val('topup')/100,cap:val('planCap')})
  for(const f of ['build','works','ops','park','stationFund'])out[f]=$(f).checked
  if(!out.build&&!out.works&&!out.ops&&!out.park&&!out.stationFund){toast('请至少选择一项授权');return}
 }else out.amount=val('planAmount')
 return out
}
function planDesk(keep=false){
 play(false)
 if(planOptions?.region&&keep)return regionalDesk(true)
 if(!planOptions||planOptions.k!==g.city||planOptions.fromNotebook||planOptions.region){
  pack=[];planOptions=planningDefaults()
 }else if(!keep&&!pack.length)planOptions=planningDefaults()
 const c=planOptions
 dlg('智能规划 · '+esc(cn(c.k)),
  `<div class="callout"><small>现金 ${money(g.cash,2)}　待付工程 ${money(reserveMonths(1e8),2)}</small>
   <b>${cn(c.k)} · 成批规划，整网联审</b><p>逐条试算换乘、客流与收支，审批前可换走向。</p></div>`+
   (c.avoid?'<div class="cut-lock"><b>避开 '+esc(c.avoid.n)+'，只选能重新接通片区的线路</b>'+btn('取消避让','clearAvoidance()','light')+'</div>':'')+
   (!c.avoid&&!c.zone?btn('16 城线网方案册','Handbook.launch()','ink wide'):'')+planFields(c,false)+
   '<p>参考地名、运营站与在建站选址。造价含尾款，开工付三成。</p>'+
   '<div class="flex plan-submit">'+btn('持续托管',c.avoid?'delegationPanel()':'fromPlanToMandate()','light grow')+(c.avoid?'':btn('比较四种线网','compareLayouts()','ink grow'))+btn('生成建设方案','computePack()','gold grow')+'</div>'+ 
   '<div class="flex under-plan">'+btn('城市群组网','regionalDesk()','light grow')+btn('指定两端自动补站','selectEndpoints()','light grow')+btn('查找需求空白',"applyLayer('coverage')",'light grow')+'</div>'+
   (localStops[c.k]?.size||g.jobs.some(j=>j.points.some(p=>p.k===c.k))?btn('单站中断推演','cutDesk()','link wide'):'')+
   (g.notebook.length?btn('打开方案库 · '+g.notebook.length+' 条','drawingList()','light wide'):'')+
   (pack.length&&packMonth===g.month?btn('回到上一次联审','showPack()','link wide'):'')
 ,true)
}
function paintSoon(){return new Promise(resolve=>setTimeout(resolve,28))}
async function computePack(start=0){
 if(!start){
  const c=readOptions(planOptions,false)
  if(!c)return
  delete c.reinforced;planOptions=c;pack=[];packMonth=g.month
 }
 const c=planOptions,id=++requestId
 let why=''
 pack=pack.slice(0,start)
 for(let j=start;j<c.amount;j++){
  dlg('比选走廊 · '+(j+1)+' / '+c.amount,bar(j/c.amount)+note('正在核对站间距、重合区间与换乘，再用运营模型比较备选走向。可以关闭以停止计算。','blue'))
  await paintSoon()
  if(!modal.open||id!==requestId)return
  const next=batchStep(c,pack)
  if(next.error){why=next.error;break}
  pack.push(next)
 }
 showPack(why)
}
function mapStrip(d,prior=-1){
 return '<div class="mapstrip">'+Atlas.strip(d,prior)+'</div>'
}
function forecastView(f,e){
 return stat([['新线日乘次',num(f.board)],['全网新增进站 / 日',delta(f.riders)],['本线月净额',profit(f.direct)],['全网月增益',profit(f.net)]])+
  group('增益拆解 · 静态年回报 '+ratio(f.rate,2),
   (f.intercity?line('跨城市场日乘次',num(f.intercity))+line('其中一次换乘客流',num(f.intercityTransfers||0))+line('其中月票款',money(f.intercityTickets,2))+'<p>直达与同站换乘共享城际客源，受其他交通方式和并行服务影响。跨城市域与高速线 60 至 150 公里逐步退出公共补偿。</p>':'')+
   line('全网票款变化',profit(f.tickets))+line('站区收入变化',profit(f.lease))+line('公共服务补偿变化',profit(f.service))+line('运营成本影响',profit(-f.cost))+line('其他线净额变化',profit(f.diversion))+
   line('减少未满足出行 / 日',delta(f.denied))+line('最紧区间负荷',pct(f.load))+
   (f.initial!=null?line('爬坡首月全网增益',profit(f.initial)):'')+
   line('全日客运周转 / 额定运能',pct(f.utilization))+
   line('预计静态回收期',f.hold?f.hold.toFixed(1)+' 年':'当前无法回收')+
   '<p>以本月市场、票价和其他服务不变为基准，假定 '+f.assumed+' 个相关在建或先选项目已通车。全网增益包含分流和换乘，年回报为稳定期月增益 × 12 ÷ 总造价，未扣融资、折旧及工期成本。</p>')+
  (f.impact?.length?group('客流变化较大的既有线',f.impact.map(z=>line(ln(L[z.id]),delta(z.riders)+' / 日　'+profit(z.net)+'<small>最紧区间 '+pct(z.old)+' → '+pct(z.load)+'</small>')).join('')+'<p>显示最多五条既有线。其他在建项目和分摊的站务费用也会改变全网净额。</p>'):'')+
  feasibility(f,e)+(f.net<0?note('预计每月需额外承担 '+money(-f.net,2)+'。可调整走向或调度，再衡量覆盖价值。'):'')
}
function draftForecast(){
 const reason=buildIssue(draft)
 if(reason)return toast(reason)
 const f=forecastPlan(draft,{initial:true})
 dlg(esc(draft.name)+' · 开通试算',mapStrip(draft)+forecastView(f,estimate(draft))+btn('继续编辑','modal.close()','light wide'))
}
function showPack(reason=''){
 const c=planOptions,items=pack
 const value=sum(items,x=>x.e.cost),payment=sum(items,x=>x.e.due)
 if(!items.length)return dlg('暂无可批方案',note(esc(reason||'附近缺少可用走廊')+(c.avoid?'。':'。可缩短线路、改成普通地铁或扩大选址范围。'))+btn('调整条件','planDesk(true)','gold wide'))
 const cards=items.map(({d,e,f,rec,choices,sizing},i)=>`<article class="scheme">
  <div class="flex"><b><i class="dot" style="--c:${d.color}"></i> ${esc(d.name)}</b>${tag(e.months+' 个月')}</div>
  ${mapStrip(d,i)}
  <strong>${d.loop?'双向环线 · '+esc(d.points[0].n)+' 等 '+d.points.length+' 站':pointName(d.points[0].n,d.points.at(-1).n)}</strong>${networkBenefit(rec)}
  <p>${tech[d.form]} · ${e.km.toFixed(1)} km · ${money(e.cost,2)} · ${esc(rec.why)}</p>
  <small>开通配车 ${num(e.rollingStock)} 节 · ${d.op.cars} 节编组 · 高峰 / 平峰 ${d.op.peak} / ${d.op.gap} 分</small>
  ${forecastView(f,e)}
  ${group('沿线站序与依据',d.points.map((p,j)=>line((j+1)+'　'+esc(p.n),p.sid!=null?'运营换乘':p.origin==='fiction'?'拟名':p.meters!=null?'地名距 '+p.meters+' 米':'规划点')).join('')+'<p>新设站中有 '+rec.mapped+' 处附近存在地名样本，'+rec.gaps+' 处距离本市其他运营或在建站至少 1.2 公里。水域及行政边界为简化数据。</p>'+(sizing?line('运力优化前',sizing.prior.cars+' 节 · '+sizing.prior.peak+' / '+sizing.prior.gap+' 分')+line('调整后最紧区间',pct(sizing.load)+' → '+pct(f.load))+line('购车投入变化',profit(sizing.capital))+line('月净增益变化',profit(sizing.net)):'') )}
  <div class="flex">${btn('地图详看','reviewMap('+i+')','light grow')}${choices.length>1&&!isPhased()&&!c.reinforced?btn('比选 '+choices.length+' 个走向','alternates('+i+')','light grow'):''}</div>
 </article>`).join('')
 dlg('联审 · '+items.length+' 条线',`<div class="packbar"><b>总投资 ${money(value,2)}</b><small>一次首付 ${money(value*.3,2)} · 每月工程款最高 ${money(payment,2)}</small><small>稳定期月增益 ${profit(sum(items,x=>x.f.net))}　新增进站 ${signed(sum(items,x=>x.f.riders))} / 日</small></div>
 ${reviewVariant(c)?'<div class="review-link"><b>'+layoutModes[c.layout]+'</b>'+btn('返回四图比选','layoutChoices()','light')+'</div>':''}
 ${reason?note(esc(reason)+'，已保留可行方案。'):''}
 ${c.zone?'<div class="zone-readout">'+zoneNote(c)+' · 最近区间距本站 '+(Math.floor(Math.min(...items.map(x=>Mesh.distanceToTrack(c.zone,x.d.points,x.d.loop)))*100)/100).toFixed(2)+' km</div>':''}${c.region?regionSummary(c):cutResult(c,items)}${relayProjection(items)}${Atlas.packPreview()}${RiskDesk.prompt(c,items)}${ServiceDesk.button(c,items)}${relayMode?'':btn('导出匿名线路图纸','Workshop.download()','light wide')}${phasePrompt()}${isPhased()?'':joinTools()}
 <div class="cardgrid">${cards}</div>
 <div class="stickybar">${c.fromNotebook?btn('重选草案','drawingList()'):btn('修改条件','planDesk(true)')}${items.length>1&&!c.region&&!(isPhased()&&phaseStudy.custom)?btn('移除末条','dropLastLine()'):''}${btn('整批审批','batchConfirm()','gold grow')}</div>`,true)
}
function alternates(i){
 const a=pack[i],g=goals[planOptions.goal]
 const cards=a.choices.map(({d,rec,f,e},j)=>`<article class="scheme compact">
 <div class="flex"><b>${j+1}　${pointName(d.points[0].n,d.points.at(-1).n)}</b>${tag(a.d===d?'当前':'备选')}</div>
 ${mapStrip(d,i)}${networkBenefit(rec)}
 <small>${esc(rec.why)} · ${e.km.toFixed(1)} km · ${d.op.cars} 节 · ${d.op.peak} / ${d.op.gap} 分</small>
 ${stat([['工程总额',money(e.cost,2)],['全网月增益',profit(f.net)],['新增进站 / 日',delta(f.riders)],['减少未满足 / 日',delta(f.denied)]])}
 ${line('覆盖空白区站点',rec.gaps+' 座')}${line('最紧区间',pct(f.load))}
 ${a.d===d?btn('保留当前','showPack()','ink wide'):btn('选这个走向','replacePlan('+i+','+j+')','light wide')}
 </article>`).join('')
 dlg('第 '+(i+1)+' 条 · 走向比选',note('按“'+g+'”排序。全部走向已独立试算，替换后会重算排在后面的项目。空白区按距本市其他既有或在建站 1.2 公里以上计算。','blue')+'<div class="cardgrid">'+cards+'</div>'+btn('返回联审','showPack()','light wide'),true)
}
function replacePlan(i,j){
 const a=pack[i],next=a.choices[j]
 pack[i]={...next,k:a.k,choices:a.choices}
 if(i+1<planOptions.amount)return computePack(i+1)
 showPack()
}
function reviewMap(i){
 const x=pack[i]
 modal.close()
 g.city=x.k;plan()
 draft=structuredClone(x.d);if(x.blueprintId)draft.notebookId=x.blueprintId
 mode='geo';focusedDraft=draft;viewingPackage=true
 buildPanel();expand(false);focusMap()
}
function batchConfirm(){
 const late=phaseStorage()
 if(late.issue)return toast(late.issue)
 const cost=sum(pack,x=>x.e.cost),err=validateBatch(planOptions,pack)
 if(err)return dlg('请重新规划',note(esc(err))+btn('调整条件','planDesk(true)','gold wide'))
 dlg('核对整批开工',late.note+pack.map(({d,e})=>line(esc(d.name),money(e.cost,2))).join('')+
  line('工程总额',money(cost,2))+line('本次支付 30%',money(cost*.3,2))+line('首付后可用资金',money(g.cash-cost*.3,2))+
  line('扣除全部承诺后余款',money(g.cash-cost-reserveMonths(1e8),2))+line('现金底线',money(planOptions.reserve,2))+
  note('各线同时开工，不新增贷款。每条线可在工程页单独追踪，后续仍需按月支付尾款。','blue')+
  (late.ids?.length?check('开工后设置后续线路托管','nextQueue','先打开授权预览，另行签署后才会自动分批开工。',false):'')+
  btn('试算开工后一年现金',"riskPlan('batch')",'ink wide')+
  '<div class="flex">'+btn('返回联审','showPack()')+btn('批准 '+pack.length+' 条开工','batchCommit()','gold grow')+'</div>')
}
function batchCommit(){
 if(!pack.length)return
 const late=phaseStorage()
 if(late.issue)return toast(late.issue)
 const schedule=!!$('nextQueue')?.checked,reserve=planOptions.reserve
 const err=approveBatch(planOptions,pack)
 if(err)return toast(err)
 const n=pack.length
 const remove=new Set(pack.map(x=>x.blueprintId).filter(Boolean))
 if(remove.size){g.notebook=g.notebook.filter(b=>!remove.has(b.id));for(const id of remove)Pipeline.pauseOnEdit(id)}
 for(const d of late.drafts)g.notebook.push({id:++g.noteSerial,month:g.month,d})
 phaseStudy=layoutReview=null;pack=[];viewingPackage=false;const stored=save();metrics();modal.close();home(1)
 toast(n+' 条线路已开工'+(late.drafts.length?'，另存 '+late.drafts.length+' 条草案':'')+(stored?'':'。本地存储不可用，请导出存档'))
 if(schedule&&late.ids?.length)Pipeline.open(late.ids,reserve)
}
function fromPlanToMandate(){
 if(g.delegation&&!planOptions.zone)return delegationPanel()
 const c=readOptions(planOptions,false)
 if(!c)return
 const {goal,layout,scope,technical,form,size,budget,reserve,zone,reuseRing}=c
 editMandate({goal,layout,scope,technical,form,size,budget,reserve,zone,reuseRing})
}
function delegationPanel(){
 play(false)
 const a=g.delegation
 if(!a)return editMandate()
 if(a.queue)return Pipeline.panel(a)
 const remaining=a.budget+a.added-a.spent,ended=a.end<=g.month,guard=financingGuard()
 dlg('托管中心',`<div class="banner"><small>${esc(cn(a.k))} · ${goals[a.goal]} · ${policyOptions[a.scope]} · ${layoutModes[a.layout||'mesh']}${a.zone?' · '+zoneNote(a):''}</small>
  <b>${a.active?'托管执行中':ended?'授权已到期':'已暂停'}</b><small>${dateOf(a.start)} 至 ${dateOf(a.end)}　${a.active?'下次 '+dateOf(a.next):''}</small></div>`+
  stat([['剩余额度',money(remaining,2)],['已批准总额',money(a.spent,2)],['回投追加',money(a.added,2)],['开工 / 改造',a.count+' 条 / '+a.sites+' 站']])+
  line('授权事项',[[a.build,'新线'],[a.ops,'调度'],[a.works,'站厅'],[a.park,'半年债'],[a.stationFund,'站区回投']].filter(x=>x[0]).map(x=>x[1]).join('、'))+
  line('最低储备 / 在建上限',money(a.reserve)+' / '+a.cap+' 条')+line('回投比例',pct(a.topup))+
  line('可用授权与现金交集',money(Math.max(0,Math.min(remaining,freeCapital(a.reserve))),2))+
  (guard.why?note(guard.why+'，本轮不新增支出。'):'')+
  '<div class="flex">'+(ended?'':btn(a.active?'暂停托管':'恢复托管','switchMandate()','ink grow'))+btn('重新授权','editMandate()','gold grow')+'</div>'+
  '<p>仅在推进模拟月份时运行。暂停后已开工项目照常施工。重新授权替换旧额度，已承诺的尾款仍会保留。</p>'+
  (a.active?btn('推进一年并查看记录','modal.close();tick(12,true)','light wide'):'')+
  '<h3>决策记录</h3>'+(g.decisions.slice(0,24).map(z=>`<div class="decision"><small>${dateOf(z.month)} ${z.amount?' · '+money(z.amount,2):''}</small>${esc(z.why)}</div>`).join('')||'<p>暂无决策。</p>'))
}
function editMandate(start=null){
 const old=g.delegation
 if(!start&&!old?.queue&&old?.k===g.city){
  const {goal,layout,scope,technical,form,size,budget,reserve,zone,reuseRing,build,ops,park,duration,cap,works,stationFund,topup,interval}=old
  start={goal,layout:layout||'mesh',scope,technical,form,size,budget,reserve,zone,reuseRing,build,ops,park,duration,cap,works,stationFund,topup,interval}
 }
 mandateOptions={...policyDefaults(g.city),...start}
 const a=mandateOptions
 dlg('托管授权 · '+esc(cn(a.k)),`${old?.queue?.pending.length&&old.end>g.month?note('保存常规授权会替换指定线路托管。待建草案仍在方案库中。'):''}<p>仅在游戏内执行。初始额度按工程全价扣减，每月仅用正经营净额的一部分追加预算，设定的现金底线优先。</p>
 <div class="two">${check('自动规划与开工','build','每轮最多 1 条，禁止自动借款。',a.build)}
 ${check('托管本市班次','ops','限主城内部交路，不动票价。',a.ops)}
 ${check('扩充站厅','works','主城站厅高峰负荷达到 90% 后考虑。',a.works)}
 ${check('闲置资金买半年债','park','限上月正经营净额的 20%，不买股票。',a.park)}</div>
 ${check('择优回投站区','stationFund','每轮最多一项，单项最高 3 亿。含出入口、接驳、换乘、商铺、停车和节能，商铺与停车会占用地块。',a.stationFund)}
 ${planFields(a,true)}
 <div class="two">${formSelect('期限','duration',[12,36,60,120],['1 年','3 年','5 年','10 年'],a.duration)}
 ${formSelect('决策间隔','interval',[1,3,4,6,12],['每月','每季','每 4 个月','每半年','每年'],a.interval)}</div>
 ${formNumber('经营净额追加预算比例（%）','topup',a.topup*100,0,100)}
 ${group('审批门槛与风险', '<p>留足全部工程尾款和六个月预计经营亏损。择优回投按十年净现值为正、未满足人次增加不超过 50、进站损失不超过 50 人次 / 日筛选，不投资住宅、写字楼或联营项目。预计新增进站低于 1500 人次 / 日、最紧张区间负荷超过 131% 的项目不予托管审批。经营优先要求静态年回报非负，覆盖优先可接受 −6.2%，其余为 −2.5%。</p><p>融资压力过高、现金低于底线或债务超过年化收入 1.5 倍时不新增支出。最近最多三个月的利息前经营现金流低于付息额的 1.15 倍，或连续三个月净额为负，暂停新工程和投资，仅允许不花钱的调度调整。触发应急贷款时全部暂停。股票只能手动交易。</p>')}
 <div class="stickybar">${btn('暂不开启','modal.close()')}${btn('保存并开启托管','activateMandate()','gold grow')}</div>`,true)
}
function activateMandate(){
 const c=readOptions(mandateOptions,true)
 if(!c)return
 g.delegation=mandate(c)
 logDecision(esc(cn(c.k))+' 授权生效，首次决策 '+dateOf(g.month+1))
 save();metrics();if(scene==='home')renderHome(true)
 delegationPanel()
}
function switchMandate(){
 const a=g.delegation
 if(!a||a.end<=g.month||a.queue&&(!Pipeline.remaining(a)||!a.active&&Pipeline.mismatch(a)))return
 a.active=!a.active
 if(a.active)a.next=Math.max(g.month+1,a.next)
 logDecision(a.active?'恢复托管':'手动暂停托管')
 save();metrics();if(scene==='home')renderHome(true);delegationPanel()
}
let infillProposal=null,endpointPhase=0
function selectEndpoints(){
 const c=readOptions(planOptions,false)
 if(!c)return
 modal.close();plan()
 draft.mode=c.technical;draft.form=c.form;draft.op=preset(draft.mode)
 buildPanel();endpointPhase=1;picker('add')
}
function advanceEndpoints(){
 if(!endpointPhase||!draft)return
 if(draft.points.length===1){endpointPhase=2;picker('add')}
 else if(draft.points.length>=2){
  endpointPhase=0
  const km=dist(pointArr(draft.points[0]),pointArr(draft.points[1]))
  if(km>120){draft.mode=2;draft.op=preset(2);draft.op.fare=intercityFare(km,2)}
  else if(km>35&&draft.mode===0){draft.mode=1;draft.op=preset(1)}
  if(draft.mode===1&&draft.points[0].k!==draft.points[1].k)draft.op.fare=intercityFare(km,1)
  draft.name=draft.points[0].n+'—'+draft.points[1].n+'线'
  buildPanel();focusMap();infillDesk()
 }
}
function infillDesk(){
 if(!draft||draft.points.length<2)return toast('先选两个站点')
 const step=[1.75,4.5,45][draft.mode]
 dlg('沿线自动补站','<p>保留现有 '+draft.points.length+' 个站点和顺序，在它们之间寻找运营站、在建站和附近地名。水域、陡弯及过近站址会被跳过。</p>'+
  mapStrip(draft)+formNumber('目标站间距（公里）','spacing',step,.75,150,.25)+
  formSelect('优先目标','fillGoal',['balanced','coverage','relief'],['平衡换乘与覆盖','优先开拓空白区','优先接入繁忙站'],'balanced')+
  '<p>过长的跨海段不会凭空补站。自动选址需要复核，原方案会保留到本次修改完成。</p>'+
  btn('生成补站方案','infillReview()','gold wide'))
}
function infillReview(){
 if(!$('spacing').reportValidity())return
 const q=infillProposal=connectWaypoints(draft,+$('spacing').value,$('fillGoal').value)
 if(q.error)return dlg('暂时无法补站',note(esc(q.error))+btn('调整站距','infillDesk()','light wide'))
 const {plan,added,maxGap,skips}=q,e=estimate(plan),c=conflict(plan)
 const count=added.filter(o=>o.sid!=null).length
 const changes=plan.points.map((p,i)=>line((i+1)+'　'+esc(p.n),added.includes(p)?p.sid!=null?'接入运营站':draftPointRole(p)==='接'?'共用在建站':p.origin==='fiction'?'拟名新站':'新站':'保留')).join('')
 dlg('补入 '+added.length+' 站 · 对接 '+count+' 座运营站',mapStrip(plan)+
  stat([['增加造价',money(e.cost-estimate(draft).cost,2)],['最长站距',maxGap.toFixed(1)+' km']])+
  (skips?note('有 '+skips+' 处缺少合适站址，已保留较长区间。'):'')+
  (c?note(esc(c.r.name)+' · '+c.why):'')+group('查看站序',changes,true)+
  '<div class="stickybar">'+btn('改站距','infillDesk()')+(c?.block?'':btn('采用并看全线','acceptInfill()','gold grow'))+'</div>')
}
function acceptInfill(){
 const q=infillProposal
 if(!q?.plan||!draft)return
 draft.fillUndo=draft.points.map(p=>({...p}));draft.points=q.plan.points
 infillProposal=null;modal.close();buildPanel();showDraftMap(true)
}
function undoInfill(){
 if(!draft?.fillUndo)return
 draft.points=draft.fillUndo;delete draft.fillUndo;buildPanel();showDraftMap(true)
}
function feasibility(f,e){
 const baseline=discountedOutcome(f,e),downturn=discountedOutcome(f,e,{capex:1.12,delay:6,demand:.8,energy:1.2,contract:.9})
 const strong=discountedOutcome(f,e,{demand:1.15,energy:.94})
 const b=e.breakdown
 return group('造价构成与压力测试',
 line('线路土建',money(b.baseTrack,2))+(e.sea?line('其中跨海隧道约 '+e.sea.toFixed(1)+' km',money(b.subsea,2)):'')+line('站房与换乘',money(b.station,2))+(e.reused?line('其中共用 '+e.reused+' 站 · 接入改造',money(e.reused*.6,2)):'')+line('车辆 · '+num(e.rollingStock)+' 节',money(b.fleet,2))+line('征拆与用地估算',money(b.land,2))+line('跨水追加'+(e.survey.crossing?' · 约 '+e.survey.crossing.toFixed(1)+' km':''),money(b.bridge,2))+
 (e.extra?line('跨境设施','18 亿'):'')+(b.acceleration?line('赶工加价',money(b.acceleration,2)):'')+
 (e.survey.uncertain?note(e.survey.uncertain+' 个拟建站附近地名资料少，选址依赖区位估算。'):'')+
 '<h3>30 年增量现金流折现</h3>'+line('首个运营年净额',profit(baseline.firstYear))+line('基准净现值',profit(baseline.pv))+line('承压净现值',profit(downturn.pv))+line('乐观净现值',profit(strong.pv))+
 line('基准含工期回本',baseline.payback?baseline.payback.toFixed(1)+' 年':'30 年运营期内未收回')+
 '<p>按 4% 年折现率，首付、分期和开通爬坡分开算，未计残值、税和借款。承压假设投资多 12%、延后半年、客流少 20%、电价高 20%、补偿少 10%。乐观假设客流多 15%、电价低 6%。</p><p>项目估算固定在当前服务条件，边际收入近似随需求变化，不等同于未来月结。公共交通的时间和覆盖价值未折成现金。</p>')
}

/* A comparison is transient. Each portfolio starts with the same operating
   world and its own queue. No project, price or simulated month is committed. */
let layoutReview=null
const reviewVariant=c=>layoutReview?.month===g.month&&layoutReview.variants.some(v=>v.c===c)
async function compareLayouts(){
 const c=readOptions(planOptions,false)
 if(!c)return
 if(c.scope)return toast('四图比选用于同一座城市，请把建设范围改为“只管当前城市”')
 return costLayouts(c)
}
async function costLayouts(c,ready=[]){
 const id=++requestId,month=g.month,variants=ready.slice()
 const modes=Object.keys(layoutModes)
 const finish=()=>{
  if(!modal.open||id!==requestId||month!==g.month)return
  requestId++
  layoutReview={month,variants,c,geo:false}
  planOptions=c;pack=[];packMonth=month
  layoutChoices()
 }
 dlg(esc(cn(c.k))+' · 线网比选','<div id="pricingNow" aria-live="polite"></div><div class="comparison-work" id="workBoards"></div>'+
  '<p>各组独立试算，关闭可中止。不会开工或扣款。</p><button class="btn ink wide" id="showReady" hidden>先看已完成的方案</button>',true)
 const here=$('workBoards'),show=$('showReady')
 show.onclick=finish
 here.innerHTML=modes.map((layout,i)=>`<div id="taskMap${i}"><b>${layoutModes[layout]}</b><div></div><small>等待试算</small></div>`).join('')
 const draw=(i,items,model,complete)=>{
  const box=$('taskMap'+i)
  box.className=complete?'done':'working'
  box.querySelector('div').innerHTML=model?Atlas.plate(model,{w:232,h:168,small:true}):''
  box.querySelector('small').textContent=(complete?'已完成':'试算中')+' · '+items.length+' 条'+(model?' · '+money(sum(items,x=>x.e.cost)):'')
 }
 variants.forEach((v,i)=>draw(i,v.items,v.model,true))
 for(const [i,layout] of modes.entries()){
  if(i<ready.length)continue
  show.hidden=i===0
  const config={...c,layout},items=[]
  let why=''
  for(let j=0;j<c.amount;j++){
   $('pricingNow').innerHTML='<p>第 '+(i+1)+' / '+modes.length+' 组　'+layoutModes[layout]+' · 正在试算第 '+(j+1)+' 条线路</p>'+bar((i+j/c.amount)/modes.length)
   draw(i,items,items.length?Atlas.collect(c.k,items):null,false)
   await paintSoon()
   if(!modal.open||here!==$('workBoards')||id!==requestId||month!==g.month)return
   const next=batchStep(config,items)
   if(next.error){why=next.error;break}
   items.push(next)
  }
  const model=items.length?Atlas.collect(c.k,items):null
  variants.push({c:config,items,why,model})
  draw(i,items,model,true)
 }
 finish()
}
function layoutChoices(geo=layoutReview?.geo){
 if(!layoutReview||layoutReview.month!==g.month)return planDesk()
 const {variants,c}=layoutReview
 layoutReview.geo=geo
 // All geographical panels must share a projection, centre and zoom.
 const bounds=geo?variants.flatMap(a=>a.items.flatMap(x=>x.d.points)):null
 const boards=variants.map(({c:v,items,why,model},i)=>{
  const title=layoutModes[v.layout]
  const header=`<div class="option-heading"><b><i>${'ABCD'[i]}</i>${title}</b><span>${items.length?items.length+' 条 · '+model.among.length+' 座共站 · +'+model.loops+' 回路':'无可行方案'}</span></div>`
  if(!items.length)return '<article class="layout-card empty">'+header+'<p>'+esc(why)+'</p></article>'
  const art=Atlas.plate(model,{w:444,h:208,thumbnail:true,names:false,diagram:!geo,origin:bounds?.[0],bounds,zone:c.zone})
  const riders=Math.round(sum(items,x=>x.f.riders)),net=sum(items,x=>x.f.net)
  return `<button class="layout-card" aria-label="联审${title}" onclick="useLayout(${i})">
   ${header}${art}
   <div class="option-results"><span>总投资<b>${money(sum(items,x=>x.e.cost))}</b></span><span>日增进站<b>${riders>0?'+':''}${num(riders)}</b></span><span>月增益<b>${profit(net)}</b></span><strong>联审 ›</strong></div>
  </button>`
 }).join('')
 dlg(esc(cn(c.k))+' · 四图比选',`<div class="layout-compare">
  <div class="layout-top"><div>${goals[c.goal]} · 最多 ${c.amount} 条 · 每条 ${c.size} 站 · 预算 ${money(c.budget,0)}${c.zone?' · '+zoneNote(c):''}</div><div class="atlas-tools">
  <button onclick="layoutChoices(false)" class="${geo?'':'picked'}">示意</button>
  <button onclick="layoutChoices(true)" class="${geo?'picked':''}">同尺度地理</button></div></div>
  <div class="option-grid">${boards}</div>
  ${variants.length<Object.keys(layoutModes).length?btn('继续比选其余方案','costLayouts(layoutReview.c,layoutReview.variants)','ink wide'):''}
  <div class="layout-bottom"><small>深色圆心为本批线路共用的车站。回路按全市线网增加数计算。点击地图查看走向和收支，审批前不扣款。</small>
  ${btn('修改条件','planDesk(true)','light')}</div>
 </div>`,true)
}
function useLayout(i){
 if(!layoutReview||layoutReview.month!==g.month)return planDesk()
 const v=layoutReview.variants[i]
 if(!v?.items.length)return
 planOptions=v.c;pack=v.items.slice();packMonth=g.month
 showPack(v.why)
}


// Leading subsets retain their forecasts. Other combinations are repriced
// before entering review. Deferred drawings carry no obligations.
let phaseStudy=null
function isPhased(){
 return phaseStudy?.current===pack&&phaseStudy.c===planOptions&&phaseStudy.month===g.month&&pack.length<phaseStudy.full.length
}
function phaseStorage(){
 if(!isPhased())return {drafts:[],note:''}
 const rest=phaseStudy.full.filter((x,i)=>!(phaseStudy.mask&(1<<i))),drafts=[]
 for(const x of rest){
  const d=blueprint(x.d)
  if(!validDrawing(d))return {issue:'后续方案无法存档，请恢复整批后调整'}
  if(!g.notebook.some(v=>sameRoute(v.d,d)))drafts.push(d)
 }
 if(g.notebook.length+drafts.length>36)return {issue:'方案库空间不足。请增加首期条数，或先整理方案库。'}
 let serial=g.noteSerial
 const ids=rest.map(x=>g.notebook.find(v=>sameRoute(v.d,x.d))?.id??++serial)
 return {drafts,ids,note:note('首期开工 '+pack.length+' 条，另有 '+rest.length+' 条留在方案库。'+
   (drafts.length<rest.length?'已有的相同走向会保留原草案。':'')+'未开工的草案不占授权、不扣款，也不会按月自动开工。','blue')}
}
function dropLastLine(){
 if(pack.length<2)return
 const keep=isPhased()
 pack=pack.slice(0,-1)
 if(keep){
  phaseStudy.current=pack
  phaseStudy.mask^=1<<(31-Math.clz32(phaseStudy.mask))
 }
 showPack()
}
function phasePrompt(){
 if(planOptions.region||planOptions.fromNotebook||pack.some(x=>x.k!==planOptions.k))return ''
 const staged=isPhased(),full=staged?phaseStudy.full:pack
 if(full.length<2)return ''
 const net=sum(full,x=>x.f.net)
 const label=staged?'首期 '+pack.length+' 条，另 '+(full.length-pack.length)+' 条待存草案':net<0?'整批预计每月需补 '+money(-net,2):'比较先建几条更合适'
 return `<div class="phase-prompt"><div><b>${label}</b><small>${staged?'整批恢复后可再换走向或补设换乘。':'可自动挑选首期组合，余下线路存入方案库。'}</small></div>${btn('分期比选',staged&&phaseStudy.custom?'Mix.open(pack.length,phaseStudy.mask)':'phaseDesk()','light')}</div>`
}
function phaseDesk(n=pack.length){
 if(packMonth!==g.month||!pack.length)return toast('请重新生成方案')
 if(!isPhased())phaseStudy={current:pack,full:pack,c:planOptions,month:g.month,mask:Phasing.head(pack.length)}
 const all=phaseStudy.full,k=planOptions.k
 const rows=all.map((x,i)=>{
  const group=all.slice(0,i+1),model=Atlas.collect(k,group)
  return {model,cost:sum(group,x=>x.e.cost),net:sum(group,x=>x.f.net),entry:Math.round(sum(group,x=>x.f.riders)),i:i+1}
 })
 const {model,cost,net,entry}=rows[n-1],best=rows.reduce((a,b)=>b.net>a.net?b:a)
 const table=rows.map(r=>`<button class="phase-row${r.i===n?' chosen':''}" aria-pressed="${r.i===n}" onclick="phaseDesk(${r.i})">
  <b>${r.i===all.length?'全部':'前 '+r.i+' 条'}</b><span>${r.model.among.length} / +${r.model.loops}</span>
  <span>${money(r.cost,1)}</span><span>${signed(r.entry)}</span><b>${profit(r.net)}</b></button>`).join('')
 const head=`<div class="phase-row"><span>开工</span><span>共站 / 回路</span><span>投资</span><span>日增进站</span><span>月增益</span></div>`
 const art=Atlas.plate(model,{w:403,h:234,names:false,diagram:false,zone:planOptions.zone,bounds:all.flatMap(x=>x.d.points),origin:all[0].d.points[0],thumbnail:true})
 const blurb=best.net>0?'按当前顺序，第 1 至 '+best.i+' 条合建的月增益最高，约 '+money(best.net,2)+'。':
  '各档预计都需经营补贴。当前以先建 '+best.i+' 条的月缺口最小，也可以暂缓开工。'
 const issue=g.notebook.length+all.slice(n).filter(x=>!g.notebook.some(v=>sameRoute(v.d,x.d))).length>36
 dlg(esc(cn(k))+' · 分期比选',`<section class="phase-desk">
  <div class="mix-intro"><span>按顺序看各期预算，也可以跳选线路。</span>${btn('自动挑选首期','Mix.open('+(n===all.length?Math.min(3,n-1):n)+')','ink')}</div>
  <div class="phase-top"><div>${art}</div><div>
  <b>${n===all.length?'整批 '+n+' 条':'首期 '+n+' 条 · 后续 '+(all.length-n)+' 条'}</b>
  ${line('本次首付',money(cost*.3,2))}${line('保留未来尾款后',money(g.cash-reserveMonths(1e8)-cost,2))}
  ${line('日增进站',signed(entry))}${line('月增益',profit(net))}
  </div></div>
  ${head}${table}<p>${blurb} 换乘和独立回路随选定条数重算。各档均假设当期所选线路稳定运营，暂未开工的线路不提供换乘或收入。</p>
  ${issue?note('方案库最多 36 条，请增加首期条数或整理方案库。'):n<all.length?note('批准时仅为首期开工，余下走向存入方案库。日后可在工程页成批重新核价审批。','blue'):''}
  <div class="stickybar">${btn('返回联审','showPack()')}${issue?'':btn(n===all.length?'整批联审':'先审 '+n+' 条','takePhase('+n+')','gold grow')}</div>
 </section>`,true)
}
function takePhase(n){
 if(phaseStudy?.current!==pack||phaseStudy.month!==g.month||phaseStudy.c!==planOptions)return toast('方案已更新')
 const all=phaseStudy.full
 if(!(n>0&&n<=all.length))return
 pack=n===all.length?all:all.slice(0,n)
 phaseStudy.current=pack;phaseStudy.mask=Phasing.head(n);phaseStudy.custom=false
 showPack()
}

