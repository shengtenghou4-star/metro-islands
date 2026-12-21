'use strict'
// Read the same capacity-constrained flows used by the month's accounts.
// Raw OD samples are intentionally not displayed as individual travellers.
function journeysAt(sid){
 const market=markets.get(network[links[sid][0]])
 const inbound=new Map(),outbound=new Map(),changes=new Map()
 let alight=0,board=0,switching=0,unserved=0,pk=0
 function tally(store,key,n){store.set(key,(store.get(key)||0)+n)}
 for(let i=0;i<market.samples.length;i++){
  const s=market.samples[i]
  const first=s.from===sid,last=s.to===sid
  if(!first&&!last&&!s.legs.some(leg=>leg.from===sid))continue
  let peak=Math.min(market.gates[s.from],market.gates[s.to]),flat=1
  for(const leg of s.legs)peak=Math.min(peak,market.gates[leg.from])
  for(const e of s.route){
   peak=Math.min(peak,market.section[e*2]);flat=Math.min(flat,market.section[e*2+1])
  }
  const x=market.daily[2*i],y=market.daily[2*i+1],count=x*peak+y*flat
  if(first){tally(outbound,s.to,count);board+=count;pk+=x*peak;unserved+=x+y-count}
  if(last){tally(inbound,s.from,count);alight+=count}
  for(let j=1;j<s.legs.length;j++){
   if(s.legs[j].from!==sid)continue
   const key=s.legs[j-1].l.id+'/'+s.legs[j].l.id
   tally(changes,key,count);switching+=count
  }
 }
 const rank=m=>[...m.entries()].sort((a,b)=>b[1]-a[1])
 return {board,alight,switching,unserved,pk,outbound:rank(outbound),inbound:rank(inbound),changes:rank(changes)}
}
function stationJourneys(sid){
 play(false)
 const q=journeysAt(sid)
 const places=(data,base)=>data.slice(0,8).map(([id,n])=>`<button class="row" onclick="modal.close();openStop(${id})"><div class="grow"><b>${esc(S[id][0])}</b><small>${esc(cn(S[id][3]))} · ${pct(n/(base||1))}</small>${bar(n/Math.max(1,data[0][1]))}</div>${num(n)}${ico('next',14)}</button>`).join('')||'<p>本期暂无出行。</p>'
 const changes=q.changes.slice(0,8).map(([key,n])=>{
  const [a,b]=key.split('/')
  return line(ln(L[a])+' → '+ln(L[b]),num(n)+' / 日')
 }).join('')
 dlg(esc(S[sid][0])+' · 客流剖面',stat([['每日进站',num(q.board)],['高峰进站占比',pct(q.pk/(q.board||1))],['每日出站',num(q.alight)],['换乘量',num(q.switching)]])+
  note('基于模拟出行样本，按实际通过站厅和区间容量的客流列示。仅用于判断主要流向，未列出的站点也可能有往来。','blue')+
  (changes?group('换乘方向',changes,true):'')+
  group('从本站出发 · 目的地',places(q.outbound,q.board),true)+
  group('到达本站 · 客流来源',places(q.inbound,q.alight))+
  line('因容量不足未能出发',num(q.unserved)+' 人次 / 日')+btn('调整停车时间','platformDesk('+sid+')','gold wide'))
}
function stationStopOp(l,sid,seconds){
 const index=l.st.indexOf(sid)
 if(index===-1)throw Error('车站没有该交路')
 const atStop={...l.op.atStop}
 if(seconds==null)delete atStop[index]
 else{
  if(!Number.isInteger(seconds)||seconds<20||seconds>90)throw Error('无效停站秒数')
  atStop[index]=seconds
 }
 const op={...l.op,atStop}
 if(!Object.keys(atStop).length)delete op.atStop
 return op
}
let stopTrial=null
function platformDesk(sid,id=links[sid][0]){
 play(false)
 const l=L[id],i=l.st.indexOf(sid)
 const times=[...new Set([25,30,35,40,45,50,55,60,65,70,75,80,85,90,dwellAt(l.op,i)])].sort((a,b)=>a-b)
 const lines=links[sid].map(j=>`<option value="${j}" ${j===id?'selected':''}>${ln(L[j])} · ${ends(L[j])}</option>`).join('')
 const timeOpts=times.map(sec=>`<option value="${sec}" ${l.op.atStop?.[i]===sec?'selected':''}>固定 ${sec} 秒</option>`).join('')
 dlg(esc(S[sid][0])+' · 站台调度',`<label>选择交路</label><select id="servingLine" onchange="platformDesk(${sid},+this.value)">${lines}</select>
  <label>本站停车时间</label><select id="dwellSeconds" onchange="tryPlatform(${sid},${id})"><option value="">跟随全线 · ${l.op.dwell} 秒</option>${timeOpts}</select>`+
  '<p>停车时间影响本站相邻区间的上下客能力。多停几秒会增加旅时，高峰时也可能需要多配一列车。仅调整所选交路。</p><div id="platformEffect"></div>')
 tryPlatform(sid,id)
}
function tryPlatform(sid,id){
 const l=L[id],seconds=$('dwellSeconds').value,i=l.st.indexOf(sid)
 const op=stationStopOp(l,sid,seconds===''?null:+seconds)
 const changed=JSON.stringify(op.atStop)!==JSON.stringify(l.op.atStop)
 const trial=changed?Rail.trial(l,op):{p:l.p,effect:0,change:0,denied:0}
 const cost=opCapex(l,op),before=l.p,after=trial.p
 stopTrial={sid,id,op,cost}
 const indices=unique([(i===0&&l.loop?l.st.length:i)-1,i]).filter(j=>before.segments[j])
 $('platformEffect').innerHTML=stat([['全网月增益',profit(trial.effect)],['新增进站 / 日',delta(trial.change)],['减少未满足 / 日',delta(trial.denied)],['需增购车辆',money(cost,2)]])+
  line('停车时长',dwellAt(l.op,i)+' → '+dwellAt(op,i)+' 秒')+line('全程运行',before.min.toFixed(2)+' → '+after.min.toFixed(2)+' 分')+
  line('上线所需列数',before.fleet+' → '+after.fleet+' 列')+
  '<h3>相邻区间高峰负荷</h3>'+indices.map(j=>line(pointName(S[l.st[j]][0],S[l.st[(j+1)%l.st.length]][0]),ratio(before.segments[j].pk,2)+' → '+ratio(after.segments[j].pk,2))).join('')+
  (changed?cost>g.cash?note('车辆购置资金不足'):btn(cost?'支付 '+money(cost,2)+' 并应用':'应用本站调度','applyPlatform()','gold wide'):'')
}
function applyPlatform(){
 const c=stopTrial
 if(!c||scene!=='stop'||selected!==c.sid)return
 const l=L[c.id]
 if(!commissionOps(l,c.op))return toast('可用现金不足')
 reassign(new Set([network[c.id]]));save();stopTrial=null
 modal.close();metrics();stopInfo(true);toast('已生效 · '+l.name+' / '+S[c.sid][0])
}
