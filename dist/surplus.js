'use strict'
// Conservative rolling cap for one optional purchase channel. Existing
// holdings, loan proceeds and marks are never counted as railway surplus.
const Surplus=(()=>{
 const rails=['start','work','rush','site','equipment','overhaul']
 const funds=['purchase','participation','fees']
 function room(reserve=100){
  const reports=g.reports.slice(0,12)
  const operating=sum(reports,r=>r.operating)
  const entries=[g.cashBook,...reports]
  const spent=keys=>sum(entries,r=>sum(keys,k=>Math.max(0,-(r.items[k]||0))))
  const projects=spent(rails),securities=spent(funds)
  const accumulated=Math.max(0,operating-projects-securities)
  const a=g.delegation?.active?g.delegation:null
  const delegated=a?Math.max(0,a.budget+a.added-a.spent):0
  const floor=Math.max(100,reserve,a?.reserve||0),loss=Math.max(0,-tot.net*6)
  const pending=reserveMonths(1e8),free=Math.max(0,g.cash-floor-loss-pending-delegated)
  const limit=Math.floor(Math.min(accumulated,free)*100+1e-7)/100
  return {operating,projects,securities,accumulated,delegated,loss,floor,pending,free,limit,months:reports.length}
 }
 function orders(input){
  const {reserve,amount,weights,stock}=input
  if(!Number.isFinite(reserve)||reserve<100||reserve>1e6||!Number.isFinite(amount)||amount<.01||
   Math.abs(Math.round(amount*100)-amount*100)>1e-6)return {issue:'请输入至少 0.01 亿的金额和至少 100 亿的储备'}
  if(!Array.isArray(weights)||weights.length!==4||weights.some(w=>!Number.isInteger(w)||w<0||w>100)||sum(weights)!==100)
   return {issue:'四项比例之和须为 100%'}
  if(!Number.isInteger(stock)||stock< -1||stock>=issuers.length)return {issue:'请选择有效的模拟股票'}
  const bound=room(reserve)
  if(amount>bound.limit+1e-7)return {issue:'超过当期可回投余额，请减小金额或储备'}
  const rows=[]
  function add(type,id,part){
   if(!part)return
   const bond=type==='bond',rate=bond?.0002:.001
   const principal=Math.floor((amount*part/100)/(1+rate)*100+1e-8)/100
   const unit=bond?bondRate(id):g.market.stocks[id].price
   const qty=bond?0:principal/unit*1e8
   const annual=bond?principal*unit:0
   rows.push({type,id,part,principal,unit,annual,qty,fee:principal*rate,
    label:bond?id+' 个月固息债':issuers[id].name})
  }
  for(const [j,t] of [6,24,60].entries())add('bond',t,weights[j])
  if(stock<0)for(let j=0;j<issuers.length;j++)add('buy',j,weights[3]/issuers.length)
  else add('buy',stock,weights[3])
  if(rows.some(r=>r.principal<.01))return {issue:'分配后有一笔不足 0.01 亿，请增加总额或减少品种'}
  const fee=sum(rows,q=>q.fee),principal=sum(rows,q=>q.principal),cash=fee+principal
  const equity=sum(rows,q=>q.type==='buy'?q.principal:0)
  const bondYear=sum(rows.filter(q=>q.type==='bond'),q=>q.annual*Math.min(1,q.id/12))
  const returned=sum(rows,q=>q.type==='bond'&&q.id<=12?q.principal:0)
  return {rows,bound,input:structuredClone(input),fee,principal,cash,equity,bondYear,returned}
 }
 function stage(input){
  const quote=orders(input)
  if(quote.issue)return quote
  const live=g
  const draft={...live,fund:structuredClone(live.fund),cashBook:structuredClone(live.cashBook)}
  try{
   g=draft
   for(const row of quote.rows){
    const issue=executeTrade(row.type,row.id,row.principal)
    if(issue)return {issue:row.label+' · '+issue}
   }
   if(Math.abs(live.cash-g.cash-quote.cash)>1e-6||quote.cash>input.amount+1e-7||
    g.cash+1e-6<quote.bound.floor+quote.bound.delegated+quote.bound.pending+quote.bound.loss)
    return {issue:'组合订单与现金预留无法核对，未成交'}
   const x=positions()
   if(x.equity+x.joint>(g.cash+x.value-g.debt-reserveMonths())*.32+1e-7&&quote.equity>0)return {issue:'超过股票和联营权益合计上限'}
   return {...quote,closing:g.cash,holdings:x,after:{cash:g.cash,cashBook:g.cashBook,fund:g.fund}}
  }finally{g=live}
 }
 function execute(input){
  const quote=stage(input)
  if(quote.issue)return quote
  Object.assign(g,quote.after)
  return quote
 }
 function project(input,assumptions={}){
  const q=stage(input)
  if(q.issue)throw Error(q.issue)
  const live=g
  try{
   g={...live,...q.after}
   return projection(assumptions)
  }finally{g=live}
 }
 return {room,orders,stage,execute,project}
})()


