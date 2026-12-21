import {icon,btn,ib,badge,note,title,mono,esc,cardHead,tabs,simpleTable,kv} from './first/ui.js'
import {metrics,money,stamp,xray} from './panels.js'
import {statusOf} from './first/data.js'

const pct=v=>v==null?'Inconclusive':(v*100).toFixed(1)+'%'
const panel=(name,html,tag='',ic='ChartColumn')=>`<section class="panel model-panel">${cardHead(ic,name,tag)}<div class="pad">${html}</div></section>`
const field=(name,label,choices,selected)=>`<label class="field">${label}<select name="${name}">${choices.map(([value,text])=>`<option value="${value}" ${selected==value?'selected':''}>${text}</option>`).join('')}</select></label>`
const reason=`<label class="field">Evidence and reason<textarea name="reason" minlength="3" maxlength="800" required placeholder="Use fictional evidence only"></textarea></label>`
const submit=label=>`<div class="pair form-actions">${btn('Cancel','dismiss')}<button class="btn primary" type="submit">${label}</button></div>`

export function settings(k){
 const opts=[[0,'Familiar'],[1,'Changed'],[-1,'Unknown']]
 return `<p>Start a new synthetic run. The server computes fresh features and scores from your inputs.</p>
 <form id="score-form" class="stack">
 ${field('kind','History',[['timely','Ring · on time'],['late','Ring · delayed'],['merchant','Canteen · known supplier']],k.kind)}
 ${field('mode','Policy',[[0,'V0 · Local only'],[1,'V1 · Reviewed indicators'],[2,'V2 · Add graph'],[3,'V3 · Add intent check']],k.mode)}
 <label class="field">Payment in rupees<input name="amount" type="number" min="1" max="100000" step="1" value="${k.amount}" required></label>
 <div class="duo">${field('device','Device',opts,k.device)+field('location','Location',opts,k.location)}</div>
 ${field('burst','Other pending attempts in 1 minute',[[0,'None'],[3,'Three'],[6,'Six']],k.burst)}
 ${submit('Prepare payment')}</form>`
}
export function releaseForm(k,target){
 return `<p>Switch from ${esc(k.active)} to ${esc(target)} for future runs. This run retains its original model, policy and feature versions.</p>
 <form id="release-form"><input type="hidden" name="to" value="${esc(target)}">${reason+submit('Switch bundle')}</form>`
}
export function accountForm(){
 return `<p>Assess only account X during this run. A payment dispute alone cannot confirm a mule account.</p>
 <form id="account-form">${field('finding','Account review',['Leave unresolved','Confirm mule interval','Clear account interval'].map(x=>[x,x]),'Leave unresolved')+reason+submit('Save account review')}</form>`
}
export function liveBar(k,c){
 return `<div class="livebar"><div class="row">${badge('XGBoost · '+esc(k.model),'green')}<small>V${k.mode} · Bank ${k.owner} · Measured scores</small></div><div class="actions">
 ${c.registry.some(x=>['Attempted scam','Mule interval'].includes(x.category))?btn('Test reviewed payee','follow','Repeat2'):''}
 ${btn('Change inputs','settings','SlidersHorizontal')}</div></div>`
}

