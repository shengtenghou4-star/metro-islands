'use strict'
const C=D.city, keys=Object.keys(C), domestic=keys.filter(k=>!k.startsWith('w')),catalog=Object.keys(D.sch),outside=k=>k.startsWith('w'),cn=k=>C[k][0],clamp=(x,a,b)=>Math.max(a,Math.min(b,x)),sum=(a,f=x=>x)=>a.reduce((v,x,i)=>v+f(x,i),0), unique=a=>Array.from(new Set(a)),RAD=Math.PI/180
function dist(a,b){let q=Math.sin((a[2]-b[2])*RAD/2)**2+Math.cos(a[2]*RAD)*Math.cos(b[2]*RAD)*Math.sin((a[1]-b[1])*RAD/2)**2;return 12742*Math.asin(Math.sqrt(Math.min(q,1)))}
function closest(arr,f){let v=Infinity,r;for(let a of arr){let n=f(a);if(n<v){v=n;r=a}}return r}
function nearestCity(p){return closest(keys,k=>dist(p,C[k]))}
const relayMode=typeof location!=='undefined'&&new URLSearchParams(location.search).get('play')==='junction'
const version=7, saveKey=relayMode?'metro_islands_challenge_v1':'metro_islands_save_v1', legacyKey='metro_islands_legacy_v1'
const blank=()=>({version,world:"metro-islands",month:0,cash:3600,city:'330100',ops:{},up:{},built:[],jobs:[],history:[],news:[],serial:0,debt:0,policy:1})
let scenarioAssumptions=null
let g=blank(),saved=true,loadError=false,fromLegacy=false
function save(){
 if(loadError)return saved=false
 try{localStorage.setItem(saveKey,JSON.stringify(g));saved=true}catch{saved=false}
 return saved
}
const dateOf=m=>(2026+Math.floor((m+11)/12))+'.'+String((m+11)%12+1).padStart(2,'0')
let S,L,served,links,byCity,catchment,tot,groups,network,stationFlow,adj,localStops,stationStats,markets,forecastCache
const tech=['地面','高架','地下','跨海隧道'],train=['普通地铁','市域快线','高速城际'],vel=[38,75,165],costkm=[1.5,3.2,6.3,12],fareBase=[4,9,24]
const preset=(mode=0)=>({gap:[7,12,24][mode],peak:[4,8,15][mode],cars:6,fare:fareBase[mode],hours:17,auto:false,pass:0,regen:false,drive:1,dwell:40,care:1})
function fareLimit(t){return [120,220,880][t]}
function intercityFare(km,t){
 return clamp(Math.round(4+km*[.095,.195,.357][t]),4,fareLimit(t))
}
function length(ids,loop=false){return sum(ids,(a,i)=>i?dist(S[a],S[ids[i-1]]):loop?dist(S[a],S[ids.at(-1)]):0)}
function initialService(k,type){
 const op=preset(type)
 const size=CityAtlas.size(k)
 if(!type&&size<1.08){
  const small=size<.83
  op.peak=small?6:5;op.gap=small?10:8
  op.cars=small?4:6
 }
 return op
}
function rebuild(){
 prepareState(g)
 S=D.st.slice();L=[];byCity={};links=[];adj=[];localStops={};network=[];served=new Set()
 function push(name,color,ids,loop,owners,project=null){
  const id=L.length,st=ids.filter(s=>S[s][4]==1),routes=unique([...owners,...st.map(i=>S[i][3])]),type=project?.mode||0
  let l={id,name,color,ids,st,loop,owners,routes,km:length(ids,loop)*1.07,project,type,op:normalOp(g.ops[id]||project?.op||initialService(owners[0]||S[st[0]][3],type),type)}
  L.push(l);for(let k of routes)(byCity[k]??=[]).push(id)
  st.forEach((s,i)=>{(links[s]??=[]).push(id);let k=S[s][3];served.add(k);(localStops[k]??=new Set()).add(s);if(i||loop){let b=st[(i+st.length-1)%st.length],m=dist(S[s],S[b])*1.07;(adj[s]??=[]).push([b,id,m]);(adj[b]??=[]).push([s,id,m])}})
 }
 for(let r of D.lines)push(...r)
 for(let p of g.built){
  let ids=p.points.map(o=>{if(o.sid!=null)return o.sid;let j=S.findIndex(s=>s[4]===1&&s[3]===o.k&&Math.abs(o.x-s[1])<.00008&&Math.abs(o.y-s[2])<.00008);if(j>=0)return j;return S.push([o.n,o.x,o.y,o.k,1])-1})
  push(p.name,p.color,ids,p.loop,[],p)
 }
 let root=L.map(l=>l.id)
 function find(a){while(a!=root[a])a=root[a]=root[root[a]];return a}
 for(let a of links)if(a)for(let j=1;j<a.length;j++)root[find(a[j])]=find(a[0])
 groups={};network=L.map(l=>{let a=find(l.id);let t=groups[a]??=new Set();l.st.forEach(s=>t.add(S[s][3]));return a})
 reassign()
}
function reassign(changed=null){
 markets=Rail.compile(markets,changed)
 forecastCache=new Map()
 evaluate()
}
function evaluate(){
 const r=Rail.run(markets,g.month,true)
 tot=r.tot; stationStats=r.stats;stationFlow=stationStats.map(t=>t?t.entry+t.transfer:0)
 for(const l of L)l.p=r.lines[l.id]
}
function perf(l,op=l.op,month=g.month){
 if(op===l.op&&month===g.month)return l.p
 return Rail.trial(l,op,month).p
}
function eventLog(t){g.news.unshift([g.month,t]);g.news.length=Math.min(120,g.news.length)}
function stPoint(i){return {sid:i,n:S[i][0],x:S[i][1],y:S[i][2],k:S[i][3]}}
function pointArr(p){return [p.n,p.x,p.y,p.k]}
function newPoint(k,x,y,n){return {k,x,y,n}}
function estimate(d){
 let ps=d.points,km=1.07*sum(ps,(p,i)=>i?dist(pointArr(p),pointArr(ps[i-1])):d.loop&&ps.length>2?dist(pointArr(p),pointArr(ps.at(-1))):0)
 const extra=ps.some(p=>outside(p.k))&&ps.some(p=>!outside(p.k))
 const survey=constructionSurvey(d),sea=clamp(survey.sea||0,0,km)
 const baseTrack=((km-sea)*costkm[d.form]+sea*costkm[3])*[1,1.18,1.59][d.mode]
 const subsea=sea*costkm[3]*[1,1.18,1.59][d.mode]
 const land=(km-sea)*Math.min(1,ps.length*4/(km||1))*survey.dense**1.5*[2.7,.82,.29,0][d.form]*g.market.property
 const bridge=survey.crossing*[4.1,2.9,1.9,0][d.form]
 // One platform shell per site. A later service funds its own connecting
 // works, including where another project in this package funds the shell.
 const reused=ps.filter(p=>p.sid!=null||
  [...(localStops[p.k]||[])].some(i=>Math.abs(p.x-S[i][1])<.00008&&Math.abs(p.y-S[i][2])<.00008)||
  g.jobs.some(j=>j!==d&&j.points.some(q=>sameStop(q,p)))).length
 const station=(ps.length-reused)*[.7,1.4,3.8,6][d.form]+reused*.6
 const rollingStock=fleetNeeds(km,ps.length,d.loop,d.mode,d.op).fleet*d.op.cars
 const fleet=rollingStock*carPrice[d.mode]
 const subtotal=baseTrack+station+fleet+land+bridge+(extra?18:0)
 const acceleration=d.fast?subtotal*.22:0
 const cost=subtotal+acceleration
 let months=Math.max(2,Math.ceil(([3,6,10,18][d.form]+Math.sqrt(km)*[1,1.35,2,3.2][d.form]+ps.length*.55+Math.sqrt(survey.crossing)*1.3+(extra?8:0)+(sea&&d.form!=3?Math.sqrt(sea)*1.8:0))*(d.fast?.64:1)))
 return {km,sea,cost,months,rollingStock,left:months,due:.7*cost/months,extra,survey,reused,breakdown:{baseTrack,station,fleet,land,bridge,subsea,acceleration}}
}
function path(a,b){
 let best=new Map(),prev=new Map(),q=[]
 function add(t,s,l,key){let id=s+','+l;if((best.get(id)??Infinity)<=t)return;best.set(id,t);prev.set(id,key);q.push([t,s,l,id]);let x=q.length-1;while(x){let j=(x-1)>>1;if(q[j][0]<=t)break;[q[x],q[j]]=[q[j],q[x]];x=j}}
 add(0,a,-1,null)
 while(q.length){
  let [t,s,l,id]=q[0],last=q.pop()
  if(q.length){q[0]=last;let x=0;while(2*x+1<q.length){let j=2*x+1;if(q[j+1]?.[0]<q[j][0])j++;if(q[j][0]>=q[x][0])break;[q[x],q[j]]=[q[j],q[x]];x=j}}
  if(t>best.get(id))continue
  if(s==b){let ids=[],legs=[];while(id){let [v,r]=id.split(',').map(Number);ids.unshift(v);if(r>=0&&legs[0]?.id!==r)legs.unshift({id:r,to:v});id=prev.get(id)}return {ids,legs,time:t}}
  for(let [v,r,m] of adj[s]||[]){
   const line=L[r],op=line.op
   const extra=op.atStop?((dwellAt(op,line.st.indexOf(s))+dwellAt(op,line.st.indexOf(v)))*.5-op.dwell)/60:0
   add(t+runTime(m,line.type,op)+extra+(r==l?0:op.gap/2+(l<0?0:stationStats[s].walk)),v,r,id)
  }
 }
}
