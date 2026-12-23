'use strict'
let busy=false,stopAdvance=false
function cleanDesk(){
 forgetDrawing();phaseStudy=layoutReview=null;pack=[];planOptions=null;viewingPackage=false;liquidityCase=stopTrial=comparison=null
 bulkQuote=null;requestId++
}
function resetGame(){
 play(false);cleanDesk()
 loadError=false
 if(relayMode)Relay.seed()
 else {g=blank();rebuild()}
 save();modal.close();metrics();go(g.city)
 if(relayMode)relayIntro()
}
function refreshAfterTime(){
 metrics();invalidate()
 if(scene==='home')renderHome(true)
 else if(scene==='line'){
  const offset=$('scroll').scrollTop,running=playRate,big=$('panel').classList.contains('big')
  openLine(selected,false,sceneTab);$('scroll').scrollTop=offset;expand(big)
  if(running)play(true)
 }else if(scene==='stop')stopInfo(true)
 else if(scene==='build')summary()
}
async function tick(n=1,report=false){
 if(busy||n<1)return
 if(scene==='build'){play(false);return toast('请先暂存、开工或退出画线，再推进月份')}
 busy=true;stopAdvance=false
 const arrived=[],start=g.month
 if(n>1){
  play(false)
  dlg('按月结算',`<p id="tickText"></p><div id="tickBar"></div>${btn('本月后停止','stopAdvance=true','light wide')}`)
 }
 try{
  for(let j=0;j<n;j++){
   if(n>1){
    if(!modal.open||stopAdvance)break
    $('tickText').textContent=dateOf(g.month)+' · 第 '+(j+1)+' / '+n+' 个月'
    $('tickBar').innerHTML=bar(j/n)
    await paintSoon()
    if(!modal.open||stopAdvance)break
   }
   const finale=!!g.mission
   const opened=settle()
   arrived.push(...opened)
   if(opened.length&&!relayMode&&g.built.length===opened.length)window.dispatchEvent(new Event('metro-opening'))
   if(finale&&!g.mission)break
   if(n>1&&j%6===5)save()
  }
  if(n>1)modal.close()
  pack=[]
  const ok=save();refreshAfterTime()
  if(!ok)toast('未能自动存档，请使用菜单导出进度')
  else if(arrived.length)toast('已通车 '+arrived.length+' 条 · '+arrived.slice(0,2).join('、'))
  else if(n>1)toast('已结算 '+(g.month-start)+' 个月')
  if(relayMode&&g.honors[0]?.key==='relay'&&g.honors[0].finished>start)relayFinish(g.honors[0])
  else if(g.honors[0]?.finished>start){play(false);dlg('目标结算',missionSheet(g.honors[0]))}
  else if(report&&arrived.length&&!relayMode){modal.close();Islands.arrival()}
  else if(report&&g.delegation)delegationPanel()
 }catch(e){
  play(false);console.error(e)
  dlg('结算中止',note('无法核对本月账目。请重新加载最近存档。'))
 }finally{busy=false}
}
$('upload').onchange=async e=>{
 const file=e.target.files[0];if(!file)return
 let incoming
 try{
  if(file.size>16*1024*1024)throw Error('文件过大')
  incoming=JSON.parse(await file.text())
  if(incoming?.version===3&&relayMode){toast('旧版本进度请在主存档中导入');e.target.value='';return}
  if(!!(incoming?.mission?.key==='relay'||incoming?.honors?.some?.(m=>m.key==='relay')||incoming?.relay) !== relayMode){
   toast(relayMode?'请在主存档界面导入普通进度':'请进入单中心改造挑战后导入挑战进度')
   e.target.value=''
   return
  }
  const legacy=incoming.version===3
  installGame(incoming);loadError=false;cleanDesk()
  play(false);modal.close();go(g.city);metrics()
  toast(saved?(legacy?'第 6 版进度已迁入，原文件保留':'已恢复进度'):'进度已读取，请手动导出备份')
 }catch(err){toast('存档格式或账目不匹配，已保留原进度')}
 e.target.value=''
}
function checkBridge(){
 if(!viewingPackage||!pack.length||scene!=='build')return ''
 return btn('返回联审','viewingPackage=false;home(1);showPack()','light')
}
if($('loadStatus'))$('loadStatus').textContent='正在计算各站出行与换乘，首次载入需稍候。'
const correctedNames=boot()
resize();initCity();metrics();home(0);requestAnimationFrame(animate);save();$('loading')?.remove()
if(loadError)toast('本地存档不可读，已停止自动写入。可从菜单另行导入。')
else if(relayMode&&g.mission?.key==='relay'&&!g.mission.samples.length&&g.serial===6&&!recoverDrawing())relayIntro()
else if(recoverDrawing())toast('有未完成的草稿，可在工程页继续编辑')
else if(fromLegacy)toast('已读取第 6 版存档，经营版将独立保存')
else if(correctedNames)toast('已更新 '+correctedNames+' 个编号站名')

if(relayMode){
 document.title='单中心改造 · 经纬地铁'
 document.querySelector('.brand small').textContent='澜桥挑战 · 1.0'
 $('menu').title='挑战进度 · 返回主存档'
}