function contributions(pred){
 const max=Math.max(.001,...pred.contributions.map(r=>Math.abs(r.effect)))
 return `<p class="muted">Tree SHAP shows each feature’s contribution to the raw model margin. The calibrated index uses validation thresholds.</p>
 <div class="shap">${pred.contributions.slice(0,7).map(f=>`<div><span>${esc(f.name)}</span><div class="shapbar"><i style="width:${49*Math.abs(f.effect)/max}%;${f.effect<0?'right:50%;background:#07867c':'left:50%;background:#d48531'}"></i></div><span class="mono">${f.effect>=0?'+':''}${f.effect.toFixed(3)}</span></div>`).join('')}</div>
 ${kv([['Model bias',pred.bias],['Raw margin',pred.margin],['Isolation Forest',pred.anomaly],['Logistic baseline',pct(pred.baseline)]])}`
}
export function explain(d){
 return `<div class="duo model-explain">${panel('Payment T',contributions(d.paymentModel),badge(d.score+' / 100','blue'))}
 ${panel('Evidence at cutoff',kv([['Model bundle',esc(d.model)],['Feature set',esc(d.featureVersion)],['Policy',esc(d.policy)],['Local computation',d.latency+' ms'],['30-day median',d.median?money(d.median):'Cold start'],['Device',context(d.featuresRaw[5])],['Location',context(d.featuresRaw[6])],['Attempts in 1 min',d.featuresRaw[8]],['Payer’s local M',d.accountModel.score+' / 100'],['Policy band',[d.initial,d.first,d.final].filter((v,i,a)=>v&&v!==a[i-1]).join(' → ')]])+note(d.reasons.map(esc).join(' · '),'green','ListChecks'),mono(d.case),'Database')}</div>`
}
function context(v){return v===-1?'Unknown':v?'Changed':'Familiar'}
export function bankEvidence(b){
 const d=b.decision||b.onward?.evidence
 const x=b.accounts.find(a=>a.token==='X')
 const accounts=b.accounts.length?panel('Local account monitoring',simpleTable(['Token','Profile','M index','Action'],b.accounts.map(a=>[esc(a.token),a.merchant?'Merchant':'Individual',a.score+' / 100',a.score>=80?badge('Review','amber'):badge('Monitor','neutral')])),badge('Bank '+b.code,'neutral'),'UserRoundSearch'):''
 return (d?.paymentModel?explain(d):'')+`<div class="duo model-explain">${accounts}${x?panel('Account X · Local M',contributions(x.prediction)+(b.mReviews.length?note(esc(b.mReviews[0].finding)+' · v'+b.mReviews[0].version,'blue'):'')+(b.canReviewAccount&&x.score>=80?btn('Review account interval','m-review','UserRoundCheck','wide'):''),badge(x.score+' / 100',x.score>=80?'amber':'green')):''}</div>`
}
export function evidenceTrail(s,item,b){
 const d=b.decision||b.onward.evidence
 const r=b.reviews[item.id]
 return title('Case '+item.id,item.payment+' · '+money(d.amount)+' · Bank '+b.code,btn('Queue','go:queue','Inbox')+btn(r?'Edit review':'Review case','review','Pencil','primary'),badge(statusOf(r)))+
 `<div class="duo">${panel('Decision trail',xray(d),badge(d.status,d.status==='Stopped'?'red':'neutral'),'ListTree')}
 ${panel('Review history',(d.reported?note('Customer report received. The bank must investigate.','amber'):'')+(r?[r,...r.past].map(e=>`<article class="review-record"><b>v${e.version} · ${esc(e.finding)}</b><p>${esc(e.reason)}</p><small>${esc(e.actor)} · ${stamp(e.time)} IST</small></article>`).join(''):'<p>No investigator finding yet.</p>')+
 (b.code==='A'&&d.coverage!=='offline'?(b.transfer?note('Bank B review · '+esc(b.transfer.status),'blue'):btn('Request Bank B review','refer','Share2','wide')):''),'','UserRoundCheck')}</div>`+explain(d)
}

export function scoreReport(k,s){
 const report=k.report
 const scope=s.dataset||report.selected
 const low=scope==='lower'
 const data=low?report.lowerPrevalence:report
 const test=low?data.tests:report.tests[scope]
 const g=data.generator
 const rows=test.variants
 const names=['V0 · Local','V1 · Registry','V2 · Graph','V3 · Intent']
 return title('Measured scorecard','Held-out days 76–90 · Fixed reference postings · Synthetic outcomes',btn('Model releases','go:models','GitBranch'))+
 `<div class="reference-bar">${tabs('dataset',[['v1','v1'],['v2','v2'],...(report.lowerPrevalence?[['lower','Lower prevalence']]:[])],scope,'Evaluation set')}<small>Seed ${g.seed} · ${low?report.selected:scope} · Separate from the current payment</small></div>`+
 metrics([['Attempts',g.attempts.toLocaleString('en-IN'),g.days+' simulated days'],['Accounts',g.accounts.toLocaleString('en-IN'),g.merchants+' merchants'],['Test attempts',rows[0].n.toLocaleString('en-IN'),rows[0].frauds+' fraud attempts'],['Graph patterns',g.patterns,'Whole reference stream']])+
 `<div class="stack">
 ${panel('Detection at the policy gate',simpleTable(['Policy','Flagged fraud','Precision','Recall','Found at 450 reviews','Average precision','₹ recall','False / 10k'],rows.map((r,i)=>[names[i],r.detected,pct(r.precision),pct(r.recall),r.topDetected,pct(r.ap),pct(r.weightedRecall),r.falsePer10k]))+note('A flag means verification or a stop. The fixed budget ranks ten requests per bank each day. A flag does not establish a prevented loss.','neutral'))}
 ${panel('Customer impact',simpleTable(['Policy','Prompts','Genuine prompts','High-risk fraud','Unflagged fraud'],rows.map((r,i)=>[names[i],r.prompts,r.genuinePrompts,r.stoppedFrauds,r.missed])))}
 ${panel('Model comparison',simpleTable(['Bank','Target','Examples','Positive','XGBoost AP','Logistic AP'],Object.entries(test.tasks).flatMap(([bank,t])=>Object.entries(t).map(([task,r])=>[bank,task,r.test,r.positive,pct(r.xgbAP),pct(r.logisticAP)]))),badge('Test fold','blue'))}
 ${panel('Account review capacity',simpleTable(['Bank','Daily limit','Reviewed','Distinct mules found','False merchant flags'],Object.entries(test.accounts).map(([b,r])=>[b,r.budgetPerDay,r.slots,r.found+' / '+r.distinct,r.merchantFalse])))}
 ${panel('Generated cohorts',simpleTable(['Cohort','Attempts'],Object.entries(g.cohorts)) + note('Fraud prevalence and decisions here are synthetic. No real-world efficacy or throughput claim follows from these numbers.','blue'))}</div>`
}

