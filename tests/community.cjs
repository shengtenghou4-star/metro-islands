'use strict'
const fs=require('node:fs'),path=require('node:path'),engine=require('./engine.cjs')
function run(){
 const initial=JSON.stringify(g)
 for(const r of CityPlans){
  const lines=r.plans.map(p=>structuredClone(p.d))
  lines[0].name=lines[0].points[0].n='DO-NOT-SHARE'
  const data=Workshop.encode(lines)
  assert.ok(!JSON.stringify(data).includes('DO-NOT-SHARE'))
  const q=Workshop.quote(data)
  assert.equal(q.issue,'')
  assert.equal(q.items.length,6)
  assert.deepEqual(Workshop.encode(q.items.map(i=>i.d)),data)
  assert.equal(JSON.stringify(g),initial)
  assert.equal(Islands.score(r.k).stars,0)
 }
 const d=Workshop.encode([CityPlans[0].plans[0].d])
 for(const invalid of [null,{},[...d,0],[d[0],'invalid',d[2]],[d[0],d[1],[]],
  [d[0],d[1],Array(7).fill(d[2][0])],
  ...[Infinity,1e7,'abc',{},null,.2].map(x=>[d[0],d[1],[[0,1,false,[[0,0],[x,0]]]]])]){
  assert.throws(()=>Workshop.quote(invalid))
 }
 assert.throws(()=>verifySave({...structuredClone(g),world:'other'}))
 assert.equal(JSON.stringify(g),initial)
 Relay.seed()
 const arms=g.built.map(j=>j.points[2])
 const points=arms.flatMap((p,i)=>{
  const q=arms[(i+1)%6]
  return [p,newPoint(g.city,(p.x+q.x)/2,(p.y+q.y)/2,'试验站'+(i+1))]
 })
 const d2=stockDraft({mode:0,name:'试验环线',loop:true,points},1,true)
 const trial=reviewDrawingSet([{d:d2}])
 assert.ok(!trial.issue,trial.issue)
 assert.equal(approveBatch({...planningDefaults(g.city),budget:150,amount:1},trial.items),'')
 for(let i=0;i<36;i++)settle()
 assert.equal(campaignMetrics(g.honors[0]).gold,true)
 console.log('PASS all blueprint round trips, rejected invalid files, no save mutation, 36-month gold challenge')
}
const files=['handbook-data','islands'].map(f=>fs.readFileSync(path.join(__dirname,'../dist',f+'.js'),'utf8'))
engine(files.join('\n;')+'\n;('+run.toString()+')()')
