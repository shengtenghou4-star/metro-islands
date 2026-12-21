'use strict'
const ratio=(v,n=1)=>(100*v).toFixed(n)+'%',signed=n=>(n>0?'+':'')+num(n),wan=n=>Math.round(n*10000).toLocaleString('zh-CN')+' 万'
const action=(name,fn,kind='')=>`<button class="action ${kind}" onclick="${fn}">${name}${ico('next',15)}</button>`
const group=(name,body,open=false)=>`<details class="fold" ${open?'open':''}><summary>${name}</summary>${body}</details>`
const subhead=(name,text)=>`<div class="subhead"><h3>${name}</h3>${text||''}</div>`
const delta=(v,good=true)=>`<span class="${v===0?'':(v>0)===good?'good':'bad'}">${signed(Math.round(v))}</span>`
const pointName=(a,b)=>esc(a)+' 至 '+esc(b)
function curve(values,color='#057e78',height=68){
 if(values.length<2)return '<small>结算两个月后显示走势</small>'
 const top=Math.max(...values),bottom=Math.min(...values),range=top-bottom||1
 const x=i=>4+292*i/(values.length-1),y=v=>4+(height-10)*(top-v)/range
 const points=values.map((v,i)=>x(i).toFixed(2)+','+y(v).toFixed(2)).join(' ')
 return `<svg class="curve" viewBox="0 0 300 ${height}" aria-hidden="true">
 <polygon points="4,${height} ${points} 296,${height}" fill="${color}" opacity=".085"></polygon>
 ${bottom<0&&top>0?'<path stroke="#a9b5b9" stroke-dasharray="4 4" d="M0 '+y(0)+'h300"/>':''}
 <polyline points="${points}" fill="none" stroke="${color}" stroke-width="2.35" stroke-linecap="round" stroke-linejoin="round"/>
 <circle cx="296" cy="${y(values.at(-1))}" r="3.2" fill="${color}"/></svg>`
}
function cityWatch(k,list){
 const stops=[...(localStops[k]||[])]
 if(!stops.length)return ''
 const top=stops.sort((a,b)=>stationStats[b].load-stationStats[a].load)[0]
 const t=stationStats[top],r=list.reduce((a,b)=>a.p.load>b.p.load?a:b)
 const s=t.load>=.94,label=s?'站厅压力':'高峰断面'
 const moneyFlow=sum(list,l=>l.p.net)
 return `<div class="watch"><button onclick="cityDesk()"><span><small>关联线路月净额</small><b>${profit(moneyFlow)}</b></span>${ico('next',15)}</button>
 <button onclick="${s?'openStop('+top+')':'openLine('+r.id+',true,2)'}"><span><small>${label} · ${pct(s?t.load:r.p.load)}</small><b>${s?esc(S[top][0]):ln(r)}</b></span>${ico('next',15)}</button></div>`
}
function cityDesk(){
 play(false)
 const k=g.city,ls=(byCity[k]||[]).map(i=>L[i]),stops=[...(localStops[k]||[])]
 const entries=sum(stops,i=>stationStats[i].entry),miss=sum(stops,i=>stationStats[i].denied)
 const top=stops.sort((a,b)=>stationStats[b].load-stationStats[a].load)
 const rows=top.slice(0,7).map(i=>`<button class="row" onclick="modal.close();openStop(${i})"><div class="grow"><b>${esc(S[i][0])}</b><small>日进站 ${num(stationStats[i].entry)} · ${stationStats[i].site.a.name}</small></div><strong>${pct(stationStats[i].load)}</strong>${ico('next',16)}</button>`).join('')
 dlg(esc(cn(k))+' · 运营诊断',stat([['日进站',num(entries)],['日未满足出行',num(miss)],['关联线净额',profit(sum(ls,l=>l.p.net))],['满载区间超限',ls.filter(l=>l.p.load>1).length+' 条线']])+
 line('票务收入',money(sum(ls,l=>l.p.tickets),2))+line('商业收入',money(sum(ls,l=>l.p.lease),2))+line('公共服务补偿',money(sum(ls,l=>l.p.subsidy),2))+line('运营付现',money(sum(ls,l=>l.p.cost),2))+
 '<p>'+'本站客源按区位和地名模拟。'+'跨市线路按整条交路列示，合并账簿只计算一次。下方按站厅高峰负荷排序。</p>'+rows+btn('试算本市调度','optimize(true)','gold wide'))
}
function buildHub(){
 const a=g.delegation,active=a?.active
 return `<div class="banner"><small>${esc(cn(g.city))} · 建设计划</small><b>${active?'托管执行中':'多线联审'}</b><p>${active?'授权剩余 '+money(a.budget+a.added-a.spent,2)+' · '+dateOf(a.end)+' 到期':'一起选择走廊、比较增量和造价，多条线路一次开工。'}</p>
 <div class="flex">${btn('智能规划','planDesk()','gold grow')}${btn(active?'查看托管':'设置托管','delegationPanel()','darkbtn grow')}</div></div>`+
 (a?.active&&a.last?note('最近决策 · '+esc(a.last),'blue'):'')+
 (g.works.length?group('站区改造 · '+g.works.length+' 项',g.works.map(w=>action(esc(S[w.sid][0])+' · '+civilWorks[w.key].name+'　'+(w.open-g.month)+' 月','openStop('+w.sid+')')).join('')):'')
}
function financePanel(){
 const predicted=incomeForecast(),flows=g.cashBook.items
 const history=g.reports.slice(0,24)
 return `<div class="banner"><small>预计月底现金 · 不含未宣派股息</small><b>${money(g.cash+predicted.total,2)}</b>
 <small>预计本月变动 ${profit(g.cash+predicted.total-g.cashBook.start)}　已付工程款 ${money(-(flows.start||0)-(flows.rush||0),2)}</small></div>`+
 subhead('经营收支',btn('口径','modelGuide()','link'))+
 line('票务收入',money(tot.tickets,2))+line('站区租金与广告',money(tot.lease,2))+line('公共服务补偿',money(tot.subsidy,2))+
 group('运营支出　'+money(tot.cost,2),expenseRows(tot))+
 line('利息前经营现金流',profit(tot.operation))+line('当月贷款利息',money(tot.interest,2))+line('经营净额',profit(tot.net))+
 line('票款覆盖率',pct(tot.tickets/tot.cost))+line('本月工程尾款',money(reserveMonths(1),2))+
 line('债券收息及还本',money(predicted.coupons+predicted.principal,2))+
 action('线路贡献复盘','ContributionDesk.open()')+action('当月流水与资金占用','cashReport(-1)')+action('试算未来 12 个月现金','riskPlan()')+
 subhead('负债与储备',tag('贷款年息 '+ratio(g.market.loanRate,2)))+
 line('未偿贷款',money(g.debt,2))+line('全部待付工程款',money(reserveMonths(1e8),2))+line('新增贷款年息',ratio(creditRate(),2))+
 line('近月经营现金付息覆盖',financingGuard().cover==null?'未发生付息':financingGuard().cover.toFixed(2)+' 倍')+
 (financingGuard().why?note(financingGuard().why+'。托管将暂停新增工程与投资。'):'')+
 line('融资压力',pct(g.market.pressure))+bar(g.market.pressure,g.market.pressure>.5?'#c05135':'#0a897b')+
 '<div class="flex">'+btn('借入 500 亿','loan(500)','light grow')+btn('偿还至多 500 亿','loan(-500)','light grow')+'</div><p>现金不足时按 10 亿补借并暂停托管。存量利率按三年重定价进度逐月调整。</p>'+
 subhead('经营净额走势',tag('最近 '+history.length+' 月'))+curve(history.map(r=>r.operating).reverse())+
 (history.length?history.map((r,i)=>`<button class="row" onclick="cashReport(${i})"><div class="grow"><b>${dateOf(r.m)}</b><small>期末现金 ${money(r.closing,2)}</small></div><div class="right">${profit(r.operating)}<small>现金变化 ${profit(r.closing-r.opening)}</small></div>${ico('next',15)}</button>`).join(''):note('推进一个月后可逐月查账。','blue'))+
 (g.history.length>g.reports.length?group('旧版结算记录',g.history.slice(g.reports.length).map(([m,r,c,j,b])=>line(dateOf(m)+' 期末',money(b,2))).join('')):'')
}
function expenseRows(t){
 return line('牵引电费',money(t.energy,2))+line('行车人员',money(t.labor,2))+line('车辆与检修',money(t.vehicles,2))+line('轨道维护',money(t.track,2))+line('车站及物业',money(t.station,2))
}
function cashReport(idx){
 const r=g.reports[idx],b=r||g.cashBook,m=r?r.m:g.month
 const rows=Object.entries(b.items)
 const total=sum(rows,([,v])=>v),opening=r?r.opening:b.start,closing=r?r.closing:g.cash
 const prev=g.reports[idx+1]
 let compare=''
 if(r&&prev){
  const changes=['tickets','lease','subsidy','cost','interest'].map(k=>[flowNames[k],(r.items[k]||0)-(prev.items[k]||0)])
  compare=group('经营净额环比　'+profit(r.operating-prev.operating),changes.map(([n,v])=>line(n+' 影响',profit(v))).join('')+line('进站人次 / 日',delta(r.entries-prev.entries))+line('未满足出行 / 日',delta(r.denied-prev.denied,false)))
 }
 dlg(dateOf(m)+(r?' · 结算单':' · 已发生流水'),
 stat([['期初现金',money(opening,2)],['现金净变动',profit(total)],['期末'+(r?'':'前可用')+'现金',money(closing,2)],['对账差额',Math.abs(opening+total-closing)<1e-6?'0 元':money(opening+total-closing,2)]])+
 compare+subhead('现金收支',tag('实际收付'))+(rows.map(([k,v])=>line(flowNames[k],profit(v))).join('')||'<p>本月还没有现金收付。</p>')+
 (b.notes.length?group('项目流水明细',b.notes.map(([k,v,n])=>line(esc(n),profit(v))).join('')):'')+
 (r?'<h3>管理口径损益</h3>'+line('经营净额（已扣贷款利息）',profit(r.operating))+line('股息、债息与联营分红',profit((r.items.dividends||0)+(r.items.coupons||0)+(r.items.distribution||0)))+line('处置损益',profit(r.booked))+line('持仓浮盈及联营权益变动',profit(r.mark))+line('大修及手续费',profit((r.items.fees||0)+(r.items.overhaul||0)))+line('新增资产折旧',profit(-r.depreciation))+line('本月模拟损益',profit(r.earnings))+note('折旧、未出售证券的价格涨跌均不改变现金。证券本金、工程款和借还款不直接计入损益。','blue')+stat([['日进站',num(r.entries)],['含换乘日乘次',num(r.pax)],['未满足出行',num(r.denied)],['平均候车',r.wait.toFixed(1)+' 分']]):
 note('未结算的经营款、工程尾款和债息将在月底入账。','blue')))
}
function modelGuide(){
 dlg('模型说明 · 群岛版 1.1 RC1',`<h3>怎样形成换乘和回路</h3>
 <p>只有共用站点才能换乘。环线的首尾区间会实际开行列车。独立回路按轨道区间数减车站数再加连通片区数计算，重合区间只计一次。中断推演只看本市，忽略停运站自身和对外绕行。</p>
 <p>整批预览会计入在建线。分期比选可在指定条数下比较不同组合，每组都重新估算共站造价、换乘和分流。月增益包含公共补偿和运营成本，未扣除工程款、折旧和利息。</p>
 <h3>一次出行，只付一张票</h3>
 <p>居住、就业、枢纽和地名密度用来估计站点吸引力。每站按距离与出行时间抽取最多 15 个目的地，按行车、等车、换乘步行和票价选择路径。车站客流、建筑类型和财务数据均为模拟，未接入真实刷卡、地籍或市场行情。</p>
 <p>标价按各乘车段里程的平方根加权，再按行程长短调整。通勤优惠只在早晚高峰生效。一次出行分摊给途经各线，换乘增加乘次，不重复产生整张票款。</p>
 <p>跨城快线和高速城际另估算城市对之间的直达和同站换乘出行。相同客源按车程、班次、接驳与票价同其他服务和外部交通分流。各段跨城票款按本线标价和乘坐里程占比计算。新建快线跨城单段达到 28 公里时，单独估算城际客源。自建跨城线超过 60 公里逐步削减公共补偿，150 公里及以上不计。长途客流为情景假设，未用铁路售票数据校准。</p>
 <h3>客流怎样变成现金</h3><p>高峰合计 4 小时，平峰为余下时段。车辆容量、停站、准点、方向不均和闸机决定可接纳人数。最紧张区间或站厅约束整段行程，不把未能出行者计为乘客。选择节能模式会延长旅时，预防检修能延缓设备老化。</p>
 <p>当月收入按实际日历天数结算。低票价、可靠、全天服务的线路另获模拟公共服务补偿，基数取线路公里和列车公里的较低额度，另按接待人次计费并设上限。自建线全日客运人公里不足额定运能的 5% 时，再按利用率削减补偿，最低保留 18%。费用分为牵引电力、行车人工、车辆、线路、站务。票款不能覆盖成本的线路仍可能有公共价值。</p>
 <h3>预算与风险</h3><p>企业按经营现金、工程承诺、债务成本和市场周期管理资金。工程首付 30%，其余均摊。新增自建线路 35 年、站区 15 或 30 年、设备 15 年直线折旧。没有旧资产原值时不追溯折旧；不模拟税费和完整会计报表。</p>
 <p>证券为虚构。宏观景气、利率、楼市、电价与个股冲击同时影响经营和持仓。分红、债息入账，债券到期收回本金，股价下跌会产生真实的游戏内损失。</p>
 <h3>模型说明</h3><p>城市和客流均为程序生成。</p><p>出行分布和路径成本借鉴 <a href="https://www.aequilibrae.com/latest/python/distribution_procedures/classes.html" target="_blank" rel="noreferrer">AequilibraE</a> 和 <a href="https://opentripplanner.readthedocs.io/en/latest/RouteRequest/" target="_blank" rel="noreferrer">OpenTripPlanner</a>。资金压力与利率平滑改编自 <a href="Open-Historia-LICENSE.txt" target="_blank">Open Historia · MIT</a>。</p>`)
}