export function releasePage(k){
 const job=k.job,busy=job&&['running','pending'].includes(job.status)
 const current=k.releases.find(r=>r.name===k.active)
 return title('Model releases','Three banks · Separate payment and account models',btn(busy?'Training…':'Train candidate','retrain','RefreshCcw','primary',busy?'disabled':''))+
 `<div class="stack">${note('Training uses frozen local feature snapshots and resolved labels. Calibration uses days 51–60, selection uses days 61–75. The final 15 days are excluded from selection. New releases apply to the next run.','green','ShieldCheck')}
 ${job?note('Training job '+job.id+' · '+esc(job.status)+' · '+esc(job.details?.error||job.details?.model||'Updates appear here automatically.')+(job.details?.examples?' · '+job.details.examples+' reviewed examples added':''),'blue'):''}
 ${panel('Release history',simpleTable(['Bundle','Mean validation AP','Local examples','Status','Action'],k.releases.map(r=>[esc(r.name),pct(r.validationAP),Object.values(r.fit).reduce((v,t)=>v+t.T.extraReviews+t.M.extraReviews,0),r.name===k.active?badge('Active','green'):r.name===k.previous?badge('Previous','blue'):badge(r.validationAP>=current.validationAP?'Eligible':'Below active','neutral'),r.name===k.active?'—':btn(r.name===k.previous?'Roll back':'Activate','release:'+r.name,'History','',r.name.startsWith('candidate')&&r.name!==k.previous&&r.validationAP<current.validationAP?'disabled':'')]))+note('Each switch records the actor and reason. Restore the previous bundle to reproduce earlier scoring. Candidate comparisons use validation only.'))}
 ${panel('Training support',simpleTable(['Bundle','Bank','Task','Fit','Positives','Calibrated on','Validation AP','Payee fields'],k.releases.flatMap(version=>Object.entries(version.fit).flatMap(([bank,tasks])=>Object.entries(tasks).map(([task,r])=>[esc(version.name),bank,task,r.fit,r.positives,r.calibration,pct(r.validationAP),r.payeeFields===null?'—':r.payeeFields?'Included':'Omitted'])))))}
 ${panel('Switch log',k.rollbacks.length?simpleTable(['When · IST','Actor','Change'],k.rollbacks.map(r=>[stamp(r.stamp),esc(r.actor),esc(r.verb)])):'<p>No bundle changes yet.</p>')}</div>`
}

export function explorer(data){
 const stamp=x=>new Date(x).toISOString().slice(11,19)
 const k=data.page*20
 return `<div class="sheet-title"><h2 id="dialog-title">Bank ${data.bank} · Payment explorer</h2>${ib('Close','dismiss','X')}</div>
 <p>Days 76–90 · ${esc(data.model)} · V${data.mode} · Batch scored in ${data.ms} ms. Expand a row for its Tree SHAP explanation. This view never posts money.</p>
 <div class="pair"><div class="actions">${[0,1,2,3].map(i=>btn('V'+i,'explore:'+data.page+':'+i,'',i===data.mode?'primary':'')).join('')}</div>
 <div class="row">${ib('Previous requests','explore:'+(data.page-1)+':'+data.mode,'ChevronLeft',k?'':'disabled')}${mono((k+1)+'–'+(k+data.rows.length)+' / '+data.total)}${ib('Next requests','explore:'+(data.page+1)+':'+data.mode,'ChevronRight',k+data.rows.length<data.total?'':'disabled')}</div></div>
 <div class="inspect-list">${data.rows.map(r=>`<details><summary>${icon('ChevronDown',14)}<span>${mono('P-'+r.ref)}<small>Day ${r.day} · ${stamp(r.clock)}</small></span><b>${money(r.amount)}</b><span>T ${r.payment.score}</span><span>M ${r.account.score}</span>${badge(r.band)}<span>${r.action}</span></summary>
 <div class="pad">${note(r.reasons.join(' · '),'blue')}<div class="duo model-explain">${panel('Payment T',contributions(r.payment))+panel('Payer account M',contributions(r.account))}</div></div></details>`).join('')}</div>`
}
