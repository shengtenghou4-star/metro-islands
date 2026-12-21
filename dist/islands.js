'use strict'
const Islands=(()=>{
 const base=new Map()
 const jobs=k=>g.jobs.filter(d=>d.points.some(p=>p.k===k))
 const hubs=net=>net.nodes.filter(n=>n.via.size>1).length
 function score(k){
  const net=Mesh.graph(k,[])
  if(!base.has(k)){
   const original=Mesh.graph(k,[],false)
   for(const t of net.paths)if(!t.own)original.add(t.d)
   base.set(k,{h:hubs(original),c:Mesh.count(original).cycles})
  }
  const own=net.paths.filter(t=>t.own),income=sum(own,t=>L[t.key].p.net)
  const h=hubs(net)-base.get(k).h,c=Mesh.count(net).cycles-base.get(k).c
  const critical=(Mesh.cuts(net)[0]?.lost||0)/Math.max(1,Mesh.count(net).pairs)
  const stars=!own.length?0:h<2||c<1?1:h<6||c<3||income<=0||critical>.18?2:3
  return {stars,h,c,income,critical,count:own.length}
 }
 function banner(k){
  if(relayMode)return ''
  const a=score(k),pending=jobs(k),first=!a.count&&!pending.length
  const left=pending.length?Math.min(...pending.map(p=>p.left)):0
  const action=first?btn('试算两条线','Islands.start()','gold'):left?btn('推进 '+left+' 月','Islands.advance()','gold'):btn('群岛进度','Islands.open()','light')
  return `<section class="island-banner"><div><button onclick="Islands.open()">${Districts[k].title}　<span>${'★'.repeat(a.stars)+'☆'.repeat(3-a.stars)}</span> ›</button>
   <small>${first?'先看路线与收支，批准后开工':left?'下一条线预计 '+left+' 个月后通车':a.stars===1?'下一步 · 新增 2 个换乘站和 1 个环':a.stars===2?a.h<6||a.c<3?'三星 · 新增 6 个换乘站和 3 个环':a.critical>.18?'最坏失联 '+pct(a.critical)+' · 目标 ≤18%':'三星 · 自建线月净额需为正':'自建线月净额 '+money(a.income)}</small></div>${action}</section>`
 }
 function advance(){
  const pending=jobs(g.city)
  if(!pending.length)return
  const n=Math.min(...pending.map(p=>p.left))
  dlg('推进至预计通车月',note('全域推进 '+n+' 个月，其他城市、托管与投资将同步结算。可中途停止，目标到期时自动暂停。','blue')+btn('开始结算','modal.close();tick('+n+',true)','gold wide'))
 }
 function arrival(){
  const recent=g.built.filter(d=>d.open===g.month&&d.points.some(p=>p.k===g.city))
  home(0)
  if(!recent.length)return
  const lines=L.filter(l=>recent.some(d=>d.id===l.project?.id))
  const a=score(g.city)
  dlg(cn(g.city)+' · '+recent.length+' 条线通车',
   stat([['新增换乘',a.h+' 站'],['新增环路',a.c+' 个'],['最坏失联',pct(a.critical)]],'three')+
   note('以上变化相对开局线网。任一站停运时，最坏失联表示原先可达的站对中有多少会失去连接，不计停运站本身。','blue')+
   '<h3>首月运营 · 本线口径</h3>'+lines.map(l=>line(esc(l.name),num(l.p.pax)+' 乘次 / 日　'+profit(l.p.net))).join('')+
   '<p>新线客流仍在爬坡。联审中的稳定期月增益还包含其他线路的换乘和分流影响。</p>'+
   btn('继续规划','Islands.next()','gold wide')+btn('查看群岛进度','Islands.open()','light wide'))
 }
 function open(){
  play(false)
  const rows=CityPlans.map(({k})=>({k,...score(k)}))
  dlg('群岛进度 · '+sum(rows,r=>r.stars)+' / 48 星',note('按当前运营网实时评星。首条自建线通车得一星。比原网多 2 个换乘站、1 个独立环得二星。三星需新增 6 个换乘站、3 个环，自建线合计月净额为正，且任一站中断造成的失联站对占比不超过 18%。跨城线按整线计入各相关城市。','blue')+
  (scene==='build'?'':btn('继续规划本城','Islands.next()','gold wide'))+Workshop.buttons()+'<div class="island-list">'+rows.map(({k,stars,h,c,income,critical,count})=>`<button onclick="modal.close();go('${k}')"><b>${cn(k)} · ${Districts[k].title}</b><strong>${'★'.repeat(stars)+'☆'.repeat(3-stars)}</strong>
  <small>${count?'新增换乘 '+h+' · 新增环 '+c+' · 失联 '+pct(critical)+' · '+money(income):jobs(k).length?'在建 '+jobs(k).length+' 条':Districts[k].centers.map(z=>z.name.slice(2,4)).join(' / ')}</small></button>`).join('')+'</div>',true)
 }
 function next(){
  const k=g.city,plans=CityPlans.find(r=>r.k===k).plans
  const existing=[...g.jobs,...g.built]
  const left=plans.filter(({d})=>!existing.some(j=>j.points.length===d.points.length&&
   d.points.every((p,i)=>samePlace(p,j.points[i],.001))))
  if(!left.length){modal.close();return planDesk()}
  const q=reviewDrawingSet(left.slice(0,2))
  if(q.issue){modal.close();return planDesk()}
  planOptions={...planningDefaults(k),amount:q.items.length,budget:650}
  packMonth=g.month;layoutReview=phaseStudy=null;pack=q.items
  showPack()
 }
 function start(){
  play(false)
  const q=Handbook.reprice(CityPlans.find(r=>r.k===g.city))
  if(q.issue){modal.close();return planDesk()}
  pack=q.items.slice(0,2);packMonth=g.month
  planOptions={...q.c,amount:2,reference:null};layoutReview=phaseStudy=null
  showPack()
 }
 return {banner,open,arrival,next,start,advance,score}
})()

