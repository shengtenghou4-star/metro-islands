/* Voluntary device-only counters. No network API or cross-product identity. */
(()=>{
"use strict";
const product="metro-islands",features={"city": ["打开城市选择", "City picker"], "menu": ["打开菜单", "Menu opens"], "opening": ["通车事件", "Openings"]};
const id="open-demo-totals-"+product,policy=id+"-allow";
const cn=()=>document.documentElement.lang.startsWith("zh");
const L=(a,b)=>cn()?a:b;
const labels={open:["打开","Opens"],return:["跨日回访","Returning days"],minute:["活跃分钟","Active minutes"],...features};
const today=()=>new Date().toISOString().slice(0,10);
let enabled=false,days={},ticks=0,last=0,storage=true;
function trim(){
 const limit=new Date(Date.now()-29*864e5).toISOString().slice(0,10);
 for(const d in days)if(d<limit||d>today())delete days[d];
}
function save(){if(storage)try{localStorage.setItem(id,JSON.stringify(days))}catch{storage=false}}
function read(){
 if(storage)try{
  enabled=localStorage.getItem(policy)==='yes';
  days=JSON.parse(localStorage.getItem(id)||"{}")||{};
  trim()
 }catch{storage=false;enabled=false;days={}}
}
function count(event){
 if(!enabled||!Object.hasOwn(labels,event))return;
 read();if(!enabled)return;
 const row=days[today()]??={};row[event]=(Number(row[event])||0)+1;save();
 if(box.open)paint()
}
function begin(){
 if(enabled){if(!days[today()]&&Object.keys(days).length)count('return');count('open');last=Date.now()}
}
function totals(){
 trim();return Object.fromEntries(Object.keys(labels).map(k=>[k,Object.values(days).reduce((s,r)=>s+(Number(r[k])||0),0)]))
}
const btn=document.querySelector("#localMetrics");
const box=document.createElement("dialog");box.id="localMetricsDialog";box.setAttribute("aria-labelledby","localMetricsTitle");document.body.append(box);
const css=document.createElement('style');css.textContent='#localMetricsDialog{background:#fffefa;color:#162d36;border:1px solid #d7dedc;border-radius:18px;box-shadow:0 20px 80px #0003;position:fixed;inset:0;margin:auto;max-height:88dvh;overflow:auto;box-sizing:border-box;width:min(430px,94vw);padding:22px;font:14px/1.65 system-ui;text-align:left;white-space:normal}#localMetricsDialog::backdrop{background:#09223180}#localMetricsDialog h2{font:700 21px system-ui;margin:0;color:#16343e}#localMetricsDialog p{color:#50646a;font:14px/1.6 system-ui;white-space:normal;margin:12px 0}#localMetricsDialog dl{display:grid;grid-template-columns:1fr auto;gap:4px;padding:12px;background:#f0f5f3;border-radius:10px;margin:12px 0}#localMetricsDialog button{background:#e9f1ef;color:#15453a;border:0;padding:9px;border-radius:8px;font:600 14px system-ui;cursor:pointer;margin:3px;height:auto;white-space:normal;display:inline-block;width:auto}#localMetricsDialog dd{font-weight:bold}#localMetrics{white-space:nowrap}';document.head.append(css);
function paint(){
 btn.textContent=enabled?L('统计已开','Stats on'):L('统计已关','Stats off');
 box.innerHTML='<h2 id="localMetricsTitle">'+L('本机使用统计','Local usage counts')+'</h2><p>'+L('自愿开启，仅在本浏览器保留近 30 天的每日次数。不会自动上传，不含输入、代码、存档或身份标识。可随时停止，或自行导出总数。','Optional. This browser keeps daily counts for 30 days. No automatic uploads, identifiers, inputs, code or saves. Stop or export totals at any time.')+'</p><dl></dl><p>'+L('仅计算最近 90 秒有操作的可见时间。跨日回访按本机日期记录估算（UTC）。','Active time counts visible use within 90 seconds of an interaction. Return days are estimated locally in UTC.')+'</p>';
 const report=box.querySelector('dl');
 for(const [k,value] of Object.entries(totals())){const t=document.createElement('dt'),v=document.createElement('dd');t.textContent=L(...labels[k]);v.textContent=String(value);report.append(t,v)}
 if(!storage)box.append(L('本次会话内有效。','Session only.'));
 function action(name,label,f){const a=document.createElement('button');a.id='metrics-'+name;a.textContent=label;a.onclick=f;box.append(a)}
 action('toggle',enabled?L('停止统计','Stop counting'):L('同意并开启','Agree and enable'),()=>{
  enabled=!enabled;try{localStorage.setItem(policy,enabled?'yes':'no')}catch{storage=false}
  ticks=0;if(enabled)begin();paint();box.close()
 });
 action('close',enabled?L('返回','Close'):L('保持关闭','Keep off'),()=>box.close());
 action('export',L('导出汇总','Export totals'),()=>{
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify({version:1,product,totals:totals()},null,2)],{type:'application/json'}));a.download=product+'-summary.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),3000)
 });
 action('clear',L('清除统计','Clear counts'),()=>{days={};ticks=0;save();paint()})
}
btn.onclick=()=>{read();paint();box.showModal()};
window.demoCount=count;
window.addEventListener('storage',e=>{if(!e.key||[policy,id].includes(e.key)){read();paint()}});
new MutationObserver(()=>paint()).observe(document.documentElement,{attributes:true,attributeFilter:['lang']});
for(const e of ['pointerdown','wheel','keydown','touchstart'])addEventListener(e,()=>{if(enabled)last=Date.now()},{capture:true,passive:true});
setInterval(()=>{if(enabled&&!document.hidden&&Date.now()-last<90000&&++ticks===12){ticks=0;count('minute')}},5000);
read();if(enabled)save();begin();paint();
document.addEventListener('click',e=>{if(e.target.closest('#city'))count('city');if(e.target.closest('#menu'))count('menu')},true);
window.addEventListener('metro-opening',()=>count('opening'));
})();
