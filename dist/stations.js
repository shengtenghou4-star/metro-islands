'use strict'
// Geographic proxies are shared by the planner, demand model and station screens.
// No demand is keyed to a player's choice of name, station ID or opening order.
// Synthetic demand only.
// A fixed scale preserves subsequent changes from new lines and station work.
const cityScale={}
const CityAtlas=(()=>{
 const stations={},cache=new Map(),blocks=new Map()
 for(const s of D.st)if(s[4]===1)stations[s[3]]=(stations[s[3]]||0)+1
 const districts={}
 for(const [,x,y,k] of M.district)(districts[k]??=[]).push([x,y])
 const kinds=['居住','办公','校园','文旅','枢纽','医疗','商圈','产业']
 const tags=[/村|苑|家园|花园|小区|公寓|新城|社区|住宅|里$|湾$/, /金融|商务|办公|大厦|会展|中心|软件|科创|国际|总部|写字楼|广场/,/大学|中学|学院|学校|校区|职教/,/公园|景区|博物|展览|剧院|动物园|文体|体育|游乐|风景|古镇|乐园|寺$/, /火车|机场|高铁|客运|汽车站|枢纽|航站|东站$|南站$|北站$|西站$|码头|城站|车站$/, /医院|卫生院|医疗|保健院|医学/, /广场|购物|中心城|百货|商场|市场|商业|步行街|万达/, /工业|产业|高新|开发区|工厂|科技园|制造|物流|基地/]
 const big=/^(大型枢纽)$/
 const metro=/^(云港)$/
 function size(k){
  const n=stations[k]||0
  return big.test(cn(k))?1.51:metro.test(cn(k))?1.15:clamp(.47+Math.sqrt(n)*.033+(C[k][4]?.12:0),.47,1.06)
 }
 function cell(a,b){
  const key=a*10000+b
  if(blocks.has(key))return blocks.get(key)
  const points=typeof placeGrid!=='undefined'?placeBlock(a,b).map(([name,x,y,t])=>{
   const kind=tags.findIndex(r=>r.test(name))
   return {name,x,y,t,kind}
  }):[]
  if(blocks.size>1800)blocks.delete(blocks.keys().next().value)
  blocks.set(key,points);return points
 }
 function at(k,x,y,original=''){
  const id=k+'|'+x+'|'+y+'|'+original
  if(cache.has(id))return cache.get(id)
  const cy=Math.max(.28,Math.cos(y*RAD)),km=(u,v)=>Math.hypot((x-u)*cy,y-v)*111.2
  const center=km(C[k][1],C[k][2])
  let district=center
  for(const [u,v] of districts[k]||[])district=Math.min(district,km(u,v))
  const core=Math.max(1/(1+center/(8+size(k)*3)),.65/(1+district/4))
  const types=[1.5,.5+core*1.1,0,0,0,0,.3,0],nearby=[]
  let local=0,roads=0
  if(!outside(k)){
   const a=Math.floor(x*10),b=Math.floor(y*10),seen=new Set()
   for(let i=a-1;i<=a+1;i++)for(let j=b-1;j<=b+1;j++)for(const p of cell(i,j)){
    if(Math.abs(p.y-y)>.019||Math.abs(p.x-x)*cy>.019)continue
    const d=km(p.x,p.y)
    if(d>2||seen.has(p.name))continue
    seen.add(p.name)
    const w=1/(1+(d/.83)**2)
    if(p.t===2)roads+=w
    local+=w*(p.t===2?.47:1)
    if(p.kind>=0)types[p.kind]+=w*1.5
    else if(p.t>=3)types[0]+=w*.35
    if(p.kind>=0||d<1.1)nearby.push({n:p.name,d,t:p.kind})
   }
  }
  for(const z of Districts[k]?.centers||[]){
   const d=km(z.x,z.y),w=Math.exp(-d*d/18)
   types[z.kind]+=6*w
   local+=4*w
   if(d<2.5)nearby.push({n:z.name,d,t:z.kind})
  }
  const mark=tags.findIndex(r=>r.test(original))
  if(mark>=0)types[mark]+=4
  const activity=1-Math.exp(-local/6), road=1-Math.exp(-roads/4)
  const density=clamp(.16+.46*core+.58*activity+.17*road,.2,1.28)
  const intensity=size(k)*density*(Districts[k]?.scale||1)
  const peak=clamp(.4+.018*types[0]+.011*(types[1]+types[7])-.023*(types[3]+types[4]+types[6]),.31,.62)
  const kind=types.indexOf(Math.max(...types))
  const homes=clamp(.52+(types[0]-types[1]-types[7])*.033,.23,.82)
  const hub=1+Math.min(.54,types[4]*.12)
  const pot=(cityScale[cn(k)]||1)*17500*intensity*hub*(.86+.19*core+.12*(mark===2||mark===5))
  const info={kind,name:kinds[kind],center,district,activity,road,density,intensity,hub,homes,peak,pot,
   jobs:pot*(1.35-homes+.05*Math.min(4,types[6]+types[2]+types[5])),near:nearby.sort((a,b)=>a.d-b.d).slice(0,5),
   plots:core>.66?3:core>.34?4:5,confidence:local>=4?'较多':local>=1?'有限':'稀少'}
  if(cache.size>31000)cache.clear()
  cache.set(id,info);return info
 }
 return {at,size,kinds,stations,cell,clear:()=>cache.clear()}
})()
const civilWorks={
 access:{name:'增设出入口',max:3,cost:.48,months:4,ops:510,land:0,why:'缩短步行接驳，扩大步行服务圈，提高进站能力。'},
 bus:{name:'接驳巴士',max:3,cost:.16,months:2,ops:3600,land:0,why:'接入外围社区，郊区获益更大。每天支付车辆和驾驶员费用。'},
 gate:{name:'扩容闸机站厅',max:3,cost:.86,months:5,ops:730,land:0,why:'增加高峰进出站处理量。站厅宽松时收益很小。'},
 transfer:{name:'换乘通道',max:3,cost:1.65,months:8,ops:1170,land:0,why:'每级缩短换乘步行，分流拥堵。仅换乘站可以建设。'},
 retail:{name:'站内商铺',max:3,cost:.42,months:3,ops:810,land:1,why:'收取保底租金和客流提成，挤占少量站厅通行空间。'},
 home:{name:'上盖租赁住宅',max:2,cost:4.8,months:20,ops:3400,land:2,why:'增加通勤起点与租金，受空置和楼市周期影响。'},
 office:{name:'站城写字楼',max:2,cost:6.2,months:24,ops:4780,land:2,why:'吸引工作日目的地客流，租金对景气变化敏感。'},
 park:{name:'外围停车换乘',max:2,cost:.78,months:6,ops:980,land:1,why:'郊区截流驾车乘客并收停车费，核心区地价较高。'},
 solar:{name:'光伏与照明改造',max:2,cost:.21,months:4,ops:180,land:0,why:'节省站务用电，电价越高节省越多。'}
}
const driveNames=['节能','标准','快跑'],careNames=['压缩检修','例行检修','预防检修'],staffNames=['精简','标准','加强']
function normalOp(x={},mode=0){
 const d=preset(mode),v={...d,...(x||{})}
 if(x?.peak==null&&x?.gap!=null)v.peak=Math.min(x.gap,d.peak)
 return v
}
function runTime(km,mode,op){
 return km*60/([46,91,193][mode]*[.91,1,1.075][op.drive])+op.dwell/60
}
function baseSite(i){
 const [n,x,y,k]=S[i]
 return CityAtlas.at(k,x,y,i<D.st.length?n:'')
}
function siteLevels(i,includeQueue=false){
 const levels={...g.sites[i]}
 if(includeQueue)for(const w of g.works)if(w.sid===i)levels[w.key]=(levels[w.key]||0)+1
 return levels
}
function landUsed(levels){return (levels.partner||0)+sum(Object.keys(civilWorks),k=>(levels[k]||0)*civilWorks[k].land)}
function siteQuote(i,key){
 const a=baseSite(i),v=siteLevels(i,true),w=civilWorks[key],lv=v[key]||0
 const cost=w.cost*(1+.36*lv)*(w.land?.7+.35*a.intensity:1)
 let why=''
 if(lv>=w.max)why='已达上限'
 else if(key==='transfer'&&new Set(links[i]).size<2)why='需换乘站'
 else if(w.land+landUsed(v)>a.plots)why='用地不足'
 else if(g.works.some(q=>q.sid===i&&q.key===key))why='正在建设'
 return {cost,why,lv,months:w.months}
}
function siteProfile(i,mix,override=null){
 const jv=ventureAccess(i)
 const a=baseSite(i),v=override||g.sites[i]||{},lv=k=>v[k]||0
 const feeder=(.04+.1*(1-a.activity))*Math.sqrt(lv('bus'))
 const park=lv('park')*clamp(.12-.09*a.density,.01,.105)
 const reach=1+feeder+park+.10*Math.sqrt(lv('access'))+.02*lv('retail')
 const staff=v.staff??1,legacy=g.up[i]||0
 const cap=Math.max(5200,Math.round((18500+15200*a.intensity+8600*(mix-1)+16500*lv('gate')+4100*lv('access')-1200*lv('retail'))*[.8,1,1.18][staff]))
 const demand=(a.pot*(reach+.12*legacy)+2550*lv('home')+1070*lv('office')+(jv?7900*jv.res:0))*[.965,1,1.018][staff]
 const jobs=a.jobs*(1+.055*lv('retail')+.085*legacy)+4650*lv('office')+510*lv('home')+(jv?11500*(1-jv.res):0)
 const walk=Math.max(1.35,4+Math.min(2,.6*(mix-2))-lv('transfer')*.95-(staff-1)*.25)
 const rent=(.65+.43*a.intensity)
 const fixed=legacy*1100+sum(Object.keys(civilWorks),k=>civilWorks[k].ops*lv(k))
 return {i,a,v,mix,cap,walk,demand,jobs,rent,staff,legacy,fixed,
  access:Math.max(2.5,6.6-.84*lv('access')-.48*lv('bus')-.24*lv('park')),
  peak:clamp(a.peak+.025*(lv('home')+lv('office')),.3,.68)}
}
function stationAccounts(t,flow,eco){
 const v=t.v,a=t.a,f=flow.entry+flow.exit+.65*flow.transfer
 const occ=clamp(.88+.16*(a.density-.85)+.42*(eco.property-1)+.48*(eco.business-1),.38,.99)
 const shops=((v.retail||0)+.7*t.legacy)*Math.min(24000,2500+f*.39)*t.rent*occ
 const property=((v.home||0)*65500+(v.office||0)*90600*eco.business)*t.rent*occ*eco.property
 const park=(v.park||0)*Math.min(3650,flow.entry*.57)
 const ads=Math.min(31000,f*.24)*eco.business
 const labor=(9600+1950*t.mix+f*.038)*[.81,1,1.22][t.staff]
 const energy=(1950+t.mix*320)*(1-.23*(v.solar||0))*eco.energy
 const maintenance=3020+760*t.mix+t.fixed
 return {shops,property,park,ads,occ,labor,energy,maintenance,rev:shops+property+park+ads,cost:labor+energy+maintenance}
}
