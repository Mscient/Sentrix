import {Simulation,scenarios,bankName} from '../../shared/simulation.js'
import {SwitchMap} from './map.js'
import {get,icon,text,rates,num,time,moneyShort,money,id,ib,btn,badge,esc,kv} from './ui.js'
import {pages,header,network,feed,compare,controls,bankInfo,txInfo,miniTx,incidentHTML,transaction,settings,sparkline,updateCompare,evidence} from './views.js'

const route=()=>Object.hasOwn(pages,location.hash.slice(1))?location.hash.slice(1):'network'
const state={page:route(),run:new Simulation(),scenario:'refund',filter:'All',bank:'all',query:'',pageNo:0,frozen:null}
let map,rows=new Map(),detail=new Map(),prior='',lastUpdate=-Infinity,lastMetric=-1,toastTimer,hovered=false,previous=null,modalKind='',lastJob=''
const sheet=get('sheet')
// Lab traffic is independent. The presenter can inspect the same model
// pinned to the live payment without replacing the generated network.
let unmountPlayback, resumeTraffic = false
export function syncPlayback(snapshot){
 const before=state.trained
 state.trained=snapshot
 if(modalKind==='trained' && before?.control.model!==snapshot?.control.model)sheet.close()
 if(!!before!==!!snapshot)render()
}
async function playback(){
 if(!state.trained||sheet.open)return
 const {mountTool}=await import('../main')
 if(!state.trained||sheet.open)return
 resumeTraffic=state.run.playing
 if(resumeTraffic)toggle()
 openSheet('Trained model playback','<div id="trained-playback"></div>','trained')
 sheet.classList.add('trained-playback')
 unmountPlayback=mountTool(get('trained-playback'),{
  tool:'batch',snapshot:state.trained,close:()=>sheet.close(),
  submit:async()=>undefined
 })
}
function tell(msg,actionable=false){
 const toast=get('toast')
 toast.textContent=msg
 if(actionable)toast.insertAdjacentHTML('beforeend',btn('View results','history','','toast-link'))
 toast.classList.add('show')
 clearTimeout(toastTimer);toastTimer=setTimeout(()=>get('toast').classList.remove('show'),actionable?7000:3000)
}
function render(){
 map?.destroy();map=null;prior='';lastMetric=-1;lastJob='';hovered=false
 document.title=pages[state.page][0]+' · UPI Guard Lab'
 get('app').innerHTML=header(state)+(state.page==='network'?network(state):state.page==='transactions'?feed(state):compare())+'</div></main>'
 if(state.page==='network'){
  map=new SwitchMap(state.run)
  map.mount()
 }
 if(get('events')){
  get('events').onpointerenter=e=>{if(e.pointerType==='mouse')hovered=true}
  get('events').onpointerleave=()=>{hovered=false}
 }
 update(true)
}
function fresh(options={}){
 const old=state.run
 state.run=new Simulation({banks:old.count,accounts:old.accounts,rate:old.rate,seed:old.seed,speed:old.speed,fraud:old.fraud,online:old.restore?.online??old.online,...options})
 state.run.sample=e=>map?.receive(e)
 Object.assign(state,{pageNo:0,frozen:null,query:'',bank:'all',filter:'All'})
 detail.clear();rows.clear();previous=performance.now();render()
}
function updateFeed(force=false){
 const root=get('events'),r=state.run,brief=state.page==='network'
 if(!root)return
 if(!force&&(hovered||root.contains(document.activeElement)||sheet.open))return
 const filter=state.filter
 let list=state.frozen||r.rows()
 const q=state.query.toLowerCase().trim()
 if(filter!=='All')list=list.filter(e=>e.guard.status===filter)
 if(!brief&&state.bank!=='all')list=list.filter(e=>e.source===+state.bank||e.target===+state.bank)
 if(!brief&&q)list=list.filter(e=>[id(e),e.fromName,e.toName,r.account(e.from),r.account(e.to),e.guard.reason].filter(Boolean).some(x=>x.toLowerCase().includes(q)))
 const per=brief?7:15,max=Math.max(1,Math.ceil(list.length/per))
 state.pageNo=Math.min(state.pageNo,max-1)
 const slice=list.slice(per*state.pageNo,per*(state.pageNo+1))
 text('count',brief?num(r.sequence):num(list.length))
 if(!brief){
  text('pageInfo',`Page ${state.pageNo+1} of ${max} · Latest ${num((state.frozen||r.recent).length)} requests${state.frozen?' · Frozen':''}`)
  document.querySelector('[data-do=prev]').disabled=state.pageNo===0
  document.querySelector('[data-do=next]').disabled=state.pageNo+1>=max
 }
 const signature=filter+'-'+slice.map(e=>e.id).join('-')
 if(prior===signature&&!force)return
 prior=signature
 rows=new Map(slice.map(e=>[e.id,e]))
 root.innerHTML=slice.map(e=>transaction(e,r)).join('')||`<p class="empty">${r.sequence?'No matches in the recent stream. Try another filter.':'Waiting for the first payment…'}</p>`
}
function update(force=false){
 const r=state.run,g=r.guard.stats
 text('simtime',time(r.time))
 const h=r.history
 if(get('tps')){
  text('tps',r.playing?num(r.throughput||Math.round(r.sequence*1000/(r.active||1000))):'0')
  text('value',moneyShort(g.value));get('value').title=money(g.value)
  text('flags',num(g.verify));text('stops',num(g.stopped))
  text('cfis-status',r.online?'CFIS online':'CFIS offline');get('cfis-status').classList.toggle('off',!r.online)
  get('sharing').setAttribute('aria-checked',r.online)
  text('cfis-note',r.restore?'Restores in '+Math.ceil((r.restore.at-r.active)/1000)+'s':r.online?'Cross-bank signals enabled':'Local evidence only')
  const surge=r.surgeUntil>r.active
  text('rateVal',num(r.target)+' tx/s')
  get('rate').disabled=surge
  get('rate').setAttribute('aria-valuetext',r.target+' transactions per second')
  get('rate').value=rates.indexOf(r.target)
  get('rate').style.setProperty('--pos',rates.indexOf(r.target)*12.5+'%')
  get('fire').disabled=!!r.scripts.length
  const notice=get('notice')
  let msg=surge?'Traffic surge · 5,000 tx/s for '+Math.ceil((r.surgeUntil-r.active)/1000)+' more seconds':r.scripts.length?'Running '+scenarios[r.scenes[0].kind][0]+' · '+r.scripts.length+(r.scripts.length===1?' step remaining':' steps remaining'):!r.online?'Shared service offline. Local checks are still active.':''
  if(notice.textContent!==msg)notice.textContent=msg
  if(force||lastMetric!==r.bucket){
   lastMetric=r.bucket;map?.update()
   for(const key of ['tps','value','flags','stops']){
    const values=h.slice(-28).map((x,i,a)=>key==='tps'?x.tps:i?x[key]-a[i-1][key]:0).slice(1)
    get('spark-'+key).innerHTML=sparkline(values,key)
   }
  }
 }
 if(get('compare-local'))updateCompare(r)
 const job=r.scenes[0]
 if(get('incident')&&job&&lastJob!==job.no+'/'+job.events.length){
  get('incident').innerHTML=incidentHTML(r);lastJob=job.no+'/'+job.events.length
  if(sheet.open&&modalKind==='history')historySheet(true)
  if(job.done&&!force&&!sheet.open)tell(scenarios[job.kind][0]+' · '+(job.kind==='ring'&&job.links.length?'Shared pattern detected':job.events[0].guard.status),true)
 }
 updateFeed(force)
}
function pump(){
 const now=performance.now()
 if(previous===null)previous=now
 const dt=now-previous;previous=now
 if(document.hidden||!state.run.playing)return
 state.run.tick(dt)
 if(now-lastUpdate>=600){update();lastUpdate=now}
}
document.addEventListener('visibilitychange',()=>{previous=performance.now()})
function navigate(){
 if(sheet.open)sheet.close()
 document.body.classList.remove('expanded')
 const next=route()
 Object.assign(state,{page:next,pageNo:0,frozen:null,bank:'all',query:'',filter:next==='transactions'&&state.keepFilter?state.filter:'All',keepFilter:false})
 render();window.scrollTo(0,0)
}
window.addEventListener('hashchange',navigate)
function openSheet(title,html,kind='',back=''){
 sheet.setAttribute('aria-labelledby','modalTitle')
 modalKind=kind
 sheet.innerHTML=`<div class="sheet-head">${back?ib('Back',back,'ChevronLeft','quiet'):''}<h2 id="modalTitle">${title}</h2>${ib('Close','close','X','quiet')}</div><div class="sheet-body">${html}</div>`
 if(!sheet.open)sheet.showModal()
 sheet.scrollTop=0
}
sheet.addEventListener('click',e=>{if(e.target===sheet)sheet.close()})
sheet.addEventListener('close',()=>{
 unmountPlayback?.()
 unmountPlayback=undefined
 sheet.classList.remove('trained-playback')
 if(resumeTraffic&&!state.run.playing)toggle()
 resumeTraffic=false
 modalKind='';detail.clear();updateFeed()
})
function historySheet(refresh=false){
 get('toast').classList.remove('show')
 const r=state.run
 const list=r.scenes.map((job,index)=>{
  const last=job.events[0]
  job.events.forEach(e=>detail.set(e.id,e))
  const reason=job.kind==='ring'?(job.links.length?'Two collectors forwarded to one destination.':'No shared evidence was delivered.'):job.kind==='late'?'A late signal cannot rewrite a completed transfer. The simulation advances past expiry for the onward debit.':last.guard.reason
  return `<details ${index===0?'open':''}><summary>${scenarios[job.kind][0]} · ${time(job.start)} IST</summary>
  <p>${job.done?reason:'Scenario in progress. New payments appear here automatically.'}</p>
  ${job.links.map(l=>evidence(r,l)).join('')}
  ${job.events.map(e=>miniTx(r,e)).join('')}</details>`
 }).join('')
 if(refresh){
  const pane=sheet.querySelector('.sheet-body')
  const temp=document.createElement('div')
  temp.innerHTML=list
  const current=pane.querySelector('details'),next=temp.querySelector('details')
  next.open=current.open
  const focus=current.contains(document.activeElement)?document.activeElement.dataset.do||'summary':null
  current.replaceWith(next)
  if(focus)next.querySelector(focus==='summary'?'summary':'[data-do="'+focus+'"]')?.focus({preventScroll:true})
  return
 }
 openSheet('Scenario results',list||'<p>Run a scenario to see its payment trail here.</p>','history')
}
function exportMenu(){
 openSheet('Export',`<p>Save the current simulation or download the workspace source for integration.</p>
 <div class="exports">
 ${btn('Transaction log · CSV','csv','FileSpreadsheet','outline full')}
 ${btn('Simulation results · JSON','json','FileJson','outline full')}
 <a class="btn main full" href="./UPI-Guard-Lab.zip" download="UPI-Guard-Lab.zip">${icon('FolderCode')}Frontend source · ZIP</a></div>
 <p>The CSV contains up to 2,000 recent requests. JSON includes both sets of totals, configuration and the latest guided incidents. The ZIP includes the source, tests and a setup guide.</p>`)
}
function saveFile(kind){
 const r=state.run
 const data=kind==='csv'?['id,time_ist,from,to,amount_inr,score,initial_band,guard_band,guard_decision,local_decision,simulated_fraud,reason',...r.rows().map(e=>[id(e),time(e.time),r.account(e.from),r.account(e.to),e.amount,e.guard.score,e.guard.initial,e.guard.band,e.guard.status,e.local.status,e.fraud,JSON.stringify(e.guard.reason)].join(','))].join('\r\n'):
 JSON.stringify({synthetic:true,measurement:'In-browser batches, simulated payments only',config:{seed:r.seed,banks:r.count,accounts:r.accounts,speed:r.speed,rate:r.rate,fraudPercent:r.fraud,online:r.online},activeMs:r.active,simulatedMs:r.time,throughput:r.playing?r.throughput:0,batchP99Ms:r.p99,backlog:Math.floor(r.carry),local:r.local.stats,guard:r.guard.stats,banks:r.guard.banks,signals:r.guard.evidence,scenarios:r.scenes},null,2)
 const a=document.createElement('a'),u=URL.createObjectURL(new Blob([data],{type:kind==='csv'?'text/csv':'application/json'}))
 a.href=u;a.download='UPI-Guard-'+r.sequence+'.'+kind;a.click();setTimeout(()=>URL.revokeObjectURL(u),2000)
}
function toggle(){
 const r=state.run;r.playing=!r.playing;previous=performance.now()
 get('pause').innerHTML=icon(r.playing?'Pause':'Play',17)+(r.playing?'Pause':'Resume')
 get('runstate').innerHTML=badge(r.playing?'Running':'Paused')
 update(true)
}
function action(cmd){
 const [op,v]=cmd.split(':'),r=state.run
 switch(op){
 case 'trained':playback().catch(()=>tell('Playback could not load. Retry in a moment.'));return
 case 'play':toggle();return
 case 'close':sheet.close();return
 case 'options':openSheet('Configure simulation',settings(state));return
 case 'reset':openSheet('Reset this run?',`<p>Clear the ledgers, queued payments and scenario history and start over with the same configuration.</p><div class="exports">${btn('Reset and restart','confirm-reset','RotateCcw','main full')+btn('Cancel','close','','outline full')}</div>`);return
 case 'confirm-reset':sheet.close();fresh();tell('New run started');return
 case 'help':openSheet('How the lab works',`<p>The network generates synthetic payments in this browser. The switch routes posted funds between simulated ledgers. Trained model playback runs the three banks’ models on held-out requests without changing those ledgers.</p>
 <h3>Try a refund scam</h3><p>Run the default scenario. Seven payments fund two collectors. Each sends more than 90% of its receipts to the same destination. The shared service (CFIS) identifies the link and alerts the payer bank.</p>
 <p>Open the scenario results, then select the student payment. A refund answer conflicts with sending ₹5,000, so the shared path stops the debit.</p>
 <h3>How to read the network</h3><p>Dots represent a sample of actual simulation events. Green transfers post. Amber requests wait for verification. Red requests stop or decline before reaching the switch. Purple links mark shared evidence.</p>
 <h3>Risk rules</h3><p>Local scores under 40 are Low, 40–74 are Medium, and 75 or above are High. A shared pattern sets a Medium floor. A refund mismatch can raise the final decision to High. Account review begins at 80.</p>
 <h3>Scale and measurements</h3><p>The requested rate is per real second, excluding added scenario payments. The lab pauses when the tab is hidden. Graphs show recent activity by second. Bank labels show outgoing requests per second. Review the Compare tab for measured processing and the backlog.</p>
 <p>The two rule sets share synthetic inputs. They maintain separate balances. Verification requests stay pending. The injected scenario accounts use isolated histories for each demonstration.</p>`);return
 case 'share':r.online=!r.online;r.restore=null;update(true);return
 case 'explain':openSheet(scenarios[state.scenario][0],`<p>${scenarios[state.scenario][1]}</p><div class="exports">${btn('Run scenario','inject','Zap','main full')}</div>`);return
 case 'inject':{
  if(sheet.open)sheet.close()
  if(r.scripts.length){tell('A scenario is already running');return}
  if(!r.playing)toggle()
  const job=r.inject(state.scenario)
  update(true)
  if(job)tell(job.done?scenarios[job.kind][0]+' · '+job.events[0].guard.status:'Scenario started · '+scenarios[job.kind][0],job.done)
  else tell('Traffic surge started · 10 seconds')
  return
 }
 case 'history':historySheet();return
 case 'bank':{
  r.rows().filter(e=>e.source===+v||e.target===+v).slice(0,12).forEach(e=>detail.set(e.id,e))
  openSheet(bankName(+v),bankInfo(r,+v),cmd);return
 }
 case 'tx':{
  const e=detail.get(+v)||rows.get(+v)
  if(e)openSheet(id(e),txInfo(r,e),'tx',modalKind==='history'||modalKind.startsWith('bank:')?modalKind:'')
  return
 }
 case 'filter':state.filter=v;state.pageNo=0;document.querySelectorAll('.tabs button').forEach(el=>el.setAttribute('aria-pressed',el.dataset.do===cmd));updateFeed(true);return
 case 'all':state.keepFilter=true;location.hash='transactions';return
 case 'expand':{
  const on=document.body.classList.toggle('expanded')
  document.querySelector('[data-do=expand]').outerHTML=ib(on?'Exit expanded view':'Expand network','expand',on?'Minimize':'Maximize','glass')
  return
 }
 case 'freeze':case 'next':case 'prev':{
  if(op==='freeze'){state.frozen=state.frozen?null:r.rows();state.pageNo=0}
  else {state.frozen??=r.rows();state.pageNo+=op==='next'?1:-1}
  get('freeze').innerHTML=icon(state.frozen?'Play':'Pause',16)+(state.frozen?'Resume feed':'Freeze feed');updateFeed(true);return
 }
 case 'export':exportMenu();return
 case 'csv':case 'json':saveFile(op);return
 }
}
document.addEventListener('click',e=>{const control=e.target.closest('[data-do]');if(control&&!control.disabled)action(control.dataset.do)})
document.addEventListener('keydown',e=>{
 if(e.key==='Escape'&&!sheet.open&&document.body.classList.contains('expanded'))action('expand')
})
document.addEventListener('input',e=>{
 const el=e.target,r=state.run
 if(el.id==='rate'||el.id==='fraud'){
  const rate=el.id==='rate',v=rate?rates[el.value]:+el.value
  r[el.id]=v;el.style.setProperty('--pos',(rate?el.value*12.5:el.value*10)+'%')
  const label=num(v)+(rate?' tx/s':'%')
  text(el.id+'Val',label);el.setAttribute('aria-valuetext',label)
 }
 if(el.id==='search'){state.query=el.value;state.pageNo=0;updateFeed(true)}
})
document.addEventListener('change',e=>{
 if(e.target.id==='scenario')state.scenario=e.target.value
 if(e.target.id==='bank'){state.bank=e.target.value;state.pageNo=0;updateFeed(true)}
})
sheet.addEventListener('submit',e=>{
 e.preventDefault()
 if(e.target.id==='config'){
  const options=Object.fromEntries(['banks','accounts','speed','seed'].map(k=>[k,+get(k).value]))
  sheet.close();fresh(options);tell('New network · '+options.banks+' banks and '+num(options.accounts)+' accounts')
 }
})
fresh()
setInterval(pump,70)
