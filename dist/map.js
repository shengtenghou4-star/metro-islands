const $=id=>document.getElementById(id),canvas=$('canvas'),ctx=canvas.getContext('2d'),fx=$('anim').getContext('2d'),mob=()=>innerWidth<=730
const merc=y=>-Math.log(Math.tan(Math.PI/4+clamp(y,-85,85)*RAD/2))/RAD,lat=y=>(2*Math.atan(Math.exp(-y*RAD))-Math.PI/2)/RAD
const geo=p=>[p[1],merc(p[2])],pp=p=>[p.x,merc(p.y)]
let W,H,dpr,mode='geo',cam={x:0,y:0,z:1},hits=[],paths=[],motion=[],dirty=false,heat=false,scene='home',selected=-1,draft=null,journey=null,sceneTab=0,showLabels=true,playRate=0,tripFrom=null,schpoints={},netCode
let accent='#162933',yellow='#ffce43'
const project=([x,y])=>[(x-cam.x)*cam.z+W/2,(y-cam.y)*cam.z+H/2],reverse=([x,y])=>[(x-W/2)/cam.z+cam.x,(y-H/2)/cam.z+cam.y],screen=p=>project(geo(p)),ons=([x,y],m=12)=>x>=-m&&x<W+m&&y>=-m&&y<=H+m
function resize(){W=canvas.clientWidth;H=canvas.clientHeight;dpr=Math.min(2,devicePixelRatio||1);for(let c of [ctx,fx]){c.canvas.width=W*dpr;c.canvas.height=H*dpr;c.setTransform(dpr,0,0,dpr,0,0)}invalidate()}
function invalidate(){if(!dirty){dirty=true;requestAnimationFrame(()=>{dirty=false;draw()})}}
function fit(pts,pad=60){
 if(!pts.length)return
 let x=pts.map(p=>p[0]),y=pts.map(p=>p[1]),a=Math.min(...x),b=Math.max(...x),c=Math.min(...y),d=Math.max(...y)
 cam={x:(a+b)/2,y:(c+d)/2,z:Math.min(mode=='sch'?5:12000,Math.max(W*.53,W-pad*2)/(b-a||.001),Math.max(H*.53,H-pad*2-36)/(d-c||.001))};invalidate()
}
function center(k,z){let [x,y]=geo(C[k]);cam={x,y,z};invalidate()}
function initCity(){mode='geo';center(g.city,Math.min(W/.34,H/.27));}
let focusedDraft=null
function focusMode(){return !!draft&&focusedDraft===draft&&mode==='geo'}
function draftFrame(pts,w,h,available,mobile){
 const vis=Math.max(48,Math.min(h,available)),left=Math.min(w*.16,mobile?46:90),right=Math.min(w*.21,mobile?70:100)
 const top=Math.min(vis*.27,mobile?95:104),bottom=Math.min(vis*.23,mobile?79:94)
 const xs=pts.map(p=>p[0]),ys=pts.map(p=>p[1]),a=Math.min(...xs),b=Math.max(...xs),c=Math.min(...ys),d=Math.max(...ys)
 const z=Math.min(12000,Math.max(20,w-left-right)/(b-a||.001),Math.max(18,vis-top-bottom)/(d-c||.001))
 return {z,x:(a+b)/2+(right-left)/(2*z),y:(c+d)/2+(h-vis+bottom-top)/(2*z)}
}
function fitDraft(){
 const mobile=mob(),mapTop=canvas.getBoundingClientRect().top,panelTop=$('panel').getBoundingClientRect().top
 cam=draftFrame(draft.points.map(pp),W,H,mobile?panelTop-mapTop:H,mobile);invalidate()
}
function showDraftMap(focus=true){
 if(!draft)return
 mode='geo';focusedDraft=focus?draft:null;expand(false);focusMap();controls();invalidate()
}
$('panel').addEventListener('transitionend',e=>{
 if(e.propertyName==='height'&&draft?.points.length>1&&!$('panel').classList.contains('big')&&mode==='geo')fitDraft()
})
function focusMap(){
 if(mode=='sch')fit(Object.values(schpoints),55)
 else if(mode=='cn')fit([[117.61,merc(32.4)],[120.4,merc(30.0)]],29)
 else if(mode=='world')fit([[-170,merc(74)],[179,merc(-55)]],12)
 else if(draft?.points.length>1)fitDraft()
 else if(scene=='line')fit(L[selected].ids.map(i=>geo(S[i])))
 else if(scene=='stop')focusStop(selected)
 else {let pts=[...(localStops[g.city]||[])].map(i=>geo(S[i])).concat(g.jobs.flatMap(j=>j.points.filter(p=>p.k===g.city).map(pp)))
  if(pts.length>=2)fit(pts);else initCity()}
}
function view(m){
 if(m!=='geo'&&analysisLayer==='coverage')analysisLayer='plain'
 if(m=='sch'&&!D.sch[g.city])return toast('该城市可直接在地理图中查看和建设线路')
 mode=m
 if(m=='sch'&&journey){journey=null;home(0)}
 if(mode=='sch'){schpoints={};for(let [id,c,ss] of D.sch[g.city])for(let [s,p] of ss)schpoints[s]=p}
 if(mode=='geo'&&!draft?.points.length)initCity();else focusMap()
 controls();invalidate()
}
function focusStop(i){
 if(mode=='sch'&&!schpoints[i]||mode!='sch'&&mode!='geo')mode='geo'
 let [x,y]=mode=='sch'?schpoints[i]:geo(S[i])
 cam={x,y,z:Math.max(cam.z,mode=='sch'?.95:4200)};controls();invalidate()
}
function zoom(f,p=[W/2,H/2]){
 let [x,y]=reverse(p),z=cam.z=clamp(cam.z*f,mode=='sch'?.025:.65,mode=='sch'?12:145000)
 cam.x=x-(p[0]-W/2)/z;cam.y=y-(p[1]-H/2)/z;invalidate()
}
function geom(list){
 return list.map(ps=>{let path=new Path2D(),a=Infinity,b=-Infinity,c=Infinity,d=-Infinity
 for(let [x,y0] of ps){let y=merc(y0);a=Math.min(x,a);b=Math.max(x,b);c=Math.min(y,c);d=Math.max(y,d);path.lineTo(x,y)}
 return {path,a,b,c,d}})
}
// Render the same land use that drives demand. Cache street geometry at startup.
const neighborhoods=Object.entries(Districts).map(([k,{xy,centers}])=>{
 const blocks=new Map()
 for(let i=-12;i<=12;i++)for(let j=-11;j<=11;j++){
  if(i*i+j*j>142+15*Math.sin(i+j))continue
  const [x,y]=xy(i,j)
  const zone=centers.find(p=>Math.hypot((p.x-x)*94,(p.y-y)*111)<3.6)
  const fill=zone?['#e1e8ef','#ecdeda','#dce8dc','#d3e6ce','#ebe1ce','#e8dfe8','#f2dfcd','#dfdfe7'][zone.kind]:
   (i*11+j*7)%19===0?'#d5e6d0':'#ebece5'
  if(!blocks.has(fill))blocks.set(fill,new Path2D())
  const path=blocks.get(fill)
  for(const [u,v] of [[-.47,-.47],[.47,-.47],[.47,.47],[-.47,.47]]){
   const [a,b]=xy(i+u,j+v)
   if(u===-.47&&v===-.47)path.moveTo(a,merc(b))
   else path.lineTo(a,merc(b))
  }
  path.closePath()
 }
 return {k,blocks}
})
let maps={}

