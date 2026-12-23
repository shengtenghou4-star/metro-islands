'use strict'
// No persistent cross-day ID. Only the official online build can send data.
const Pulse=(()=>{
 const live=location.origin==='https://shengtenghou4-star.github.io'&&location.pathname.startsWith('/metro-islands/')
 if(!live)return {menu:()=>'',invite:()=>''}
 const key='metro_islands_metrics_v1',url='https://metro-islands-pulse.shengteng-ho-3231.chatgpt.site/pulse'
 const day=t=>new Date(t+28800000).toISOString().slice(0,10)
 const read=()=>{try{return JSON.parse(localStorage.getItem(key))}catch{return {off:true}}}
 const write=s=>localStorage.setItem(key,JSON.stringify(s))
 let status='等待上报'
 let last=Date.now(),active=last,next=0,visible=!document.hidden&&document.hasFocus()
 function record(force=false,opening=false){
  const now=Date.now(),start=last
  last=now
  const elapsed=visible?Math.max(0,Math.min(now,active+60000)-Math.max(start,now-6000)):0
  if(!read()?.first||(!visible&&!opening&&!elapsed))return
  function update(){
   const s=read()
   if(!s?.first)return
   const date=day(now)
   if(date!==s.day){
    if(!visible&&!opening)return
    s.day=date;s.id=crypto.randomUUID().replaceAll('-','');s.ms=0;s.until=0;s.open=0
    force=true
   }
   if(opening&&!s.built){s.open=1;s.built=true;force=true}
   if(elapsed){
    const end=Math.min(now,active+60000)
    s.ms+=Math.max(0,end-Math.max(s.until,end-elapsed,Date.parse(date+'T00:00:00+08:00')))
    s.until=Math.max(s.until,end)
   }
   write(s)
   if(!force&&(!elapsed||now<next))return
   next=now+60000
   const visit=s.first===date?1:day(now-86400000)===s.first?2:0
   const body=JSON.stringify([date,s.id,Math.floor(s.ms/1000),visit,s.open])
   fetch(url,{method:'POST',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',body,keepalive:true}).then(r=>{
    status=r.ok?'本页已送达':'暂时无法送达'
   }).catch(()=>{status='暂时无法送达'})
  }
  if(navigator.locks)navigator.locks.request(key,update).catch(()=>{})
  else try{update()}catch{}
 }
 function choose(on){
  try{write(on?{first:day(Date.now()),built:!relayMode&&g.built.length>0}:{off:true})}
  catch{return toast('浏览器无法保存偏好，统计未开启')}
  status='等待上报'
  active=last=Date.now()
  if(on)record(true)
  modal.close();if(scene==='home')renderHome(true)
  toast(on?'已开启试玩统计，可在菜单关闭':'已关闭试玩统计')
 }
 function settings(){
  play(false)
  const enabled=!!read()?.first
  dlg('试玩统计 · '+(enabled?'已开启':'未开启'),(enabled?note(status+' · 连接失败不影响游戏','blue'):'')+'<p>自愿参与，帮助改善开局体验。每分钟和离开时向项目的 Sites 服务发送北京时间日期、当日随机码、活跃秒数与新访、次日回访、首次通车标记。只计算前台操作，闲置超过一分钟暂停。</p><p>不发送存档、城市、输入内容或跨日编号。网络服务商处理连接 IP，游戏统计库不保存 IP。次日有新数据时清除旧去重记录。关闭会清除本机统计状态，已汇总数字保留。</p>'+
   '<div class="flex">'+btn('关闭统计','Pulse.choose(false)','light grow')+(enabled?'':btn('自愿参与','Pulse.choose(true)','ink grow'))+'</div>')
 }
 function menu(){return btn('试玩统计 · '+(read()?.first?'已开启':'未开启'),'Pulse.settings()','light wide')}
 function invite(){return read()?'':'<div class="flex"><small class="grow">愿意分享试玩统计吗？默认关闭</small>'+btn('了解','Pulse.settings()')+btn('不了','Pulse.choose(false)')+'</div>'}
 for(const type of ['pointerdown','keydown','wheel','touchmove'])addEventListener(type,()=>{active=Date.now()},{passive:true})
 function refresh(){record(visible);visible=!document.hidden&&document.hasFocus();active=last=Date.now();if(visible)record(true)}
 document.addEventListener('visibilitychange',refresh)
 addEventListener('focus',refresh);addEventListener('blur',refresh)
 addEventListener('pagehide',()=>record(true))
 addEventListener('metro-opening',()=>record(true,true))
 setInterval(()=>record(),5000)
 if(visible)record(true)
 return {settings,choose,menu,invite}
})()
