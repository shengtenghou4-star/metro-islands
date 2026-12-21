'use strict'
let analysisLayer='plain',areas=[],areaCache=null
const mapThemes=[
 ['plain','线路本色','按原线路色显示已通车与在建项目。'],
 ['load','区间负荷','按双向高峰与平峰中的较大值着色，橙红外圈为拥挤站厅。'],
 ['coverage','需求空白','显示有区位需求但离车站较远的片区，点编号可生成支线。'],
 ['margin','经营盈亏','显示各线扣除直接运营成本和站务后的月净额。'],
 ['quality','设备状态','按设备健康度显示检修压力。']
]
const layerKeys={
 load:[['#139f8c','宽松'],['#ef9d19','繁忙'],['#db4c30','拥挤']],
 coverage:[['#9e4622','缺口大'],['#d99245','可补充'],['#4a889a','已有覆盖']],
 margin:[['#057b70','盈余'],['#87959a','接近平衡'],['#c45537','亏损']],
 quality:[['#0c877a','健康'],['#e09d26','留意'],['#b44032','需检修']]
}
function layer(){
 play(false)
 dlg('地图图层',mapThemes.map(([key,n,info])=>`<button class="row" onclick="applyLayer('${key}')"><span class="grow"><b>${n}</b><small>${info}</small></span>${analysisLayer===key?tag('显示中'):ico('next',16)}</button>`).join('')+
  (analysisLayer==='coverage'?btn('查看片区排名','listAreas()','gold wide'):'')+
  '<p>站点坐标来自既有线网与自建工程，颜色按当前模拟月重算。站区缺口使用地名和覆盖距离估算。</p>')
}
function applyLayer(key){
 if(!mapThemes.some(t=>t[0]===key))return
 modal.close()
 analysisLayer=key;heat=key==='load'
 if(key==='coverage'){
  if(draft){analysisLayer='plain';return toast('请先完成或取消当前草案')}
  tripFrom=null;journey=null;home(0);mode='geo'
  const list=opportunities(g.city)
  if(list.length)fit(list.slice(0,10).map(o=>pp(o.p)),mob()?52:122)
  else initCity()
  expand(false)
 }
 controls();invalidate()
}
function analysisColor(l){
 if(analysisLayer==='margin')return l.p.net<-.015?'#c45537':l.p.net>.015?'#057b70':'#87959a'
 if(analysisLayer==='quality')return l.p.health<.75?'#b44032':l.p.health<.9?'#e09d26':'#0c877a'
 if(analysisLayer==='coverage')return '#5e8995'
 return heat?l.p.load>.95?'#e34927':l.p.load>.55?'#ef9d19':'#139f8c':l.color
}
function opportunities(k){
 const signature=[g.month,k,L.length,g.jobs.length,g.serial].join('/')
 if(areaCache?.signature===signature)return areaCache.list
 const stations=[...(localStops[k]||[])].map(stPoint),pending=g.jobs.flatMap(j=>j.points.filter(p=>p.k===k))
 const active=stations.concat(pending)
 const city={k,x:C[k][1],y:C[k][2]}
 const cos=Math.max(.28,Math.cos(city.y*RAD)),step=k==='820000'?.47:stations.length>=190?1.62:1.29
 const found=[]
 for(let a=-10;a<=10;a++)for(let b=-10;b<=10;b++){
  const p={k,x:city.x+(a+(b%2)*.5)*step/111.2/cos,y:city.y+b*step*.86/111.2,n:''}
  if(!Terrain.cityContains(k,p.x,p.y)||Terrain.wet(p.x,p.y,outside(k)))continue
  const gap=Planner.span(p,active,1e4)
  if(gap<.96)continue
  const info=CityAtlas.at(k,p.x,p.y)
  const w=(info.pot*.66+info.jobs*.34)*clamp((gap-.55)/2.35,0,1)*(.68+.32*info.activity)
  if(w<1800)continue
  found.push({p,gap,weight:w,info})
 }
 const list=[]
 for(const o of found.sort((a,b)=>b.weight-a.weight)){
  if(list.some(v=>Planner.distance(o.p,v.p)<step*1.55))continue
  const names=nameSet(k,list.map(v=>v.p))
  Object.assign(o.p,chooseName(o.p,names))
  o.rank=list.length+1;list.push(o)
  if(list.length===24)break
 }
 areaCache={list,signature}
 return list
}
function coverageSurface(){
 const list=opportunities(g.city)
 areas=[]
 if(!list.length)return
 for(const cell of list.slice().reverse()){
  const [x,y]=project(pp(cell.p))
  if(!ons([x,y],90))continue
  const r=clamp(cam.z*.017,19,115)
  const s=clamp(cell.weight/list[0].weight,.18,1)
  const grad=ctx.createRadialGradient(x,y,0,x,y,r)
  grad.addColorStop(0,'rgba(222,97,24,'+(.19+.32*s)+')')
  grad.addColorStop(.45,'rgba(238,146,37,'+(.11+.18*s)+')')
  grad.addColorStop(1,'rgba(245,157,41,0)')
  ctx.fillStyle=grad;ctx.fillRect(x-r,y-r,2*r,2*r)
  if(cell.rank<=12)areas.push({x,y,cell})
 }
}
function drawAreas(){
 const taken=[]
 for(const {x,y,cell} of areas.slice().reverse()){
  if(!ons([x,y],-14)||y<66||y>H-78||taken.some(o=>Math.hypot(o[0]-x,o[1]-y)<31))continue
  const tone=cell.rank<=5?'#963c20':'#ac6322'
  circle(x,y,13,tone,'#fffdf6',2)
  ctx.fillStyle='white';ctx.font='bold 13px system-ui';ctx.textAlign='center';ctx.fillText(cell.rank,x,y+4)
  hits.push({p:[x,y],area:cell.rank-1})
  taken.push([x,y])
  if(cell.rank<=5&&cam.z>1130)label(x,y,cell.p.n,12,true,15,'#642f16')
 }
}
function listAreas(){
 const list=opportunities(g.city)
 dlg(esc(cn(g.city))+' · 需求空白',note('按潜在出行、就业吸引和最近站距综合排序。已考虑在建站。编号与地图一致，分数只用于本市比较。','blue')+
 (list.length?list.slice(0,12).map((o,i)=>`<button class="row" onclick="areaDialog(${i})"><span class="grow"><b>${i+1}　${esc(o.p.n)}</b><small>${o.info.name}型 · ${o.gap<9999?'最近站 '+o.gap.toFixed(1)+' km':'暂无车站'}</small></span>${Math.round(100*o.weight/list[0].weight)} 分 ${ico('next',15)}</button>`).join(''):'<p>没有可识别的需求空白，试试手动画线。</p>'))
}
function areaDialog(idx){
 const o=opportunities(g.city)[idx]
 if(!o)return
 play(false)
 dlg('片区 '+(idx+1)+' · '+esc(o.p.n),stat([['最近运营或在建站',o.gap<9999?o.gap.toFixed(1)+' km':'暂无车站'],['估计主导类型',o.info.name],['居住倾向',pct(o.info.homes)],['地名样本',o.info.confidence]])+
 note((o.p.origin==='fiction'?'此为游戏拟名。':'')+'潜在需求依据地名与区位推断，未计入新线分流。请生成方案后再查看全网增益。','blue')+
 '<p>附近参考点　'+(o.info.near.map(v=>esc(v.n)).join('、')||'无')+'</p>'+
 '<div class="flex">'+btn('片区排名','listAreas()')+btn('自动接入线网','feedArea('+idx+')','gold grow')+'</div>')
}
function feedArea(idx){
 const k=g.city,o=opportunities(k)[idx],stops=[...(localStops[k]||[])].map(stPoint)
 if(!o)return
 const hub=stops.length?closest(stops,p=>{
  const len=Planner.distance(o.p,p),flow=stationStats[p.sid]
  return len+.6*Math.max(0,3-len)-.96*Math.min(3,links[p.sid].length)+1.9*Math.max(0,flow.load-.9)
 }):anchor(k)
 if(Planner.distance(hub,o.p)<.3)return toast('该点距离中心站过近，请另选一个片区')
 const rec={name:cn(k)+' · '+o.p.n+'接驳线',points:[hub,o.p],mode:Planner.distance(hub,o.p)>22?1:0}
 const source=stockDraft(rec,1,true),r=connectWaypoints(source,rec.mode?4:1.58,'coverage')
 analysisLayer='plain';heat=false;modal.close();plan()
 draft=r.plan||source
 mode='geo';focusedDraft=draft;buildPanel();showDraftMap(true)
}
