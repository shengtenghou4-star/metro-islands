'use strict'
// Up to six unapproved urban projects. A mask refers to their original
// positions, even when the player picks the third and sixth lines first.
const Phasing=(()=>{
 const head=n=>(1<<n)-1
 const pick=(all,mask)=>all.filter((_,i)=>mask&(1<<i))
 const size=mask=>{let n=0;while(mask){n++;mask&=mask-1}return n}
 function create(c,all){
  const k=c.k
  if(!all.length||all.length>6||all.some(x=>x.k!==k||x.d.points.some(p=>p.k!==k)))throw Error('仅支持同城 1 至 6 条线路')
  const area=planningArea([{k}]),cache=new Map(),max=head(all.length)
  const before=Mesh.graph(k),count=Mesh.count(before),focus=c.avoid?before.lookup(c.avoid):null
  const outage=focus?Mesh.splitAt(before,focus):null,old=outage?new Set([...outage.branch.keys()].map(q=>q.id)):null
  const base=expansionWorld(area.cities,area.selected).tot
  function price(mask){
   if(!Number.isInteger(mask)||mask<1||mask>max)throw Error('请选择一条或多条线路')
   if(cache.has(mask))return cache.get(mask)
   const items=pick(all,mask),ds=items.map(x=>x.d),n=items.length,network=Mesh.graph(k)
   const lines=ds.map(d=>network.add(d,'pack')),v=lines[0].stops[0],seen=new Set([v])
   for(const q of seen)for(const edge of q.edges)seen.add(edge.to)
   // A reduction in the number of components elsewhere must never cancel
   // out a disconnected new line. Check the actual reachability of each.
   let issue=''
   if(lines.some(t=>!seen.has(t.stops[0])))issue='首期线路暂时不能互达。请补选连接它们的线路。'
   else if(count.vertices&&![...seen].some(q=>q.id<count.vertices))issue='首期还未接入本市运营或在建线路。'
   const after=Mesh.count(network),loops=after.cycles-count.cycles
   const hubs=network.nodes.filter(q=>[...q.via].filter(t=>t.stage==='pack').length>=2).length
   const restored=focus?outage.lost-Mesh.splitAt(network,network.lookup(c.avoid),old).lost:0
   if(c.avoid&&!restored&&!issue)issue='中断推演中，所选线路未恢复原有站对的连接。'
   const cut=Mesh.cuts(network)[0]
   // Station shells, construction duration and rolling stock are repriced
   // in actual approval order. Unselected plans do not create interchanges.
   const priced=ds.map((d,i)=>({d,e:withPlanned(ds.slice(0,i),()=>estimate(d))}))
   const cost=sum(priced,t=>t.e.cost),problem=validateBatch(c,priced)
   const late=all.filter((x,i)=>!(mask&(1<<i))&&!g.notebook.some(v=>sameRoute(v.d,x.d))).length
   if(!issue)issue=problem||(g.notebook.length+late>36?'方案库空间不足，请增加首期条数或先整理方案库。':'')
   const row={mask,n,cost,hubs,loops,restored,issue,lost:cut?.lost||0,critical:cut?.node.p.n||'',pairs:after.pairs}
   if(!issue){
    // One full assignment per subset, including changes to legacy services.
    const scenario=expansionWorld(area.cities,area.selected.concat(ds))
    const tot=scenario.tot
    row.net=tot.operation-base.operation;row.entry=tot.entries-base.entries
    row.tickets=tot.tickets-base.tickets;row.lease=tot.lease-base.lease
    row.service=tot.subsidy-base.subsidy;row.operations=tot.cost-base.cost
    row.load=Math.max(...ds.map((_,i)=>scenario.lines[L.length+area.selected.length+i].load))
    row.waiting=base.denied-tot.denied
   }
   cache.set(mask,row)
   return row
  }
  const masks=n=>Array.from({length:max},(_,i)=>i+1).filter(m=>!n||size(m)===n)
  function ranked(n,goal='net'){
   const rows=masks(n).map(price).filter(q=>!q.issue)
   const tie=(a,b)=>b.net-a.net||a.cost-b.cost||a.mask-b.mask
   return rows.sort((a,b)=>goal==='entry'?b.entry-a.entry||tie(a,b):
    goal==='mesh'?b.restored-a.restored||b.loops-a.loops||a.lost-b.lost||b.hubs-a.hubs||tie(a,b):tie(a,b))
  }
  function assemble(mask){
   const q=price(mask)
   if(q.issue)return {issue:q.issue}
   const chosen=pick(all,mask)
   // Keep original services, but regenerate each marginal forecast, in case
   // a station that was shared in the full package now needs its own shell.
   const r=reviewDrawingSet(chosen.map(x=>({d:blueprint(x.d)})))
   if(r.issue)return r
   const issue=validateBatch(c,r.items)
   if(issue)return {issue}
   if(Math.abs(sum(r.items,x=>x.e.cost)-q.cost)>1e-6||Math.abs(sum(r.items,x=>x.f.net)-q.net)>1e-6||
      Math.abs(sum(r.items,x=>x.f.riders)-q.entry)>.01)return {issue:'市场或建设条件已变，请重新生成方案'}
   const net=Mesh.graph(k)
   for(const [i,item] of r.items.entries()){
    const info=Mesh.inspect(net,item.d)
    const test=focus?Mesh.splitAt(net,net.lookup(c.avoid),old):null
    item.rec.role=chosen[i].rec.role||'首期线路'
    item.rec.mesh={x:info.through.length,link:!!info.link,saved:info.saved,alternative:info.shortest}
    net.add(item.d)
    if(test)item.rec.mesh.backup={name:c.avoid.n,restored:test.lost-Mesh.splitAt(net,net.lookup(c.avoid),old).lost}
   }
   return r
  }
  return {price,ranked,masks,assemble,cache,max,all,c}
 }
 return {create,head,pick,size}
})()


