import {io} from 'socket.io-client'
import {api as http,message,queries} from '../client'
import {icon,btn,ib,tile,badge,note,choose,mono,esc,simpleTable} from './first/ui.js'
import {modes,scenarios,statusOf} from './first/data.js'
import {queue,caseArea,currentCase,reviewSheet,trail,account,scoredAccount} from './first/investigate.js'
import {replay} from './first/replay.js'
import {scorecard,models} from './first/analysis.js'
import {brand,login,roles,stamp,present,bankPage,upi,cfisPage,proof,controls} from './panels.js'
import {screenQR} from './qr.js'
const $=id=>document.getElementById(id)
const root=$('app'),sheet=$('sheet'),toast=$('toast')
const path=()=>location.hash.slice(1)
const lab=()=>['network','transactions','compare'].includes(path())
const s={query:'',bank:'Bank A',risk:'All risks',age:'Evidence age',bucket:'Open',stat:'Payments',model:'Payment T',step:5,branch:'Compare',mode:3,scenario:'refund',focus:'X'}
const nav={present:['Live simulation','PanelsTopLeft'],upi:['User UPI','Smartphone'],bank:['Bank dashboard','Landmark'],cfis:['CFIS dashboard','Waypoints'],queue:['Case queue','Inbox'],trail:['Decision trail','ListTree'],account:['Account review','UserRoundCheck'],replay:['Payment replay','History'],scorecard:['Scorecard','ChartColumn'],models:['Model releases','GitBranch'],network:['Scale lab','Activity'],guide:['Controls & access','BookOpen']}
const join=path().match(/^join\/([a-f0-9]{48})$/)
if(join){
 sessionStorage.removeItem('sx')
 history.replaceState(null,'',location.pathname)
}
let socket,disposeTool,syncPlayback
function unmount(){
 disposeTool?.()
 disposeTool=undefined
}
sheet.addEventListener('close',()=>{if(!sheet.open)unmount()})
let state,active,links={},pairBank,run=false,busy=false,polling=false,timer,playTimer,toastTimer,labOpen=false,modalVersion,locked=false,lastSuccess=Date.now()
const selected=()=>state.values.banks?.[s.bank.at(-1)]
const go=target=>{if(path()!==target)location.hash=target;else route()}
function say(message){
 if(sheet.open){const t=$('sheet-error');if(t)t.textContent=message;return}
 toast.textContent=message;toast.classList.add('visible');clearTimeout(toastTimer);toastTimer=setTimeout(()=>toast.classList.remove('visible'),3500)
}
function dialog(html,kind=''){
 unmount();sheet.className=kind
 sheet.setAttribute('aria-labelledby','dialog-title')
 sheet.innerHTML='<section class="dialog-body">'+html+'<div role="status" id="sheet-error"></div></section>'
 modalVersion=state?.version
 if(!sheet.open)sheet.showModal()
}
const head=name=>`<div class="sheet-title"><h2 id="dialog-title">${name}</h2>${ib('Close','dismiss','X')}</div>`
function lock(reason,signin=false){
 unmount();queries.clear();locked=true;clearTimeout(timer);clearInterval(playTimer);socket?.disconnect();state=null;run=false;links={};sheet.close();sheet.innerHTML='';document.body.classList.remove('nav-open')
 if(labOpen){history.replaceState(null,'','/');location.reload();return}
 root.innerHTML=signin?login(reason):`<div class="access-error"><div class="brand">${brand}</div>${note(esc(reason),'amber','LockKeyhole')}<div class="actions">${btn('Retry','retry','RefreshCcw')+btn('Sign out','leave','LogOut','primary')}</div></div>`
}
function endSession(reason=''){
 sessionStorage.removeItem('sx')
 lock(reason,true)
}
async function startSession(credentials){
 try{
  const {data}=await http.post('/session',credentials)
  sessionStorage.setItem('sx',data.token)
  location.reload()
 }catch(error){
  lock(message(error),true)
 }
}
async function api(op='read',extra={},full=false){
 const body={op,view:lab()?'lab':path()||'present',...extra}
 if(state&&!full)Object.assign(body,{room:state.room,version:state.version})
 try{
  if(op==='invite'||op==='revoke'){
   return (await http.post('/seats',{role:extra.target,revoke:op==='revoke'})).data
  }
  if(op==='grants'||op==='audit'){
   const {data}=await http.get('/admin')
   return op==='grants'?{seats:data.seats.map(r=>({...r,until:Date.parse(r.expires)}))}:{rows:data.audit}
  }
  const {data}=await http.post('/workspace',body)
  if(locked)throw Error('Session ended')
  lastSuccess=Date.now()
  return data
 }catch(error){
  const code=error.response?.status
  if(code===401)endSession(message(error))
  throw Object.assign(Error(message(error)),{code})
 }
}
const defaults=role=>role==='host'?'present':role==='customer'?'upi':role==='cfis'?'cfis':'bank'
function update(snapshot){
 if(snapshot.unchanged||state&&state.room===snapshot.room&&state.version>snapshot.version)return
 const k=snapshot.values.control
 if(state&&state.room!==snapshot.room){location.reload();return}
 const switched=!!state&&!!state.trained!==!!snapshot.trained
 if(switched){run=false;sheet.close();clearFilters();s.caseId=null}
 if(k&&(switched||state?.values.control?.number!==k.number)){s.bank='Bank '+k.owner;s.caseId=null;s.selected=null;s.bucket='Open'}
 if(!state&&root.dataset.initialBank)s.bank='Bank '+root.dataset.initialBank
 state=snapshot;s.trained=state.trained;s.evaluation=state.values.evaluation;s.host=state.role==='host'
 if(state.role.startsWith('bank'))s.bank='Bank '+state.role.at(-1)
 if(!k?.auto)run=false
 const b=selected()
 s.items=b?.queue||[];s.reviews=b?.reviews||{};s.signal=b?.decision?.signal
 if(active==='trail'&&s.caseId&&!s.items.some(r=>r.id===s.caseId)){sheet.close();go('queue');return}
 if(!labOpen)render()
 if(k?.auto&&run&&!busy)schedule()
}
function page(){
 const v=state.values,b=selected()
 s.items=b?.queue||[];s.reviews=b?.reviews||{};s.signal=b?.decision?.signal
 switch(active){
 case 'present':return present(v,run)
 case 'upi':return upi(v.customer)
 case 'bank':return bankPage(b,s)
 case 'cfis':return cfisPage(v.cfis,s.focus)
 case 'queue':return queue(s)
 case 'trail':{const c=currentCase(s);return !c?queue(s):c.live?proof(s,c,b):trail(s)}
 case 'replay':return `<div class="reference-bar">${choose('mode',modes.map((m,i)=>[i,'V'+i+' · '+m]),s.mode,'Policy version','SlidersHorizontal')}<small>Reference replay · Does not change this session</small></div>`+replay(s)
 case 'account':return state.trained?scoredAccount(s):'<div class="reference-bar">'+badge('Delayed scenario · Reference','blue')+'</div>'+account(s).replace('data-act="open:B-008"','data-act="bankB"').replace('Review case','Bank dashboard')
 case 'models':s.audit=v.control.rollbacks.filter(r=>r.model===s.model);return models(s)
 case 'scorecard':return scorecard(s)
 case 'guide':return controls(s.host)
 }
}
function render(){
 if(!state||labOpen)return
 const role=state.role,host=s.host,bank=role.startsWith('bank')
 const allowed=host?Object.keys(nav).filter(k=>k!=='network'):[defaults(role),'guide',...(bank?['queue','trail']:[])]
 active=allowed.includes(path())?path():defaults(role)
 if(active!==path())history.replaceState(null,'','#'+active)
 document.title=nav[active][0]+' · UPI Guard'
 const group=(label,items)=>`<div class="nav-group"><div class="eyebrow">${label}</div>${items.map(k=>`<a href="#${k}" data-link="${k}" aria-label="${nav[k][0]}" ${k===active?'aria-current="page"':''}>${icon(nav[k][1],18)}<span>${nav[k][0]}</span></a>`).join('')}</div>`
 const links=host?group('Workspace',['present','upi','bank','cfis'])+group('Investigation',['queue','trail','account'])+group('Evaluation',['replay','network','scorecard','models']):group('Your screen',bank?['bank','queue','trail']:[active==='guide'?defaults(role):active])
 const profile=host?'Presenter':roles[role]
 const id=state.user
 const menu=`<aside class="sidebar"><a class="brand" href="#${defaults(role)}">${brand}</a>
 <button class="workspace-btn" data-act="profile" aria-label="Session details">${tile('LockKeyhole')}<span>${profile}<small>${host?'Private session':'Assigned access'}</small></span>${icon('ChevronDown',16)}</button>
 <nav>${links}</nav><div class="nav-bottom"><a href="#guide" ${active==='guide'?'aria-current="page"':''} aria-label="Controls and access">${icon('BookOpen')}<span>Controls & access</span></a></div></aside>`
 const header=`<header class="topbar"><div class="row">${ib('Toggle menu','menu','PanelLeft')}<span class="divider"></span><strong>UPI Guard</strong><span class="breadcrumb">${icon('ChevronRight',15)} ${nav[active][0]}</span></div>
 <div class="row">${badge(state.trained?'Trained scores':'Simulation','green')}${host?ib('Manage screens','pair','Monitor'):''}<button class="profile" data-act="profile" aria-label="Session details and sign out"><span class="avatar">${icon('UserRound',18)}</span><b>${esc(profile)}</b>${icon('ChevronDown',15)}</button></div></header>`
 document.body.classList.toggle('nav-open',!!s.mobile)
 const last=document.activeElement,focus=last?.dataset?.input==='search',pos=focus?last.selectionStart:0
 root.innerHTML=`<div class="workspace ${s.fold?'collapsed':''} ${s.mobile?'mobile-menu':''}"><button class="scrim" aria-label="Close menu" data-act="menu"></button>${menu}<div class="main-area">${header}<main id="content">${page()}${modelActions()}<footer class="desk-foot">${icon('LockKeyhole',15)} Synthetic data · Design A, Rev 2 · ${esc(id.actor)}</footer></main></div></div>`
 if(focus){const field=root.querySelector('[data-input=search]');field?.focus();field?.setSelectionRange(pos,pos)}
}
async function read(full=false){
 if(locked||busy||polling&&!full)return
 polling=true
 try{
  const snap=await api('read',{},full)
  if(locked||busy)return
  if(snap.expired){location.reload();return}
  if(full&&state&&snap.room===state.room&&snap.version===state.version&&snap.values?.cfis?.edges.length===state.values.cfis?.edges.length)return
  if(!state&&lab()&&snap.role==='host'){
   state=snap;labOpen=true
   for(const el of document.querySelectorAll('link[rel="stylesheet"]'))el.disabled=true
   await Promise.all(['lab','stage'].map(n=>new Promise(resolve=>{const el=document.createElement('link');el.rel='stylesheet';el.href='/'+n+'.css';el.onload=resolve;document.head.appendChild(el)})))
   const module=await import('./lab.js')
   syncPlayback=module.syncPlayback
   syncPlayback(state.trained)
   return
  }
  if(labOpen){
   if(!snap.unchanged&&snap.room===state.room&&snap.version>=state.version){
    state=snap;syncPlayback?.(snap.trained)
   }else if(!snap.unchanged&&snap.room!==state.room)location.reload()
   return
  }
  update(snap)
 }catch(e){if(locked)return;if(!state||Date.now()-lastSuccess>20000)lock('Connection interrupted. Reconnect to resume the session.');else say('Sync interrupted. Retrying…')}
 finally{polling=false}
}
function schedule(){
 clearTimeout(timer)
 if(run&&state?.values.control?.auto)timer=setTimeout(()=>act('next'),650)
}
async function act(op,fields={},msg=''){
 if(busy||!state)return
 busy=true
 try{
  const data=await api(op,fields)
  if(locked)return
  if(sheet.open&&!sheet.classList.contains('pair-dialog')&&op!=='model')sheet.close()
  update(data);if(msg)say(msg);return data
 }catch(e){
  run=false;if(!locked){say(e.message);if(e.code===409||e.code===403){sheet.close();setTimeout(()=>read(true),30)}}
 }finally{busy=false;schedule()}
}
function route(){
 if(labOpen||lab()&&s.host||path().startsWith('join/')){location.reload();return}
 if(!state)return
 sheet.close();s.mobile=false;stopPlay();render();window.scrollTo(0,0);read(true)
}
window.addEventListener('hashchange',e=>{if(labOpen&&lab())return;if(labOpen)e.stopImmediatePropagation();route()})
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()})
window.addEventListener('pagehide',()=>{if(!labOpen){root.replaceChildren();sheet.replaceChildren()}})
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&state)read()})
const toolNames={inputs:'Change payment inputs',graph:'Interactive transfer graph',explain:'Model explanations',explore:'Payment explorer',benchmark:'Measured results',releases:'Trained releases',batch:'Trained model playback'}
function modelActions(){
 if(!state.trained)return ''
 const b=state.trained.banks?.[s.bank.at(-1)]
 const buttons=[]
 const tool=(id,label=toolNames[id])=>buttons.push(btn(label,'tool:'+id,'ChartColumn'))
 if(active==='present'){
  tool('inputs','Inputs')
  if(state.trained.network.registry.some(x=>x.category==='confirm'&&x.target==='X'&&x.expires>Date.now()))
   buttons.push(btn('Test reviewed payee','follow','ShieldCheck'))
 }
 if(active==='bank'||active==='trail'){
  tool('explore','Explore payments')
  if(b?.decisions.length||b?.profile)tool('explain')
 }
 if(active==='cfis')tool('graph')
 if(active==='models')tool('releases')
 if(active==='scorecard')tool('benchmark')
 const bankB=state.trained.banks?.B
 if((active==='account'||active==='bank'&&s.bank==='Bank B')&&bankB?.canReview&&bankB.profile?.M.score>=80)
  buttons.push(btn('Review account X','review-account','UserRoundCheck'))
 return buttons.length?'<div class="model-actions">'+buttons.join('')+'</div>':''
}
async function tool(id){
 const snapshot=state.trained
 if(!snapshot||!Object.hasOwn(toolNames,id))return
 const bank=s.bank.at(-1)
 if((id==='explain'||id==='explore')?!snapshot.banks?.[bank]:id==='graph'?!snapshot.network:!s.host)return
 const {mountTool}=await import('../main')
 if(state?.trained!==snapshot||locked)return
 dialog(head(toolNames[id])+'<div id="model-tool"></div>',id==='inputs'?'':'model-wide')
 disposeTool=mountTool($('model-tool'),{tool:id,bank,snapshot,close:()=>sheet.close(),submit:async command=>{
  if(modalVersion!==state.version){sheet.close();say('The run changed. Reopen these controls.');return}
  const next=await act('model',{command})
  modalVersion=state?.version
  return next?.trained
 }})
}
function profile(){
 dialog(head('Session details')+`<p>${esc(state.user.name)} · ${roles[state.role]}</p>${note('Your workspace expires by '+stamp(state.expires)+' IST. Assigned screens can be revoked earlier.','green','KeyRound')}<div class="stack session-tools">
 ${s.host?btn('Manage screens','pair','Monitor')+btn('Access log','audit','History'):btn('Leave this screen','leave','LogOut')}
 ${s.host?btn(state.trained?'Use original replay':'Use trained scores','source','Activity')+note('Scoring changes for all connected screens. The original replay uses fixed examples. Trained scores use your local models. Each run keeps its own decisions.','neutral','Info'):''}
 ${s.host&&state.trained?btn('Trained model playback','tool:batch','ChartColumn'):''}
 <a class="btn primary" data-act="logout"  href="/">${icon('LogOut')} Sign out</a></div>`)
}
const targets=()=>['customer',pairBank,'cfis']
async function pair(){
 const {seats}=await api('grants')
 const list=targets(),create=list.filter(k=>!seats.some(r=>r.role===k))
 const html=list.map(k=>{
  const grant=seats.find(r=>r.role===k)
  if(!grant||grant.claimed)delete links[k]
  const url=links[k],status=!grant?'Available':grant.claimed?'Joined':'Awaiting participant'
  return `<article><div class="row">${tile(k==='cfis'?'Waypoints':k==='customer'?'Smartphone':'Landmark')}<h3>${roles[k]}</h3></div>
  ${badge(status,grant?.claimed?'green':grant?'amber':'neutral')}
  ${url?`<div class="qr">${screenQR(url)}</div><a class="btn primary wide" target="_blank" rel="noopener noreferrer" href="${esc(url)}">Open screen ${icon('SquareArrowOutUpRight',16)}</a>${btn('Copy link','copy:'+k,'Copy','wide')}`:`<p>${grant?.claimed?'Bound to one participant until '+stamp(grant.until)+' IST.':grant?'The original invitation is still valid. Revoke it to create a replacement.':'Create an invitation to connect this screen.'}</p>`}
  ${grant?btn('Revoke','revoke:'+k,'Unlink','text wide'):btn('Create link','invite:'+k,'Link2','wide')}</article>`
 }).join('')
 dialog(head('Set up screens')+`<p>Open each link in a tab or scan it on another device. The first tab to open an invitation claims that role for up to two hours. Unused links expire in ten minutes.</p>
 <div class="actions">${choose('pairBank',['A','B','C'].map(b=>['bank'+b,'Bank '+b]),pairBank,'Bank to invite','Landmark')}${create.length?btn(create.length===3?'Create three links':'Create missing links','create','Link2','primary'):''}${btn('Refresh status','refresh','RefreshCcw')}</div>
 <div class="invites">${html}</div><small>Share each link only with the intended participant. Revoke access here to disconnect a screen.</small>`,'pair-dialog')
}
async function accessLog(){
 const {rows}=await api('audit')
 dialog(head('Access log')+'<p>Latest 80 workspace reads and actions · IST</p>'+simpleTable(['Time','Account','Role','Action','Revision'],rows.map(r=>[stamp(r.at),esc(r.actor),roles[r.role]||esc(r.role),esc(r.verb),r.verb.match(/^(?:Guided|Trained) r(\d+)/)?.[1]||'—'])),'pair-dialog')
}
function changeBank(name){
 if(!s.host)return
 s.bank=name;s.caseId=null;clearFilters()
}
function clearFilters(){Object.assign(s,{risk:'All risks',age:'Evidence age',query:'',hide:false,bucket:'Open',selected:null,ascending:false})}
function stopPlay(){s.playing=false;clearInterval(playTimer)}
function openCase(id){
 if(s.host)changeBank('Bank '+id[0])
 s.caseId=id;s.selected=id;go('trail')
}
function form(op){
 const refer=op==='refer'
 dialog(head(refer?'Request Bank B review':'Withdraw G-42')+`<p>${refer?'Send only the X token and a reason category. Bank B investigates its own account.':'Publish version '+(state.values.cfis.link.version+1)+' for all affected indicators. This preserves the decision evidence already recorded.'}</p>
 <form id="reason-form" data-op="${op}">${refer?'<label class="field">Reason category<select name="reason"><option>Suspicious payment to X</option><option>Customer dispute</option><option>Late shared warning</option></select></label>':'<label class="field">Correction reason<textarea name="reason" minlength="3" maxlength="800" required placeholder="Which evidence changed?"></textarea></label>'}
 <div class="pair form-actions">${btn('Cancel','dismiss')}<button class="btn primary" type="submit">${refer?'Request review':'Confirm withdrawal'}</button></div></form>`)
}
let pairing=false
async function dispatch(input,e){
 const [a,b,c]=input.split(':')
 if(a==='signin'){root.innerHTML=login('',true);$('signin-form').elements.key.focus();return}
 if(a==='retry'){location.reload();return}
 if(a==='leave'||a==='logout'){
  e.preventDefault()
  try{await http.post('/logout',{})}catch(error){
   if(error.response?.status!==401){say('Sign out failed. Reconnect and try again.');return}
  }
  history.replaceState(null,'','/')
  endSession();return
 }
 if(!state||busy)return
 switch(a){
 case 'dismiss':sheet.close();return
 case 'profile':profile();return
 case 'source':return act('source',{trained:!state.trained})
 case 'tool':return tool(b)
 case 'follow':return act('model',{command:{op:'follow'}})
 case 'review-account':{
  dialog(head('Review account X')+`<form id="account-form">
  <label class="field">Finding <select name="finding"><option value="open">Leave unresolved</option><option value="confirm">Confirm mule interval</option><option value="clear">Clear alert</option></select></label>
  <label class="field">Evidence<textarea name="reason" minlength="3" maxlength="500" required></textarea></label>
  <button class="btn primary" type="submit">Save review</button></form>`,'drawer');return
 }
 case 'menu':if(innerWidth<=850)s.mobile=!s.mobile;else s.fold=!s.fold;break
 case 'pair':pairBank='bank'+(state.values.control?.owner||'A');return pair()
 case 'refresh':return pair()
 case 'create':case 'invite':case 'revoke':{
  if(pairing)return
  pairing=true
  try{
   const todo=a==='create'?targets().filter(k=>!sheet.querySelector('[data-act="revoke:'+k+'"]')):[b]
   if(a==='revoke'){await api(a,{target:b});delete links[b]}
   else for(const target of todo){const result=await api('invite',{target});links[target]=location.origin+'/#join/'+result.invite}
   if(sheet.open)await pair()
  }finally{pairing=false}return
 }
 case 'copy':{try{await navigator.clipboard.writeText(links[b]);e.target.closest('button').textContent='Copied'}catch{const el=document.createElement('input');el.value=links[b];el.readOnly=true;e.target.closest('article').append(el);el.select()}return}
 case 'audit':return accessLog()
 case 'export-trace':{
  if(!s.host)return
  const {control,cfis,banks}=state.values
  const {logs,ref,number,kind,comparison,owner}=control
  const trace={synthetic:true,...(state.trained?{modelRun:state.trained}:{}),revision:state.version,run:number,scenario:kind,ref,comparison,logs,decision:banks[owner].decision,onward:banks.B.onward,cfis}
  const link=document.createElement('a')
  link.href=URL.createObjectURL(new Blob([JSON.stringify(trace,null,2)],{type:'application/json'}))
  link.download='UPI-Guard-'+ref+'-run-'+number+'.json'
  link.click();setTimeout(()=>URL.revokeObjectURL(link.href),3000)
  return
 }
 case 'go':
  if(b==='network')return go('cfis')
  if(b==='customer')return go('upi')
  if(b==='bank')changeBank('Bank '+state.values.control.owner)
  if(b==='trail'){
   if(state.values.banks.A.queue.some(r=>r.id==='A-017'))return openCase('A-017')
   return go('present')
  }
  go(b);return
 case 'bankB':changeBank('Bank B');go('bank');return
 case 'start':case 'reset':run=a==='start';return act(a,{kind:state.values.control.kind})
 case 'play-auto':run=!run;schedule();break
 case 'finish':run=false;return act(a)
 case 'next':run=false;return act(a)
 case 'pay':case 'send':case 'cancel':case 'refund':case 'ack':return act(a)
 case 'report':return act(a,{},'Report sent to Bank '+(state.values.customer.merchant?'B':'A')+'.')
 case 'withdraw':case 'refer':form(a);return
 case 'open':openCase(b);return
 case 'review':dialog(reviewSheet(s),'drawer');return
 case 'clear-filters':clearFilters();break
 case 'close-detail':s.hide=true;break
 case 'sort':s.ascending=!s.ascending;break
 case 'select':s.selected=b;s.hide=false;s.caseId=b;break
 case 'tab':s[b]=c;s.hide=false;break
 case 'reset-test':return act('rollback',{model:s.model,to:'v2',reason:'Prepare a new test copy for rollback.'})
 case 'scenario':s.scenario=b;s.step=5;go('replay');return
 case 'scenario-info':dialog(head(scenarios[s.scenario].label)+'<p>'+scenarios[s.scenario].summary+'</p>'+note('This reference payment is Low. The customer is not asked for a purpose.'));return
 case 'play':
  if(s.playing)stopPlay()
  else{s.playing=true;if(s.step===5)s.step=0;playTimer=setInterval(()=>{s.step++;if(s.step>=5)stopPlay();render()},1100)}
  break
 case 'step':stopPlay();s.step=Number(b);break
 }
 render()
}
document.addEventListener('click',e=>{
 if(labOpen)return
 const link=e.target.closest('a[data-link]')
 if(link&&link.hash===location.hash){s.mobile=false;render()}
 const el=e.target.closest('[data-act]')
 if(el&&!el.disabled)dispatch(el.dataset.act,e).catch(err=>{if(!locked)say(err.message)})
})
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&s.mobile){s.mobile=false;render()}})
document.addEventListener('change',e=>{
 if(labOpen)return
 const k=e.target.dataset.choice,v=e.target.value
 if(!k)return
 if(k==='kind'){if(busy){render();return}run=false;act('reset',{kind:v});return}
 if(k==='pairBank'){pairBank=v;pair().catch(e=>say(e.message));return}
 if(k==='bank')changeBank(v)
 else s[k]=k==='mode'?Number(v):v
 if(k==='scenario'||k==='mode'){stopPlay();s.step=5}
 render()
})
document.addEventListener('input',e=>{
 if(e.target.dataset.input==='search'&&!labOpen){s.query=e.target.value;$('case-area').innerHTML=caseArea(s)}
})
document.addEventListener('submit',e=>{
 if(labOpen)return
 e.preventDefault()
 const f=e.target,data=Object.fromEntries(new FormData(f))
 if(f.id==='signin-form'){
  f.querySelector('button').disabled=true
  $('login-error').textContent=''
  void startSession({key:data.key});return
 }
 if(!state)return
 if(sheet.open&&modalVersion!==state.version){sheet.close();say('Session updated. Open the latest case and try again.');return}
 if(f.id==='account-form'){
  act('model',{command:{op:'review',task:'M',bank:'B',...data}}).then(result=>{if(result){sheet.close();say('Account review recorded.')}})
 }
 if(f.id==='review-form'){
  const id=currentCase(s).id
  act('review',{...data,id,bank:s.bank.at(-1)},'Review recorded.').then(()=>{s.bucket=statusOf(s.reviews[id]);s.selected=id})
 }
 if(f.id==='rollback-form')act('rollback',{...data,model:s.model,to:'v1'},'Test copy restored.')
 if(f.id==='reason-form')act(f.dataset.op,data,'Change recorded.')
})
root.innerHTML='<div class="access-error"><div class="brand">'+brand+'</div><p>Checking access…</p></div>'
const token=sessionStorage.getItem('sx')
if(join)void startSession({invite:join[1]})
else if(!token)lock('',true)
else{
 socket=io({auth:{token},transports:['websocket']})
 socket.on('guided:changed',()=>{
  if(polling||busy)setTimeout(()=>read(),350)
  else read()
 })
 socket.on('workspace:changed',()=>{
  if(!state?.trained)return
  queries.invalidateQueries({queryKey:['admin']})
  if(busy||polling)setTimeout(()=>read(true),500)
  else read(true)
 })
 socket.on('connect',()=>{if(state)read(true)})
 socket.on('disconnect',why=>{if(why==='io server disconnect')endSession('Session expired or revoked.')})
 void read(true)
 // Socket events are the fast path. Periodic reads recover missed updates.
 setInterval(()=>{
  if(locked||!state||run)return
  if(!socket.connected||Date.now()-lastSuccess>8000)read(!!state.trained&&!!state.values.cfis)
 },2000)
}