const Reinvest=(()=>{
 let session=null
 const ways=[[50,30,20,0],[70,20,0,10],[25,25,10,40],[0,0,0,100]]
 const weightIds=['fundHalf','fundTwo','fundFive','fundRisk']
 const current=()=>session&&session.state===JSON.stringify(g)
 const profitWan=x=>(x*1e4).toLocaleString('zh-CN',{maximumFractionDigits:2})+' 万'
 function shortcut(){
  const bound=Surplus.room()
  return `<button class="row" onclick="Reinvest.open()"><div class="grow"><b>经营结余回投</b>
    <small>${bound.limit?'本期可分配 '+money(bound.limit,2):'查看结余、预留与可回投资金'}</small></div>${ico('next',15)}</button>`
 }
 function breakdown(b){
  return group('可回投资金怎么算',line('近 '+b.months+' 个月经营净额',profit(b.operating))+
   line('已付工程、站区、设备与大修',money(b.projects,2))+line('买入、参股、补资与手续费',money(b.securities,2))+
   line('尚未使用的经营结余',money(b.accumulated,2))+
   line('集团现金',money(g.cash,2))+line('保留工程尾款',money(b.pending,2))+
   line('保留托管剩余额度',money(b.delegated,2))+line('保留六个月预计亏损',money(b.loss,2))+
   line('最低现金储备',money(b.floor,2))+line('扣除预留后的现金',money(b.free,2))+
   '<p>取结余和可用现金的较小值，向下取整至 0.01 亿。结余只用最近 12 个已结算月的铁路净额，扣除同期和本月已付项目与投资。主动借款、股息、票息、卖出、到期还本和账面涨跌均不增加这一额度。这是回投页单独使用的上限，常规下单另有现金和仓位约束。</p>',!b.limit)
 }
 function open(reuse=false){
  play(false)
  const b=Surplus.room()
  if(!reuse||!current()){
   session={state:JSON.stringify(g),input:{reserve:b.floor,amount:Math.min(10,b.limit),weights:ways[0].slice(),stock:-1}}
  }
  const raw=session.input,balance=Surplus.room(raw.reserve)
  const fields=weightIds.map((id,i)=>formNumber(['半年债（%）','两年债（%）','五年债（%）','股票（%）'][i],id,raw.weights[i],0,100)).join('')
  const body=b.limit?`<div class="two">
    ${formNumber('含手续费总预算（亿）','fundAmount',raw.amount,.01,1e6,.01)}
    ${formNumber('最低现金储备（亿）','fundFloor',raw.reserve,100,1e6,.01)}</div>
   <div class="flex">${[.25,.5,1].map((q,i)=>btn(['用四分之一','用一半','用全部'][i],'Reinvest.portion('+q+')','light grow')).join('')}</div>
   <h3>选择配置</h3>
   <div class="fund-strategies">${['分期到期','短债为主','股债组合','全部股票'].map((s,i)=>btn(s,'Reinvest.set('+i+')','light')).join('')}</div>
   <div class="two">${fields}</div>
   ${formSelect('股票投向','fundCompany',[-1,...issuers.map((x,i)=>i)],['五家公司等额',...issuers.map(x=>x.name+' · '+x.sector)],raw.stock)}
   <div id="fundPreview"></div>
   <div class="stickybar">${btn('暂不回投','modal.close()')}<button class="btn gold grow" id="fundReview" onclick="Reinvest.review()">核对组合</button></div>`:
   note(!b.months?'请先结算至少一个月，之后可用经营结余配置组合。':'本期的经营结余或预留后的现金不足。可在上面查看具体扣减。','blue')+
    btn('返回经营','modal.close()','light wide')
  dlg('经营结余回投',`<section class="surplus">
   <div class="banner"><small>近 ${b.months} 个结算月 · 本次可分配</small><b id="fundAvailable">${money(balance.limit,2)}</b>
   <small>只使用铁路结余 · 不自动借款</small></div>
   <div id="fundExhibit">${breakdown(balance)}</div>${body}</section>`)
  if(b.limit){
   modal.querySelectorAll('input,select').forEach(el=>el.oninput=update)
   update()
  }
 }
 function read(){
  return {reserve:+$('fundFloor').value,amount:+$('fundAmount').value,
   weights:weightIds.map(id=>+$(id).value),stock:+$('fundCompany').value}
 }
 function portion(q){
  $('fundAmount').value=Math.floor(Surplus.room(+$('fundFloor').value).limit*q*100+1e-7)/100
  update()
 }
 function set(i){
  weightIds.forEach((k,j)=>$(k).value=ways[i][j])
  update()
 }
 function update(){
  const input=read(),b=Surplus.room(input.reserve)
  $('fundCompany').disabled=!input.weights[3]
  const prev=$('fundExhibit').querySelector('details')?.open
  $('fundAvailable').textContent=money(b.limit,2)
  $('fundExhibit').innerHTML=breakdown(b)
  if(prev)$('fundExhibit').querySelector('details').open=true
  const q=Surplus.stage(input)
  $('fundReview').disabled=!!q.issue
  const split=`<div class="surplus-split" aria-label="半年债、两年债、五年债、股票配置">${input.weights.map(w=>`<i style="flex:${Math.max(0,w)}"></i>`).join('')}</div>`
  $('fundPreview').innerHTML=q.issue?note(esc(q.issue)):split+
   line('实付含费 · '+q.rows.length+' 笔',money(q.cash,3))+line('股票市价下跌 25% 的估值变化',profit(-q.equity*.25))+
   line('未来一年债券票息 / 到期本金',money(q.bondYear,3)+' / '+money(q.returned,2))+
   '<p>各笔本金向下取整至 0.01 亿，剩余金额保留为现金。个股可能停派或重组。全部为游戏内资产。</p>'
 }
 function review(){
  if(!current())return toast('进度已改变，请重新查看结余')
  for(const field of modal.querySelectorAll('input[type=number]'))if(!field.reportValidity())return
  session.input=read()
  confirm()
 }
 function confirm(){
  if(!current())return toast('进度已改变，请重新查看结余')
  const q=Surplus.stage(session.input)
  if(q.issue)return toast(q.issue)
  const rows=q.rows.map(r=>`<div class="surplus-order"><div><b>${r.label}</b>
   <small>${r.type==='bond'?ratio(r.unit,2)+' 年息 · '+dateOf(g.month+r.id)+' 到期':'¥'+r.unit.toFixed(2)+' · 约 '+Math.round(r.qty).toLocaleString('zh-CN')+' 股'}</small></div>
   <div>${money(r.principal,2)}<small>费用 ${profitWan(r.fee)}</small></div></div>`).join('')
  dlg('核对回投组合',`<section class="surplus">${rows}
   ${line('投入本金',money(q.principal,2))}${line('交易费用',profitWan(q.fee))}
   ${line('实付合计',money(q.cash,4))}${line('成交后现金',money(q.closing,3))}
   ${line('保留工程款及托管额度',money(q.bound.pending+q.bound.delegated,2))}
   ${line('成交后持股市值',money(q.holdings.equity,2))}
   ${line('新增债券一年票息',money(q.bondYear,3))}
   <p>仅在游戏内执行一次。股票不保证分红，提前卖出债券会按当时价格结算并支付费用。各笔全部通过才成交。</p>
   ${btn('试算成交后一年现金',"riskPlan('surplus')",'ink wide')}
   <div class="stickybar">${btn('修改组合','Reinvest.open(true)')}${btn('确认回投 · '+q.rows.length+' 笔','Reinvest.buy()','gold grow')}</div>
   </section>`)
 }
 function forecast(assumptions){
  if(!current())throw Error('回投条件已变化')
  return Surplus.project(session.input,assumptions)
 }
 function reserve(){return Surplus.room(session.input.reserve).floor}
 function buy(){
  if(!current())return toast('结余或市场已变化，请重新核对')
  const r=Surplus.execute(session.input)
  if(r.issue)return toast(r.issue)
  session=null;modal.close()
  const ok=save();metrics()
  if(scene==='home')renderHome(true)
  toast(ok?'已完成 '+r.rows.length+' 笔回投，合计 '+money(r.cash,3):'本地保存失败，请导出进度')
 }
 return {open,set,update,portion,review,confirm,buy,shortcut,reserve,forecast}
})()

