'use strict'
const fs=require('node:fs'),path=require('node:path')
module.exports=function engine(src,options={}){
 const scripts=['D','M','places','sim','opencc-mini','names','stations','rail','finance','ventures','settlement','planning','mesh','planner','management','regions','storage','compare','treasury','surplus','platform','notebook','pipeline','junctions','phasing','contribution','resilience','service-plan','relay','objectives'].filter(f=>fs.existsSync(path.join(__dirname,'../dist',f+'.js')))
 const body=scripts.map(f=>fs.readFileSync(path.join(__dirname,'../dist',f+'.js'),'utf8')).join('\n;\n')
 const mem=new Map()
 return Function('localStorage','assert','options',body+'\n;rebuild();\n'+src)({getItem:k=>mem.get(k)??null,setItem:(k,v)=>mem.set(k,v)},require('node:assert/strict'),options)
}
