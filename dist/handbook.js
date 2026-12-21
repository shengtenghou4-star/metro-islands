'use strict'
// Reference shapes are sampled in a blank world. Never add the player's
// projects to the reference drawing, never treat its saved quote as live.
const Handbook=(()=>{
 const initial=CityPlans
 const byKey=new Map(initial.map(r=>[r.k,r]))
 function model(row){
  const k=row.k,net=Mesh.graph(k,[],false),main=[]
  for(const i of byCity[k]||[]){
   const l=L[i]
   if(!l.project)net.add({name:l.name,color:l.color,loop:l.loop,points:l.st.map(stPoint)},'base',i)
  }
  const before=Mesh.count(net)
  for(const [j,x] of row.plans.entries())main.push(net.add(x.d,'pack',j))
  return {net,k,main,focus:main,stations:unique(main.flatMap(t=>t.stops)),before,cross:false}
 }
 function reprice(row){
  if(!row||!byKey.has(row.k))return {issue:'找不到开局样例'}
  const {k}=row,c={...planningDefaults(k),amount:6,budget:650,reference:k}
  const drawings=[],taken=new Set(registered().filter(t=>t.points.some(p=>p.k===k)).map(t=>t.name.replace(/\s/g,'')))
  for(const [i,plan] of row.plans.entries()){
   const d=blueprint(plan.d)
   if(taken.has(d.name.replace(/\s/g,''))){
    d.name=withPlanned(drawings.map(x=>x.d),()=>numbered(k,1))
   }
   taken.add(d.name.replace(/\s/g,''))
   drawings.push({d})
  }
  const next=reviewDrawingSet(drawings)
  if(next.issue)return next
  for(const [i,item] of next.items.entries()){
   const net=Mesh.graph(k)
   for(const prior of next.items.slice(0,i))net.add(prior.d,'pack')
   const m=Mesh.inspect(net,item.d,new Map())
   item.rec.role='多中心织网'
   item.rec.mesh={x:m.through.length,link:!!m.link,saved:m.saved,alternative:m.shortest}
  }
  const items=next.items,cost=sum(items,x=>x.e.cost),net=sum(items,x=>x.f.net),entry=sum(items,x=>x.f.riders)
  return {c,items,cost,net,entry,notice:validateBatch(c,items)}
 }
 let state=null
 const fmt=n=>Math.round(n).toLocaleString('zh-CN')
 const plus=n=>(n>=.5?'+':'')+fmt(n)
 const wan=n=>plus(n*1e4)+' 万'
 const pageSize=6
 const sorts={featured:'推荐顺序',cycles:'新增回路多',hubs:'批内共站多',risk:'中断影响低',net:'月增益高',entry:'日增进站多',cost:'总投资低'}
 const special=['330100','370800']
 function ordered(){
  const {query,sort,base,positive}=state
  const term=(typeof simplify==='function'?simplify(query):query).trim()
  const rank=x=>x.k===g.city?-1:special.includes(x.k)?special.indexOf(x.k):50
  const rows=initial.filter(t=>(!term||t.city.includes(term)||t.k.includes(term)||t.plans.some(s=>s.d.points.some(p=>p.n.includes(term))))&&
    (!base||base==='open'&&t.existing>0||base==='new'&&!t.existing)&&(!positive||t.net>=0))
  return rows.sort((a,b)=>sort==='featured'?rank(a)-rank(b):['risk','cost'].includes(sort)?a[sort]-b[sort]:b[sort]-a[sort])
 }
 function image(t,w=328,h=176,names=false){
  const key=[t.k,w,h,names,state.diagram].join('/')
  if(state.cache.has(key))return state.cache.get(key)
  const m=model(t)
  const art=Atlas.plate(m,{w,h,thumbnail:true,names,diagram:state.diagram})
  if(state.cache.size>70)state.cache.delete(state.cache.keys().next().value)
  state.cache.set(key,art)
  return art
 }
 const on=(a,b)=>a===b?'true':'false'
 const switches=()=>`<div class="book-switch"><button aria-pressed="${state.diagram}" onclick="Handbook.scheme(true)">示意</button><button aria-pressed="${!state.diagram}" onclick="Handbook.scheme(false)">地理</button></div>`
 const tagBase=t=>t.existing?'原有 '+fmt(t.existing)+' 站':'空白起步'
 function launch(reset=true){
  play(false)
  if(reset||!state)state={query:'',sort:'featured',base:'',positive:false,page:0,pins:[],diagram:true,cache:new Map(),view:'list'}
  list()
 }
 function list(){
  state.view='list'
  dlg('多中心线网方案册',`<section class="citybook">
   <div class="book-mast"><div><b>${initial.length} 城 · 每城六条线</b><p>新局参考，均衡发展，高架地铁，工程上限 650 亿。</p></div>${switches()}</div>
   <div class="book-filters">
    <label><span>搜索</span><input id="bookSearch" type="search" value="${esc(state.query)}" placeholder="城市、区划代码或站名"></label>
    ${formSelect('起始条件','bookBase',['','open','new'],['全部城市','已有线网','空白起步'],state.base)}
    ${formSelect('排序','bookSort',Object.keys(sorts),Object.values(sorts),state.sort)}
    <label class="book-profit"><input type="checkbox" id="bookIncome" ${state.positive?'checked':''}>月增益非负</label>
   </div><div id="bookGrid"></div>
   <div class="stickybar book-bottom"><div id="bookPins"></div>
    ${btn('返回规划','planDesk(true)','light')}<button id="bookCompare" onclick="Handbook.compare()" class="btn ink grow">并排比较</button></div>
    </section>`,true)
  for(const name of ['bookSearch','bookBase','bookSort','bookIncome'])$(name).oninput=filter
  grid()
 }
 function filter(){
  state.query=$('bookSearch').value
  state.base=$('bookBase').value
  state.sort=$('bookSort').value
  state.positive=$('bookIncome').checked
  state.page=0;grid()
 }
 function move(step){
  state.page+=step
  grid()
  modal.scrollTop=0
 }
 function scheme(diagram){
  state.diagram=diagram
  if(state.view==='detail')return detail(state.k)
  if(state.view==='compare')return compare()
  modal.querySelector('.book-switch').outerHTML=switches()
  grid()
 }
 function pin(k){
  const selected=state.pins
  if(selected.includes(k))selected.splice(selected.indexOf(k),1)
  else if(selected.length<3)selected.push(k)
  else return toast('最多并排比较 3 城，点已选城市可取消')
  if(state.view==='list')grid()
  else detail(k)
 }
 function card(t){
  const picked=state.pins.includes(t.k)
  return `<article class="book-card ${picked?'chosen':''}">
    <button class="book-art" onclick="Handbook.detail('${t.k}')" aria-label="查看${esc(t.city)}线网"><div><b>${esc(t.city)}</b><small>${tagBase(t)}</small></div>
    ${image(t)}
    <div class="book-counts"><span>${t.hubs} 共站</span><span>+${t.cycles} 回路</span><span>中断 ${ratio(t.risk,1)}</span></div>
    <div class="book-stats"><span>${money(t.cost,1)}</span><b class="${t.net>=0?'benefit':'loss'}">${wan(t.net)} / 月</b></div></button>
    <button class="pin-choice" aria-pressed="${picked}" onclick="Handbook.pin('${t.k}')">${picked?'已选 · 取消':'加入比较'}</button>
   </article>`
 }
 function grid(){
  const results=ordered(),pages=Math.max(1,Math.ceil(results.length/pageSize))
  state.page=clamp(state.page,0,pages-1)
  const start=state.page*pageSize
  const nav=`<div class="book-pager"><span>${results.length} 城　${state.page+1} / ${pages}</span><button ${state.page===0?'disabled':''} onclick="Handbook.move(-1)">上一页</button><button ${state.page+1>=pages?'disabled':''} onclick="Handbook.move(1)">下一页</button></div>`
  $('bookGrid').innerHTML=nav+(results.length?'<div class="book-grid">'+results.slice(start,start+pageSize).map(card).join('')+'</div>':
   '<p>没有符合条件的开局样例。可更改筛选条件，或从智能规划生成本局线路。</p>')+
   '<p>点击线路图看站序和造价。中断比例按含原网的最坏单站失联站对数计算。六线批内最多两条线同站。实际经营结果随本局网络与市场变化。</p>'
  $('bookPins').innerHTML=state.pins.length?state.pins.map(k=>`<button onclick="Handbook.pin('${k}')">${esc(cn(k))} ×</button>`).join(''):'<small>选两至三城比较</small>'
  $('bookCompare').disabled=state.pins.length<2
  $('bookCompare').textContent=state.pins.length>=2?'比较 '+state.pins.length+' 城':'并排比较'
 }

 function summary(t){
  return line('轨道投资',money(t.cost,2))+line('稳定期月增益',profit(t.net))+
   line('日增进站',plus(t.entry))+line('新站 / 批内共站',t.stops+' / '+t.hubs+' 座')+
   line('新增独立回路','+'+t.cycles+' 个')+line('最坏单站中断',ratio(t.risk,1))+
   line('最薄弱站',esc(t.critical||'无断路站'))
 }
 function compare(){
  if(state.pins.length<2)return
  state.view='compare'
  const rows=state.pins.map(k=>{
   const t=byKey.get(k)
   return `<article class="book-card">
    <div class="book-caption"><b>${esc(t.city)}</b><small>${tagBase(t)}</small></div>
    ${image(t,376,224)}
    <div class="book-meta">${summary(t)}${btn('查看'+esc(t.city)+'方案',"Handbook.detail('"+k+"')",'ink wide')}</div>
   </article>`
  }).join('')
  dlg('开局线网对照',`<section class="citybook">
   <div class="book-mast"><div><b>同一预算 · 六线联审</b><p>各城市地图独立缩放，所有金额为游戏内测算。</p></div>${switches()}</div>
   <div class="book-grid comparison" style="--n:${state.pins.length}">${rows}</div>
   <p>共站指本次六线之间可换乘的站点。回路和中断影响按本市开局全部线路加本次六线计算。已有网络规模不同，建议结合原有站数比较。</p>
   <div class="stickybar">${btn('返回方案册','Handbook.list()','light grow')}</div></section>`,true)
 }
 function detail(k){
  state.k=k;state.view='detail'
  const row=byKey.get(k),isCity=k===g.city
  const extra=[...g.built,...g.jobs].filter(p=>p.points.some(q=>q.k===k)).length
  const warning=(extra?'本局在该市已有 '+extra+' 条自建或在建线路，可以按现网重选。':'')+
    (pack.length?'载入其他城市会替换未审批的联审方案。':'')
  const info=row.plans.map((t,i)=>`<details class="book-route"><summary><i class="dot" style="--c:${t.d.color}"></i>
    <span><b>${esc(t.d.name)}</b><small>${esc(t.d.points[0].n)} — ${esc(t.d.points.at(-1).n)}</small></span>
    <span>${money(t.cost,2)}<small>${profit(t.net)} / 月</small></span></summary>
    <p>${t.km.toFixed(1)} km · ${t.d.op.cars} 节 · 高峰 ${t.d.op.peak} 分 / 平峰 ${t.d.op.gap} 分 · 日增进站 ${plus(t.entry)}</p>
    <p>${t.d.points.map(q=>esc(q.n)).join(' → ')}</p></details>`).join('')
  dlg(esc(row.city)+' · 开局参考',`<section class="citybook">
    <div class="book-mast"><div><b>${tagBase(row)} · 多中心织网</b><p>6 条高架地铁 · 每线 ${row.size} 站 · 均衡发展</p></div>${switches()}</div>
    <div class="risk-hero"><figure>${image(row,460,310,true)}<figcaption>彩色为六条新线 · 灰色为原有线路</figcaption></figure><div>${summary(row)}</div></div>
    <p>逐条展开看站序。每条增益按表中顺序依次加入，考虑已选线的换乘及分流。</p>
    ${info}
    <div class="flex">${btn(state.pins.includes(k)?'取消比较':'加入比较',"Handbook.pin('"+k+"')",'light grow')}${state.pins.length>=2?btn('比较 '+state.pins.length+' 城','Handbook.compare()','light grow'):''}</div>
    <p>${warning}按本局试算时保持站序和班次，重新检查重复工程、客流、费用和可用资金。只有批准开工才支付首款。</p>
    <div class="stickybar">${btn('方案册','Handbook.list()')}${btn('按现网重选','Handbook.generate()','ink')}${btn('按本局试算','Handbook.review()','gold grow')}</div></section>`,true)
 }
 function generate(){
  const k=state.k
  if(scene==='build')return toast('请先暂存或退出画线')
  if(g.city!==k)go(k)
  pack=[];packMonth=-1;layoutReview=phaseStudy=null
  planOptions={...planningDefaults(k),amount:6,budget:650}
  planDesk(true)
 }
 async function review(){
  if(scene==='build')return toast('请先暂存或退出画线')
  const token=state,row=byKey.get(state.k),snapshot=JSON.stringify(g)
  dlg('按本局条件复核','<div id="bookLive"><p>正在核对 '+esc(row.city)+' 的站址、班次、换乘与资金。</p></div>')
  const status=$('bookLive')
  await paintSoon()
  if(!status.isConnected||!modal.open||token!==state||snapshot!==JSON.stringify(g))return
  const q=reprice(row)
  if(q.issue)return dlg('本局线网已有变化',note(esc(q.issue))+'<p>本局原有线路和工程保持不变。按现网重选会重新生成站点和走向。</p>'+
    '<div class="flex">'+btn('返回样例','Handbook.detail(\''+row.k+'\')')+btn('按现网重选','Handbook.generate()','gold grow')+'</div>')
  state.quote={row,q,snapshot}
  const value=(label,key,fn)=>`<div class="book-diff"><span>${label}</span><span>${fn(row[key])}</span><b>${fn(q[key])}</b></div>`
  dlg(esc(row.city)+' · 本局试算',`<section class="citybook">
    <div class="book-diff"><b>6 条线</b><span>开局参考</span><b>本局估算</b></div>
    ${value('工程总额','cost',x=>money(x,2))}
    ${value('日增进站','entry',plus)}
    ${value('月净增益','net',profit)}
    ${line('全网在建尾款',money(reserveMonths(1e8),2))}
    ${line('预留 500 亿后可用于工程',money(freeCapital(500),2))}
    ${q.notice?note(esc(q.notice)+'。可在联审里缩小首期。'):''}
    <p>载入后切换至${esc(row.city)}，替换未审批的联审列表。不会扣除现金或把样例写入方案库。</p>
    <div class="flex">${btn('返回样例',"Handbook.detail('"+row.k+"')") }${btn('载入六线联审','Handbook.apply()','gold grow')}</div></section>`)
 }
 function apply(){
  const {row,q,snapshot}=state.quote
  if(snapshot!==JSON.stringify(g)||scene==='build')return toast('进度已更新，请重新试算')
  if(g.city!==row.k)go(row.k)
  pack=q.items;planOptions=q.c;packMonth=g.month;layoutReview=phaseStudy=null
  state.quote=null
  showPack()
 }
 function fromReview(k){
  if(!state)launch()
  detail(k)
 }
 return {model,reprice,launch,list,filter,grid,pin,move,compare,scheme,detail,review,generate,apply,fromReview}
})()

