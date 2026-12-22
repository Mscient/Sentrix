import {eventsFor,findings,statusOf} from './data.js'
import {icon,btn,ib,kv,title,cardHead,tile,badge,note,choose,tabs,mono,simpleTable,esc,tone} from './ui.js'

export function filterCases(s) {
 const q=s.query.trim().toLowerCase()
 return s.items.filter(r=>r.bank===s.bank && (s.risk==='All risks'||s.risk===r.risk)
 && (s.age==='Evidence age'||(s.age==='Under 5 min'?r.age<300:r.age>=300))
 && [r.id,r.reason,r.payment,r.to].join(' ').toLowerCase().includes(q))
}
export function caseArea(s){
 const filtered=filterCases(s)
 const group=filtered.filter(r=>statusOf(s.reviews[r.id])===s.bucket)
 if(s.ascending)group.reverse()
 const selected=group.find(r=>r.id===s.selected)||group[0]
 const numbers=['Open','In review','Closed'].map(key=>[key,key+'  '+filtered.filter(item=>statusOf(s.reviews[item.id])===key).length])
 const ageText=sec=>sec<60?sec+' sec':Math.floor(sec/60)+' min'
 const show=selected&&!s.hide
 return `<div class="panel list">
 <div class="list-heading"><h2>${s.bank} cases</h2>${tabs('bucket',numbers,s.bucket,'Review status')}</div>
 ${group.length?`<div class="case-table"><div class="case-line labels"><span>Case</span><span>Reason</span><button data-act="sort" title="Reverse risk order">Risk ${icon('ArrowDownUp',14)}</button><span>Amount</span><span>Age at check</span></div>
 ${group.map(r=>`<button class="case-line ${show&&selected===r?'chosen':''}" data-act="select:${r.id}" aria-pressed="${show&&selected===r?'true':'false'}">
 ${mono(r.id)}<span class="reason">${r.reason}${mono(r.payment)}</span>${badge(r.risk)}<strong>₹${r.amount}</strong><span class="age">${ageText(r.age)}</span>
 </button>`).join('')}</div>`:`<div class="empty">${icon('FolderSearch',32)}<h3>No matching cases</h3><p>Change your search, choose another review status or clear the filters.</p>${btn('Clear filters','clear-filters','RotateCcw')}</div>`}
 <div class="case-foot"><span>${group.length} ${s.bucket.toLowerCase()} ${group.length===1?'case':'cases'}</span><span>Simulated cases · IST</span></div></div>
 ${show?caseDetails(selected,s):''}`
}
function caseDetails(item,s){
 const reviewed=s.reviews[item.id],status=statusOf(reviewed)
 const high=item.risk==='High'
 return `<aside class="panel pad case-aside" aria-label="Selected case">
 <div class="pair"><h2>Case ${item.id}</h2>${ib('Close case summary','close-detail','X')}</div>
 <div class="pills">${badge(item.risk+' risk',tone(item.risk))+badge(status)}</div>
 <hr><span class="eyebrow">Outgoing payment</span>
 <div class="amount">₹${item.amount}</div><p>To ${item.to}</p>
 ${note(`<b>${item.outcome}</b><p>${item.detail}</p>`,high?'red':'amber',high?'OctagonMinus':'Clock3')}
 ${kv([['Payment',mono(item.payment)],['Evidence',item.live&&s.signal?mono('G-42 / v'+s.signal.rev):'Local only'],['Reviewer',reviewed?esc(reviewed.actor):'Unassigned']])}
 <hr>${btn('Open decision trail','open:'+item.id,'ListTree','primary wide')}</aside>`
}
export function queue(s){
 return title('Case queue','Prioritise open alerts by risk and evidence age. Select a case to inspect the payment.',s.host?choose('bank',['Bank A','Bank B','Bank C'],s.bank,'Bank scope','Landmark'):badge(s.bank))+
 `<div class="filters"><label class="search">${icon('Search')}<input type="search" data-input="search" placeholder="Search case or payment ID" aria-label="Search case or payment ID" value="${esc(s.query)}"></label>
 ${choose('risk',['All risks','High','Medium','Low'],s.risk,'Risk')+choose('age',['Evidence age','Under 5 min','5 min or more'],s.age,'Evidence age','Clock3')}
 ${btn('Clear filters','clear-filters','','text')}</div>
 <div id="case-area" class="case-grid">${caseArea(s)}</div>`
}
export function currentCase(s){return s.items.find(c=>c.id===s.caseId)||s.items[0]}
export function trail(s) {
 const item=currentCase(s),main=item.id==='A-017'&&item.risk==='High',review=s.reviews[item.id]
 const history=eventsFor(item)
 const details=main?[['Payment direction','Outgoing'],['Shared signal',mono('G-42 / v12')],['Signal age','1 second'],['Customer response','Receive a refund'],['Final revision','2 of 2']]:[['Payment direction','Outgoing'],['Payment',mono(item.payment)],['Local score',item.score+' / 100'],['Account bank',item.bank],['Shared signal','None used']]
 const actions=main&&s.host?btn('Customer view','go:customer','Smartphone'):btn('Case queue','go:queue','Inbox')
 return title('Case '+item.id,`${item.payment}  /  ₹${item.amount} from ${item.bank} to ${item.to}${main?'  /  On-time warning':''}`,actions+btn(review?'Edit review':'Review case','review','Pencil','primary'),badge(item.risk+' risk',tone(item.risk))+badge(statusOf(review)))+
 `<div class="trail-grid"><div class="panel">
 ${cardHead('ListTree','Decision trail',mono('Policy v1 / Model T1'))}
 <ol class="timeline">${history.map(([time,label,body,ic,risk])=>`<li><time>${time}</time><span class="marker ${tone(risk)}">${icon(ic,19)}</span><div><div class="heading"><h3>${label}</h3>${risk&&risk!=='Open'?badge(risk):''}</div><p>${body}</p></div></li>`).join('')}</ol>
 </div><div class="stack">
 <section class="panel">${cardHead('Database','Evidence at decision time')}
 <div class="pad">${kv(details)}${note(main?'Bank A can see the signal for X. Bank B keeps X’s account score private.':'Only information available to '+item.bank+' at the decision time is shown.','neutral','LockKeyhole')}</div></section>
 ${main?`<section class="panel pad"><h2>Customer history</h2>${simpleTable(['Feature','This request','Prior activity'],[['Payee','X','No payments'],['Device','Familiar','Seen before'],['Location','Unchanged','Usual area']],'small-table')}</section>`:''}
 ${review?`<section class="panel pad"><h2>Review history</h2>${[review,...(review.past||[])].map(r=>`<article class="review-record"><b>${esc(r.finding)}</b><p>${esc(r.reason)}</p><small>${esc(r.actor)} · ${esc(r.time)}</small></article>`).join('')}</section>`:''}
 </div></div>`
}
export function reviewSheet(s) {
 const r=currentCase(s),prev=s.reviews[r.id]
 const initial=prev?.finding||findings[2]
 return `<div class="sheet-title"><h2 id="dialog-title">Review case ${r.id}</h2>${ib('Close review','dismiss','X')}</div>
 <p>Assess the attempted payment to ${r.to}.</p>
 <div class="summary">${tile(r.risk==='High'?'OctagonMinus':'ShieldAlert',tone(r.risk))}<div><b>${r.payment} / ₹${r.amount}</b><p>${r.outcome}</p></div>${badge(r.risk+' risk',tone(r.risk))}</div>
 <form id="review-form">
 <fieldset><legend>Review outcome</legend><div class="choices">${findings.map(v=>`<label><input type="radio" name="finding" value="${v}" ${initial===v?'checked':''}>${v}</label>`).join('')}</div></fieldset>
 <label class="field">Evidence and reason<textarea required minlength="3" maxlength="${s.trained&&r.live?500:800}" name="reason" placeholder="Describe the evidence behind your decision…">${esc(prev?.reason??(!s.trained&&r.id==='A-017'&&r.risk==='High'?'G-42 and the refund response explain the stop. Bank A still needs the customer’s account of what happened before it can confirm a scam.':''))}</textarea></label>
 ${note('Only reviewed outcomes can enter training. Unresolved cases remain in review.','blue')}
 <p class="hint">Recorded with your reviewer ID, revision and time. Use fictional evidence only.</p>
 <div class="pair form-actions">${btn('Cancel','dismiss')}<button type="submit" class="btn primary">${icon('Check')} Save review</button></div>
 </form>`
}
function score(label,sub,score,breaks,colors,action,noteText){
 return `<section class="panel pad riskcard"><div class="pair"><h2>${label}</h2><span>${sub}</span></div>
 <div class="pair"><strong>${score} <small>/ 100</small></strong>${badge(action,'amber',false)}</div>
 <div class="meter">${colors.map((c,i)=>`<span style="width:${breaks[i+1]-breaks[i]}%;background:${c}"></span>`).join('')}<b style="left:${score}%"></b>
 ${breaks.map(v=>`<small style="left:${v}%;transform:translateX(-${v}%)">${v}</small>`).join('')}</div><p>${noteText}</p></section>`
}
export function scoredAccount(s){
 const b=s.trained.banks.B,d=b.decisions.at(-1),m=b.profile?.M.score??d?.M.score
 const t=d?.T.score
 const activity=b.ledger.filter(e=>e.to==='X'||e.from==='X').map(e=>[e.t,e.ref,e.from+' → '+e.to,e.to==='X'?'+':'−',e.amount,e.to==='X'?'green':'neutral'])
 if(d&&d.outcome!=='Posted')activity.push([d.at,d.ref,d.outcome,'',d.amount,'amber'])
 return title('Account X','Bank B · Current run · Local account evidence',btn('Compare replays','scenario:refund','GitCompare')+btn('Bank dashboard','bankB','Pencil','primary'),badge(m>=80?'Review required':'Account profile',m>=80?'amber':'neutral'))+
 `<div class="duo">${m!=null?score('Mule account risk','Account score M',m,[0,80,100],['#d6e4e6','#eaa440'],m>=80?'Review X':'Below threshold','Bank B opens a review at 80.'):note('Waiting for an account profile.') }${t!=null?score('Payment risk','Transaction score T',t,[0,40,75,100],['#80cfc1','#eaa440','#e77f90'],d.outcome,'The local score is '+d.initial+'.'):note('No outgoing payment request from X in this run.')}</div>
 <div class="trail-grid account-grid"><div class="panel">${cardHead('ArrowLeftRight','Account activity','<small>X at Bank B</small>')}
 <div class="activity">${activity.map(([at,ref,label,sign,amount,color])=>`<div class="transaction"><time>${new Date(36000000+at).toISOString().slice(11,19)}</time>${tile(sign==='+'?'ArrowDownLeft':'ArrowUpRight',color)}<div><b>${ref}</b><p>${label}</p></div><strong class="${color}-text">${sign}₹${amount.toLocaleString('en-IN')}</strong></div>`).join('')}</div></div>
 <section class="panel">${cardHead('ShieldAlert','Bank B decision','','amber')}<div class="pad">${kv([['Shared input',d?.signal||'—'],['Payment status',d?.outcome||'No request'],['Account finding',b.reviews.filter(r=>r.task==='M').at(-1)?.finding||'Unreviewed']])}${note('Review X separately. The score alone does not confirm mule activity.','amber')}</div></section></div>`
}
export function account(s){
 const activity=[['By 09:59:55','4 incoming payments','New payers','+₹20,000','ArrowDownLeft','green'],['By 09:59:55','Transfer to Y','98% of those receipts','−₹19,600','ArrowUpRight','neutral'],['10:00:02','Payment P-204','From the student at Bank A','+₹5,000','ArrowDownLeft','green'],['10:01:00','New request to Y','Awaiting verification','₹4,900','Clock3','amber']]
 return title('Account X','Delayed warning / Bank B checks a proposed ₹4,900 debit to Y at 10:01:00.',btn('Compare replays','scenario:refund','GitCompare')+btn('Review case','open:B-008','Pencil','primary'),badge('Review required','amber'))+
 `<div class="duo">${score('Mule account risk','Account score M',88,[0,80,100],['#d6e4e6','#eaa440'],'Review X','The score exceeds the review threshold of 80.')+score('Payment risk','Transaction score T',46,[0,40,75,100],['#80cfc1','#eaa440','#e77f90'],'Verify debit','The proposed ₹4,900 payment falls in the Medium band.')}</div>
 <div class="trail-grid account-grid"><div class="panel">${cardHead('ArrowLeftRight','Account activity','<small>X at Bank B</small>')}
 <div class="activity">${activity.map(([ts,a,b,amt,ic,cl])=>`<div class="transaction"><time>${ts}</time>${tile(ic,cl)}<div><b>${a}</b><p>${b}</p></div><strong class="${cl}-text">${amt}</strong></div>`).join('')}</div></div>
 <section class="panel">${cardHead('ShieldAlert','Why Bank B intervenes','','amber')}
 <div class="pad"><p>X wants to send ₹4,900 to Y just 58 seconds after receiving ₹5,000. Bank B checks the request before any money moves.</p><hr>
 ${kv([['G-42 status','Expired at 10:00:59'],['Decision basis','Local evidence only'],['Payment status','Awaiting verification']])}
 ${note('Review X separately. The score alone does not confirm mule activity.','amber')}</div></section></div>`
}
