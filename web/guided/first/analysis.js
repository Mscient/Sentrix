import {icon,btn,ib,kv,title,cardHead,tile,badge,note,choose,tabs,mono,simpleTable,esc} from './ui.js'
import {modes,stats} from './data.js'

const fmt=n=>n.toLocaleString('en-IN')
const pct=n=>(n*100).toFixed(1)+'%'
function measuredResults(s){
 const {payments:p,accounts:a,run,benchmark,seed}=s.evaluation
 const rows={
  Payments:[
   ['Recall',pct(p.recall),fmt(p.detected)+' of '+fmt(p.frauds)+' fraud attempts flagged'],
   ['False alerts',fmt(p.falsePer10k),'Per 10,000 genuine payments'],
   ['Genuine prompts',fmt(p.genuinePrompts),'Of '+fmt(p.prompts)+' total intent checks'],
   ['Review yield',fmt(p.topDetected),'Fraud attempts in '+fmt(p.budget)+' review slots']
  ],
  Accounts:[
   ['Mules found',fmt(a.found),'Unique accounts across three banks'],
   ['Known mules',fmt(a.distinct),'In the held-out account histories'],
   ['Review slots',fmt(a.slots),'Five per bank per day'],
   ['Merchant false flags',fmt(a.merchantFalse),'Genuine merchant account-days reviewed']
  ],
  System:[
   ['Model evaluations',fmt(run.decisions),'Unique payment decisions this run'],
   ['Peak scoring time',run.maxMs==null?'—':fmt(run.maxMs)+' ms','Feature extraction, inference and policy'],
   ['Posted edges',fmt(run.posts),'Transfers visible to CFIS'],
   ['Bank indicators',fmt(run.signals),run.withdrawn?'Pattern withdrawn':'Banks with a recorded signal']
  ]
 }[s.stat]
 const caption=s.stat==='System'
   ? 'Run '+s.trained.run+' · '+esc(s.trained.control.model)+'. Timing covers payment scoring on this server. A payment and its intent response share one evaluation.'
   : 'Frozen '+esc(benchmark)+' benchmark · Seed '+seed+' · Days 76–90 · '+fmt(p.n)+' held-out payments. '+(s.trained.control.model===benchmark?'Payment metrics use V3.':'The current run uses '+esc(s.trained.control.model)+'. Its results are separate from this benchmark.')
 return `<div class="metrics">${rows.map(([label,value,sub])=>`<div><h3>${label}</h3><strong>${value}</strong><p>${sub}</p></div>`).join('')}</div>${note(caption,'neutral','Info')}`
}
export function scorecard(s){
 const rows=['Local only','Registry','Network','Full replay'].map((v,i)=>[`<div class="row">${badge('V'+i,i===3?'green':'neutral',false)}<b>${v}</b></div>`,...[0,1,2,3].map(j=>j<=i?`<span class="check" aria-label="Included">${icon('Check',15)}</span>`:'<span class="muted" aria-label="Excluded">–</span>'),['What can one bank find?','Do reviewed flags help?','Do links reveal new risk?','Do prompts prevent harm?'][i]])
 return title('Scorecard','Compare all four configurations on the same payment history and daily review budget.',btn('Model releases','go:models','GitBranch'))+
 `<section class="panel">${cardHead('Layers3','System configurations',s.evaluation?badge('Evaluated · '+esc(s.evaluation.benchmark),'green'):badge('Awaiting run','neutral'))}${simpleTable(['Configuration','Local models','Registry','Network','Intent check','Main question'],rows,'configuration')}</section>
 <div class="section-label"><h2>Results</h2>${tabs('stat',Object.keys(stats),s.stat,'Metric group')}</div>
 <section class="panel pad">
 ${s.evaluation?measuredResults(s):`<div class="metrics">${stats[s.stat].map(([label,sub])=>`<div><h3>${label}</h3><strong>Pending</strong><p>${sub}</p></div>`).join('')}</div>
 ${note('The current replay uses scripted examples. These metrics require a measured evaluation run.','neutral','Info')}`}</section>`
}
function releaseSummary(s){
 const task=s.model==='Account M'?'M':'T'
 const {active,control}=s.trained
 const rows=s.evaluation.releases
 const current=rows.find(r=>r.name===active)[task]
 const cards=rows.map(r=>{
  const tag=r.name===active?badge('Active','green'):r.name===control.model?badge('Current run','blue'):badge('Available','neutral')
  return `<article class="soft"><div class="heading"><h2>${esc(r.name)}</h2>${tag}</div><b>${pct(r[task].ap)} validation AP</b><p>${fmt(r[task].total)} training samples</p></article>`
 }).join('')
 return `<div class="duo versions">${cards}</div>
 <div class="section-label"><h2>Validation</h2><small>Days 61–75</small></div><hr>
 ${kv([['Current run',mono(esc(control.model))],['Next run',mono(esc(active))],['Training examples',fmt(current.total)],['Positive labels',fmt(current.positives)],['Added review labels',fmt(current.additional)],['Mean average precision',pct(current.ap)]])}
 ${note('The three banks train separate '+(task==='T'?'payment':'account')+' models. Open Trained releases to train a candidate or change the next run.','green')}`
}
export function models(s){
 const account=s.model==='Account M',last=s.audit[0],restored=last?.to==='v1'
 return title('Model releases','Compare models using the same features and review capacity.',btn('View scorecard','go:scorecard','ChartColumn'))+
 `<div class="trail-grid"><section class="panel">${cardHead('GitBranch',account?'Account model':'Payment model',tabs('model',['Payment T','Account M'],s.model,'Model type'))}
 <div class="pad">
 ${s.evaluation?releaseSummary(s):`<div class="duo versions">${[1,2].map(v=>`<article class="soft"><div class="heading"><h2>v${v}</h2>${badge(v===1?'Active':'Candidate',v===1?'green':'blue')}</div><b>${v===1?'Current reference model':'Includes later reviews'}</b><p>Reviews available through day ${v===1?40:50}</p></article>`).join('')}</div>
 <div class="section-label"><h2>Validation</h2><small>Days 61–75</small></div><hr>
 ${kv([['Reviewed sample size','Awaiting labels'],[account?'Mules found at the same review limit':'Recall at the same review limit','Awaiting run'],[account?'False flags by customer type':'False alerts per 10,000 genuine attempts','Awaiting run'],['Release decision','Pending validation']])}
 ${note(account?'Account training requires reviewed evidence from the owning bank. An attempted scam does not label the sender as a mule.':'Only reviewed outcomes can enter training. Leave unresolved cases out of both the positive and negative labels.','green')}`}
 </div></section>
 <section class="panel">${cardHead('History','Rollback rehearsal')}
 <div class="pad rollback">${badge('Isolated test copy','blue')}<h2>${restored?'Test copy restored':'Restore v1 on the test copy?'}</h2><p>Restore the demo model, policy and features together. The active release stays unchanged.</p>
 ${kv([['Test copy',mono(restored?'v1':'v2')],['Active version',mono(esc(s.trained?.active||'v1'))]])}<hr>
 ${restored?btn('Prepare another rehearsal','reset-test','RotateCcw','wide'):`<form id="rollback-form">
 <label class="field">Reason for rollback<textarea maxlength="500" required name="reason">Check that the previous release and its linked settings can be restored.</textarea></label>
 <p class="hint">The rehearsal log records the reviewer, reason and time.</p>
 <button class="btn primary wide" type="submit">${icon('History')} Restore test copy</button></form>`}
 </div></section></div>
 ${last?`<section class="panel audit">${cardHead('FileClock','Rehearsal history')}${simpleTable(['Time','Reviewer','Version','Reason'],s.audit.map(e=>[esc(e.time),esc(e.actor),esc(e.to),esc(e.reason)]),'audit-table')}</section>`:''}`
}
