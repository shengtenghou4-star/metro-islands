'use strict'
// Rebuild the packaged city reference plans using a clean simulation.
// Optionally supply a path for an unbundled verification copy.
const fs=require('node:fs'),path=require('node:path'),engine=require('../tests/engine.cjs')
function generate(){
 const out=[],opening=JSON.stringify(g)
 const cities=domestic
 assert.deepEqual(cities,unique(cities))
 for(const k of cities){
  const c={...planningDefaults(k),amount:6,budget:650},items=[]
  for(let i=0;i<6;i++){
   const x=batchStep(c,items)
   assert.ok(!x.error,cn(k)+' / '+x.error)
   items.push(x)
  }
  assert.equal(validateBatch(c,items),'')
  const net=Mesh.graph(k),old=Mesh.count(net)
  for(const [i,t] of items.entries())net.add(t.d,'pack',i)
  const now=Mesh.count(net),cut=Mesh.cuts(net)[0]
  const occupancy=net.nodes.map(n=>[...n.via].filter(l=>l.stage==='pack').length)
  const hubs=occupancy.filter(x=>x>=2).length
  assert.ok(Math.max(...occupancy)<=2)
  const plans=items.map(x=>{
   const d=blueprint(x.d)
   assert.ok(validDrawing(d))
   return {d,cost:x.e.cost,net:x.f.net,entry:x.f.riders,km:x.e.km}
  })
  out.push({k,city:cn(k),size:c.size,existing:old.vertices,stops:now.vertices-old.vertices,hubs,cycles:now.cycles-old.cycles,
   groups:now.groups,critical:cut?.node.p.n||'',risk:(cut?.lost||0)/Math.max(1,now.pairs),
   cost:sum(plans,x=>x.cost),net:sum(plans,x=>x.net),entry:sum(plans,x=>x.entry),plans})
  assert.equal(opening,JSON.stringify(g))
  if(out.length%10===0)console.log('Built',out.length,'/',cities.length)
 }
 assert.equal(out.length,16)
 return out
}
const catalog=engine('return ('+generate.toString()+')()')
const file=process.argv[2]||path.join(__dirname,'../dist/handbook-data.js')
const result="'use strict'\nconst CityPlans="+JSON.stringify(catalog)+'\n'
fs.writeFileSync(file,result,'utf8')
console.log('Built',catalog.length,'cities,',Buffer.byteLength(result),'bytes')

