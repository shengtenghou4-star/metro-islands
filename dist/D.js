'use strict'
// A deterministic fictional archipelago. Coordinates are schematic units
// mapped into the simulation's longitude / latitude coordinate system.
const D={city:{},lines:[],st:[],sch:{}}
const M={land:[],province:[],regions:[],district:[],rivers:[],lakes:[]}
const placeGrid={},Districts={}
const landUses=['居住','办公','校园','文旅','枢纽','医疗','商圈','产业']
const economies=[
 ['双港商务','4160',1],['运河新城','4062',1.47],['山麓大学城','2250',1.1],['海岛度假区','3346',.95],
 ['制造走廊','7074',1.08],['滨水疗养地','5350',.97],['港口物流区','4747',1],['会展商贸区','6163',1.05],
 ['湖畔社区','0025',1.04],['科创园区','2171',1.09],['跨岛门户','4641',1.83],['沿岸工业带','7704',1.66],
 ['田园学城','0202',.94],['金融新城','1106',1.86],['邮轮母港','3436',1.16],['区域医疗城','5524',1.72]
]
;(()=>{
 const colors=['#1963da','#dc414d','#078663','#7749c0','#ef8600','#087f9a']
 const names='云港 澜桥 山岚 竹屿 霁川 芦汀 桐湾 月浦 镜湖 望洲 星渚 长堤 秋原 霞城 白帆 鹭鸣'.split(' ')
 const tree='松桂樱竹梅柏柳枫槐桃榆棠桐荷杏杉林茶橙梨'
 const suffix=['谷','亭','林','河','池','山','园','溪','坪','沙','湾','桥','湖','屿','港','泉','岭','坊','巷','埠']
 const shape=(x,y,w,h)=>[[x-w,y-h*.71],[x-w*.7,y-h],[x+w*.76,y-h],[x+w,y-h*.52],[x+w*.95,y+h*.87],[x+w*.61,y+h],[x-w*.9,y+h*.87],[x-w,y-h*.71]]
 for(let i=0;i<16;i++){
  const k=['330100','370800'][i]||String(510000+i*100)
  const col=i%4,row=Math.floor(i/4),x=118+col*.64+(row%2)*.08,y=32-row*.55+Math.sin(i)*.038
  D.city[k]=[names[i],x,y,['北海','中湾','南岸','远浦'][row],1]
  const island=shape(x,y,.286,.239)
  M.land.push(island);M.province.push(shape(x,y,.286,.239))
  M.district.push([names[i],x,y,k,[island]])
  M.rivers.push([2,Array.from({length:26},(_,j)=>[x-.32+j*.026,y+.055+.022*Math.sin(i+j*.34)])])
  M.lakes.push(shape(x-.143,y-.088,.022,.012))
  const pts=new Map(),angle=(i%5)*.13
  const xy=(u,v)=>[x+.017*(u*Math.cos(angle)+v*Math.sin(angle)),y+.014*(v*Math.cos(angle)-u*Math.sin(angle))]
  const [title,uses,scale]=economies[i]
  const centers=[[-4,3],[4,-3],[-3,-4],[5,4]].map(([u,v],j)=>{
   const [px,py]=xy(u+(i+j)%3-1,v+(i*3+j)%4-2)
   return {x:px,y:py,kind:Number(uses[j]),name:['西北','东南','西南','东北'][j]+landUses[uses[j]]+'区'}
  })
  Districts[k]={title,scale,centers,xy}
  for(let a=0;a<20;a++)for(let b=0;b<20;b++){
   const [px,py]=xy(a-10,b-10),u=Math.floor(px*10),v=Math.floor(py*10),key=u*1000+v
   const label=tree[(a+i)%20]+suffix[(b+i*3)%20]
   const s=String.fromCharCode(0x3500+Math.round((px*10-u)*1000),0x3500+Math.round((py*10-v)*1000))+(1+(a+b)%4)+label
   placeGrid[key]=placeGrid[key]?placeGrid[key]+','+s:s
  }
  if(i===1||i>=10)continue
  D.sch[k]=[]
  const paths=[]
  for(let j=0;j<(i===0?3:2);j++){
   const t=i===0?j*4-4:j*5-2
   paths.push(Array.from({length:15},(_,z)=>[z-7,t+(z>12&&j===1?z-12:0)]))
   paths.push(Array.from({length:13},(_,z)=>[t+(z<2&&j===0?z-2:0),z-6]))
  }
  paths.forEach((path,j)=>{
   const ids=path.map(([a,b])=>{
    const key=a+','+b
    if(!pts.has(key))pts.set(key,D.st.push([tree[(a+10+i)%20]+suffix[(b+10+i*3)%20],...xy(a,b),k,1])-1)
    return pts.get(key)
   })
   const id=D.lines.push([names[i]+' '+(j+1)+' 号线',colors[j],ids,false,[k]])-1
   const track=path.map(([a,b])=>[500+a*45,500-b*45])
   D.sch[k].push([id,track,ids.map((s,j)=>[s,track[j]])])
  })
 }
})()
