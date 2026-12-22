import {icon,btn,ib,tile,kv,title,badge,note,choose,tabs,mono} from './ui.js'
import {scenarios,channels} from './data.js'

// Each row carries the facts available at the relevant time in this replay.
export function branches(s) {
 const {shared,intent}=channels(s.mode)
 if(s.scenario==='ordinary')return [[
  ['Smartphone','Familiar device','Low','Usual location'],['Store','Known bookshop','','Repeat payee'],
  ['ArrowLeftRight','Payment posted','Low','₹650 sent to bookshop','blue']
 ]]
 if(s.scenario==='canteen')return [[
  ['Store','Regular settlement','Low','Continue'],['Clock3','Usual supplier','','Normal payment time'],
  ['ArrowLeftRight','Payment posted','Low','₹19,600 sent','blue']
 ]]
 const onTime=shared? [ ['Radio','G-42 on time','Medium','Verify'],
   intent?['MessageCircleQuestion','Expects a refund','','Conflicts with debit']:['Smartphone','Verify payee','','No intent prompt'],
   intent?['OctagonMinus','Payment stopped','High','No money sent','red','go:customer']:['Clock3','Awaiting check','Medium','No transfer yet','amber']
 ]:null
 const delayed=[
  ['Clock3',shared?'G-42 delayed':s.mode===1?'No registry hit':'Local check','Low','Continue'],
  ['Smartphone','No prompt','','Purpose unknown'],
  ['ArrowLeftRight','Payment posted','Low','₹5,000 sent to X','blue','go:account']
 ]
 if(!shared)return [delayed]
 return s.branch==='Compare'?[onTime,delayed]:[s.branch==='Delayed'?delayed:onTime]
}
function pathCard(data,stage,s,index){
 const [ic,name,risk,sub,color,action]=data
 const final=stage===3
 const tag=action?'button':'div'
 const later=s.step<stage
 return `<${tag} ${action?`type="button" data-act="${action}" ${later?'disabled':''}`:''} class="node ${final?'end '+color:''} ${later?'future':''} ${s.step===stage?'active-step':''}">
 <span class="node-meta ${final?color:''}">${icon(ic,20)}${final?risk+' risk':mono(stage===1?'10:00:00':'10:00:02')}</span>
 <strong>${name}</strong><span class="subline">${!final&&risk?badge(risk,risk==='Medium'?'amber':'green',false):''}${sub}</span>
 </${tag}>`
}
function trailLine(index,stage,s){
 return `<span aria-hidden="true" class="join ${index===1?'delayed':''} ${s.step<stage?'future':''}"></span>`
}
export function replay(s) {
 const demo=scenarios[s.scenario], refund=s.scenario==='refund'
 const list=branches(s), split=list.length>1, timed=refund&&s.mode>=2
 const modeText=s.mode===0?'Bank A checks this payment without any shared evidence.':s.mode===1?'Bank A checks the reviewed registry. G-42 is provisional and stays out of this run.':s.mode===2?'Bank A can use the shared warning. The customer purpose check is off.':demo.summary
 const progress=['Request received','Checking evidence',refund&&s.mode===3&&s.branch!=='Delayed'?'Checking intent':'Checking context','Bank decision','Recording outcome','Replay complete']
 const current=refund&&s.mode===3&&s.branch!=='Delayed'?'go:present':refund&&(s.mode<2||s.branch==='Delayed')?'go:account':refund?'go:network':'scenario-info'
 const replayDetail=current==='go:trail'?'Open live simulation':current==='go:account'?'Review account':current==='go:network'?'View network':'View details'
 return title('Payment replay',refund?modeText:demo.summary,choose('scenario',Object.entries(scenarios).map(([k,v])=>[k,v.id+'  ·  '+v.label]),s.scenario,'Payment scenario','Layers3')+btn(replayDetail,current,'','primary'))+
 `<section class="panel replay-panel">
  <div class="card-head replay-head">
    <div class="row">${tile('Split')}<h2>Decision paths</h2><div class="route"><span>${demo.from}</span>${icon('ArrowRight',17)}<span>${demo.to}</span></div></div>
    <div class="row">${timed?tabs('branch',['On time','Delayed','Compare'],s.branch,'Signal arrival'):badge(refund?'Local decision':'Control case','neutral',false)}</div>
  </div>
  <div class="canvas ${split?'two':'one'} ${s.playing?'playing':''}">
   <div class="origin">
    <div class="row"><span class="tile">${icon('ArrowUpRight',22)}</span>${mono(demo.id)}</div>
    <strong>₹${demo.amount}</strong><span>Debit request</span><div class="pair">${mono('Score '+demo.score)}<b>Low</b></div>
   </div>
   <div class="fork" aria-hidden="true">${split?`<svg viewBox="0 0 60 164" preserveAspectRatio="none"><path d="M0 82C32 82 8 1 57 1"/><path d="M0 82C32 82 8 163 57 163" class="dashed"/></svg><i></i><i></i><b></b>`:trailLine(0,1,s)}</div>
   <div class="lanes">${list.map((nodes,i)=>`<div class="lane">${nodes.map((node,j)=>(j?trailLine(i,j+1,s):'')+pathCard(node,j+1,s,i)).join('')}</div>`).join('')}</div>
  </div>
  <div class="transport">
   ${btn(s.playing?'Pause':s.step===5?'Replay':s.step===0?'Play':'Resume','play',s.playing?'Pause':s.step===5?'RotateCcw':'Play','play-btn')}
   <span class="mono clock">${['09:59:58','10:00:00','10:00:02','10:00:02','10:00:04','10:01:00'][s.step]}</span>
   <div class="scrubber" role="group" aria-label="Replay step">${progress.map((p,i)=>`<button type="button" title="${p}" aria-label="${p}" aria-pressed="${i===s.step}" class="${i<=s.step?'past':''}" data-act="step:${i}"><i></i></button>`).join('')}</div>
   <div class="row navsteps">${ib('Previous step','step:'+Math.max(0,s.step-1),'StepBack',s.step===0?'disabled':'')}${ib('Next step','step:'+Math.min(5,s.step+1),'StepForward',s.step===5?'disabled':'')}</div>
  </div>
 </section>
 <div class="section-label"><h2>${refund?'What happened next':'Activity comparison'}</h2>${refund?btn('Open account review','go:account','UserRoundCheck','text'):btn('Compare refund request','scenario:refund','GitCompare','text')}</div>
 ${refund?followUp(s,split):control(s)}`
}
function followUp(s,split){
 const onTime=s.mode>=2 && s.branch!=='Delayed'
 const left = s.mode===3 ? [['Case A-017 opens','The attempt ends before any transfer.'],['No new credit to X','This attempt adds nothing to the ledger.']] :
 [['Verification pending','The customer has not verified the recipient.'],['No new credit to X','The bank is waiting for verification.']]
 const right = [s.mode>=2?['Late warning arrives','The posted transfer stays on record for review.']:['Payment posted','Bank B updates the receiving account.'],['X requests ₹4,900 to Y','Bank B asks for verification before the next debit.']]
 const labels=split?['On-time signal','Delayed signal']:[s.mode<2?'Local evidence':onTime?'On-time signal':'Delayed signal']
 const cols=split?[left,right]:[onTime?left:right]
 return `<section class="panel follow ${split?'':'single'}"><div class="follow-row follow-head"><span>Replay time</span>${labels.map(t=>`<span>${t}</span>`).join('')}</div>
 ${['10:00:04','10:01:00'].map((time,i)=>`<div class="follow-row ${s.step<i+4?'future':''}"><div class="timing">${mono(time)}<span>Bank ${i?'B':'A'}</span></div>${cols.map((col,j)=>`<div class="after"><small>${labels[j]}</small><b>${col[i][0]}</b><span>${col[i][1]}</span></div>`).join('')}</div>`).join('')}</section>`
}
function control(s){
 const canteen=s.scenario==='canteen'
 const entries=canteen?[['Receipts','₹20,000 across the lunch period'],['Onward transfer','₹19,600 to the usual supplier'],['Context','Regular time and amount, with no shared warning']]:[['Payment','₹650 at the campus bookshop'],['Previous activity','Familiar device, recipient and typical amount'],['Bank decision','Continue without asking for payment purpose']]
 return `<div class="panel pad">${kv(entries)}</div>`
}
