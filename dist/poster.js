'use strict'
// Printable, standalone maps from the actual graph. No remote fonts, network
// requests, user profile or gameplay state are written into the image.
const PlanPrint=(()=>{
 const ink='#102c3e',dim='#536b7b'
 const token=(s,n)=>[...String(s)].length>n?[...String(s)].slice(0,n-1).join('')+'…':s
 const rect=(x,y,w,h,r,fill)=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}"/>`
 const label=(x,y,size,string,weight=500,fill=ink,anchor='start')=>`<text x="${x}" y="${y}" font-size="${size}" font-weight="${weight}" fill="${fill}" text-anchor="${anchor}">${esc(string)}</text>`
 const circle=(x,y,r,fill,stroke,sw)=>`<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`
 let page=null
 function create(s){
  const {model:m,selection,diagram,zone,names}=s
  const picked=m.net.paths[selection],lines=picked?[picked]:m.focus
  const stops=unique(lines.flatMap(t=>t.stops))
  const interchanges=stops.filter(q=>new Set([...q.via].map(t=>t.stage==='base'?t.d.name:t.index)).size>=2)
  const city=cn(s.k)
  const title=city+' · '+(picked?token(picked.d.name,26):m.cross?'城市群线网':s.review?'拟建线网':'轨道交通线网')
  const date=dateOf(g.month),kind=diagram&&!m.cross?'线路示意图':'地理位置图'
  const W=1440,H=1000,mapW=1034,mapH=766
  const badge=(x,y,caption,color)=>rect(x,y,48,30,9,color)+label(x+24,y+21,16,token(caption,4),730,'white','middle')
  const all=s.review&&!s.all?'灰线为已有走向':!s.review&&!s.all&&m.main.length<m.visible.length?'灰线为其他线路':''
  const lineMap=Atlas.plate(m,{w:mapW,h:mapH,selection,diagram,zone,names,print:true,
    block:s.review&&planOptions?.avoid?m.net.lookup(planOptions.avoid):null})
   .replace('<svg class="net-art"',`<svg x="32" y="142" width="${mapW}" height="${mapH}"`)
  const size=title.length>23?31:40
  const corner=(zone&&!diagram)?'避让 '+zone.n+' 周边 '+zone.radius+' km':diagram&&!m.cross?'示意图不按比例绘制':'北向上 · 线路按站位连接'
  let body=rect(0,0,W,H,0,'white')+rect(33,44,8,69,4,'#0b9680')+label(60,76,size,title,760)+
    label(61,111,17,date+'　/　'+kind+'　/　'+lines.length+' 条线路　'+stops.length+' 座车站　'+interchanges.length+' 座换乘站',550,dim)+
    label(1406,68,24,'经纬地铁',760,ink,'end')+label(1406,98,15,'JINGWEI  METRO    /    08',650,dim,'end')
  body+=lineMap+rect(1095,142,1,766,0,'#dce6e9')
  const left=1127
  body+=label(left,173,21,picked?'沿途车站':'线路索引',740)
  if(picked){
   const color=Atlas.colorFor(picked),d=picked.d
   body+=badge(left,197,Atlas.routeBadge(d,picked.index),color)+
    label(left+61,219,17,Atlas.stateNames[picked.stage]+' · '+(d.loop?'双向环线':'全线')+' · '+picked.stops.length+' 站',660)
   const max=24,interval=Math.max(1,Math.ceil(picked.stops.length/max))
   const group=picked.stops.map((q,j)=>({q,j})).filter(({q,j})=>!j||j===picked.stops.length-1||j%interval===0)
   const step=Math.min(46,594/Math.max(1,group.length-1)),top=260
   body+=rect(left+10,top,5,step*(group.length-1),2,color)
   group.forEach(({q,j},idx)=>{
    const y=top+idx*step
    body+=circle(left+12.5,y,6,'white',interchanges.includes(q)?ink:color,3)+
     label(left+36,y+6,16,(j+1).toString().padStart(2,'0')+'　'+token(q.p.n,13),interchanges.includes(q)?750:520)
   })
   if(interval>1)body+=label(left,896,14,'长线仅标注部分车站，序号沿用原站序',520,dim)
  }else{
   const dense=lines.length>14,rows=lines.slice(0,dense?22:14)
   const step=Math.min(dense?49:85,664/Math.max(1,rows.length))
   rows.forEach((t,i)=>{
    const d=t.d,y=214+step*i,b=Atlas.routeBadge(d,t.key??i)
    const a=t.stops[0].p,z=t.stops.at(-1).p
    const term=m.cross?p=>cn(p.k):p=>p.n
    const name=token(d.name,13)
    const color=Atlas.colorFor(t)
    if(step>=44){
     body+=badge(left,y-14,b,color)+label(left+59,y+7,17,name,690)+
      label(1404,y+6,14,Atlas.stateNames[t.stage],530,dim,'end')
     const enough=step>=69
     const ends=d.loop?term(a)+' 等 '+t.stops.length+' 站 · 双向环线':token(term(a),7)+' → '+token(term(z),7)
     body+=label(left+59,y+29,14,ends,520,dim)
     if(enough)body+=rect(left,y+50,276,1,0,'#e9eeef')
    }else{
     body+=rect(left,y-9,30,7,3,color)+label(left+40,y,16,name,650)+
      label(1404,y,14,Atlas.stateNames[t.stage]+' · '+t.stops.length+'站',500,dim,'end')
    }
   })
   if(rows.length<lines.length)body+=label(left,897,14,'图中另含 '+(lines.length-rows.length)+' 条线路',520,dim)
  }
  body+=rect(32,929,1374,1,0,'#dbe4e8')+circle(46,962,7,'white',ink,3)+
   label(65,968,15,'换乘站',650)+circle(145,962,7,'white',ink,3)+circle(145,962,2.7,ink,ink,0)+
   label(164,968,15,'图中线路共站',600)+label(315,968,15,[corner,all].filter(Boolean).join('　·　'),540,dim)+
   label(1405,968,13,'经纬地铁 · 群岛世界 · 虚构线网',500,dim,'end')
  const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="Microsoft YaHei, PingFang SC, sans-serif"><title>${esc(title)}</title>${body}</svg>`
  return {svg,W,H,name:(title+' '+date).replace(/[\\/:*?"<>|]/g,'-')}
 }
 function open(){
  const s=Atlas.current()
  if(!s)return
  page=create(s)
  dlg('导出线路图',`<div class="sheet-preview">${page.svg}</div>
  <p>按当前线路范围、站名开关和图式重新排版。过密的站名自动省略。PNG 适合直接查看，SVG 可无损放大。</p>
  <div class="stickybar">${btn('返回线路图','Atlas.redraw()')}${btn('保存 SVG','PlanPrint.file(false)','light grow')}${btn('保存 PNG','PlanPrint.file(true)','gold grow')}</div>`,true)
 }
 function download(blob,name){
  const link=document.createElement('a')
  link.download=name
  const uri=link.href=URL.createObjectURL(blob)
  link.click()
  setTimeout(()=>URL.revokeObjectURL(uri),30000)
 }
 async function file(png){
  const current=page
  if(!current)return
  const vector=new Blob([current.svg],{type:'image/svg+xml;charset=utf-8'})
  if(!png)return download(vector,current.name+'.svg')
  const uri=URL.createObjectURL(vector)
  try{
   const img=new Image()
   img.src=uri;await img.decode()
   const c=document.createElement('canvas')
   const scale=mob()?1.5:2
   c.width=current.W*scale;c.height=current.H*scale
   c.getContext('2d').drawImage(img,0,0,c.width,c.height)
   const blob=await new Promise(resolve=>c.toBlob(resolve,'image/png'))
   if(!blob)throw Error('unavailable')
   download(blob,current.name+'.png')
  }catch{toast('此设备无法生成大图，请改用 SVG')}
  finally{URL.revokeObjectURL(uri)}
 }
 return {open,file}
})()