// The screen works on a private selection. Returning without accepting it
// leaves both the previous batch and the original four-map review intact.
const Mix=(()=>{
 let trial=null
 const modes={net:'月增益最高',entry:'日增进站最多',mesh:'优先成网'}
 const hint={net:'按稳定期全网月增益排序，数值相同时先选造价低的组合。',
  entry:'按全网日增进站排序。换乘不重复计入进站。',
  mesh:'先比较绕行恢复的站对，再看新增独立回路、单站中断最多失联站对和共站数量。'}
 function valid(){
  return phaseStudy?.current===pack&&planOptions===phaseStudy.c&&g.month===phaseStudy.month&&packMonth===g.month
 }
 function label(d,i){return Atlas.routeBadge(d,i)}
 function markers(mask,all){
  return all.map(({d},i)=>mask&(1<<i)?`<i style="--r:${d.color}">${esc(label(d,i))}</i>`:'').join('')
 }
 function open(n,mask=0){
  if(!valid())return toast('请重新生成方案')
  const state=JSON.stringify(g)
  if(!trial||trial.study!==phaseStudy||trial.state!==state){
   trial={study:phaseStudy,s:Phasing.create(planOptions,phaseStudy.full),state,goal:planOptions.avoid?'mesh':planOptions.goal==='coverage'?'entry':'net'}
  }
  return search(n,mask)
 }
 async function search(n,mask=0){
  const t=trial,id=++requestId
  if(!t||!valid())return
  const {s}=t,list=s.masks(n),pending=list.filter(m=>!s.cache.has(m))
  if(pending.length){
   dlg(esc(cn(s.c.k))+' · 首期组合',`<div id="mixScan"><p>逐组核对连接、造价和全网客流</p><div id="mixProgress"></div><p>仅对本批拟建线路做比选，保留各自的班次和编组。</p>${btn('返回分期比选','phaseDesk()','light wide')}</div>`)
   const anchor=$('mixScan')
   let last=-1e6
   for(const m of pending){
    if(performance.now()-last>75){
     $('mixProgress').innerHTML=bar(list.filter(q=>s.cache.has(q)).length/list.length)+'<p>已核对 '+list.filter(q=>s.cache.has(q)).length+' / '+list.length+' 组</p>'
     await paintSoon()
     if(!anchor.isConnected||!modal.open||trial!==t||id!==requestId||!valid())return
     last=performance.now()
    }
    s.price(m)
   }
  }
  t.n=n;t.rows=s.ranked(n,t.goal);t.total=list.length
  t.mask=mask||t.rows[0]?.mask||Phasing.head(n)
  render()
 }
 function sort(goal){
  const t=trial
  t.goal=goal;t.rows=t.s.ranked(t.n,goal);t.mask=t.rows[0]?.mask||t.mask
  render()
 }
 function toggle(i){
  const m=trial.mask^(1<<i)
  if(!m)return toast('请至少保留一条首期线路')
  // Reprice the player's selection immediately. Other combinations with
  // this new number of lines are evaluated only when requested.
  const t=trial,n=Phasing.size(m)
  if(n!==t.n){
   t.n=n;t.total=t.s.masks(n).length
   t.rows=t.s.masks(n).every(x=>t.s.cache.has(x))?t.s.ranked(n,t.goal):null
  }
  t.mask=m;render()
 }
 function choose(mask){
  trial.mask=mask;render()
 }
 function render(){
  if(!valid())return toast('请重新生成方案')
  const {s,mask,n,goal,rows,total}=trial,{all,c}=s,r=s.price(mask)
  const same=s.price(Phasing.head(n)),items=Phasing.pick(all,mask),later=Phasing.pick(all,s.max^mask)
  const bounds=all.flatMap(x=>x.d.points),model=Atlas.collect(c.k,items)
  const map=Atlas.plate(model,{w:422,h:256,thumbnail:true,diagram:false,names:false,bounds,origin:bounds[0],deferred:later.map(x=>x.d),zone:c.zone})
  const tab=(active,fn,title)=>`<button aria-pressed="${active}" onclick="${fn}">${title}</button>`
  const amounts=all.map((_,i)=>tab(i+1===n,'Mix.search('+(i+1)+')',(i+1)+' 条')).join('')
  const buttons=Object.keys(modes).map(key=>tab(key===goal,"Mix.sort('"+key+"')",modes[key])).join('')
  const list=all.map(({d},i)=>`<button class="mix-toggle" aria-pressed="${!!(mask&(1<<i))}" onclick="Mix.toggle(${i})" aria-label="${esc(d.name)}">
    ${markers(1<<i,all)}<span>${esc(d.points[0].n)}${d.loop?' ↻':' — '+esc(d.points.at(-1).n)}</span><b>${mask&(1<<i)?'✓':'＋'}</b></button>`).join('')
  const focus=!r.issue&&r.net<0?note('预计每月需额外补贴 '+money(-r.net,2)+'，也可暂缓开工。'):''
  const compare=r.issue?note(esc(r.issue)):same.issue||same.mask===mask?
   '<p>首付 '+money(r.cost*.3,2)+'，后续工程款 '+money(r.cost*.7,2)+'。</p>':
   `<div class="mix-delta">对照前 ${n} 条　投资 ${profitCost(r.cost-same.cost)}　日增进站 ${signed(r.entry-same.entry)}　月增益 ${profit(r.net-same.net)}</div>`
  const statBox=`<div class="mix-figures" aria-live="polite">
    <div><small>总投资</small><b>${money(r.cost,2)}</b></div>
    <div><small>日增进站</small><b>${r.issue?'—':signed(r.entry)}</b></div>
    <div><small>月增益</small><b>${r.issue?'—':profit(r.net)}</b></div></div>`
  const risk=(c.avoid?'绕行恢复 '+num(r.restored)+' 对　':'')+'共站 '+r.hubs+' 座　新增 '+r.loops+' 个回路'
  const outcome=r.issue?'':group('增益拆解与中断风险',
   line('开工首付',money(r.cost*.3,2))+line('票款变化',profit(r.tickets))+line('站区收入变化',profit(r.lease))+
   line('服务补偿变化',profit(r.service))+line('运营成本影响',profit(-r.operations))+
   line('最紧新线区间',pct(r.load))+line('减少未满足出行 / 日',signed(r.waiting))+
   (r.lost?line('中断影响最大的车站',esc(r.critical))+line('中断后失联站对',r.lost.toLocaleString()):'<p>任意一站中断，其余可达站对仍相通。</p>')+
   '<p>按本市运营、在建和所选线路模拟。中断时扣除该站及相邻区间。未选线路没有运力、收入和建设义务。估算未扣折旧及借款利息。</p>')

  const alternatives=rows?`<div class="mix-tabs mix-goals">${buttons}</div>
   <p class="mix-reason">${hint[goal]} 共 ${total} 组，${rows.length} 组满足连接、额度和暂存要求。</p>${rows.length?`
    <div class="mix-rank"><span>首期线路</span><span>回路</span><span>投资</span><span>日增进站</span><span>月增益</span></div>
    <div class="mix-list">${rows.map(q=>`<button class="mix-rank" aria-pressed="${mask===q.mask}" onclick="Mix.choose(${q.mask})">
    <span>${markers(q.mask,all)}</span><span>+${q.loops}</span><span>${money(q.cost)}</span><span>${signed(q.entry)}</span><b>${profit(q.net)}</b></button>`).join('')}</div>`:
    note('可尝试增加一条线路，或改为按原顺序分期。')}`:
   btn('比较全部 '+total+' 组 '+n+' 线方案','Mix.search('+n+','+mask+')','ink wide')
  dlg(esc(cn(c.k))+' · 首期组合',`<section class="mix">
   <div class="mix-size"><b>首期规模</b><div class="mix-tabs">${amounts}</div></div>
   <div class="mix-visual"><div class="mix-map">${map}<small>彩色首期　虚线后续　灰线原网</small></div>
   <div class="mix-design"><div class="mix-flex"><b>点线路加入或移出</b><small>${risk}</small></div>
    <div class="mix-lines">${list}</div>${statBox}${compare}</div></div>
    ${focus}${alternatives}${outcome}
    <div class="stickybar">${btn('按顺序分期','phaseDesk('+n+')')}${btn('返回联审','showPack()','light')}
    ${r.issue?'':btn(n===all.length?'整批联审':'采用这 '+n+' 条','Mix.apply()','gold grow')}</div>
    </section>`,true)
  const scroll=modal.querySelector('.mix-list'),selected=scroll?.querySelector('[aria-pressed="true"]')
  if(selected&&selected.offsetTop-scroll.offsetTop>scroll.clientHeight-selected.offsetHeight)scroll.scrollTop=selected.offsetTop-scroll.offsetTop-42
 }
 function profitCost(v){
  return (v>0?'+':'')+money(v,2)
 }
 async function apply(){
  const t=trial,{s,mask}=t
  if(!valid()||t.state!==JSON.stringify(g))return toast('试算条件变化，请重新规划')
  if(mask===s.max)return takePhase(s.all.length)
  const selected=s.price(mask)
  if(selected.issue)return toast(selected.issue)
  dlg('核对首期线路','<p id="mixQuote">正在按首期实际开工顺序复核造价、客流及换乘。</p>')
  const flag=$('mixQuote')
  await paintSoon()
  if(trial!==t||!flag.isConnected||!modal.open||!valid())return
  const result=s.assemble(mask)
  if(result.issue){render();return toast(result.issue)}
  pack=result.items
  phaseStudy.current=pack;phaseStudy.mask=mask;phaseStudy.custom=true
  showPack()
 }
 return {open,search,toggle,choose,apply,sort}
})()
