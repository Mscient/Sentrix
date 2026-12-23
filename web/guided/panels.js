import {icon,btn,ib,tile,kv,badge,note,choose,title,mono,esc,cardHead,tabs,simpleTable,tone} from './first/ui.js'
import {statusOf} from './first/data.js'
export const kinds=[['timely','On-time warning'],['late','Delayed warning'],['offline','CFIS off'],['merchant','Busy canteen']]
export const roles={host:'Presenter',bankA:'Bank A',bankB:'Bank B',bankC:'Bank C',customer:'User UPI',cfis:'CFIS'}
export const money=v=>'₹'+v.toLocaleString('en-IN')
export const clock=t=>new Date(36000000+t).toISOString().slice(11,19)
export const stamp=t=>new Date(t).toLocaleString('en-IN',{timeZone:'Asia/Kolkata',hour12:false})
export const brand='<img src="/assets/guard.svg" width="34" height="34" alt=""><span>Sentrix</span>'
const panel=(ic,name,body,extra='',col='green')=>`<section class="panel">${cardHead(ic,name,extra,col)}<div class="pad">${body}</div></section>`
const expand=key=>ib('Open '+({bank:'bank dashboard',upi:'User UPI',cfis:'CFIS dashboard'})[key],'go:'+key,'Maximize')
export const metrics=rows=>'<div class="summary-bar">'+rows.map(([label,value,caption])=>`<div><small>${label}</small><b>${value}</b><p>${caption}</p></div>`).join('')+'</div>'
const blank=(label,ic='Clock3')=>`<div class="vacant">${icon(ic,24)}<p>${label}</p></div>`
const ring=(x,y,num,fill='#56dfc5')=>`<circle cx="${x}" cy="${y}" r="26" stroke="${fill}" opacity=".17" fill="${fill}"/><circle cx="${x}" cy="${y}" r="19" fill="#0e3449" stroke="${fill}" stroke-width="1.8"/><text x="${x}" y="${y+5}" fill="white" text-anchor="middle" font-size="15" font-weight="bold">${num}</text>`
const curve=(x,y,ex,ey)=>`M${x} ${y} C${(ex+x)/2} ${y},${(ex+x)/2} ${ey},${ex} ${ey}`
const wire=(d,i=0,color='#52dfc8',live=true)=>`<path d="${d}" fill="none" stroke="${color}" stroke-width="1.3" opacity="${live?.62:.15}"/>${live?`<circle fill="${color}" r="3"><animateMotion dur="${(2.6+i*.1).toFixed(2)}s" begin="-${i*.51}s" path="${d}" repeatCount="indefinite"/></circle>`:''}`
export function graph(edges,show=true){
 const payers=Array.from({length:8},(_,i)=>i+1)
 const has=t=>edges.some(e=>e.from===t)

 if(!show)return blank('Shared feed offline. Local bank checks continue.','Unlink')
 if(!edges.length)return blank('Waiting for posted transfers.','Clock3')
 return `<div class="net-art"><svg viewBox="0 0 340 225" aria-label="Tokenised network of posted transfers" role="img">
 ${payers.map(i=>{const id='P'+i,y=i===8?108:i<5?16+(i-1)*23:141+(i-5)*29,active=has(id)
 if(!active)return ''
 return wire(curve(42,y,142,i<=4||i===8?58:166),i,'#53cfbf',active)+`<g opacity="${active?1:.25}"><text x="11" y="${y+4}" font-size="11" fill="#c6dce7">${id}</text><circle cx="42" cy="${y}" r="4.6" fill="#53cfbf"/></g>`}).join('')}
 ${wire(curve(155,58,289,112),8,'#92c6ff',has('X'))+wire(curve(155,166,289,112),9,'#92c6ff',has('Z'))}
 ${[['X',148,58,'Bank B'],['Z',148,166,'Bank A'],['Y',289,112,'Bank C']].map(([t,x,y,b])=>`<g opacity="${edges.some(e=>e.to===t||e.from===t)?1:.28}">${ring(x,y,t,t==='Y'?'#9ccaff':undefined)}<text x="${x}" y="${y+40}" font-size="12" fill="#c9dfe8" text-anchor="middle">${b}</text></g>`).join('')}
 ${edges.filter(e=>e.to==='Y').map(e=>`<text fill="#e3f3ff" x="229" y="${e.from==='X'?53:177}" font-size="12" text-anchor="middle">${money(e.amount)}</text>`).join('')}</svg></div>`
}
export function login(message='',enterKey=!!message){
 const art=Array.from({length:7},(_,i)=>({from:'P'+(i+1),to:i<4?'X':'Z'})).concat([{from:'X',to:'Y',amount:19600},{from:'Z',to:'Y',amount:11400}])
 return `<div class="access"><div class="access-in"><div class="brand">${brand}</div>
 <div class="access-body"><span class="eyebrow">${icon('LockKeyhole',15)} Simulation workspace</span>
 <h1>Sign in to Sentrix</h1>
 <p class="brand-tagline">Beyond Detection. Into Prevention.</p>
 <p>Follow a UPI payment from the customer’s phone to a bank decision and the shared fraud network.</p>
 <div class="choices-in">${[['Smartphone','User UPI','Send a payment or report a scam.'],['Landmark','Bank dashboard','Trace a decision and review a case.'],['Waypoints','CFIS dashboard','Investigate links across banks.']].map(([i,h,t])=>`<div class="row">${tile(i)}<div><b>${h}</b><p>${t}</p></div></div>`).join('')}</div>
 <p><strong>Use the provided Presenter Key from PPT to sign in directly, instead of manually retrieving the key from the generated .env.sentrix file.</strong></p>
 ${enterKey?`<form id="signin-form">
 <label class="field">Presenter key<input type="password" name="key" autocomplete="current-password" placeholder="Enter the provided Presenter Key" required maxlength="256"></label>
 <button class="btn primary wide" type="submit">Open workspace ${icon('ArrowRight')}</button>
 <div id="login-error" role="alert">${esc(message)}</div></form>`:`<button class="btn primary wide" data-act="signin">Continue with presenter key ${icon("ArrowRight")}</button>`}
 <p class="trust">${icon('ShieldCheck',16)} Synthetic payments only. No bank login or UPI PIN.</p></div>
 <small>Sentrix &nbsp; / &nbsp; Design A &nbsp; · &nbsp; Revision 2</small></div>
 <div class="access-art"><div><div class="pair"><span class="eyebrow">Cross-bank activity</span><span class="dotlabel">Illustration</span></div>
 ${graph(art)}<h2>Seven payers. Two paths.<br>One destination.</h2><p>What looks ordinary to one bank can reveal a pattern when you follow the transfers across all three.</p></div></div></div>`
}
export function customer(c){
 const stopped=c.view==='stop',ask=c.view==='ask',ready=c.view==='ready',waiting=c.view==='wait',name=c.merchant?'Usual supplier':'Payee X'
 const result={stop:['Payment stopped',c.stoppedByScore?'The bank stopped this outgoing payment after checking its risk. No money was sent.':'You chose “Receive a refund”. This would send '+money(c.amount)+' to X. You do not need a UPI PIN to receive money. No money was sent.','red','OctagonMinus'],posted:['Payment successful','Your bank has posted this simulated payment.','green','CheckCircle2'],cancel:['Payment cancelled','You cancelled the request. No money was sent.','neutral','CircleX'],hold:['Verify the recipient','Your bank needs another check. No money has moved.','amber','ShieldQuestionMark']}[c.view]
 return `<div class="handset"><div class="pair"><span class="row">${icon('WalletCards')} UPI</span><span>${c.merchant?'Bank B':'Bank A'}</span></div>
 <div class="payee"><span class="avatar">${c.merchant?icon('Store',23):'X'}</span><h3>${name}</h3><small>${c.merchant?'Bank C · Known payee':'Bank B · First payment'}</small><strong>${money(c.amount)}</strong><small>${c.case} &nbsp;·&nbsp; Outgoing payment</small></div>
 ${waiting?blank('Waiting for the payment request…'):ready?`<p class="subpay">You are sending money to ${name}.</p>${btn('Pay '+money(c.amount),'pay','ArrowUpRight','primary wide')}`:
 ask?`<h3>What are you trying to do?</h3>${btn('Send money','send','ArrowUpRight','wide')+btn('Receive a refund','refund','ArrowDownLeft','wide')+btn('Cancel payment','cancel','','text wide')}`:
 result?note(`<b>${result[0]}</b><p>${result[1]}</p>`,result[2],result[3]):''}
 ${result&&(!c.merchant||c.trained)&&c.view!=='cancel'?(c.reported?note('Report sent to Bank '+(c.merchant?'B':'A')+' for review.','green','Check'):btn('Report suspected scam','report','Flag','wide text')):''}</div>`
}
export function upi(c){
 return title('User UPI','Customer screen · Simulated payment')+`<div class="user-layout"><div class="mobile-shell">${customer(c)}</div><div class="stack">
 ${panel('ReceiptText','Payment details',kv([['Reference',mono(c.case)],['From',c.merchant?'Canteen · Bank B':'Student · Bank A'],['To',c.merchant?'Supplier · Bank C':'Payee X · Bank B'],['Direction','Outgoing'],['Debited',money(c.posted?c.amount:0)]]),badge(c.posted?'Posted':c.complete?'No debit':'Pending',c.posted?'green':'neutral'))}
 ${note('This demo never asks for a UPI PIN or OTP. A report goes to the bank that handled the payment.','green','ShieldCheck')}</div></div>`
}
function sequence(items){
 return '<ol class="check-path">'+items.map(([a,b,c,ic='Check'])=>`<li class="${c}"><span>${icon(ic,16)}</span><div><b>${a}</b><p>${b}</p></div></li>`).join('')+'</ol>'
}
export function xray(d){
 const checked=d.score!=null
 return sequence([
 ['Resolve payee',d.resolved?d.merchant?'Known supplier at Bank C':'X at Bank B · New payee':'Waiting for the request',d.resolved?'green':'neutral',d.resolved?'Check':'Clock3'],
 [checked?'Local score T · '+d.score+' / 100':'Local score T',checked?d.features.map(([label,v])=>label+' '+v).join(' + ')+' · '+d.initial:'Calculated before authorisation',checked?'green':'neutral','ChartColumn'],
 [d.signal?d.trained?d.signal.id+' · v'+d.signal.rev+' · '+d.signal.age/1000+'s old':'G-42 · v12 · 1s old':'Shared evidence',d.signal?d.trained?'X matched. Policy band '+d.first+'.':'X matched. Policy raises Low to Medium.':d.shared==='Reviewed'?'Reviewed payee match':checked?(d.coverage==='offline'?'CFIS offline · Local only':'No eligible signal at cutoff'):'Check the local cache at cutoff',d.signal?'amber':checked?'green':'neutral','Radio'],
 ['Customer intent',d.reply||(!checked?'Only requested for elevated risk':d.view==='ask'?'Awaiting a response':d.view==='cancel'?'Cancelled by user':'No prompt needed'),d.reply==='Receive a refund'?'red':d.view==='ask'?'amber':checked?'green':'neutral','MessageCircleQuestion'],
 [d.status||'Bank decision',d.status?(d.final?d.final+' · ':'')+money(d.debit)+' debited'+(d.lateReview?' · Late review opened':''):'Only the payer bank can decide',d.status==='Stopped'?'red':d.status==='Verify'?'amber':d.status?'green':'neutral','ShieldCheck']
 ])
}
function netCard(c,mini=false){
 const l=c.link
 return `<section class="panel dark-net"><div class="pair"><div class="row">${icon('Waypoints',21)}<h2>${mini?'CFIS':'Posted transfers'}</h2></div>${mini?expand('cfis'):badge(c.online?'Online':'Offline',c.online?'green':'amber')}</div>
 ${graph(c.edges,c.online)}
 <div class="pair"><b>${c.edges.length} posted edges</b><small>${l?l.id+' · v'+l.version:'No pattern'}</small></div>
 ${l?`<div class="forward">${l.ratios.map(r=>`<div><b>${r.target} → Y</b><strong>${Math.round(r.amount/r.income*100)}%</strong><small>of receipts forwarded</small></div>`).join('')}</div><p>${l.status} · One pattern, three scoped indicators</p>`:`<p>${c.online?'Only posted transfers appear here.':'No shared events available.'}</p>`}</section>`
}
export function present(v,playing){
 const {control:k,customer:c,cfis:n,banks:b}=v,bank=b[k.owner],d=bank.decision,l=k.comparison
 const cue=k.auto?(c.merchant?'Follow the canteen’s regular receipts.':k.kind==='offline'?'Watch local activity while CFIS is offline.':'Watch the payments converge at Y.'):c.view==='ready'?c.merchant?'Pay the usual supplier to test a routine settlement.':'A student expects a refund. Start the outgoing payment.':c.view==='ask'?'Choose “Receive a refund” to reveal the mismatch.':b.B.onward?'Open Bank B to inspect the next debit from X.':d.status==='Stopped'?'Inspect case '+(bank.queue[0]?.id||'A-017')+'. No credit or new edge was created.':d.status==='Cancelled'?'Cancellation creates no fraud label.':'Compare this outcome with the on-time warning.'
 return title('Live simulation','One payment across three connected screens.',btn('Export trace','export-trace','FileText')+btn('Set up screens','pair','Monitor','primary'))+
 `<div class="controls-bar"><div class="actions">${choose('kind',kinds,k.kind,'Scenario','Layers3')+ (k.auto?btn(playing?'Pause':'Resume','play-auto',playing?'Pause':'Play')+ib('Next event','next','StepForward')+btn('Skip to payment','finish'):btn(k.kind==='merchant'?'Replay settlement':'Replay hidden fraud','start','Play'))+ib('Reset payment','reset','RotateCcw')}</div><div class="row">${badge(k.ref,'neutral',false)}<time>${clock(k.clock)} IST</time></div></div>
 <div class="cue">${icon('CirclePlay',19)}<span>${cue}</span></div>
 <div class="triptych"><section class="panel unified"><div class="pair"><div class="row">${tile('Smartphone')}<h2>User UPI</h2></div>${expand('upi')}</div>${customer(c)}</section>
 <section class="panel unified"><div class="pair"><div class="row">${tile('Landmark','blue')}<h2>Bank ${k.owner}</h2></div>${expand('bank')}</div><div class="row x-label"><span class="eyebrow">Transaction X-Ray</span>${d.status||d.first?badge(d.final||d.first||d.status):''}</div>${xray(d)}
 ${bank.queue[0]?.live?btn('Open case '+bank.queue[0].id,'open:'+bank.queue[0].id,'Inbox','wide'):note('Private profile and scores stay at the bank.','neutral','LockKeyhole')}</section>
 ${netCard(n,true)}</div>
 ${l?metrics([['Local only',l.local,'V0 baseline'],['Sentrix',l.guard,k.kind==='offline'?'CFIS off':'Replay policy'],['Payer debit',money(l.debit),'Bank '+k.owner],['Payee credit',money(l.credit),c.merchant?'Bank C':'Bank B']]):''}
 ${b.B.onward?`<div class="pair late-call">${note(d.lateReview?'The late warning opens a review. The original transfer remains posted.':d.trained?'Bank B checks the onward request using its own evidence.':'G-42 was withdrawn. Bank B still checks the next debit using its own evidence.','amber')+btn('Inspect Bank B','bankB','ArrowRight')}</div>`:''}
 <div class="section-label"><h2>Event timeline</h2><small>Run ${k.number} · Simulated time in IST</small></div>
 <section class="panel">${simpleTable(['Time','Stage','Event'],k.logs.map(e=>[mono(clock(e.t)),badge(e.phase,'neutral',false),esc(e.description)]))}</section>`
}
export function bankPage(b,s){
 const code=b.code,d=b.decision,x=b.onward,list=b.queue,live=list.find(r=>r.live)
 const total=dir=>b.local.filter(r=>r.action==='Posted'&&r.direction===dir).reduce((a,r)=>a+r.amount,0)
 const bank='Bank '+code
 const actions=(s.host?choose('bank',['Bank A','Bank B','Bank C'],bank,'Bank scope','Landmark'):'')+btn('Case queue','go:queue','Inbox','primary')
 const decision=d?panel('ScanLine','Transaction X-Ray',xray(d)+(d.reported?note('Customer dispute received. Investigate before assigning a label.','amber','Flag'):'')+(d.lateReview?note('G-42 arrived after the transfer. The original decision remains Low.','amber','Clock3'):'')+(live?btn('Review '+live.id,'open:'+live.id,'Pencil','primary wide'):''),
 mono(d.case+' / rev '+d.revision)):x?panel('UserRoundCheck','Account X · '+x.ref,kv([['Proposed debit to Y',money(x.amount)],['Account M',x.m+' / 100 · '+(x.m>=80?'Review':'Below review threshold')],['Payment T',x.t+' / 100 · '+(x.band||'Medium')],['Decision',badge(x.status,'amber')],['G-42 at 10:01:00',b.trained?'No active match':'Expired']])+note(b.trained?'M measures account risk. T informs the decision on this debit.':'X requested another debit 58 seconds after a ₹5,000 credit. M opens an account review. T calls for verification before this debit.','amber')+(live?btn('Review B-008','open:B-008','Pencil','wide primary'):'')):panel('ListChecks','Local activity',kv([['Posted credits',b.local.filter(e=>e.direction==='Credit').length],['Recorded requests',b.local.filter(e=>e.direction==='Debit').length],['Active reviews',list.filter(r=>s.reviews[r.id]&&statusOf(s.reviews[r.id])!=='Closed').length]])+note('This bank can inspect its own ledger and cases. The originating bank keeps its decision trail private.','neutral','LockKeyhole'))
 const transfer=b.transfer?note(`<b>Review of X · ${b.transfer.status}</b><p>${code==='B'?'Bank A requested an account review. '+esc(b.transfer.reason):'Bank B owns the account review. Its evidence remains private.'}</p>`,'blue','Inbox')+(code==='B'&&b.transfer.status==='Requested'?btn('Accept review','ack','Check','wide'):''):live&&code==='A'&&d.coverage!=='offline'?btn('Request Bank B review','refer','Share2','wide'):''
 return title(bank+' dashboard','Private ledger and investigator workspace.',actions)+metrics([['Credits received',money(total('Credit')),'Posted only'],['Debits sent',money(total('Debit')),'Posted only'],['Open cases',list.filter(r=>!s.reviews[r.id]).length,'Includes sample cases'],['Local requests',b.local.length,'This run']])+
 `<div class="duo">${decision}<div class="stack">
 ${panel('Radio','Scoped indicators',(b.indicator?kv([['Subject',b.indicator.target+' at '+bank],['Evidence',b.trained?b.indicator.id:'G-42 / v12'],['Status',badge('Provisional','amber')]])+note(b.indicator.reason+'. Check for a legitimate explanation.','neutral'):blank('No current account indicator for this bank.','Radio'))+transfer)}
 ${panel('ShieldCheck','Decision policy',kv([['T below 40','Low'],['T from 40 to 74','Medium · Verify'],['T of 75 or more','High · Stop'],['M of 80 or more','Review account']])+note('Local T excludes CFIS, M and the customer’s response. A shared pattern counts once.','green'))}</div></div>
 <div class="section-label"><h2>Local ledger</h2><small>Attempts and posted results · IST</small></div>
 <div class="panel">${b.local.length?simpleTable(['Time','Ref','Local account','Direction','Other bank','Amount','Outcome'],b.local.slice().reverse().map(e=>[mono(clock(e.at)),mono(e.ref),esc(e.client),e.direction,e.counterparty,money(e.amount),badge(e.action,e.action==='Posted'?'green':e.action==='Stopped'?'red':'amber')])):blank('No local activity yet.')}</div>`
}
export function cfisPage(c,focus){
 const l=c.link,a=l?.ratios.find(r=>r.target===focus)
 const text=a?money(a.amount)+' forwarded from '+money(a.income)+' in preceding receipts.':l?'Both paths converge on Y. Check for a legitimate aggregator.':''
 return title('CFIS dashboard','Central Fraud Intelligence Service · Tokenised, posted transfers only.',badge(c.online?'Feed online':'CFIS off',c.online?'green':'amber'))+
 metrics([['Posted edges',c.edges.length,'Current replay'],['Shared patterns',l?1:0,'Distinct evidence IDs'],['Active indicators',l?.status==='Provisional'?3:0,'Scoped to each target'],['Corrections',c.corrections.length,'Versioned withdrawals']])+
 `<div class="duo">${netCard(c)}${l?panel('Radio','Evidence '+l.id,tabs('focus',['X','Z','Y'],focus,'Indicator subject')+
 `<p class="explain">${text}</p>`+kv([['Owning bank',{X:'Bank B',Z:'Bank A',Y:'Bank C'}[focus]],['Evidence version','v'+l.version],['Issued',mono(clock(l.issued))],['Expires',mono(clock(l.expires))],['Confidence','Provisional'],['Signature check','Simulation stub']])+note('A shared match can request verification. Only a bank can stop a payment. Withdrawing an indicator preserves earlier decisions.','neutral','ShieldCheck')+
 (l.status==='Provisional'?btn('Withdraw G-42','withdraw','Unlink','wide'):c.corrections.length?note(c.corrections[0].time?'Withdrawal recorded at '+stamp(c.corrections[0].time)+' IST.':'Withdrawal recorded.','blue'):''),badge(l.status,l.status==='Provisional'?'amber':'neutral')):panel('Waypoints','Shared intelligence',blank(c.online?'No common destination pattern yet.':'No feed is available in the local-only baseline.')+note('One edge per posted transfer. A stopped or cancelled attempt creates no edge. No customer identity, device history or bank score is shared.'))}</div>
 <div class="section-label"><h2>Posted events</h2><small>Token pairs · IST</small></div>
 <div class="panel">${c.edges.length?simpleTable(['Event','Time','From','To','Amount'],c.edges.slice().reverse().map(e=>[mono(e.ref),mono(clock(e.time)),e.from+' · Bank '+'ABC'[e.source],e.to+' · Bank '+'ABC'[e.target],money(e.amount)])):blank('No posted events.')}</div>${registry(c)}`
}
function scoredProof(s,item,b){
 const bank=s.trained.banks[b.code],d=bank.decisions.at(-1),r=s.reviews[item.id]
 const trail=sequence(bank.decisions.flatMap(x=>x.reasons.map((reason,i)=>[i?'Policy check':'Revision '+x.rev+' · T '+x.T.score,esc(reason),x.final==='High'?'red':x.final==='Medium'?'amber':'green','ChartColumn']).concat([['Decision',x.outcome,x.outcome==='Stopped'?'red':'green','ShieldCheck']])))
 const info=kv([['Local score T',d.T.score+' / 100'],['Account M',d.M.score+' / 100'],['Payee',item.to],['Amount',money(d.amount)],['Shared input',d.signal],['Reply',d.reply||'No prompt'],['Policy',esc(d.policy)],['Revision',d.rev],['Outcome',d.outcome]])
 const request=b.code==='A'&&bank.sharing?(b.transfer?note('Bank B review · '+b.transfer.status,'blue'):btn('Request Bank B review','refer','Share2','wide')):''
 const history=r?panel('History','Review history',[r,...r.past].map(e=>`<article class="review-record"><b>${esc(e.finding)} · v${e.version}</b><p>${esc(e.reason)}</p><small>${esc(e.actor)} · ${stamp(e.time)} IST</small></article>`).join('')):''
 return title('Case '+item.id,item.payment+' · '+s.bank+' · ₹'+item.amount+' to '+item.to,btn('Case queue','go:queue','Inbox')+btn(r?'Edit review':'Review case','review','Pencil','primary'),badge(item.risk+' risk',tone(item.risk))+badge(statusOf(r)))+
 `<div class="trail-grid">${panel('ListTree','Decision trail',trail+note(esc(item.detail),d.outcome==='Stopped'?'red':'amber'),mono(esc(d.model)))}<div class="stack">${panel('Database','Decision evidence',info+request)}${history}</div></div>`
}
export function proof(s,item,b){
 if(s.trained)return scoredProof(s,item,b)
 const d=item.id==='A-017'?b.decision:null,r=s.reviews[item.id]
 return title('Case '+item.id,item.payment+' · '+s.bank+' · ₹'+item.amount+' to '+item.to,btn('Case queue','go:queue','Inbox')+btn(r?'Edit review':'Review case','review','Pencil','primary'),badge(item.risk+' risk',tone(item.risk))+badge(statusOf(r)))+
 `<div class="trail-grid">${panel('ListTree','Decision trail',d?xray(d)+note(item.detail,d.status==='Stopped'?'red':'amber')+(d.reported?note('Customer report received. Verify the evidence before assigning a label.','blue'):''):sequence([['10:00:02 · Credit posted','X received ₹5,000.','green'],['10:00:59 · G-42 expired','No shared match at decision time.','neutral','Clock3'],['10:01:00 · ₹4,900 to Y','Local T = 46. Verify before debit.','amber','ShieldAlert'],['Account review','M = 88 exceeds the review threshold of 80.','amber','UserRoundSearch']]),mono('Policy v1 / T1'))}
 <div class="stack">${panel('Database','Decision evidence',kv(d?[['Local score',d.score+' / 100'],['Payee','First payment to X'],['Device / location','Familiar / usual'],['Amount vs usual','₹5,000 vs ₹3,000 limit'],['Shared input',d.signal?'G-42 / v12 · 1s':'None at cutoff'],['Reply',d.reply||'No prompt'],['Signal check',d.signal?'Passed · Stub':'—'],['Signal expiry',d.signal?clock(d.signal.expires):'—'],['Revision',d.revision],['Outcome',d.status]]:[['Payment T',46],['Account M',88],['Outcome','Verify debit']])+note(d?'Bank B keeps the account assessment for X private.':'Account risk alone cannot confirm a mule.','neutral','LockKeyhole')+(d&&d.coverage!=='offline'?(b.transfer?note('Bank B review · '+b.transfer.status,'blue'):btn('Request Bank B review','refer','Share2','wide')):''))}
 ${r?panel('History','Review history',[r,...r.past].map(e=>`<article class="review-record"><b>${esc(e.finding)} · v${e.version}</b><p>${esc(e.reason)}</p><small>${esc(e.actor)} · ${stamp(e.time)} IST</small></article>`).join('')):''}</div></div>`
}
export function controls(isHost){
 const facts=[['KeyRound','Before access','Use the presenter key to open the workspace. Each invitation grants one tab access to its assigned role. Invitations expire after 10 minutes if unused.'],['Smartphone','At the UPI request','Show the amount, recipient and outgoing direction. Ask for purpose only when policy calls for it. A cancellation or report alone cannot confirm a scam.'],['Landmark','Before a debit','The payer bank resolves the payee and checks T, local account context and fresh, scoped evidence. A late signal can open a review. It cannot rewrite a payment.'],['Waypoints','After posting','CFIS receives tokenised postings. It issues X, Z and Y indicators under one evidence ID. No stopped attempt enters the graph. Corrections advance the version.'],['UserRoundCheck','During investigation','The source bank records a finding, reason, time and reviewer. A referral to Bank B lets its team investigate X. Unresolved findings stay out of training.'],['History','During evaluation','The presenter compares the V0–V3 examples and rehearses rollback. Scoring and delivery targets need a measured run. The scale lab is a separate synthetic load test.']]
 return title('Controls & access','Design A · Revision 2 · Where each safeguard applies',isHost?btn('Access log','audit','FileClock','primary'):'')+
 `<div class="duo control-guide">${facts.map(([i,h,p])=>panel(i,h,'<p>'+p+'</p>')).join('')}</div>
 ${note('Use synthetic data only. Sentrix checks each session on the server. The production bank schemas, participant signatures and real payment integrations are outside this simulation.','blue','Info')}`
}
function registry(c){
 return `<div class="section-label"><h2>Reviewed reports</h2><small>Payment findings · Separate from posted events</small></div><section class="panel">
 ${c.registry.length?simpleTable(['Evidence','Token','Source','Category','Review time · IST',c.trained?'Indicator expiry · IST':'Session expiry · IST'],c.registry.map(r=>[mono(r.id+' / v'+r.version),r.target,r.source,r.category,stamp(r.reviewed),stamp(r.expires)])):blank(c.online?'No reviewed reports for this run. Unresolved suspicions stay with the bank.':'Registry disabled for the V0 baseline.','ClipboardList')}</section>`
}
