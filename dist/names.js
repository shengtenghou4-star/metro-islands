'use strict'
// Approximate place lookup. The compact grid uses 0.1-degree cells and local
// offsets in 1e-4 degrees. It contains public geographic names, not player data.
const placeCache=new Map()
function placeBlock(i,j){
 const key=i*1000+j
 if(!placeGrid[key])return []
 if(!placeCache.has(key)){
  if(placeCache.size>=120)placeCache.delete(placeCache.keys().next().value)
  placeCache.set(key,placeGrid[key].split(',').map(v=>[v.slice(3),i/10+(v.charCodeAt(0)-0x3500)/10000,j/10+(v.charCodeAt(1)-0x3500)/10000,Number(v[2])]))
 }
 return placeCache.get(key)
}
function choicesAt(o){
 const {x,y,k}=o,cx=Math.floor(x*10),cy=Math.floor(y*10),cos=Math.cos(y*RAD)
 let scores=new Map()
 function consider(n,u,v,t){
  if(!n||/^(民主|和平|团结|建设|幸福|解放|胜利|前进|红旗|中心|大众|人民|新建|红星)$/.test(n)||n===cn(k)||n===cn(k)+'市'||n.length>9||/^(无名|未命名|暂无|待定)|出入口|大桥$|立交桥$|隧道$|公路桥$|高架桥$|互通$|江心洲码头|收费站$|商贸城公交|省道|国道|绕城高速|停车区|三期$|二期$|一期$|上行$|下行$|开发商|煤矿|高速公路|煤炭|采空区|水泥厂|墓园|小区$|油库|高速$|村委|枢纽站$|大酒店|交叉口$|公司|居委会/.test(n))return
  let d=111.2*Math.hypot((x-u)*cos,y-v)
  if(d>5.5)return
  let score=d+[0,-.19,0,.03,.12,.20,.54][t]+Math.max(n.length-5,0)*.12
  if(n.endsWith('街道')&&n.length>3)n=n.slice(0,-2)
  if(n.length>=5&&n.startsWith(cn(k)+'市'))n=n.slice(cn(k).length+1)
  if(n.length<2)return
  if(!scores.has(n)||scores.get(n).score>score)scores.set(n,{n,score,d,t})
 }
 if(!outside(k)&&x>72&&x<136&&y>16&&y<55){
  for(let i=cx-1;i<=cx+1;i++)for(let j=cy-1;j<=cy+1;j++){
   for(let [n,u,v,t] of placeBlock(i,j))consider(n,u,v,t)
  }
 }
 for(let [n,u,v,a] of M.district)if(a===k)consider(n.replace(/区$/,'')||n,u,v,6)
 return [...scores.values()].sort((a,b)=>a.score-b.score||a.d-b.d)
}
function nameSet(k,more=[]){
 let used=new StopNames([...(localStops[k]||[])].map(s=>S[s][0]))
 for(let j of g.jobs)for(let o of j.points)if(o.k===k&&o.n)used.add(o.n)
 for(let p of more)if(p.n&&p.k===k)used.add(p.n)
 return used
}
function chooseName(o,used){
 let places=choicesAt(o),limit=places[0]?.d<1?1.75:3.5
 let pick=places.find(p=>p.d<limit&&!used.has(p.n))
 if(pick)return {n:pick.n,origin:'local',meters:Math.round(pick.d*1000)}
 // The city's name comes first when drawing abroad or away from known places.
 // Generated street names are expressly marked as fictional.
 const stems=['清和','锦安','云锦','长宁','景明','文澜','安和','长乐','临风','栖云','新桥','望春','明德','永安','景行','平安','正阳','和兴','春华','南华','崇文','同安','文华','广宁','东明','兴华','金桥','开元','朝晖','玉兰','向阳','万松']
 const tails=['路','街','里','园','巷','新村','广场','大道','桥','坊','新城','公园','门']
 let seed=Math.abs(Math.round(o.x*10000)*197+Math.round(o.y*10000)*541)
 for(let i=0;i<stems.length*tails.length;i++){
  const h=seed+i*17,n=stems[h%stems.length]+tails[Math.floor(h/stems.length)%tails.length]
  if(!used.has(n))return {n,origin:'fiction'}
 }
 return {n:'',origin:'manual'}
}
function autoPlace(k,x,y,more=[]){
 let o=newPoint(k,x,y,'')
 return Object.assign(o,chooseName(o,nameSet(k,more)))
}
function generatedName(p){
 if(p.custom||p.origin||!p.n)return false
 const n=p.n.replace(/\s+/g,'')
 const m=n.match(/^(.+)·([1-9]\d{0,2})站$/)
 if(!m)return false
 const base=m[1]
 return ['','东','西','南','北','东北','西北','东南','西南'].some(v=>cn(p.k)+v===base)||M.district.some(([name])=>name===base)
}
function sameStop(a,b){
 return a.k===b.k&&Math.abs(a.x-b.x)<.00008&&Math.abs(a.y-b.y)<.00008
}
function projects(){return [...g.built,...g.jobs]}
function customRefs(i){
 if(i<D.st.length)return []
 const point=stPoint(i)
 return projects().flatMap(j=>j.points.filter(o=>o.sid===i||o.sid==null&&sameStop(o,point)))
}
function migrateNames(){
 let spots=projects().flatMap(j=>j.points)
 if(!spots.some(generatedName))return 0
 let changes=0,sets=new Map()
 for(let o of spots){
  if(!generatedName(o))continue
  if(o.sid!=null&&o.sid<D.st.length){o.n=S[o.sid][0];continue}
  let refs=spots.filter(a=>sameStop(a,o))
  const id=o.sid??[...(localStops[o.k]||[])].find(i=>sameStop(stPoint(i),o))
  if(id!=null&&id>=D.st.length){g.originalDemandNames??={};g.originalDemandNames[id]??=S[id][0]}
  let kept=refs.find(a=>!generatedName(a)&&a.n)
  if(!sets.has(o.k))sets.set(o.k,nameSet(o.k))
  let used=sets.get(o.k)
  let info=kept?{n:kept.n,origin:kept.origin||'manual',custom:!!kept.custom,meters:kept.meters}:chooseName(o,used)
  if(!info.n)continue
  used.add(info.n)
  for(let a of refs)if(generatedName(a)){
   a.previousName=a.n;Object.assign(a,info)
  }
  changes++
 }
 if(changes){
  eventLog('已按站址更新 '+changes+' 个编号站名，线路、站位和运营参数不变')
  rebuild()
 }
 return changes
}
function nameSource(p){
 if(!p)return ''
 let info=p.origin==='local'&&Number.isFinite(p.meters)?'附近地名参考点距此约 '+(p.meters<1000?Math.max(10,Math.round(p.meters/10)*10)+' 米':(p.meters/1000).toFixed(1)+' 公里'):p.origin==='fiction'?'附近缺少地名资料，使用游戏拟名':p.custom?'自定义站名':'规划站名'
 if(p.previousName)info+=' · 原名 '+esc(p.previousName)
 return info
}
function stationNaming(i){
 if(i<D.st.length)return ''
 return '<div class="flex"><small>'+nameSource(customRefs(i)[0])+'</small>'+btn('改站名','nameDialog('+i+')','light shrink')+'</div>'
}
function nameDialog(i){
 if(i<D.st.length||!S[i])return
 play(false)
 let o=stPoint(i),used=nameSet(o.k)
 let places=choicesAt(o).filter(p=>!used.has(p.n)&&p.d<=3.5).slice(0,8)
 dlg('给车站改名','<p>'+esc(cn(o.k))+' · '+esc(o.n)+'　所有换乘线路同步更新</p><input id="newStationName" maxlength="25" value="'+esc(o.n)+'" autocomplete="off">'+(places.length?'<h3>附近地名</h3><div class="chips">'+places.map(p=>'<button onclick="document.getElementById(\'newStationName\').value=this.textContent">'+esc(p.n)+'</button>').join('')+'</div>':'')+'<p id="nameError" class="bad"></p>'+btn('保存站名','renameStation('+i+')','gold wide'))
}
function renameStation(i){
 let el=$('newStationName'),n=el.value.trim(),s=S[i]
 if(i<D.st.length||!s)return
 if(n===s[0]){modal.close();return}
 if(!n||n.length>25||nameSet(s[3]).has(n)||generatedName({k:s[3],n})){
  $('nameError').textContent='请输入未被本地线路占用的地名，避免使用站点编号。';return
 }
 let old=s[0];g.originalDemandNames??={};g.originalDemandNames[i]??=old
 for(let p of customRefs(i)){
  p.n=n;p.custom=true;p.origin='manual';delete p.meters
 }
 eventLog(cn(s[3])+' · '+old+' 更名为 '+n)
 rebuild();save();modal.close();metrics();stopInfo(true);invalidate();toast('已更新所有途经线路')
}
// Check proposed station names only. Never rewrite the player's existing saves.
function draftNameIssue(d,p){
 if(p.sid!=null)return '' // A selected existing station is an interchange, not a new name.
 const n=p.n.trim(),k=p.k
 if(!n||n.length>25)return '请输入 1 至 25 个字符的站名'
 let canon=[...(localStops[k]||[])].map(stPoint)
 for(let j of g.jobs)for(let q of j.points)if(q.k===k)canon.push(q)
 if(canon.some(q=>q.n===n&&sameStop(p,q)))return ''
 if(generatedName({k,n}))return '“'+n+'”是编号占位名，请改用地名'
 if(canon.some(q=>placeKey(q.n)===placeKey(n))||d.points.some(q=>q!==p&&q.k===k&&placeKey(q.n)===placeKey(n)&&!sameStop(p,q)))
  return '同城已有另一站叫“'+n+'”，请换个站名'
 if(canon.some(q=>sameStop(p,q)))return '该位置已有车站，请保留原站名或另选站址'
 return ''
}
function validateDraftNames(d){
 for(let p of d.points){let reason=draftNameIssue(d,p);if(reason)return reason}
 return ''
}
function updateDraftName(i,n,el){
 let p=draft.points[i];n=n.trim()
 if(p.sid!=null||n===p.n)return
 let changed={...p,n,custom:true,origin:'manual'};delete changed.meters
 draft.points[i]=changed
 let issue=draftNameIssue(draft,changed)
 if(el){el.setCustomValidity(issue);el.setAttribute('aria-invalid',issue?'true':'false')}
 if(issue)toast(issue)
 rememberDrawing();invalidate()
}
