'use strict'
const engine=require('./engine.cjs')
const data=require('node:fs').readFileSync(require('node:path').join(__dirname,'../dist/handbook-data.js'),'utf8')
function test(){
 assert.equal(CityPlans.length,16)
 assert.equal(L.length,38)
 assert.equal(S.length,491)
 const base=JSON.stringify(g)
 for(const t of CityPlans){
  const c={...planningDefaults(t.k),amount:6,budget:650}
  const v=reviewDrawingSet(t.plans)
  assert.ok(!v.issue,v.issue)
  assert.equal(validateBatch(c,v.items),'')
  assert.ok(Math.abs(sum(v.items,x=>x.e.cost)-t.cost)<1e-6)
  assert.ok(Math.abs(sum(v.items,x=>x.f.net)-t.net)<1e-6)
  assert.equal(JSON.stringify(g),base)
 }
 const c={...planningDefaults(),amount:6,budget:650}
 const r=reviewDrawingSet(CityPlans.find(t=>t.k===g.city).plans)
 assert.equal(approveBatch(c,r.items),'')
 for(let j=0;j<36;j++){settle();verifySave(structuredClone(g))}
 assert.equal(g.built.length,6)
 Relay.seed()
 assert.equal(Relay.measure().isolated,375)
 console.log('PASS 16 cities, 96 proposals, 36 months, account balances and separate challenge')
}
engine(data+'\n;('+test.toString()+')()')

