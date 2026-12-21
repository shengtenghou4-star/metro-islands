'use strict'
// Same-month incremental railway cash flow. The operating world and the
// counterfactual retain identical station and service IDs, weather, prices,
// ramp-up and market state. No global variable may remain staged on yield.
const Contribution=(()=>{
 const keys=['operation','entries','pax','tickets','lease','subsidy','cost','energy','labor','vehicles','track','station','denied','pkm']
 const vector=(project)=>Object.fromEntries(keys.map(key=>[key,project(key)]))
 const diff=(a,b)=>vector(k=>a[k]-b[k])
 const factorial=[1,1,2,6,24,120,720]
 function study(ids){
  if(!Array.isArray(ids)||!ids.length||ids.length>6||ids.length!==unique(ids).length||
    !ids.every(i=>Number.isInteger(i)&&L[i]?.st.length>=2))throw Error('请选择 1 至 6 条不同的运营线')
  const changes=ids.map(i=>L[i]),n=changes.length,full=(1<<n)-1,all=new Set(ids)
  const regions=unique(ids.map(i=>network[i])).map(k=>markets.get(k))
  const group=regions.flatMap(net=>net.lines),stops=unique(changes.flatMap(l=>l.st))
  const cache=new Map(),roster=L,month=g.month
  const picked=mask=>changes.filter((l,i)=>mask&(1<<i))
  const maskOf=new Map(ids.map((id,i)=>[id,1<<i]))
  function measure(mask){
   if(!Number.isInteger(mask)||mask<0||mask>full)throw Error('无效的线路组合')
   if(roster!==L||month!==g.month)throw Error('经营月份已变化，请重新打开')
   if(cache.has(mask))return cache.get(mask)
   const kept=group.filter(l=>!all.has(l.id)||mask&maskOf.get(l.id))
   const live=links
   let result
   try{
    if(mask!==full){
     links=live.slice()
     for(const sid of stops)links[sid]=live[sid].filter(i=>!all.has(i)||mask&maskOf.get(i))
    }
    const nets=mask===full?regions:splitMarkets(kept)
    const run=Rail.run(nets,month,false,true)
    const totals=vector(k=>run.tot[k]),byLine=new Map()
    // Store line breakdowns only for the empty and full group and single
    // omissions. The remaining subsets are used for order averaging only.
    if(!mask||mask===full||Phasing.size(full^mask)===1)
     for(const l of kept){
      const p=run.lines[l.id]
      byLine.set(l.id,{pax:p.pax,entries:p.entries,net:p.net,tickets:p.tickets,load:p.load})
     }
    result={mask,totals,byLine,size:kept.length}
   }finally{links=live}
   cache.set(mask,result)
   return result
  }
  function interaction(without){
   const x=measure(full),others=[]
   for(const [id,old] of without.byLine){
    const now=x.byLine.get(id)
    const a={id,pax:now.pax-old.pax,entries:now.entries-old.entries,net:now.net-old.net,tickets:now.tickets-old.tickets,
      previous:old.load,load:now.load}
    if(Math.abs(a.pax)>.000001||Math.abs(a.net)>1e-9)others.push(a)
   }
   return others.sort((a,b)=>Math.abs(b.net)-Math.abs(a.net)||Math.abs(b.pax)-Math.abs(a.pax))
  }
  function report(){
   const base=measure(0),present=measure(full),delta=diff(present.totals,base.totals)
   const lines=changes.map((l,i)=>{
    const bit=1<<i,solo=diff(measure(bit).totals,base.totals),without=measure(full^bit)
    const last=diff(present.totals,without.totals),value=vector(()=>0)
    let low=Infinity,high=-Infinity
    // Average each marginal over all n! possible insertion orders. A
    // predecessor set of m members occurs m! (n-m-1)! times.
    for(let mask=0;mask<=full;mask++){
     if(mask&bit)continue
     const m=Phasing.size(mask),weight=factorial[m]*factorial[n-1-m]/factorial[n]
     const added=diff(measure(mask|bit).totals,measure(mask).totals)
     for(const key of keys)value[key]+=added[key]*weight
     low=Math.min(low,added.operation);high=Math.max(high,added.operation)
    }
    const direct=present.byLine.get(l.id),inv=l.project?l.project.cost+(l.project.rushPaid||0):null
    const abroad=interaction(without)
    const effect=last.operation-direct.net
    if(Math.abs(effect-sum(abroad,a=>a.net))>1e-6)throw Error('相邻线路经营变化核对失败')
    return {l,inv,solo,value,direct,last,low,high,others:abroad,external:effect}
   })
   for(const key of keys)if(Math.abs(delta[key]-sum(lines,l=>l.value[key]))>1e-5*Math.max(1,Math.abs(delta[key])))throw Error('组合贡献核对失败')
   const current=sum(lines,q=>q.direct.net),impact=interaction(base)
   const synergy=delta.operation-sum(lines,q=>q.solo.operation)
   return {ids:ids.slice(),lines,delta,current,month,orders:factorial[n],cases:cache.size,synergy,
    other:delta.operation-current,impact,base:base.totals,present:present.totals,
    capital:lines.every(q=>q.inv!=null)?sum(lines,q=>q.inv):null}
  }
  return {measure,report,picked,full,ids}
 }
 return {study,keys}
})()


