'use strict'
let previewTimer,bulkQuote
function opControls(op,ref,fn){
 const type=ref==='draft.op'?draft.mode:L[selected].type
 const controls=[['peak','高峰间隔',2,30,'分钟'],['gap','平峰间隔',2,40,'分钟'],['cars','列车编组',2,12,'节',2],['fare',type?'全程基准票价':'平均票价',1,Math.max(op.fare,fareLimit(type)),'元'],['hours','每日服务',10,24,'小时'],['pass','通勤票优惠',0,40,'%',5],['dwell','每站停车',25,70,'秒',5]]
 const basic=controls.map(([id,n,min,max,u,step])=>slider(ref+id,n,op[id]??0,min,max,u,ref+'.'+id+'=+this.value;syncHours('+ref+',\''+id+'\',\''+ref+'\');'+fn,step)).join('')
 return basic+`<div class="two"><div><label>驾驶策略</label>${selectBox(driveNames,op.drive,ref+'.drive=+this.value;'+fn)}</div><div><label>检修强度</label>${selectBox(careNames,op.care,ref+'.care=+this.value;'+fn)}</div></div>`
}
function syncHours(op,id,ref){
 if(!['gap','peak'].includes(id))return
 if(op.peak>op.gap){
  const dest=id==='peak'?'gap':'peak'
  op[dest]=op[id]
  const txt=$('v'+ref+dest)
  txt.textContent=op[dest]+' 分钟';txt.parentElement.nextElementSibling.value=op[dest]
 }
}
function loadBand(p){
 return `<div class="band"><div class="flex"><span>高峰断面</span><b>${pct(p.peakLoad)}</b></div>${bar(p.peakLoad,p.peakLoad>.95?'#cc4e2e':'#078272')}<div class="flex"><span>平峰断面</span><b>${pct(p.offLoad)}</b></div>${bar(p.offLoad,p.offLoad>.95?'#cc4e2e':'#5387ae')}</div>`
}
function forecastMarkup(l,q){
 const p=q.p,price=opCapex(l,p.op)
 return stat([['本线日乘次',num(p.pax)],['本线月净额',profit(p.net)],['全网进站变化 / 日',delta(q.change)],['全网月增益',profit(q.effect)]])+loadBand(p)+
 `<small>候车 ${p.wait.toFixed(1)} 分 · 单程 ${p.min.toFixed(1)} 分 · 需配 ${p.fleet} 列</small>`+
 (price?note('本次购车和改造需 '+money(price,2)+(q.effect>0?'，按现状约 '+(price/q.effect/12).toFixed(1)+' 年回收。':'，当前试算无法靠月净增益回收。')):'')+
 group('调度前后对照',line('现有车辆 / 需用车辆',num(ownedCars(l))+' / '+num(p.fleet*p.op.cars)+' 节')+line('其中需增购',money(Math.max(0,p.fleet*p.op.cars-ownedCars(l))*carPrice[l.type],2))+line('票款变化',profit(p.tickets-l.p.tickets))+line('公共服务补偿变化',profit(p.subsidy-l.p.subsidy))+line('商业收入变化',profit(p.lease-l.p.lease))+line('运营节省',profit(l.p.cost-p.cost))+line('其他线变化',profit(q.effect-p.net+l.p.net))+line('日列车公里',num(p.kmDay))+line('日未满足乘次',num(Math.max(0,p.demand-p.pax)))+line('预计兑现率',ratio(p.reliable))+'<p>各项按当月试算。发车间隔变化可能引起换乘和其他线路客流变化。</p>')
}
function previewOp(immediate=false){
 clearTimeout(previewTimer)
 const target=$('forecast'),l=L[selected]
 if(!target||!l)return
 const calculate=()=>{
  if(!target.isConnected)return
  const same=JSON.stringify(l.op)===JSON.stringify(opTemp)
  const result=same?{p:l.p,effect:0,change:0}:Rail.trial(l,opTemp)
  target.innerHTML=forecastMarkup(l,result)
  if($('opResult'))$('opResult').innerHTML='全网月增益 '+profit(result.effect)+(opCapex(l,opTemp)?' · 改造 '+money(opCapex(l,opTemp),2):'')
 }
 if(immediate)calculate()
 else previewTimer=setTimeout(calculate,145)
}
function upgrades(l){
 const options=[['auto','自动驾驶','节省列车行车用工，站务和检修照常支出。'],['regen','制动能量回收','预计节省 19% 牵引用电，不改变运行时间。']]
 return '<h3>设备与大修</h3>'+options.map(([k,n,why])=>`<div class="improve"><div class="flex"><b>${n}</b>${l.op[k]?tag('已投用'):`<label class="toggle"><input type="checkbox" ${opTemp[k]?'checked':''} onchange="opTemp.${k}=this.checked;previewOp(true)">${money(opCapex(l,{...l.op,[k]:true}),2)}</label>`}</div><small>${why}</small></div>`).join('')+
 line('设备健康',ratio(l.p.health))+bar(l.p.health)+(l.p.health<.95?btn('安排大修 · '+money(refurbishment(l),2),'fixLine()','light wide'):'')+
 `<p>本线自有 ${num(ownedCars(l))} 节车。加密班次、扩编或降低速度可能需要增购，每节 ${money(carPrice[l.type],3)}。缩编后车辆保留，闲置每节每天 39 元。站台上限 ${carLimit(l)} 节，超长编组需改造。压缩检修可降低当期费用，但故障和修复支出会积累。</p>`
}
function openLine(i,focus=true,t=0,carry=false){
 tripFrom=null;play(false);scene='line';selected=i;draft=null;journey=null;sceneTab=t
 const l=L[i]
 if(!carry)opTemp={...l.op}
 if(mode==='sch'&&!D.sch[g.city]?.some(a=>a[0]===i))mode='geo'
 if(focus){
  if(mode!=='sch')mode='geo'
  fit(mode==='sch'?D.sch[g.city].find(a=>a[0]===i)[1]:l.ids.map(s=>geo(S[s])))
 }
 const head=back()+title(`<span class="flex">${pill(l)}${ln(l)}</span>`,tag(l.km.toFixed(1)+' km'))+
  `<div class="tab">${['运营调度','沿线车站','经营账簿'].map((n,j)=>`<button class="${j===t?'active':''}" onclick="openLine(${i},false,${j},true)">${n}</button>`).join('')}</div>`
 let body='<p>'+ends(l)+' · '+l.st.length+' 站</p>',foot=''
 const p=l.p
 if(t===0){
  const pinned=Object.keys(opTemp.atStop||{}).length
  body+='<div id="forecast"></div>'+(pinned?note('有 '+pinned+' 站单独设置了停车时间，保留独立设置。','blue')+btn('恢复全部站点跟随本线','delete opTemp.atStop;openLine(selected,false,0,true)','light wide'):'')+action('比较班次、票价和设备方案','compareOperations()')+opControls(opTemp,'opTemp','previewOp()')+upgrades(l)
  foot=`<div class="footstack"><small id="opResult"></small><div class="flex">${btn('试算班次','suggest()','light grow')}${btn('应用调度','applyOp()','gold grow')}</div></div>`
 }else if(t===1){
  body+=`<div class="stops" style="--c:${l.color}">${l.ids.map(s=>{
   const j=l.st.indexOf(s),v=p.segments[j]
   return `<button class="stop" onclick="openStop(${s})"><i></i><span class="grow"><b>${esc(S[s][0])}</b><small>${S[s][4]!==1?'暂不计客流':num(stationFlow[s])+' 乘次 · '+stationStats[s].site.a.name+(links[s].length>1?' · '+links[s].length+' 线换乘':'')}</small></span>${v?tag('下段 '+pct(v.pk)):''}</button>`
  }).join('')}</div><p>下段百分数为到下一站的双向高峰需求与可用运力之比。客流为全站进站与换乘合计。</p>`
  foot=btn('从首站延伸','plan('+l.st[0]+')')+btn('从末站延伸','plan('+l.st.at(-1)+')','gold')
 }else{
  body+=action('复盘本线贡献','ContributionDesk.open('+i+')')+ledger(l)+stat([['日乘次',num(p.pax)],['月净额',profit(p.net)],['日进站',num(p.entries)],['跨线换入',num(p.transfer)]])+
   line('月票款',money(p.tickets,2))+line('租金与广告',money(p.lease,2))+line('公共服务补偿',money(p.subsidy,2))+group('运营成本　'+money(p.cost,2),expenseRows(p),true)+line('票款回收率',pct(p.tickets/p.cost))+
   line('日客运周转量',num(p.pkm)+' 人公里')+line('全日客运周转 / 额定运能',ratio(p.utilization))+line('每列车公里乘次',(p.pax/p.kmDay).toFixed(1))+line('日未满足乘次',num(p.demand-p.pax))+line('其中受限于站厅',num(p.gateLost))+
   line('预计兑现率',ratio(p.reliable))+line('平均候车',p.wait.toFixed(1)+' 分')+loadBand(p)+sectionChart(l)
  if(l.project){
   const a=l.project,f=a.forecast
   body+=subhead('工程跟踪',tag(dateOf(a.open)+' 通车'))+line('工程总投资',money(a.cost+(a.rushPaid||0),2))+line('制式',tech[a.form]+' · '+train[l.type])+line('当前爬坡比例',pct(Math.min(1,.46+(g.month-a.open)*.0375)))
   if(p.intercity)body+=group('跨城客流',line('跨城市场日乘次',num(p.intercity))+line('其中一次换乘客流',num(p.intercityTransfers||0))+line('其中月票款',money(p.intercityTickets,2))+line('其他日乘次',num(p.pax-p.intercity))+'<p>跨城客流受沿线城市规模、其他交通方式、接驳、票价和班次影响。平行服务分摊同一批旅客。跨城新线超过 60 公里后逐步削减公共补偿，150 公里起不再补偿。</p>',true)
   if(f)body+=group('审批时预测与现状',line('稳定期日乘次',num(f.board))+line('当前乘次差额',delta(p.pax-f.board))+line('预计本线月净额',profit(f.direct))+line('当前本线偏差',profit(p.net-f.direct))+line('预计全网月增益',profit(f.net))+'<p>审批时假设其他在建工程全部投运。季节、服务调整与新线分流会引起偏差。</p>',true)
  }
  body+='<h3>繁忙站点</h3>'+l.st.slice().sort((a,b)=>stationFlow[b]-stationFlow[a]).slice(0,6).map(s=>`<button class="row" onclick="openStop(${s})"><b class="grow">${esc(S[s][0])}</b>${num(stationFlow[s])} / 日</button>`).join('')
 }
 fill(head,body,foot);previewOp(true);expand(true)
}
function sectionChart(l){
 const p=l.p,j=p.bottleneck
 const rows=p.segments.map((s,i)=>`<div class="sectionrow"><span>${pointName(S[l.st[i]][0],S[l.st[(i+1)%l.st.length]][0])}</span><b>${pct(s.pk)} / ${pct(s.low)}</b>${bar(Math.max(s.pk,s.low),i===j?'#d67335':'#14847f')}</div>`)
 return subhead('最紧张区间',tag(pct(p.load)))+'<b>'+pointName(S[l.st[j]][0],S[l.st[(j+1)%l.st.length]][0])+'</b>'+group('查看各段高峰 / 平峰负荷',rows.join(''))
}
function suggest(){
 const l=L[selected],a=Rail.proposal(l,opTemp)
 opTemp=a;openLine(selected,false,0,true)
 toast('已试算，应用后生效。票价与设备改造仍按你的选择。')
}
function applyOp(confirmed=false){
 const l=L[selected],cost=opCapex(l,opTemp)
 if(cost>g.cash)return toast('资金不足')
 if(!confirmed&&cost)return dlg('确认改造与调度',line('当月投入',money(cost,2))+line('改造后现金',money(g.cash-cost,2))+forecastMarkup(l,Rail.trial(l,opTemp))+btn('付款并应用','applyOp(true)','gold wide'))
 commissionOps(l,opTemp);reassign(new Set([network[l.id]]))
 save();metrics();modal.close();openLine(selected,false);toast('调度生效 · '+l.name)
}
function fixLine(){
 const err=overhaul(L[selected])
 if(err)return toast(err)
 save();metrics();openLine(selected,false);toast('已完成大修')
}
function optimize(local=false){
 play(false)
 dlg('调度试算','<p>正在重排高峰、平峰班次和编组，复核全网换乘影响…</p>')
 setTimeout(()=>{
  if(!modal.open)return
  const ids=local?byCity[g.city].filter(i=>L[i].routes.every(k=>k===g.city)):L.map(l=>l.id)
  const r=bulkQuote=scheduleOffer(ids)
  const rows=Object.entries(r.proposal).map(([id,o])=>{
   const l=L[id],old=l.op
   return line(ln(l),old.peak+'/'+old.gap+' 分 · '+old.cars+' 节<br>'+o.peak+'/'+o.gap+' 分 · '+o.cars+' 节')
  }).join('')
  dlg((local?'本市':'全网')+'调度建议',note('只调整班次与编组，不超出现有车辆和站台容量，保留票价和检修方式。已按新班次重新分配客流。'+(local?'不含跨市线路。':''),'blue')+
   stat([['调整线路',r.size+' 条'],['月经营增益',profit(r.gain)],['进站人次 / 日',delta(r.entries)],['未满足出行 / 日',delta(r.denied,false)]])+
   (r.size?btn('批准 '+r.size+' 条调度','bulkApply()','gold wide')+group('逐线核对 · 高峰 / 平峰间隔与编组',rows):'<p>没有优于现状且符合服务约束的调整。</p>'))
 },40)
}
function bulkApply(){
 if(!bulkQuote)return
 adoptSchedule(bulkQuote);bulkQuote=null;save();metrics();modal.close();renderHome();toast('班次已更新')
}
function stopInfo(keep=false){
 const i=selected,s=S[i],a=links[i]||[],f=stationStats[i]
 let body=note('源数据标记为非正常服务，模拟中列车通过本站，不计算乘次。')
 if(f){
  const t=f.site,v=t.v,b=f.book,area=t.a,land=landUsed(siteLevels(i,true))
  const tags=area.near.map(o=>esc(o.n)+' '+Math.round(o.d*1000)+' m').join('、')
  body=stat([['日进站',num(f.entry)],['换乘上车',num(f.transfer)],['日出站',num(f.exit)],['未满足出发',num(f.denied)]])+
   stationNaming(i)+`<div class="flex"><b>站厅高峰负荷</b><b>${pct(f.load)}</b></div>`+bar(f.load,f.load>.95?'#d67335':'#157f80')+
   line('高峰处理需求 / 容量',num(f.peak)+' / '+num(t.cap))+
   (a.length>1?line('换乘步行',t.walk.toFixed(1)+' 分钟'):'')+
   line('平均步行接驳',t.access.toFixed(1)+' 分钟')+
   action('客流去向与换乘来源','stationJourneys('+i+')')+action('按线路调整本站停车时间','platformDesk('+i+')')+
   group('站址画像 · '+area.name+'型',line('居住倾向',pct(area.homes))+line('综合密度指数',area.density.toFixed(2))+line('距城市参考点',area.center.toFixed(1)+' km')+
    line('地名样本',area.confidence)+'<p>'+(tags||'周边参考点稀少，采用城市等级与区位估算。')+'</p><p>属性根据内置地名推断，不能代表真实用地与人口。</p>'+line('站点坐标',s[1].toFixed(4)+' / '+s[2].toFixed(4)))+
   group('本站收支 · 不含票款',line('广告 / 日',wan(b.ads/1e8))+line('商铺租金 / 日',wan(b.shops/1e8))+line('上盖租金 / 日',wan(b.property/1e8))+line('停车费 / 日',wan(b.park/1e8))+line('模拟出租率',pct(b.occ))+line('站务付现 / 日',wan(b.cost/1e8))+
    line('每月非票净额',profit((b.rev-b.cost)*Rail.climate(g.month).days/1e8))+'<p>本站收支按途经交路均摊，已纳入线路账簿。</p>')+
   action(ventureAt(i)?'查看本站联营项目':'战略参股 · 站城联营','venturePanel('+i+')')+
   '<h3>站务配置</h3><div class="nav">'+staffNames.map((n,j)=>`<button class="${(v.staff??1)===j?'on':''}" onclick="testStaff(${i},${j})">${n}</button>`).join('')+'</div>'+
   subhead('改造与开发',tag('用地 '+land+' / '+area.plots))+btn('比较本站改造方案','compareImprovements()','ink wide')+
   (t.legacy?note('保留原存档站区商业 '+t.legacy+' 级，旧投资不重复占地。','blue'):'')+
   Object.entries(civilWorks).map(([key,w])=>{
    const q=siteQuote(i,key),job=g.works.find(j=>j.sid===i&&j.key===key)
    return `<button class="row" onclick="siteDetail(${i},'${key}')"><span class="grow"><b>${w.name}　${v[key]||0}/${w.max}</b><small>${w.months} 月${w.land?' · 占地 '+w.land:''} · 新增 ${w.ops.toLocaleString()} 元/日</small></span><strong>${job?'余 '+(job.open-g.month)+' 月':q.why||money(q.cost,2)}</strong>${ico('next',14)}</button>`
   }).join('')+'<h3>途经线路</h3>'+a.map(i=>lineRow(L[i])).join('')
 }
 fill(back()+title(esc(s[0]),tag(esc(cn(s[3])))),body,a.length?btn('从这里出发','setOrigin()')+btn('接入新线','plan('+i+')','gold'):'',keep)
}
function siteResult(i,r,cost){
 const t=stationStats[i],f=r.flow
 const roi=cost&&r.delta>0?(cost/r.delta/12).toFixed(1)+' 年':'当前无正回收期'
 return stat([['全网月增益',profit(r.delta)],['全网进站 / 日',delta(r.riders)],['本站进站变化',delta(f.entry-t.entry)],['本站换乘变化',delta(f.transfer-t.transfer)]])+
  line('站厅负荷',pct(t.load)+' → '+pct(f.load))+line('换乘步行',t.walk.toFixed(1)+' → '+f.walk.toFixed(1)+' 分')+
  line('非票收入 / 日',profit((f.book.rev-t.book.rev)/1e8))+line('站务成本变化 / 日',profit((f.book.cost-t.book.cost)/1e8))+line('减少未满足出行 / 日',delta(r.denied))+
  (cost?line('静态回收期',roi):'')+'<p>按本月客流和市场试算，含其他线路分流与新支出。只计算本次调整。</p>'
}
function testStaff(i,n){
 if((g.sites[i]?.staff??1)===n)return
 play(false)
 dlg('调整站务 · '+staffNames[n],note('人员投入改变处理能力、候车服务和换乘效率，按日计费。','blue')+siteResult(i,stationChange(i,'staff',n),0)+btn('确认调配','commitStaff('+i+','+n+')','gold wide'))
}
function commitStaff(i,n){changeStaff(i,n);save();modal.close();stopInfo(true);metrics();toast('站务配置已生效')}
function siteDetail(i,key){
 play(false)
 const q=siteQuote(i,key),w=civilWorks[key]
 const name=esc(S[i][0])+' · '+w.name
 dlg(name,note(w.why,'blue')+line('新增日常维护',w.ops.toLocaleString()+' 元 / 日')+
  (q.why?note(q.why):line('一次性支出',money(q.cost,2))+line('预计投用',dateOf(g.month+w.months))+siteResult(i,stationChange(i,key),q.cost)+
    (q.cost>g.cash?note('余额不足'):btn('批准改造 · '+money(q.cost,2),"commitSite("+i+",'"+key+"')",'gold wide'))))
}
function commitSite(i,key){
 const issue=beginSite(i,key)
 if(issue)return toast(issue)
 save();modal.close();metrics();stopInfo(true);toast('已开工 · 可在工程页查看')
}
