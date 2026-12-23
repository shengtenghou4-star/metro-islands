
const icons={next:'M9 5l7 7-7 7',down:'M5 9l7 7 7-7',back:'M15 5l-7 7 7 7',search:'M17 17l5 5 M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0',loc:'M20 12a8 8 0 1 1-16 0 8 8 0 0 1 16 0 M12 1v6m0 10v6M1 12h6m10 0h6',layers:'M2 7l10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5',menu:'M3 6h18M3 12h18M3 18h18',plus:'M12 3v18M3 12h18',connect:'M8 7h13l-4-4M16 17H3l4 4 M6 7a2 2 0 1 1-4 0 2 2 0 0 1 4 0M22 17a2 2 0 1 1-4 0 2 2 0 0 1 4 0',play:'M6 4l13 8-13 8Z',pause:'M8 5v14M16 5v14',pen:'M4 16L16 4l4 4L8 20l-5 1Z M13 7l4 4'}
function ico(k,size=18){return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="${k=='play'?'currentColor':'none'}" stroke="currentColor" stroke-width="${k=='pause'?3:2}" stroke-linecap="round" stroke-linejoin="round"><path d="${icons[k]}"/></svg>`}
for(let k of ['loc','layers','search','menu'])$(k).innerHTML=ico(k,20)
const esc=v=>String(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;')
const btn=(n,f,c='light')=>`<button class="btn ${c}" onclick="${f}">${n}</button>`,chip=(n,f)=>`<button onclick="${f}">${n}</button>`,line=(n,v)=>`<div class="line"><span>${n}</span><b>${v}</b></div>`,tag=n=>`<span class="tag">${n}</span>`,note=(n,c='')=>`<div class="note ${c}">${n}</div>`,stat=(a,c='')=>`<div class="stat ${c}">${a.map(([n,v])=>`<div><small>${n}</small><b>${v}</b></div>`).join('')}</div>`,money=(v,d=1)=>Math.abs(v)<.0001?Math.round(v*1e8).toLocaleString()+' 元':Math.abs(v)<.1?Math.round(v*10000)+' 万':v.toLocaleString('zh-CN',{maximumFractionDigits:d,minimumFractionDigits:d})+' 亿',num=v=>v>=1e8?(v/1e8).toFixed(2)+' 亿':v>=1e4?(v/1e4).toFixed(v>=1e6?0:1)+' 万':Math.round(v).toLocaleString(),profit=v=>`<span class="${v<0?'bad':'good'}">${v>0?'+':''}${money(v,2)}</span>`,bar=(v,c='#0b967e')=>`<div class="track"><div style="width:${clamp(v*100,0,100)}%;--c:${c}"></div></div>`
const pct=x=>Math.round(x*100)+'%',ln=l=>esc((l.owners[0]&&l.owners[0]!=g.city&&!l.name.includes(cn(l.owners[0]))?cn(l.owners[0]):'')+l.name),pill=l=>`<span class="pill" style="--c:${l.color}">${esc(l.name.match(/^[SZ]?\d+/)?.[0]||l.name.match(/(\d+)\s*号线/)?.[1]||l.name.slice(0,2))}</span>`,ends=l=>esc(S[l.st[0]][0]+(l.loop?' ↻ 环线':' → '+S[l.st.at(-1)][0]))
let toastTimer,timer,speed=1,sort=0,tab=0,lastHome=0,opTemp,autoCost,modal=$('modal'),chooseType,query='',returnDraft=false
function toast(n){
 if(modal.open){
  let m=$('toastMsg')
  if(!m){m=document.createElement('div');m.id='toastMsg';m.setAttribute('role','status');modal.append(m)}
  m.textContent=n;clearTimeout(m.timer);m.timer=setTimeout(()=>m.remove(),3200);return
 }
 $('toast').textContent=n;$('toast').className='show';clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').className='',3100)}
function dlg(title,body,wide=false){modal.classList.toggle('desk',wide);modal.innerHTML=`<div class="title"><h2 id="modalTitle">${title}</h2><button aria-label="关闭" class="x" onclick="modal.close()">×</button></div>`+body;if(!modal.open)modal.showModal();modal.scrollTop=0}
modal.onclick=e=>{if(e.target===modal&&e.clientX<modal.getBoundingClientRect().left)modal.close()}
function expand(on){
 let big=$('panel').classList.toggle('big',on??!$('panel').classList.contains('big'))
 let b=$('sheetToggle');if(b){b.textContent=big?'收起编辑':'展开编辑';b.setAttribute('aria-expanded',big?'true':'false')}
}
let startY
$('grip').ontouchstart=e=>startY=e.touches[0].clientY
$('grip').ontouchend=e=>{let delta=e.changedTouches[0].clientY-startY;if(Math.abs(delta)>18)expand(delta<0)}
function fill(head,body,foot='',keep=false){
 let s=$('scroll').scrollTop;$('head').innerHTML=head;$('scroll').innerHTML=body;$('foot').innerHTML=foot;$('scroll').scrollTop=keep?s:0;controls();invalidate()
}
const title=(n,r='')=>`<div class="title"><h1>${n}</h1>${r}</div>`,back=(f='home()',n='返回线网')=>`<button class="back" onclick="${f}">${ico('back',14)}${n}</button>`
function controls(){
 $('city').innerHTML='<span>'+esc(cn(g.city))+'</span>'+ico('down',14)
 const standardViews=Object.entries({geo:'地理图',sch:'线路图',cn:'全域'}).filter(([m])=>m!='sch'||!draft&&(byCity[g.city]?.length||g.jobs.some(j=>j.points.some(p=>p.k===g.city)))).map(([m,n])=>`<button class="${mode==m?'on':''}" onclick="${m==='sch'?'Atlas.open()':"view('"+m+"')"}">${n}</button>`).join('')
 $('views').innerHTML=draft&&draft.points.length?'<button class="'+(focusMode()?'on':'')+'" onclick="showDraftMap(true)">方案图</button><button class="'+(mode==='geo'&&!focusMode()?'on':'')+'" onclick="showDraftMap(false)">地理图</button><button onclick="routeOrder()">看站序</button><button onclick="view(&quot;cn&quot;)">全域</button><button onclick="view(&quot;world&quot;)">全球</button>':standardViews
 $('layers').className='box icon'+(analysisLayer!=='plain'?' on':'')
 $('actions').innerHTML=draft?chip('撤回一站','undoPoint()')+chip('＋ 搜索站点',`picker('add')`):chip(ico('plus')+'智能规划','planDesk()')+chip(ico('pen')+'手动画线','plan()')
 if(analysisLayer==='coverage'&&!draft)$('actions').innerHTML=chip('查看片区排名','listAreas()')+chip('退出分析',"applyLayer('plain')")
 $('hint').className=draft||mode=='sch'||tripFrom!=null?'show':''
 $('hint').textContent=draft?focusMode()?'方案图 · '+draft.points.length+' 站 · 点地图可加站':'依次点击车站或空地设站 · 已选 '+draft.points.length+' 站':tripFrom!=null?'起点 · '+S[tripFrom][0]+'　点击目标站查行程':'原始线网示意 · 新建线路请切换地理图'
 $('map').classList.toggle('route-focus',focusMode());canvas.style.cursor=draft?'crosshair':'grab'
}
function metrics(){
 $('metrics').innerHTML=[['可用资金',money(g.cash)],['月经营净额',profit(tot.net)],['全网日乘次',num(tot.pax)]].map(([n,v])=>`<div><small>${n}</small><b>${v}</b></div>`).join('')
 $('trust').innerHTML='<i></i>'+(g.delegation?.active?'托管中':'托管');$('trust').classList.toggle('running',!!g.delegation?.active)
 $('date').innerHTML='<small>模拟年月</small>'+dateOf(g.month);$('pause').innerHTML=ico(playRate?'pause':'play',16);$('speed').textContent=speed+'×'
}
function play(on=!playRate){clearInterval(timer);playRate=on?speed:0;if(on)timer=setInterval(()=>{if(!document.hidden&&!modal.open)tick()},9500/speed);metrics()}
function changeSpeed(){speed=speed==1?3:speed==3?10:1;play(true)}
function lineRow(l){return `<button class="row" onclick="openLine(${l.id})">${pill(l)}<div class="grow"><b>${ln(l)}</b><small class="crop">${ends(l)}</small></div><div class="right"><strong>${sort==2?profit(l.p.net):sort==3?pct(l.p.load):num(l.p.pax)}</strong><small>${l.st.length} 站 · ${l.op.peak}/${l.op.gap} 分</small></div></button>`}
function go(k,reset=true){analysisLayer='plain';heat=false;areaCache=null;g.city=k;tab=0;sort=0;tripFrom=null;draft=null;if(reset)initCity();home(0);save();expand(false)}
function home(t=tab){viewingPackage=false;endpointPhase=0;scene='home';draft=null;journey=null;selected=-1;tab=t;renderHome();expand(tab>0)}
function renderHome(keep=false){
 let k=g.city,ids=byCity[k]||[],list=ids.map(i=>L[i]),daily=sum(list,l=>l.p.pax),cnt=localStops[k]?.size||0
 let head=title(tab==0?esc(cn(k))+'线网':['','建设工程','全域财务','全域进度','投资账户'][tab],tab==0?tag(cnt?'运营中':'待建设'):tag(dateOf(g.month)))+`<div class="tab">${['线路','工程'+(g.jobs.length?' '+g.jobs.length:''),'财务','投资','版图'].map((s,j)=>{const i=[0,1,2,4,3][j];return `<button class="${i===tab?'active':''}" onclick="home(${i})">${s}</button>`}).join('')}</div>`
 let body='',foot=''
 if(!tab){
  body=stat([['关联线路',list.length+'<em> 条</em>'],['本地车站',cnt+'<em> 座</em>'],['日乘次',num(daily)]],'three')
  if(tripFrom!=null)body+=btn('取消行程查询','tripFrom=null;home(0)','light wide')
  body=mergeBanner(k)+Islands.banner(k)+body+Pulse.invite()+cityWatch(k,list)+jointWarning(k)+missionTile(true); if(!list.length)body+=projectNotice(k)
  if(list.length){
   if(sort)list.sort((a,b)=>sort==1?b.p.pax-a.p.pax:sort==2?a.p.net-b.p.net:b.p.load-a.p.load)
   body+=`<div class="flex sub"><span>${['全部运营线路','按客流降序','按盈亏升序','按拥挤度降序'][sort]}</span><button onclick="sort=(sort+1)%4;renderHome()">${['日乘次','日乘次','月净额','拥挤度'][sort]} ⇅</button></div>`+list.map(lineRow).join('')+'<p>按支线与交路分别管理。跨城线路在相关城市可见，全域只结算一次。</p>'
  }
 }else if(tab==1){
  body=stat([['在建项目',g.jobs.length+' 项'],['每月工程款',money(sum(g.jobs,p=>p.due),2)]])
  for(let p of g.jobs)body+=`<div class="flex"><b>${esc(p.name)}</b>${tag('还需 '+p.left+' 月')}</div>${bar(1-p.left/p.months,p.color)}<p>${p.loop?esc(p.points[0].n)+' ↻ 双向环线':pointName(p.points[0].n,p.points.at(-1).n)} · ${p.km.toFixed(1)} km<br>${tech[p.form]} · ${train[p.mode]} · 每月 ${money(p.due,2)}</p><div class="flex">${btn('定位线路','locateJob('+p.id+')')}${btn('加速施工','rush('+p.id+')')}</div><br>`
  body=(g.jobs.some(j=>j.points.some(p=>p.k===k))?Islands.banner(k):'')+buildHub()+drawingHub()+mergeBanner(null)+body+projectNotice(k)
  body+='<h3>通车档案</h3>'+g.built.slice().reverse().map(p=>lineRow(L[D.lines.length+g.built.indexOf(p)])).join('')+(g.built.length?'':'<p>新线开通后将永久列入档案。</p>')
  foot=btn('城市互联','intercity()')+btn('批量规划','planDesk()','gold')
 }else if(tab===2){
  body=financePanel()
  foot=btn('全网调度','optimize()','ink')+btn('推进 12 个月','tick(12)','gold')
 }else if(tab===4){
  body=portfolioPanel()
  foot=btn('交易记录','tradeHistory()')+btn('买入债券','bondDesk()','gold')
 }else{
  let n=domestic.filter(k=>served.has(k)).length,linked=Math.max(...Object.values(groups).map(a=>[...a].filter(k=>!outside(k)).length))
  body=missionTile()+`<div class="banner"><small>群岛城市覆盖 · 游戏目标</small><b>${n} / ${domestic.length}</b>${bar(n/domestic.length,yellow)}<small>${n==domestic.length?'已实现全覆盖':'还剩 '+(domestic.length-n)+' 个城市节点'}</small></div>`+stat([['最大连通网',linked+' 城'],['已覆盖',served.size+' 城'],['线路及分支',L.length+' 条'],['估算总里程',Math.round(tot.km).toLocaleString()+' km']])+line('全网拥挤线路',tot.over+' 条')+line('全网日乘次',num(tot.pax))+line('新建线路',g.built.length+' 条')+'<h3>附近尚未覆盖</h3><div class="chips">'+domestic.filter(i=>!served.has(i)&&!g.jobs.some(p=>p.points.some(o=>o.k===i))).sort((a,b)=>dist(C[k],C[a])-dist(C[k],C[b])).slice(0,12).map(i=>chip(esc(cn(i)),`intercity('${i}')`)).join('')+'</div><h3>大事记</h3>'+g.news.slice(0,30).map(([m,s])=>line(dateOf(m),esc(s))).join('')+'<p>全域目标按内置城市节点统计。城市内有运营站即计覆盖，最大连通网必须可以在车站实际换乘。</p>'
  foot=btn('选择城市','picker()')+btn('城市互联','intercity()','gold')
 }
 fill(head,body,foot,keep)
}
function loan(n){
 let v=loanPayment(n)
 if(!v)return toast('贷款余额为 0 或现金不足')
 save();metrics();renderHome(true)
}
function inspectLine(i){g.city=L[i].owners[0]||S[L[i].st[0]][3];mode='geo';openLine(i)}
function locateJob(id){mode='geo';fit(g.jobs.find(p=>p.id==id).points.map(pp));expand(false);controls()}
function rush(id){play(false);let p=g.jobs.find(p=>p.id==id);if(p.left<=1)return toast('下月即将通车');dlg('加速施工',note('追加 '+money(p.cost*.12,2)+' 将剩余工期缩短至 '+Math.ceil(p.left/2)+' 个月，未付工程款重新平摊。')+btn('批准加速','doRush('+id+')','gold wide'))}
function doRush(id){let p=g.jobs.find(p=>p.id==id);if(p.cost*.12>g.cash){modal.close();toast('加速资金不足');return}cashFlow("rush",-p.cost*.12,p.name);p.rushPaid=(p.rushPaid||0)+p.cost*.12;let n=Math.ceil(p.left/2);p.due*=p.left/n;p.months-=p.left-n;p.left=n;modal.close();metrics();save();renderHome()}


function slider(id,n,v,a,b,unit,f,step=1){return `<label class="flex">${n}<b id="v${id}">${v} ${unit}</b></label><input type="range" min="${a}" max="${b}" step="${step}" value="${v}" oninput="$('v${id}').textContent=this.value+' ${unit}';${f}">`}
function ledger(l){
 let a=g.ledger?.[l.id]||[]
 if(!a.length)return note('推进一个月后，可对比实际结算的客流、效率和利润。','blue')
 let b=a.at(-1),c=a[0]
 return '<h3>经营变化 · 最近 '+a.length+' 个结算月</h3>'+(a.length>1?line('月净额变化',profit(c[2]-b[2]))+line('每列车公里乘次',b[3]+' → '+c[3]):'')+'<div style="max-height:175px;overflow:auto">'+a.map(([m,p,n,eff,gap,cars,f])=>'<div class="line"><span>'+dateOf(m)+'<small>'+gap+' 分 · '+cars+' 节 · ¥'+f+'</small></span><b class="right">'+profit(n)+'<small>'+num(p)+' / 日 · 效率 '+eff+'</small></b></div>').join('')+'</div><h3>本月预测</h3>'
}
function openStop(i,focus=true){
 if(tripFrom!=null&&tripFrom!=i&&S[i][4]===1)return route(i);tripFrom=null
 scene='stop';selected=i;draft=null;journey=null;if(focus)focusStop(i);stopInfo();expand(true)
}
function setOrigin(){tripFrom=selected;home(0);picker('dest')}
function route(i){
 let a=tripFrom;tripFrom=null;let p=path(a,i);if(!p){controls();return dlg('暂未连通',note(esc(S[a][0])+' 和 '+esc(S[i][0])+' 之间还没有可换乘的线路。')+btn('规划直达线','modal.close();plan('+a+');addPoint(stPoint('+i+'));focusMap()','gold wide'))}
 scene='path';mode='geo';journey=p;fit(p.ids.map(i=>geo(S[i])))
 fill(back()+title('通勤行程',tag(Math.round(p.time)+' 分钟')),stat([['途经区间',p.ids.length-1+' 段'],['换乘',p.legs.length-1+' 次']])+p.legs.map((b,j)=>`<h3>${esc(S[j?p.legs[j-1].to:a][0])} → ${esc(S[b.to][0])}</h3>`+lineRow(L[b.id])).join('')+'<p>按平峰候车、实际行车与各站换乘步行估时，搜索最短时间。</p>',btn('另选终点','tripFrom='+a+';picker("dest")'.replaceAll('"',"'"),'ink'));expand(true)
}


function picker(kind='city'){
 if(draft)kind='add';else if(tripFrom!=null&&kind!=='city')kind='dest'
 chooseType=kind;query=''
 dlg(({city:'选择城市',add:endpointPhase===1?'选择起点':endpointPhase===2?'选择终点':'加入线路',dest:'选择目的站',station:'查找车站与城市'})[kind],`<input id="q" placeholder="搜索城市、站名或岛区" autocomplete="off" oninput="query=this.value.trim();results()"><div class="nav">${['线网城市','全域','车站'].map((n,i)=>chip(n,'pickTab('+[0,1,3][i]+')')).join('')}</div><div id="results"></div>`)
 pickTab(kind=='city'?0:3);if(!mob())$('q').focus()
}
let category=0
function pickTab(i){category=i;modal.querySelectorAll('.nav button').forEach((b,j)=>b.classList.toggle('on',i==j));results()}
function results(){
 let q=placeKey(query),html='',kind=chooseType
 if(q||category!=3){
 let ks=(q?keys:category==0?catalog:category==1?domestic:keys.filter(outside)).filter(k=>!q||placeKey([cn(k),C[k][3],C[k][5]].join(' ')).includes(q)).sort((a,b)=>Number(cn(b)==q)-Number(cn(a)==q)||Number(b===g.city)-Number(a===g.city)||dist(C[a],C[g.city])-dist(C[b],C[g.city]))
 if(kind!='dest'&&!q&&category==0)html='<div class="chips">'+keys.slice(0,6).map(k=>chip(esc(cn(k)),`pickCity('${k}')`)).join('')+'</div>'
 if(kind!='dest'||!q)html+=ks.slice(0,q?12:1000).map(k=>`<button class="row" onclick="pickCity('${k}')"><span class="grow"><b>${esc(cn(k))}</b><small>${esc(C[k][3])}${C[k][5]?' · '+esc(C[k][5]):''}</small></span>${tag(served.has(k)?localStops[k].size+' 站':'待建设')}${ico('next',14)}</button>`).join('')
 }
 if(q||category==3){
 let arr=S.map((s,i)=>i).filter(i=>S[i][4]==1&&i!==tripFrom&&(q?placeKey(cn(S[i][3])+S[i][0]).includes(q):S[i][3]==g.city)).sort((a,b)=>(q?Number(placeKey(S[b][0])==q)-Number(placeKey(S[a][0])==q):0)||Number(S[b][3]==g.city)-Number(S[a][3]==g.city)||stationFlow[b]-stationFlow[a])
 html+=arr.slice(0,500).map(i=>`<button class="row" onclick="pickStation(${i})"><span class="grow"><b>${esc(S[i][0])}</b><small>${esc(cn(S[i][3]))} · ${links[i].map(j=>esc(L[j].name)).join(' / ')}</small></span>${ico('next',14)}</button>`).join('')
 }
 $('results').innerHTML=html||'<p>没有匹配项。可切换分类，或输入具体站名。</p>'
}
function pickCity(k){if(chooseType=='dest'){g.city=k;initCity();home(0);pickTab(3);return}modal.close();if(draft){if(!draft.points.length)g.city=k;addPoint(anchor(k,draft.points.at(-1)));if(draft.points.length>1)focusMap();else center(k,1800)}else go(k)}
function pickStation(i){modal.close();if(draft){if(!draft.points.length)g.city=S[i][3];addPoint(stPoint(i));if(draft.points.length>1)focusMap();else center(S[i][3],1400)}else {if(tripFrom==null)g.city=S[i][3];openStop(i)}}
function anchor(k,p=null){
 let a=[...(localStops[k]||[])]
 if(a.length){let i=closest(a,i=>p?dist(S[i],pointArr(p))-.55*links[i].length:dist(S[i],C[k])-links[i].length*.88);return stPoint(i)}
 let pending=g.jobs.flatMap(j=>j.points.filter(o=>o.k===k));if(pending.length)return {...closest(pending,o=>dist(pointArr(o),p?pointArr(p):C[k]))}
 return newPoint(k,C[k][1],C[k][2],cn(k)+'中心')
}
function plan(i=null){
 if(analysisLayer==='coverage')analysisLayer='plain'
 viewingPackage=false;endpointPhase=0;
 play(false);scene='build';tripFrom=null;journey=null;selected=-1
 let colors=railColors
 draft={name:cn(g.city)+'新线 '+(g.serial+1+g.notebook.length),color:colors[g.serial%colors.length],points:i==null?[]:[stPoint(i)],mode:0,form:1,fast:false,loop:false,op:preset()}
 if(mode=='sch')initCity()
 if(i!=null){mode='geo';let [x,y]=geo(S[i]);cam={x,y,z:Math.max(1400,Math.min(4200,cam.z))}}
 buildPanel();expand(false)
}
function addPoint(o){
 if(draft.points.length>=180)return toast('已达 180 站上限')
 let last=draft.points.at(-1)
 if(last&&dist(pointArr(last),pointArr(o))<.15)return toast('站间距至少 150 米')
 if(draft.points.some(p=>dist(pointArr(p),pointArr(o))<.12))return toast('该站已在方案中，闭环请开启环线')
 draft.points.push(o);buildPanel(true);expand(false);if(endpointPhase)advanceEndpoints()
}
function undoPoint(){draft.points.pop();buildPanel(true)}
function removePoint(i){draft.points.splice(i,1);buildPanel(true)}
function movePoint(i,dir){let a=draft.points;if(!a[i+dir])return;[a[i],a[i+dir]]=[a[i+dir],a[i]];buildPanel(true)}
function selectBox(a,idx,f){return `<select onchange="${f}">${a.map((s,i)=>`<option value="${i}" ${idx==i?'selected':''}>${s}</option>`).join('')}</select>`}
function draftPointRole(p){
 const existing=p.sid!=null||[...(localStops[p.k]||[])].some(i=>sameStop(p,stPoint(i)))
 return existing?'换':g.jobs.some(j=>j.points.some(q=>sameStop(p,q)))?'接':''
}
function routeOrder(){
 if(!draft)return
 let rows=draft.points.map((p,i)=>{let role=draftPointRole(p),end=draft.loop?(i===0?'环线首站':''):i===0?'起点':i===draft.points.length-1?'终点':''
  const txt=[end,role==='换'?'运营换乘':role==='接'?'待在建线通车':'新设',p.origin==='fiction'?'游戏拟名':''].filter(Boolean).join(' · ')
  return '<li><span class="rn">'+(i+1)+'</span><b>'+esc(p.n)+'</b><small>'+txt+'</small></li>'
 }).join('')
 dlg('线路站序', '<p>'+esc(draft.name)+(draft.loop?' · 环线，末站接回首站':'')+' · 按方案行车顺序排列，不按地理距离绘制</p><ol class="order-list">'+rows+'</ol>'+btn('返回地图','modal.close()','light wide'))
}
function buildPanel(keep=false){
 let d=draft,ps=d.points
 if(ps.length<3)d.loop=false
 let head=`<div class="flex draft-head" style="margin-bottom:10px"><h2><span>新线规划 · </span>${ps.length} 站</h2><button id="sheetToggle" onclick="expand()" aria-expanded="${$('panel').classList.contains('big')}">${$('panel').classList.contains('big')?'收起编辑':'展开编辑'}</button>${ps.length?btn('暂存','fileDrawing()','ink'):''}${btn('取消','exitDrawing()')}</div>`
 let body=`<div id="estimate"></div><label>线路名称与标志色</label><div class="flex"><input value="${esc(d.name)}" maxlength="26" oninput="draft.name=this.value.trim();rememberDrawing()"><input type="color" value="${d.color}" oninput="draft.color=this.value;rememberDrawing();invalidate()"></div>
 <div class="flex"><div class="grow"><label>敷设方式</label>${selectBox(tech,d.form,'draft.form=+this.value;summary()')}</div><div class="grow"><label>车辆制式</label>${selectBox(train,d.mode,'draft.mode=+this.value;draft.op=preset(draft.mode);buildPanel(true)')}</div></div>
 <label>施工安排</label><div class="nav">${[false,true].map((f,i)=>`<button class="${f===d.fast?'on':''}" onclick="draft.fast=${f};buildPanel(true)">${i?'加快 · 造价 +22%':'标准工期'}</button>`).join('')}</div>
 <h3 class="flex">沿线站点 ${ps.length>=3?btn(d.loop?'环线 ✓':'首尾相连','draft.loop=!draft.loop;buildPanel(true)',d.loop?'ink':'light'):''}</h3>`
 if(ps.some(p=>p.origin==='fiction'))body+='<p>带星号的是游戏拟名，点击站名即可编辑。</p>'
 body+=ps.map((p,i)=>`<div class="flex" style="margin:6px 0"><button onclick="movePoint(${i},-1)" title="上移" style="width:24px">${i?'↑':'起'}</button>${p.sid==null?`${p.origin==="fiction"?"<span>＊</span>":""}<input maxlength="25" value="${esc(p.n)}" onchange="updateDraftName(${i},this.value,this)">`:`<b class="grow crop">${esc(p.n)} · 换乘</b>`}<button class="x" onclick="removePoint(${i})">×</button></div>`).join('')
 if(viewingPackage)body+=note('此页可单独开工。返回联审时保留原组合，不带入单线修改。','blue')
 body+=btn('＋ 按城市或车站添加',`picker('add')`,'light wide')+(ps.length?'':note('在地图上点击空地设站，点击已有站点建立换乘。也可用下方按钮生成方案。')+btn('智能推荐新线','starter()','light wide'))+(ps.length?btn('换条推荐','starter()','light wide'):'')+'<h3>开通时的调度</h3>'+opControls(d.op,'draft.op','summary()')+'<p>造价含线路、车辆与车站，首付 30%，余款按月支付。跨境自动追加通关设施及工期。允许自由选址，地质与国境审批简化处理。</p>'
 if(ps.length>=2&&!viewingPackage)body=body.replace('<label>线路名称与标志色','<div class="flex">'+btn('沿线自动补站','infillDesk()','ink grow')+(d.fillUndo?btn('还原站序','undoInfill()','light grow'):'')+'</div><label>线路名称与标志色')
 fill(head,body,(checkBridge()||btn('查看全线','showDraftMap(true)'))+btn('审定方案','confirmBuild()','gold'));summary()
}
function summary(){if(!$('estimate'))return;rememberDrawing();let e=estimate(draft);$('estimate').innerHTML=draft.points.length<2?note('在地图上选择至少两个站点。点击下方面板的横条可展开建设细节。','blue'):stat([['里程',e.km.toFixed(1)+' km'],['总投资',money(e.cost)],['工期',e.months+' 个月']],'three')+line('首付 / 每月工程款',money(e.cost*.3,2)+' / '+money(e.due,2))+(e.sea?'<small>含跨海段约 '+Math.round(e.sea)+' km，按隧道计价</small>':'')+corridorReadout(draft.points)+btn('试算全网增益','draftForecast()','light wide')}
function confirmBuild(){
 let d=draft,e=estimate(d)
 if(d.points.length<2)return toast('至少选择两站')
 if(d.points.length>180)return toast('单条线路最多 180 站');if(!d.name||d.points.some(p=>!p.n))return toast('请填写线路名和站名')
 if(d.points.some(p=>!p.custom&&generatedName(p)))return toast('请将站点编号改为站名')
 const nameIssue=validateDraftNames(d);if(nameIssue)return toast(nameIssue)
 if(d.points.some((p,i)=>i&&dist(pointArr(p),pointArr(d.points[i-1]))<.15))return toast('站间距至少 150 米')
 let issue=buildIssue(d);if(issue)return toast(issue)
 let c=conflict(d)
 if(c?.block)return conflictDialog(c)
 let warn=c?note('重合提醒 · '+esc(c.r.name)+'（'+c.r.status+'）<br>'+c.why+'。确认需要另设服务后再开工。'):''
 let cash=g.cash-e.cost*.3,free=incomeForecast().total-e.due-Math.max(0,-cash)*creditRate()/12
 const f=forecastPlan(d,{initial:true}); d.forecast={month:g.month,board:f.board,net:f.net,direct:f.direct,riders:f.riders}
 dlg('审定 · '+esc(d.name),warn+forecastView(f,e)+`<p>${esc(d.points.map(p=>p.n).join(' → '))}</p>`+line('线路',tech[d.form]+' · '+train[d.mode]+(d.loop?' · 环线':''))+line('预计开通',dateOf(g.month+e.months))+line('总投资',money(e.cost,2))+line('首付 30%',money(e.cost*.3,2))+line('每月工程款',money(e.due,2))+line('首付后可用资金',money(cash,2))+line('开工后月现金变化',profit(free))+(e.sea?note('检测到约 '+Math.round(e.sea)+' km 开阔水域，水下段按跨海隧道计费。其余路段可另选敷设方式。'):'')+(e.extra?note('跨境工程已计入通关成本。'):'')+(cash<0?note('首付款缺口 '+money(-cash,2)+'，可使用项目贷款。'):'')+btn(cash<0?'贷款补足并开工':'批准开工','commit()','gold wide'))
}
function commit(){
 if(!draft||scene!=='build')return
 const nameIssue=validateDraftNames(draft);if(nameIssue){modal.close();return toast(nameIssue)}
 let c=conflict(draft);if(c?.block)return conflictDialog(c)
 const r=startRail(draft,{manual:true,allowLoan:true})
 if(r.error){modal.close();return toast(r.error)}
 if(draft.notebookId){g.notebook=g.notebook.filter(b=>b.id!==draft.notebookId);Pipeline.pauseOnEdit(draft.notebookId)}
 if(!viewingPackage)forgetDrawing()
 pack=[];save();metrics();modal.close();home(1);toast('已开工 · '+dateOf(g.month+r.project.months)+' 预计通车')
}
let pair=[],gateways=[]
function intercity(k=null){
 play(false);let a=g.city,b=k||nextCity(a)
 pair=[a,b];pairPanel()
}
function pairPanel(){
 let [a,b]=pair,opts=keys.slice().sort((i,j)=>Number(outside(i))-Number(outside(j))||cn(i).localeCompare(cn(j),'zh-CN'))
 const select=(k,i)=>`<select onchange="pair[${i}]=this.value;pairPanel()">${opts.map(o=>`<option value="${o}" ${o==k?'selected':''}>${esc(cn(o)+' · '+C[o][3])}</option>`).join('')}</select>`
 gateways=gatewayPlans(a,b)
 const form='<label>起点城市</label>'+select(a,0)+'<label>终点城市</label>'+select(b,1)+'<label>快速查找终点</label><input placeholder="城市名，如澜桥、东京、首尔" oninput="pairResults(this.value)"><div id="pairResults" class="chips" style="margin-top:8px"></div>'
 const options=gateways.map((v,i)=>'<label class="check align"><input type="radio" name="terminal" value="'+i+'" '+(!i?'checked':'')+'><span><b>'+v.label+' · '+pointName(v.points[0].n,v.points[1].n)+'</b><small>'+v.e.km.toFixed(1)+' km · '+money(v.e.cost,1)+' · 两端合计接入 '+v.links+' 条交路</small></span></label>').join('')
 dlg('城市互联',btn('城市群组网','regionalDesk()','ink wide')+form+(options?subhead('选择两端站点',tag('城心距约 '+Math.round(dist(C[a],C[b]))+' km'))+options+'<p>优先考虑换乘交路、站厅余量和到中心的距离。生成后可自动补站、试算跨城需求或修改票价。</p>'+btn('生成线路草案','corridor()','gold wide'):note(a===b?'请先选择两个不同城市。':'附近主要站点已连通，可以手动选其他站。')))
 pairResults('')
}
function pairResults(q){
 let a=pair[0],ks=q?keys.filter(k=>placeKey([cn(k),C[k][5],C[k][3]].join(' ')).includes(placeKey(q))).slice(0,9):unique([...keys.filter(k=>k!=a&&!g.jobs.some(p=>p.points.some(o=>o.k===k)&&p.points.some(o=>o.k===a))).sort((i,j)=>dist(C[a],C[i])-dist(C[a],C[j])).slice(0,4),...keys.filter(k=>['澜桥','星渚','竹屿','月浦','镜湖'].includes(cn(k)))])
 $('pairResults').innerHTML=ks.map(k=>chip(esc(cn(k)),`pair[1]='${k}';pairPanel()`)).join('')
}
function corridor(){
 const q=gateways[+modal.querySelector('input[name=terminal]:checked')?.value]
 if(!q)return toast('请先选择站点')
 modal.close();g.city=pair[0];plan()
 draft=structuredClone(q.d);mode='geo';focusedDraft=draft
 buildPanel();expand(false);focusMap()
}
function systemPanel(){
 play(false)
 dlg('经纬地铁 · 群岛版 1.1 RC2',`<p>经营模拟 · ${dateOf(g.month)} · ${saved?'本机自动存档':'本机存储不可用，请导出存档'}</p>
 <div class="flex">${btn('导出存档','downloadSave()')}${btn('导入存档',`$('upload').click()`)}${btn('重新开局','resetAsk()')}</div>
 ${Pulse.menu()}${backupButton()}${mergeBanner(null)}${relayMode?'':btn('群岛进度与图纸','Islands.open()','ink wide')}${relayButton()}<h3>局长办公室</h3>${btn('经营目标','missionDesk()','ink wide')}<div class="flex">${btn('托管授权','delegationPanel()')}${btn('批量建设','planDesk()')}${btn('模型说明','modelGuide()')}</div><div class="chips">${chip('推进 1 年','modal.close();tick(12)')}${chip('推进 5 年','modal.close();tick(60)')}${chip('澜桥推荐','modal.close();jining()')}${chip(showLabels?'隐藏站名':'显示站名','showLabels=!showLabels;invalidate();modal.close()')}</div>
 <h3>怎么玩</h3><p>先在「智能规划」中比较四种线网。整网联审支持挑选首期线路，余下方案自动暂存。已有线路太集中时，在「线路图」中选「中断推演」，可绕开关键站规划联络线。</p><p>拖动、双指缩放地图，点车站查行程或开发站区，点线路改班次、票价和编组。播放后列车标记示意运行，按月推进。手机可点击面板顶部横条收起或展开。</p><p>规划线路时点地图逐站选址，点已有车站自动换乘。城市互联先连两端，在站点清单中用 ↑ 调整中间站。开通后切换地理图查看。</p>
 <h3>群岛世界</h3><p>所有城市、站名、边界、线路和行情均为虚构。搜索使用 <a href="OpenCC-LICENSE.txt" target="_blank">OpenCC 字表 · Apache 2.0</a> 的单字子集。存档只保存在本浏览器，导出的进度仅供本人保管。</p>
 <p>客流、资金和工程均为模拟值。站点需求受中心距离、枢纽、换乘、开发、季节和新线爬坡影响，乘次受运力限制。每次出行统一计票，再按所乘区间在各线分账。采用自然月天数，包含模拟公共服务补偿和新增投资折旧。</p>`)
}
function downloadSave(backup=false){
 let a=document.createElement('a');a.href=URL.createObjectURL(new Blob([backup?localStorage.getItem(backupKey):JSON.stringify(g)],{type:'application/json'}));a.download=(backup?'经纬地铁-合并前-':relayMode?'经纬地铁-改造挑战-':'经纬地铁-')+dateOf(g.month)+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000)
}
function resetAsk(){dlg('重新开局',note(relayMode?'将重开单中心改造挑战，主存档不受影响。可先导出挑战进度。':'当前进度将被替换。可先导出存档备份。')+btn('导出存档','downloadSave()')+btn('确认重开','resetGame()','gold'))}