const ContributionDesk=(()=>{
 let context=null
 const numeric=x=>Math.round(x).toLocaleString('zh-CN')
 const sign=x=>(x>=.5?'+':'')+numeric(x)
 function eligible(k){
  return (byCity[k]||[]).filter(i=>L[i].st.length>1)
 }
 function open(id=null){
  play(false)
  const k=id!=null&&!byCity[g.city]?.includes(id)?L[id].routes[0]:g.city
  let active=id!=null?[id]:eligible(k).filter(i=>L[i].project).slice(-6)
  if(!active.length)active=eligible(k).slice(0,1)
  context={k,active,month:g.month,state:JSON.stringify(g)}
  if(id!=null)return compute()
  select()
 }
 function select(){
  const {k,active}=context,ids=eligible(k)
  const rows=ids.slice().sort((a,b)=>!!L[b].project-!!L[a].project).map(i=>{
   const l=L[i],d=l.project,on=active.includes(i)
   return `<label class="check audit-pick"><input class="auditSelect" type="checkbox" ${on?'checked':''} value="${i}" onchange="ContributionDesk.count(this)">
    <span><b><i class="dot" style="--c:${l.color}"></i> ${esc(l.name)}</b>
    <small>${ends(l)} · ${d?dateOf(d.open)+' 通车':'原有线路'}</small></span></label>`
  }).join('')
  const cities=keys.filter(u=>eligible(u).length).sort((a,b)=>cn(a).localeCompare(cn(b),'zh-CN'))
  dlg('线路贡献复盘',`<section class="audit">
    <p>挑 1 至 6 条已通车线路，比较同一月份有、没有这组线路时的全网经营差额。计入其他线路的换乘和分流，原有经营进度保持不变。</p>
    ${formSelect('运营城市','auditCity',cities.map(String),cities.map(cn),k)}
    <div class="flex">${btn('最近通车的 6 条','ContributionDesk.latest()','light grow')}${btn('清空选择','ContributionDesk.clear()','link')}</div>
    <div class="audit-picks">${rows||'<p>这里暂时没有运营线。切换到其他运营城市即可复盘。</p>'}</div>
    <div class="stickybar"><span id="caseCount"></span>${btn('计算贡献','ContributionDesk.compute()','gold grow')}</div>
    </section>`,true)
  $('auditCity').onchange=()=>{context.k=$('auditCity').value;context.active=eligible(context.k).slice(0,1);select()}
  count()
 }
 function latest(){
  const id=eligible(context.k)
  context.active=id.filter(i=>L[i].project).slice(-6)
  if(!context.active.length){context.active=id.slice(-6);toast('本市尚无自建通车线，已选择原有线路')}
  for(const el of modal.querySelectorAll('.auditSelect'))el.checked=context.active.includes(+el.value)
  count()
 }
 function clear(){
  for(const el of modal.querySelectorAll('.auditSelect'))el.checked=false
  count()
 }
 function count(input){
  const read=()=>[...modal.querySelectorAll('.auditSelect:checked')].map(x=>+x.value)
  if(input&&read().length>6){input.checked=false;toast('每次最多复盘 6 条线')}
  const list=context.active=read(),n=list.length
  $('caseCount').textContent='已选 '+n+' 条'+(n?' · '+(1<<n)+' 个组合':'')
 }
 function fresh(){
  return context&&context.month===g.month&&context.state===JSON.stringify(g)
 }
 async function compute(){
  if(!fresh())return toast('本月状态已变化，请重新打开复盘')
  const token=context,{active}=token
  if(!active.length||active.length>6)return toast('请选择 1 至 6 条线')
  const task=Contribution.study(active)
  dlg('计算线路贡献','<div id="caseProgress"></div>'+btn('返回选线','ContributionDesk.select()','light wide'))
  const out=$('caseProgress')
  for(let m=0;m<=task.full;m++){
   if(m===0||m%4===0||m===task.full){
    out.innerHTML=bar(m/(task.full+1))+'<p>正在复算本月的客流和收支 · '+(m+1)+' / '+(task.full+1)+'</p>'
    await paintSoon()
    if(token!==context||!out.isConnected||!modal.open||!fresh())return
   }
   task.measure(m)
  }
  token.report=task.report()
  show()
 }
 function networkMap(r){
  const ordered=r.ids.map(i=>L[i])
  const cities=new Set(ordered.flatMap(l=>l.routes))
  const net=Mesh.graph(cities,[])
  const focus=net.paths.filter(t=>r.ids.includes(t.key))
  const model={k:context.k,net,stations:net.nodes,main:net.paths,focus,cross:cities.size>1}
  return Atlas.plate(model,{w:395,h:214,thumbnail:true,names:false,diagram:false})
 }
 function deltaRows(effect){
  return line('票款',profit(effect.tickets))+line('租金及广告',profit(effect.lease))+
   line('公共服务补偿',profit(effect.subsidy))+line('运营支出变化',profit(effect.cost))+
   line('月经营净增益',profit(effect.operation))
 }
 function others(rows){
  if(!rows.length)return '<p>其余运营线没有可测的经营变化。</p>'
  return '<div class="audit-neighbor"><span>受影响线路</span><span>日进站</span><span>月票款</span><span>月净额</span></div>'+
   rows.slice(0,8).map(q=>`<div class="audit-neighbor"><span><i class="dot" style="--c:${L[q.id].color}"></i> ${esc(L[q.id].name)}</span>
    <span>${sign(q.entries)}</span><span>${profit(q.tickets)}</span><b>${profit(q.net)}</b></div>`).join('')+
   (rows.length>8?'<p>按经营变化绝对值列出前八条。</p>':'')
 }
 function show(){
  if(!fresh())return toast('本期经营数据已更新')
  const r=context.report,d=r.delta,single=r.ids.length===1
  const title=single?esc(r.lines[0].l.name):cn(context.k)+' · '+r.ids.length+' 条运营线'
  const notes=single?'本线':'所选线路'
  const mix=r.capital?line('累计轨道建设投入',money(r.capital,2))+line('当月增益简单年化 / 建设投入',ratio(d.operation*12/r.capital,2)):''
  const base=`<div class="risk-hero"><figure>${networkMap(r)}<figcaption>${dateOf(r.month)} · 彩色为本组运营线</figcaption></figure>
   <div><b>${title}</b>
    ${line(notes+'账面月净额',profit(r.current))}
    ${line('其他线路净额变化',profit(r.other))}
    ${line('全网月净增益',profit(d.operation))}
    ${line('新增进站 / 日',sign(d.entries))}
    ${line('新增换乘 / 日',sign(d.pax-d.entries))}
   </div></div>`
  const formula=`<p class="audit-message">${r.other>1e-6?'带动其他线路增收或节约成本，合计改善 '+money(r.other,3)+'。':r.other< -1e-6?'其他线路合计少赚 '+money(-r.other,3)+'，全网效果已计入这部分变化。':'对其他线路未产生可测的净收益影响。'}${!single?'点选任一行查看单线贡献。':''}</p>`
  const table=single?'':`<div class="audit-list"><div class="audit-row"><span>线路</span><span>本线净额</span><span>分摊贡献</span><span>日增进站</span></div>
   ${r.lines.map((v,i)=>`<button class="audit-row" onclick="ContributionDesk.choose(${i})" aria-pressed="false">
    <span><i class="dot" style="--c:${v.l.color}"></i> ${esc(v.l.name)}</span>
    <span>${profit(v.direct.net)}</span><b>${profit(v.value.operation)}</b><span>${sign(v.value.entries)}</span></button>`).join('')}
    <div class="audit-row"><b>合计</b><b>${profit(r.current)}</b><b>${profit(d.operation)}</b><b>${sign(d.entries)}</b></div></div>
   <p>已计算 ${r.cases} 种线路组合，平均 ${r.orders} 种接入顺序的增量。分摊贡献和日增进站可以直接相加，显示值有四舍五入。</p>`
  const financial=group('全组收支和建设投入',deltaRows(d)+mix+
    line('日未满足出行变化',sign(d.denied))+
    (single?'':line('组合增益减去各线独立增益之和',profit(r.synergy)))+
    '<p>只列受影响线网，其他网络在两种情景下完全相同。月经营净增益等于票款、租金及补偿的变化减去运营支出变化。轨道建设投入含赶工费，不含后续改造和融资。原有线路无可靠造价时不计算建设回报。</p>')
  dlg('线路贡献复盘',`<section class="audit">${base}${formula}${table}
   <div id="auditDetail"></div>${financial}
   ${single?'':group('组外线路的换乘与分流',others(r.impact))}
   ${group('计算口径与限制','<p>按本月在营线路、市场、服务和爬坡比例重算保留每组线路时的出行需求、成本和补偿。移去某线后，它独有的站点也退出测算，共站由其余线路承担运营费用。剩余线路不替代停开班次，不计停运赔偿、替代公交或处置收入。</p><p>这是条件模拟，未扣贷款利息、折旧、建设支出和大修。未满足出行只含仍存在的需求，减线引起的出行消失不会全算为滞留。静态年化仅将本月乘十二，不能替代长期现金流。</p>')}
   <div class="stickybar">${btn('重新选线','ContributionDesk.select()')}${btn('查看本线调度','ContributionDesk.dispatch()','gold grow')}</div>
   </section>`,true)
  choose(0)
 }

 function choose(i){
  const r=context.report,v=r.lines[i],f=v.l.project?.forecast
  context.index=i
  modal.querySelectorAll('button.audit-row').forEach((q,j)=>q.setAttribute('aria-pressed',i===j?'true':'false'))
  const plus=r.lines.length>1
  const groupDetail=plus?`${line('本组只保留这条线',profit(v.solo.operation))}
    ${line('分摊后的贡献',profit(v.value.operation))}
    ${line('保留其余所有线路再加本线',profit(v.last.operation))}
    ${line('不同组合下的月增益区间',profit(v.low)+' 至 '+profit(v.high))}
    <p>第一项按从本组空白开始算，第三项只拿掉这一条作比较。两种口径都保留组外线路。多条线的第三项相加可能重复计算换乘收益。</p>`:''
  const forecast=f?group('审批预测与本月对照',
    line('审批时预计日进站增量',sign(f.riders))+line('本月有无本线的日进站差',sign(v.last.entries))+
    line('审批时全网月增益',profit(f.net))+line('本月有无本线的全网差额',profit(v.last.operation))+
    line('本月与审批净增益差',profit(v.last.operation-f.net))+
    '<p>审批按当时的需求、服务和先选项目试算稳定期。本月按已通车线、当前经营条件和爬坡比例计算，偏差可能来自开通次序、市场、调度和网络变化。</p>'):''
  const table=group('受本线影响的其他线路',others(v.others),!plus)
  $('auditDetail').innerHTML=`<div class="audit-focus"><b><i class="dot" style="--c:${v.l.color}"></i> ${esc(v.l.name)}</b> · ${ends(v.l)}
   ${groupDetail}
   ${line('本线经营净额',profit(v.direct.net))}
   ${line('其余线路合计变化',profit(v.external))}
   ${line('全网月净增益 · 只对照本线',profit(v.last.operation))}
   ${line('全网日进站变化 · 只对照本线',sign(v.last.entries))}
   </div>${forecast}${table}`
 }
 function dispatch(){
  if(!fresh())return toast('进度已更新，请重新复盘')
  const l=context.report.lines[context.index].l
  modal.close()
  if(!l.routes.includes(g.city))go(context.k)
  openLine(l.id)
 }
 return {open,select,compute,count,show,choose,latest,clear,dispatch}
})()

