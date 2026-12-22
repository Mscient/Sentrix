import {icon,btn,ib,kv,title,cardHead,tile,badge,note,choose,tabs,mono,simpleTable,esc} from './ui.js'
import {modes,stats} from './data.js'

export function scorecard(s){
 const rows=['Local only','Registry','Network','Full replay'].map((v,i)=>[`<div class="row">${badge('V'+i,i===3?'green':'neutral',false)}<b>${v}</b></div>`,...[0,1,2,3].map(j=>j<=i?`<span class="check" aria-label="Included">${icon('Check',15)}</span>`:'<span class="muted" aria-label="Excluded">–</span>'),['What can one bank find?','Do reviewed flags help?','Do links reveal new risk?','Do prompts prevent harm?'][i]])
 return title('Scorecard','Compare all four configurations on the same payment history and daily review budget.',btn('Model releases','go:models','GitBranch')+'<a class="btn primary" href="/scorecard">Measured results</a>')+
 `<section class="panel">${cardHead('Layers3','System configurations',badge('Awaiting run','neutral'))}${simpleTable(['Configuration','Local models','Registry','Network','Intent check','Main question'],rows,'configuration')}</section>
 <div class="section-label"><h2>Results</h2>${tabs('stat',Object.keys(stats),s.stat,'Metric group')}</div>
 <section class="panel pad">
 <div class="metrics">${stats[s.stat].map(([label,sub])=>`<div><h3>${label}</h3><strong>Pending</strong><p>${sub}</p></div>`).join('')}</div>
 ${note('The current replay uses scripted examples. These metrics require a measured evaluation run.','neutral','Info')}</section>`
}
export function models(s){
 const account=s.model==='Account M',last=s.audit[0],restored=last?.to==='v1'
 return title('Model releases','Compare models using the same features and review capacity.',btn('View scorecard','go:scorecard','ChartColumn')+'<a class="btn primary" href="/models">Trained releases</a>')+
 `<div class="trail-grid"><section class="panel">${cardHead('GitBranch',account?'Account model':'Payment model',tabs('model',['Payment T','Account M'],s.model,'Model type'))}
 <div class="pad">
 <div class="duo versions">${[1,2].map(v=>`<article class="soft"><div class="heading"><h2>v${v}</h2>${badge(v===1?'Active':'Candidate',v===1?'green':'blue')}</div><b>${v===1?'Current reference model':'Includes later reviews'}</b><p>Reviews available through day ${v===1?40:50}</p></article>`).join('')}</div>
 <div class="section-label"><h2>Validation</h2><small>Days 61–75</small></div><hr>
 ${kv([['Reviewed sample size','Awaiting labels'],[account?'Mules found at the same review limit':'Recall at the same review limit','Awaiting run'],[account?'False flags by customer type':'False alerts per 10,000 genuine attempts','Awaiting run'],['Release decision','Pending validation']])}
 ${note(account?'Account training requires reviewed evidence from the owning bank. An attempted scam does not label the sender as a mule.':'Only reviewed outcomes can enter training. Leave unresolved cases out of both the positive and negative labels.','green')}
 </div></section>
 <section class="panel">${cardHead('History','Rollback rehearsal')}
 <div class="pad rollback">${badge('Isolated test copy','blue')}<h2>${restored?'Test copy restored':'Restore v1 on the test copy?'}</h2><p>Restore the demo model, policy and features together. The active release stays unchanged.</p>
 ${kv([['Test copy',mono(restored?'v1':'v2')],['Active version',mono('v1')]])}<hr>
 ${restored?btn('Prepare another rehearsal','reset-test','RotateCcw','wide'):`<form id="rollback-form">
 <label class="field">Reason for rollback<textarea maxlength="500" required name="reason">Check that the previous release and its linked settings can be restored.</textarea></label>
 <p class="hint">The rehearsal log records the reviewer, reason and time.</p>
 <button class="btn primary wide" type="submit">${icon('History')} Restore test copy</button></form>`}
 </div></section></div>
 ${last?`<section class="panel audit">${cardHead('FileClock','Rehearsal history')}${simpleTable(['Time','Reviewer','Version','Reason'],s.audit.map(e=>[esc(e.time),esc(e.actor),esc(e.to),esc(e.reason)]),'audit-table')}</section>`:''}`
}