for(let k of ['land','province','regions','lakes'])maps[k]=geom(M[k])
maps.district=geom(M.district.flatMap(d=>d[4]));maps.rivers=geom(M.rivers.map(d=>d[1]))
function base(){
 let z=cam.z,dx=W/2/z,dy=H/2/z,schem=mode=='sch',land='#f3f3eb',water='#bfdfec'
 ctx.fillStyle=schem?'#f6f7f4':water;ctx.fillRect(0,0,W,H)
 if(!schem){
  ctx.save();ctx.translate(W/2-cam.x*z,H/2-cam.y*z);ctx.scale(z,z);ctx.lineJoin='round'
  function layerSet(k,fill,color,width){
   if(fill)ctx.fillStyle=fill;if(color)ctx.strokeStyle=color
   maps[k].forEach(({a,b,c,d,path},i)=>{
    if(a>cam.x+dx||b<cam.x-dx||c>cam.y+dy||d<cam.y-dy)return
    if(fill)ctx.fill(path)
    if(color){ctx.lineWidth=(k=='rivers'?clamp(z*(M.rivers[i][0]==1?.010:.003),1,160):width)/z;ctx.stroke(path)}
   })
  }
  layerSet('land','#e5e9e1',null);layerSet('province',land,'#c3ccc4',1)
  if(z>45)layerSet('regions',null,'#cfd5cc',.9)
  if(z>580&&!focusMode())for(const {k,blocks} of neighborhoods){
   if(!ons(screen(C[k]),z*.33))continue
   for(const [color,path] of blocks){ctx.fillStyle=color;ctx.fill(path)}
  }
  if(z>260){ctx.setLineDash([5/z,4/z]);layerSet('district',null,'#bfc9bf',1.15);ctx.setLineDash([])}
  if(z>20){layerSet('lakes',water,null);layerSet('rivers',null,water)}
  ctx.restore()
 }
 let gap=cam.z*Math.pow(2,Math.ceil(Math.log2(36/cam.z)))
 ctx.fillStyle='#74867b30'
 for(let x=(W/2-cam.x*z)%gap;x<W;x+=gap)for(let y=(H/2-cam.y*z)%gap;y<H;y+=gap)ctx.fillRect(x,y,1.4,1.4)
 if(!schem&&z>820&&!focusMode()&&mode!=='geo'){
  for(let [n,x,y] of M.district){let [u,v]=screen([n,x,y]);if(ons([u,v])){ctx.font='bold 16px sans-serif';ctx.textAlign='center';ctx.fillStyle='#8594879c';ctx.fillText(n,u,v)}}
 }
}
function circle(x,y,r,fill,stroke,w=1.5){ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fillStyle=fill;ctx.fill();if(stroke){ctx.lineWidth=w;ctx.strokeStyle=stroke;ctx.stroke()}}
function poly(ps,c,w,dash=[]){if(ps.length<2)return;ctx.beginPath();for(let [x,y] of ps)ctx.lineTo(x,y);ctx.lineCap=ctx.lineJoin='round';ctx.strokeStyle=c;ctx.lineWidth=w;ctx.setLineDash(dash);ctx.stroke();ctx.setLineDash([])}
let used=[]
function occupy(x,y,w,h){if(x<0||x+w>W||y<0||y+h>H||used.some(([a,b,c,d])=>x<a+c&&x+w>a&&y<b+d&&y+h>b))return false;used.push([x,y,w,h]);return true}
function label(x,y,n,sz=12,bold=false,r=6,col=accent,force=false){
 ctx.font=(bold?'650 ':'500 ')+sz+'px sans-serif';let w=ctx.measureText(n).width,h=sz+5
 for(let [a,b] of [[x+r+3,y-h/2],[x-w/2,y-r-h-1],[x-w-r-3,y-h/2],[x-w/2,y+r+2],...(mob()&&bold?[[x+6,y-18],[x-w-6,y+1]]:[])]){
  if(force||occupy(a-2,b,w+5,h)){
   ctx.textAlign='left';ctx.lineWidth=3.6;ctx.strokeStyle='#ffffffef';ctx.strokeText(n,a,b+sz);ctx.fillStyle=col;ctx.fillText(n,a,b+sz);return true
  }
 }
}
function travel(ps,l){
 let ds=[0];for(let i=1;i<ps.length;i++)ds.push(ds[i-1]+Math.hypot(ps[i][0]-ps[i-1][0],ps[i][1]-ps[i-1][1]))
 if(ds.at(-1)>80)motion.push({ps,ds,l})
}
function draw(){
 hits=[];paths=[];motion=[];used=[[0,0,mob()?296:360,64],[0,H-98,275,98],[W-75,H-232,75,232]]
 ctx.globalAlpha=1;const focus=focusMode();base()
 const gaps=analysisLayer==='coverage'&&mode==='geo'&&!draft
 if(gaps)coverageSurface()
 let schem=mode=='sch',z=cam.z,cityLevel=schem||z>330,overview=!schem&&z<100
 let wide=schem?clamp(3+z*3,2.4,6):clamp(2.3+z/940,1.8,6.3),active=scene=='line'?selected:-1,highlight=scene=='stop'?links[selected]||[]:[],stList=new Map(),rows=[]
 function row(l,ps,ss){
  if(!ps.some(p=>ons(p,170))&&!ps.slice(1).some(([x,y],i)=>Math.min(x,ps[i][0])<W&&Math.max(x,ps[i][0])>0&&Math.min(y,ps[i][1])<H&&Math.max(y,ps[i][1])>0))return
  let dim=(active>=0&&l.id!=active)||(highlight.length&&!highlight.includes(l.id))||journey
  let color=analysisColor(l)
  if(!schem&&cityLevel&&(!heat||focus))ps=railCurve(ps,l.loop,l.loop?1.14:.96)
  rows.push({ps,l,dim,color})
  for(let [id,p] of ss)if(ons(p)&&(!stList.has(id)||!dim))stList.set(id,{id,p,l,dim,color})
 }
 if(schem){for(let [i,points,st] of D.sch[g.city])row(L[i],points.map(project),st.map(([s,p])=>[s,project(p)]))}
 else for(let l of L){
  if(overview&&!l.project&&l.id!=active)continue
  let ps=l.ids.map(i=>screen(S[i]));if(l.loop)ps.push(ps[0]);row(l,ps,l.ids.map((s,i)=>[s,ps[i]]))
 }
 rows.sort((a,b)=>Number(!!b.dim)-Number(!!a.dim))
 for(let {ps,l,color,dim} of rows){
  ctx.globalAlpha=focus?.72:dim?.19:gaps?.54:1
  let w=overview?2.8:l.id===active?wide+2:wide
  if(focus)poly(ps,'#b6c6c8',1.55);else{poly(ps,'#fffe',w+2.7);poly(ps,color,w)}
  if(heat&&!schem&&!focus&&!dim&&cityLevel){
   for(let j=0;j<l.p.segments.length;j++){
    const a=screen(S[l.st[j]]),b=screen(S[l.st[(j+1)%l.st.length]])
    const t=l.p.segments[j],load=Math.max(t.pk,t.low)
    poly([a,b],load>.95?'#db4c30':load>.55?'#e89d27':'#148972',w)
   }
  }
  if(!focus&&!dim&&cityLevel)travel(ps,l)
  paths.push({ps,id:l.id})
 }
 ctx.globalAlpha=1
 if(!schem){
  if(overview&&!focus){
   let edges=new Set()
   for(let l of L)if(!l.project){let ks=unique(l.st.map(i=>S[i][3]));for(let i=1;i<ks.length;i++){let hash=[ks[i-1],ks[i]].sort().join();if(!edges.has(hash)){poly([screen(C[ks[i-1]]),screen(C[ks[i]])],'#09988a',2);edges.add(hash)}}}
  }
  const pending=[]
  for(let p of g.jobs){
   const pts=p.points.map(o=>project(pp(o))),q=railCurve(pts,p.loop,p.loop?1.16:1)
   if(focus)poly(q,'#acb8bd',1.55,[3,4])
   else{
    const weight=cityLevel?Math.max(3.5,wide*.78):3
    poly(q,'#fff',weight+2.6);poly(q,p.color,weight,[9,4])
    if(cityLevel){
     paths.push({ps:q,job:p.id})
     pts.forEach((xy,i)=>{
      const o=p.points[i]
      if(!ons(xy)||o.sid!=null)return
      const t=pending.find(v=>sameStop(v.o,o))
      if(t){t.shared=true;return}
      pending.push({o,xy,p,end:!p.loop&&(!i||i===pts.length-1)})
     })
    }
   }
  }
  pending.sort((a,b)=>Number(!!b.shared)-Number(!!a.shared)||Number(b.end)-Number(a.end))
  for(const {o,xy,p,end,shared} of pending){
   const [x,y]=xy
   circle(x,y,shared?6:end?4.8:3.3,'#fff',shared?accent:p.color,shared?2.1:1.6)
   if(shared)circle(x,y,2.1,'#cc8b1d')
   hits.push({p:xy,stop:o,job:p.id});used.push([x-4,y-4,8,8])
  }
  if(showLabels&&!draft&&!gaps)for(const {o,xy,end,shared} of pending){
   if(end||shared||z>4550)label(...xy,o.n,shared?12:11,shared,shared?7:5,'#395465')
  }
 }
 if(journey){let ps=journey.ids.map(i=>screen(S[i]));poly(ps,'white',9);poly(ps,accent,5);for(let p of ps)circle(...p,3,'white',accent)}
 if(!cityLevel||draft){
  let a=keys.filter(k=>ons(screen(C[k]))&&(z>14||served.has(k)||C[k][4]||k===g.city)).sort((a,b)=>Number(b==g.city)-Number(a==g.city)||Number(served.has(b))-Number(served.has(a))||C[b][4]-C[a][4])
  for(let k of a.reverse()){
   let [x,y]=screen(C[k]),r=k==g.city?7:served.has(k)?5:C[k][4]?3.8:2.7
   if(!focus)circle(x,y,r,served.has(k)?'#078b80':outside(k)?'#7d73a4':'#fff',k==g.city?accent:served.has(k)?'#fff':'#8f9ea4',k==g.city?2.6:1.4)
   if(!focus)hits.push({p:[x,y],k})
  }
  if(!focus)for(let k of a.reverse())if(z>32||served.has(k)||C[k][4])label(...screen(C[k]),cn(k),k==g.city?15:12,served.has(k)||!!C[k][4],5,served.has(k)?accent:'#677886')
 }
 if(cityLevel){
 let a=[...stList.values()].sort((a,b)=>Number(b.id===selected&&scene=='stop')-Number(a.id===selected&&scene=='stop')||Number(!!a.dim)-Number(!!b.dim)||stationFlow[b.id]-stationFlow[a.id])
 let detailed=schem?z>.67:z>3000
 for(let {id,p:[x,y],color,dim,l} of a.slice().reverse()){
  let t=links[id]?.length>1,key=scene=='stop'&&id==selected,r=t?wide*.67+1.4:wide*.55+.65
  if(dim)ctx.globalAlpha=.28
  if(heat&&!focus&&!dim&&stationStats[id]?.load>.95)circle(x,y,9,'#dd562988','#bd3f2b',1)
  if(key)circle(x,y,14,'#ffce43a8',accent,2)
  if(focus)circle(x,y,1.8,'#d6dedf','#9cabb0',.7);else if(detailed||t||l.id===active||l.project||schem||z>1100)circle(x,y,r,S[id][4]==1?'white':'#8a9295',t?accent:color,t?2:1.55)
  hits.push({p:[x,y],id});ctx.globalAlpha=1
 }
 for(let {id,p:[x,y]} of a)if(links[id]?.length>1||a.length<250)used.push([x-3,y-3,6,6])
 if(showLabels&&!focus&&!gaps)for(let {id,p:[x,y],l,dim} of a){
  let t=links[id]?.length>1,key=scene=='stop'&&id==selected
  if(!key&&(dim&&!detailed||!detailed&&!t&&l.id!==active&&z<(schem?.28:1750)&&!l.project))continue
  const end=!l.loop&&(l.st[0]===id||l.st.at(-1)===id)
  if(!schem&&!detailed&&!key&&l.id!==active&&!t&&!end&&a.length>(mob()?16:68))continue
  label(x,y,S[id][0],key?15:t?12:11,t||key,t?5:4,key?accent:dim?'#858e93':t?accent:'#3e505c')
 }
 }
 if(showLabels&&mode==='geo'&&!draft&&scene==='home'&&analysisLayer==='plain'&&z>850){
  for(const zone of Districts[g.city].centers){
   const [u,v]=project(pp(zone))
   if(ons([u,v]))label(u,v,landUses[zone.kind]+'区',11,false,6,'#6a786f')
  }
 }
 if(gaps)drawAreas()
 if(!schem&&draft){
  const dots=draft.points.map(o=>project(pp(o))),a=railCurve(dots,draft.loop&&dots.length>2,draft.loop?1.16:1)
  if(focus){
   const connections=draft.points.map(draftPointRole),roles=draft.points.map((p,i)=>draft.loop?(i===0?'环':connections[i]):i===0?'起':i===dots.length-1?'终':connections[i])
   const order=dots.map((_,i)=>i).sort((i,j)=>Number(i!==0&&i!==dots.length-1)-Number(j!==0&&j!==dots.length-1))
   poly(a,'#ffffff',9.4);poly(a,draft.color||'#176482',6.2)
   dots.forEach(([x,y],i)=>{const role=roles[i],end=role==='起'||role==='终'||role==='环',transfer=role==='换'||role==='接'
    circle(x,y,end?10:transfer?7:3.6,end?(role==='起'?'#173f52':'#f7c349'):'#fff','#173f52',end?1.6:transfer?2.2:1.6)
    if(end){ctx.font='bold 11px sans-serif';ctx.textAlign='center';ctx.fillStyle=role==='起'?'white':'#173f52';ctx.fillText(role,x,y+3.6)}
    else if(transfer)circle(x,y,2.7,role==='换'?'#176482':'#d39623')
   })
   used=[[0,0,mob()?232:340,mob()?58:80],[0,H-(mob()?64:95),mob()?252:310,mob()?64:95],[W-(mob()?53:76),H-(mob()?175:230),mob()?53:76,mob()?175:230]]
   for(const i of order){let role=roles[i];if(!role)continue
    label(...dots[i],draft.points[i].n+(connections[i]==='换'?' · 换乘':connections[i]==='接'?' · 在建':''),mob()?11:13,true,role==='起'||role==='终'?10:7,'#133643')
   }
  }else{
   poly(a,accent,8);poly(a,yellow,4,[7,5])
   draft.points.forEach((o,i)=>{let [x,y]=dots[i];circle(x,y,9,yellow,accent,2);ctx.fillStyle=accent;ctx.font='bold 10px sans-serif';ctx.textAlign='center';ctx.fillText(i+1,x,y+3);label(x,y,o.n,12,true,10,accent)})
  }
 }
 let factor=111*Math.cos(lat(cam.y)*RAD)/z,km=10**Math.floor(Math.log10(factor*92));if(km*5<factor*92)km*=5;else if(km*2<factor*92)km*=2
 $('scale').innerHTML=schem?'示意图 · 非等比例':(km<1?Math.round(km*1000)+' m':km+' km')+'<div style="width:'+km/factor+'px"></div>'
 $('legend').innerHTML=(focus?[[draft.color||'#176482','本方案'],['#aebcc0','已有线路'],['#d39623','在建接续']]:layerKeys[analysisLayer]||(!cityLevel?[['#078b80','通车城市'],['#8f9ea4','待建设']]:[[accent,'换乘站'],['#899a9e','非正常站点'],['#e8ad21','虚线 · 在建']])).map(([c,n])=>'<span><i class="dot" style="--c:'+c+'"></i>'+n+'</span>').join('')
}
let lastFrame=0
function animate(t){
 requestAnimationFrame(animate);if(t-lastFrame<40)return;lastFrame=t;fx.clearRect(0,0,W,H)
 if(!playRate||draft||journey||document.hidden)return
 for(let {ps,ds,l} of motion){
  let len=ds.at(-1),num=clamp(Math.round(l.km/l.op.gap*.55),1,20)
  for(let j=0;j<num;j++){
   let frac=(t*.000021*playRate**.4+l.id*.271+j/num)%1,d=(l.loop?frac:1-Math.abs(2*frac-1))*len,i=1
   while(i<ds.length-1&&ds[i]<d)i++
   let [a,b]=ps[i-1],[x,y]=ps[i],k=(d-ds[i-1])/(ds[i]-ds[i-1]||1)
   fx.save();fx.translate(a+(x-a)*k,b+(y-b)*k);fx.rotate(Math.atan2(y-b,x-a));fx.fillStyle='#fff';fx.strokeStyle=accent;fx.lineWidth=1.5;fx.beginPath();fx.roundRect(-7,-3.3,14,6.6,3);fx.fill();fx.stroke();fx.fillStyle=l.color;fx.fillRect(-4,-1.6,8,3.2);fx.restore()
  }
 }
}
function clickMap(p){
 let h=closest(hits.slice().reverse(),o=>Math.hypot(o.p[0]-p[0],o.p[1]-p[1]))
 if(h&&Math.hypot(h.p[0]-p[0],h.p[1]-p[1])>(mob()?16:10))h=null
 if(draft){
  if(h?.stop)addPoint({...h.stop})
  else if(h?.id!=null&&S[h.id][4]==1)addPoint(stPoint(h.id))
  else if(h?.k)addPoint(anchor(h.k,draft.points.at(-1)))
  else {let [x,y]=reverse(p);y=lat(y);if(Math.abs(x)>180||Math.abs(y)>84)return toast('请在地图范围内选址')
   let k=nearestCity(['',x,y])
   addPoint(autoPlace(k,x,y,draft.points))}
  return
 }
 if(h?.area!=null)return areaDialog(h.area)
 if(h?.job!=null)return inspectJob(h.job,h.stop.k)
 if(h?.id!=null){if(mode!='sch'&&!byCity[g.city]?.some(id=>L[id].ids.includes(h.id)))g.city=S[h.id][3];return openStop(h.id,false)}
 if(h?.k)return go(h.k)
 for(let {ps,id,job} of paths.slice().reverse())for(let i=1;i<ps.length;i++){
  let [a,b]=ps[i-1],dx=ps[i][0]-a,dy=ps[i][1]-b,t=clamp(((p[0]-a)*dx+(p[1]-b)*dy)/(dx*dx+dy*dy||1),0,1)
  if(Math.hypot(p[0]-a-dx*t,p[1]-b-dy*t)<6)return job!=null?inspectJob(job):openLine(id,false)
 }
 if(scene!='home')home()
}
let pointers=new Map(),startPt,moved=false
function touchPos(e){let r=canvas.getBoundingClientRect();return [e.clientX-r.left,e.clientY-r.top]}
function pinch(){let [a,b]=[...pointers.values()];return [(a[0]+b[0])/2,(a[1]+b[1])/2,Math.hypot(a[0]-b[0],a[1]-b[1])]}
canvas.onpointerdown=e=>{canvas.setPointerCapture(e.pointerId);startPt=touchPos(e);pointers.set(e.pointerId,startPt);moved=pointers.size>1}
canvas.onpointermove=e=>{
 if(!pointers.has(e.pointerId))return
 let p=touchPos(e),a=pointers.get(e.pointerId),pair=pointers.size==2,old=pair&&pinch();pointers.set(e.pointerId,p)
 if(pair){let q=pinch();zoom(q[2]/(old[2]||1),q);cam.x-=(q[0]-old[0])/cam.z;cam.y-=(q[1]-old[1])/cam.z}
 else if(moved||Math.hypot(p[0]-startPt[0],p[1]-startPt[1])>4){moved=true;cam.x-=(p[0]-a[0])/cam.z;cam.y-=(p[1]-a[1])/cam.z}
 invalidate()
}
canvas.onpointerup=e=>{pointers.delete(e.pointerId);if(!moved)clickMap(touchPos(e))}
canvas.onpointercancel=e=>{pointers.delete(e.pointerId);moved=true}
canvas.onwheel=e=>{e.preventDefault();zoom(Math.exp(-clamp(e.deltaY,-150,150)*.0028),touchPos(e))};window.addEventListener('resize',()=>{
 resize()
 if(draft?.points.length>1&&mode==='geo')fitDraft()
 else if(mode==='sch'||mode==='cn'||mode==='world')focusMap()
})
