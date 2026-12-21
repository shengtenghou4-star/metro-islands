'use strict'
// Copy the game, keep the large, immutable OD paths, and give every scenario
// its own scratch buffers and ledger. Never leave a shadow world active while
// waiting for a frame. The actual opening schedule and all cash entries are used.
const steadyEconomy={demand:1,contract:1,power:1,rates:0,property:1,shares:1}
const weakEconomy={demand:.85,contract:.9,power:1.18,rates:.015,property:.82,shares:.75}
function captureWorld(){
 return {g,S,L,served,links,byCity,catchment,tot,groups,network,stationFlow,adj,localStops,stationStats,markets,forecastCache,scenarioAssumptions}
}
function activateWorld(v){
 ;({g,S,L,served,links,byCity,catchment,tot,groups,network,stationFlow,adj,localStops,stationStats,markets,forecastCache,scenarioAssumptions}=v)
}
function projection(caseInputs={},drafts=[]){
 const assumptions={...steadyEconomy,...caseInputs},groupValue=positions().value
 const data=structuredClone(g),m=data.market
 data.delegation=null
 m.property*=assumptions.property
 m.energy*=assumptions.power
 m.annual=clamp(m.annual+assumptions.rates,.004,.099)
 for(const s of m.stocks){s.price*=assumptions.shares;s.div=0}
 const lines=L.map(l=>({...l,op:{...l.op},project:l.project?data.built[l.id-D.lines.length]:null}))
 const copies=new Map()
 for(const [n,net] of markets)copies.set(n,{
  ...net,lines:net.lines.map(l=>lines[l.id]),section:new Float64Array(net.section.length),
  gates:new Float64Array(net.gates.length),daily:new Float64Array(net.daily.length)})
 let world={...captureWorld(),g:data,L:lines,markets:copies,scenarioAssumptions:assumptions,forecastCache:new Map()}
 const opening=g.cash,rows=[]
 function isolate(task){
  const previous=captureWorld()
  try{activateWorld(world);return task()}
  finally{world=captureWorld();activateWorld(previous)}
 }
 const initial=isolate(()=>{
  for(const d of drafts){
   const result=startRail(d,{manual:true,allowLoan:false})
   if(result.error)throw Error(result.error)
  }
  evaluate()
  return {mark:positions().value-groupValue,cash:g.cash,items:{...g.cashBook.items}}
 })
 function advance(){
  return isolate(()=>{
   const opened=settle(),r=g.reports[0],f=r.items
   const construction=-(f.work||0),inflow=(f.coupons||0)+(f.mature||0)+(f.distribution||0)
   const row={month:r.m,cash:r.closing,entries:r.entries,op:r.operating,service:r.service,interest:-(f.interest||0),
    construction,inflow,coupon:f.coupons||0,principal:f.mature||0,distribution:f.distribution||0,portfolio:r.valuation,
    draws:r.denied,opened:opened.length,energy:r.power,loanRate:g.market.loanRate}
   const prev=rows.at(-1)?.cash??initial.cash
   if(Math.abs(prev+row.op-construction+inflow+(f.disposal||0)-row.cash)>.00001)throw Error('未来现金核对失败')
   row.inflow+=f.disposal||0
   rows.push(row)
   return row
  })
 }
 function summary(){
  const last=rows.at(-1),low=rows.reduce((a,b)=>a.cash<=b.cash?a:b,{cash:initial.cash,month:rows[0]?.month})
  return {initial,opening,rows,last,low,op:sum(rows,r=>r.op),construction:sum(rows,r=>r.construction),inflow:sum(rows,r=>r.inflow),
   service:sum(rows,r=>r.service),energy:sum(rows,r=>r.energy),interest:sum(rows,r=>r.interest),openingCount:sum(rows,r=>r.opened)}
 }
 return {advance,summary}
}
function balanceChart(normal,stress,floor){
 const all=[...normal.rows,...stress.rows].map(r=>r.cash).concat([normal.initial.cash,stress.initial.cash])
 const top=Math.max(...all),bottom=Math.min(...all),range=Math.max(top-bottom,1)
 const x=i=>10+i*320/normal.rows.length,y=v=>12+94*(top-v)/range
 const points=r=>[r.initial.cash,...r.rows.map(t=>t.cash)].map((v,i)=>x(i)+','+y(v)).join(' ')
 return `<svg class="balancechart" viewBox="0 0 340 133" role="img" aria-label="未来十二个月现金余额，蓝绿为基准，橙红为承压">
 ${[0,.5,1].map(d=>`<path d="M10 ${12+94*d}H330" stroke="#cfdee0" stroke-dasharray="3 4"/>`).join('')}
 ${floor>=bottom&&floor<=top?`<path d="M10 ${y(floor)} H330" stroke="#8c641b" stroke-width="1.5" stroke-dasharray="3 3"/>`:''}
 ${[[stress,'#c54e31'],[normal,'#047d70']].map(([s,c])=>`<polyline points="${points(s)}" fill="none" stroke="${c}" stroke-width="2.6" stroke-linejoin="round"/>
  ${s.rows.map((r,i)=>`<circle fill="${c}" cx="${x(i+1)}" cy="${y(r.cash)}" r="2.6"><title>${dateOf(r.month)}　${money(r.cash,2)}</title></circle>`).join('')}`).join('')}
 ${[0,3,6,9,12].map(i=>`<text x="${x(i)}" y="125" text-anchor="middle" font-size="11" fill="#435d65">${i?'+'+i:'今'}</text>`).join('')}
 </svg>`
}
let liquidityCase=null
function riskPlan(source='finance',custom=false){
 play(false)
 const a=custom&&liquidityCase?liquidityCase.assumptions:weakEconomy
 const drafts=source==='batch'?pack.map(q=>q.d):[]
 const floor=source==='batch'?planOptions.reserve:source==='surplus'?Reinvest.reserve():Math.max(100,g.delegation?.active?g.delegation.reserve:0)
 liquidityCase={source,drafts,floor,assumptions:a}
 dlg('未来 12 个月 · 压力试算',
  note(source==='surplus'?'先模拟本次回投组合全部成交，再试算一年现金和持仓。不会执行交易。':drafts.length?'包含本次 '+drafts.length+' 条线路的首付、工程尾款和预计投用。只试算，不开工。':'从今天的可用现金开始，计入已承诺工程、通车、站区交付、债券本息和联营分配。','blue')+
  '<h3>调整承压条件</h3><div class="two">'+
   formNumber('出行需求变化（%）','riskDemand',Math.round((a.demand-1)*100),-60,40)+
   formNumber('公共补偿变化（%）','riskContract',Math.round((a.contract-1)*100),-100,30)+
   formNumber('用电单价变化（%）','riskPower',Math.round((a.power-1)*100),-40,100)+
   formNumber('利率变动（基点）','riskRate',Math.round(a.rates*10000),-250,500,5)+
   formNumber('楼市变化（%）','riskProperty',Math.round((a.property-1)*100),-50,50)+
   formNumber('持股市价变化（%）','riskStock',Math.round((a.shares-1)*100),-80,60)+'</div>'+
   formNumber('现金预警线（亿）','riskFloor',floor,0,1e6,.01)+
   '<p>两条路径都按真实月历逐月重算。基准保持当前市场，承压路径立即施加以上变化并维持一年。仅作经营推演，不消耗月份，不交易，也不改变授权。</p>'+
   '<div class="stickybar">'+(source==='batch'?btn('返回联审','showPack()'):source==='surplus'?btn('返回订单','Reinvest.confirm()'):'')+btn('比较两种情景','runLiquidity()','gold grow')+'</div>')
}
async function runLiquidity(){
 for(const input of modal.querySelectorAll('input[type=number]'))if(!input.reportValidity())return
 const c=liquidityCase,token=++requestId
 const rate=k=>1+Number($('risk'+k).value)/100
 c.floor=+$('riskFloor').value
 c.assumptions={demand:rate('Demand'),contract:rate('Contract'),power:rate('Power'),rates:+$('riskRate').value/10000,property:rate('Property'),shares:rate('Stock')}
 dlg('逐月核算','<div id="balanceProgress"></div><p>分别计算经营、工程和投资收付。关闭可停止。</p>')
 try{
  for(const [key,assumptions] of [['normal',steadyEconomy],['stress',c.assumptions]]){
   let sim=null
   for(let j=0;j<12;j++){
    const el=$('balanceProgress')
    if(!modal.open||!el||requestId!==token)return
    el.innerHTML=line(key==='normal'?'基准情景':'承压情景',dateOf(g.month+j))+bar(((key==='normal'?0:12)+j)/24)
    await paintSoon()
    if(!modal.open||!el.isConnected||requestId!==token)return
    sim??=c.source==='surplus'?Reinvest.forecast(assumptions):projection(assumptions,c.drafts)
    sim.advance()
   }
   c[key]=sim.summary()
  }
  showLiquidity()
 }catch(e){
  console.error(e)
  dlg('未完成试算',note(esc(e.message)+'。本局资金和时间保持原状。'))
 }
}
function showLiquidity(){
 const {normal:n,stress:s,floor,source,assumptions:a}=liquidityCase
 const issue=s.low.cash<0?'预计出现 '+money(-s.low.cash,2)+' 缺口，首次缺口见下方月表。':s.low.cash<floor?'最低现金低于预警线 '+money(floor-s.low.cash,2)+'。':'承压时最低现金仍高于预警线 '+money(s.low.cash-floor,2)+'。'
 const bridge=[['全年经营净额','op'],['其中公共补偿','service'],['其中牵引用电','energy'],['其中贷款付息','interest'],['分期工程款','construction'],['投资回款和分配','inflow']]
 const detail=n.rows.map((r,i)=>{
  const t=s.rows[i]
  return group(dateOf(r.month)+'　'+money(r.cash,1)+'　/　'+money(t.cash,1)+(t.cash<floor?'　预警':''),
   [['经营净额','op'],['工程进度款','construction'],['投资收付','inflow'],['其中到期本金','principal'],['贷款利息','interest']].map(([k,f])=>line(k,money(r[f],2)+' / '+money(t[f],2))).join('')+
   line('下月通车',r.opened+' 条')+line('期末投资估值',money(r.portfolio,2)+' / '+money(t.portfolio,2)))
 }).join('')
 dlg('一年现金试算',note(issue,s.low.cash>=floor?'blue':'')+
  stat([['基准低点 · '+dateOf(n.low.month),money(n.low.cash,2)],['承压低点 · '+dateOf(s.low.month),money(s.low.cash,2)],['基准年末现金',money(n.last.cash,2)],['承压年末现金',money(s.last.cash,2)]])+
  '<div class="flex"><b style="color:#047d70">基准</b><small>期初 '+money(n.initial.cash,2)+'</small><b style="color:#b7492c">承压</b></div>'+balanceChart(n,s,floor)+
  line('期初持仓市值冲击',profit(s.initial.mark))+
  line('全年经营净额差',profit(s.op-n.op))+
  group('差异拆分 · 基准 / 承压',bridge.map(([k,f])=>line(k,money(n[f],2)+' / '+money(s[f],2))).join('')+
   line('通车总数',n.openingCount+' 条')+line('期末持仓估值',money(n.last.portfolio,2)+' / '+money(s.last.portfolio,2)),true)+
  group('按月查看 · 基准 / 承压',detail)+
  group('试算假设与局限','<p>承压情景的需求、补偿、电价、楼市和持股价格分别为现状的 '+[a.demand,a.contract,a.power,a.property,a.shares].map(pct).join('、')+'，基准利率变动 '+Math.round(a.rates*10000)+' 个基点。存量贷款逐步重定价。</p><p>仅结算已承诺工程和已有资产。暂停新增托管决策，关闭应急借款，保留负数以展示资金缺口。股票不计未来分红或自动卖出，债券如期付息还本。持仓估值冲击本身不改变现金。期间不取随机数，实际游戏的市场仍会变化。</p>')+
  '<div class="stickybar">'+btn('调整假设',"riskPlan('"+source+"',true)")+(source==='batch'?btn('返回联审','showPack()','gold grow'):source==='surplus'?btn('返回订单','Reinvest.confirm()','gold grow'):btn('完成','modal.close()','gold grow'))+'</div>')
}