// Portable route geometry. No free text, account fields, clock or save IDs.
const Workshop=(()=>{
 const format='metro-islands/1'
 let pending=null
 function check(ok){if(!ok)throw Error('图纸格式、范围或版本不符合要求')}
 function validate(data){
  check(Array.isArray(data)&&data.length===3&&data[0]===format&&keys.includes(data[1]))
  const [,k,lines]=data
  check(Array.isArray(lines)&&lines.length>=1&&lines.length<=6)
  for(const line of lines){
   check(Array.isArray(line)&&line.length===4)
   const [mode,form,loop,points]=line
   check([0,1,2].includes(mode)&&[0,1,2,3].includes(form)&&typeof loop==='boolean')
   check(Array.isArray(points)&&points.length>=2&&points.length<=40&&(!loop||points.length>=3))
   for(const p of points)check(Array.isArray(p)&&p.length===2&&p.every(Number.isSafeInteger)&&Math.abs(p[0])<=280000&&Math.abs(p[1])<=235000)
  }
  return data
 }
 function encode(ds){
  const k=ds[0].points[0].k,[,x,y]=C[k]
  return validate([format,k,ds.map(d=>[d.mode,d.form,!!d.loop,d.points.map(p=>{
   check(p.k===k)
   return [Math.round((p.x-x)*1e6),Math.round((p.y-y)*1e6)]
  })])])
 }
 function quote(data){
  const [,k,lines]=validate(data),[,x,y]=C[k],used=nameSet(k),drawings=[]
  const known=[...(localStops[k]||[])].map(stPoint).concat(g.jobs.flatMap(d=>d.points.filter(p=>p.k===k)))
  for(const [mode,form,loop,coords] of lines){
   const points=coords.map(([a,b])=>{
    const p=newPoint(k,x+a/1e6,y+b/1e6,'')
    const match=known.find(q=>samePlace(p,q,.001))
    if(match)return {...match}
    Object.assign(p,chooseName(p,used));used.add(p.n);known.push(p)
    return p
   })
   const name=withPlanned(drawings.map(t=>t.d),()=>numbered(k,1))
   drawings.push({d:stockDraft({name,points,mode,loop},form,true,g.serial+drawings.length)})
  }
  const q=reviewDrawingSet(drawings)
  if(q.issue)throw Error(q.issue)
  const c={...planningDefaults(k),amount:lines.length,budget:650}
  return {k,c,items:q.items,issue:validateBatch(c,q.items)}
 }
 function download(){
  let data
  try{data=encode(pack.map(t=>t.d))}catch{return toast('仅支持岛内同城 1–6 条线，每条最多 40 站')}
  const a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:'application/json'}))
  a.download='island-'+data[1]+'.json';a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),3000)
 }
 function buttons(){
  return relayMode?'':btn('导入线路图纸','Workshop.pick()','light wide')
 }
 function pick(){
  if(scene==='build'||busy||relayMode)return toast('请先回到普通模式的线路页')
  const input=document.createElement('input')
  input.type='file';input.accept='.json'
  input.onchange=async()=>{
   const file=input.files[0]
   if(!file)return
   pending=null
   try{
    check(file.size<=32768)
    const data=JSON.parse(await file.text())
    play(false)
    const q=quote(data)
    pending={...q,snapshot:JSON.stringify(g)}
    const art=Atlas.plate(Atlas.collect(q.k,q.items),{w:460,h:240,names:false})
    dlg(cn(q.k)+' · 图纸预览',art+note('共 '+q.items.length+' 条 · 投资 '+money(sum(q.items,t=>t.e.cost),2)+' · 稳定期月增益 '+profit(sum(q.items,t=>t.f.net)),'blue')+
     '<p>按本局重新命名、配车和核价。载入将切换城市并替换当前联审草案，批准前不扣款。</p>'+
     (q.issue?note(esc(q.issue)):btn('载入联审','Workshop.apply()','gold wide')))
   }catch(e){dlg('无法载入图纸',note(esc(e instanceof SyntaxError?'请选择有效的 JSON 图纸':e.message))+buttons())}
  }
  input.click()
 }
 function apply(){
  if(!pending||pending.issue||scene==='build'||busy||pending.snapshot!==JSON.stringify(g))return toast('请重新导入并核价')
  if(g.city!==pending.k)go(pending.k)
  pack=pending.items;packMonth=g.month;planOptions=pending.c;phaseStudy=layoutReview=pending=null;showPack()
 }
 return {encode,quote,buttons,download,pick,apply}
})()
