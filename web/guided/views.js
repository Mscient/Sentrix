import {scenarios,bankName} from '../../shared/simulation.js'
import {icon,num,money,moneyShort,time,id,get,text,pct,esc,btn,ib,sel,badge,kv,emblem,bname,rates} from './ui.js'

export const pages={network:['Live network','Network'],transactions:['Transactions','ArrowLeftRight'],compare:['Compare','GitCompareArrows']}
export function header(s){
 const r=s.run
 return `<header><div class="wrap header">
 <a href="#network" class="brand"><img width="34" height="34" src="./assets/guard.svg" alt="">UPI Guard<span>Simulation Lab</span></a>
 <nav>${Object.entries(pages).map(([key,[name,ic]])=>`<a href="#${key}" ${s.page===key?'aria-current="page"':''}>${icon(ic,17)}${name}</a>`).join('')}<a class="judge" href="#present">${icon('MonitorPlay',17)}Workspace</a></nav>
 <div class="tools"><span class="synthetic">${icon('Database',15)}Synthetic data</span>${ib('How the lab works','help','CircleHelp','quiet')}${btn('Export','export','Download','outline export')}</div>
 </div></header>
 <main class="wrap"><div class="title"><div class="summary"><div class="line"><h1>${({network:'Network simulation',transactions:'Transactions',compare:'Detection comparison'})[s.page]}</h1><span id="runstate">${badge(r.playing?'Running':'Paused')}</span></div>
 <div class="meta">${r.count} banks <i></i> ${num(r.accounts)} accounts <i></i> <span id="simtime">${time(r.time)}</span> IST</div></div>
 <div class="tools">${s.trained?btn('Trained model playback','trained','Play','outline'):''}${ib('Reset simulation','reset','RotateCcw','outline')+btn('Configure','options','SlidersHorizontal','outline')+btn(r.playing?'Pause':'Resume','play',r.playing?'Pause':'Play','main','id="pause"')}</div></div>
 <div id="notice"></div>
 <div id="workspace">`
}
export function metrics(){
 return `<div class="metrics">${[['Activity','Throughput','tps','teal'],['IndianRupee','Value transferred','value','blue'],['ShieldAlert','Verification requests','flags','gold'],['OctagonMinus','Payments stopped','stops','red']].map(([ic,label,key,col])=>`<div class="panel metric ${col}"><div class="cap">${icon(ic,17)}${label}</div><div class="line"><strong id="${key}">0</strong>${key==='tps'?'<span>tx/s</span>':''}<svg id="spark-${key}" class="spark" viewBox="0 0 94 34" preserveAspectRatio="none" aria-hidden="true"></svg></div></div>`).join('')}</div>`
}
export function sparkline(data,col){
 if(data.length<2)return ''
 const min=Math.min(...data),max=Math.max(...data),range=Math.max(1,max-min)
 const coords=data.map((v,i)=>[i*94/(data.length-1),max===min?23:29-23*(v-min)/range])
 const lines=coords.map(([x,y])=>x.toFixed(1)+','+y.toFixed(1)).join(' ')
 return `<defs><linearGradient id="fill${col}" x1="0" y1="0" x2="0" y2="1"><stop stop-color="currentColor" stop-opacity=".22"/><stop offset="1" stop-color="currentColor" stop-opacity="0"/></linearGradient></defs><polygon points="0,34 ${lines} 94,34" fill="url(#fill${col})"/><polyline points="${lines}" stroke-width="1.9" stroke-linejoin="round" fill="none" stroke="currentColor"/>`
}
export function controls(s){
 const r=s.run
 return `<aside class="panel controls">
 <div class="card-title"><h2>${icon('SlidersHorizontal',18)}Simulation controls</h2></div>
 <div class="controls-in">
 <div class="range"><label for="rate">Transaction rate</label><output id="rateVal">${num(r.rate)} tx/s</output>
 <input type="range" min="0" max="8" step="1" id="rate" value="${rates.indexOf(r.rate)}" style="--pos:${rates.indexOf(r.rate)*12.5}%" aria-valuetext="${r.rate} transactions per second">
 <small>10 tx/s</small><small>5,000 tx/s</small></div>
 <div class="range"><label for="fraud">Fraud mix</label><output id="fraudVal">${r.fraud}%</output>
 <input id="fraud" type="range" min="0" max="10" step="0.5" value="${r.fraud}" style="--pos:${r.fraud*10}%" aria-valuetext="${r.fraud} percent">
 <small>0%</small><small>10%</small></div>
 <div class="between feature"><div><label for="sharing">Shared intelligence</label><small id="cfis-note">Cross-bank signals</small></div><button class="switch" id="sharing" data-do="share" role="switch" aria-label="Shared intelligence" aria-checked="${r.online}"><span></span></button></div>
 <hr>
 <div class="between"><label for="scenario">Inject scenario</label>${ib('About this scenario','explain','Info','quiet mini')}</div>
 ${sel('scenario','Select incident',Object.entries(scenarios).map(([k,d])=>[k,d[0]]),s.scenario)}
 ${btn('Run scenario','inject','Zap','main full','id="fire"')}
 </div></aside>`
}
export function network(s){
 return metrics()+`<div class="columns"><section class="switchboard" id="board">
 <div class="between board-head"><h2>${icon('Waypoints',20)}Payment flow</h2><div class="tools"><span class="connected" id="cfis-status"></span>${ib('Expand network','expand','Maximize','glass')}</div></div>
 <div id="space" class="space n${s.run.count}"><canvas id="flow" aria-hidden="true"></canvas>
 <div class="hub"><span>${icon('ArrowLeftRight',27)}</span><b>UPI switch</b></div></div>
 <div class="legend">${[['posted','Posted'],['verify','Verify'],['stopped','Stopped'],['link','Mule link']].map(([k,v])=>`<span><i class="${k}"></i>${v}</span>`).join('')}<small>Sampled flow</small></div></section>
 ${controls(s)}</div>
 <div id="incident"></div>${feed(s,true)}`
}
export function feed(s,brief=false){
 const list=brief?['All','Verify','Stopped']:['All','Posted','Verify','Stopped','Declined']
 return `<section class="panel feed ${brief?'brief':''}">
 <div class="between feed-head"><div class="line"><h2>${brief?'Transaction stream':'Transaction log'}</h2><span class="count" id="count">0</span></div>
 <div class="tools filters"><div class="tabs">${list.map(k=>`<button data-do="filter:${k}" aria-pressed="${s.filter===k}">${k}</button>`).join('')}</div>${brief?btn('View all','all','','quiet viewall'):''}</div></div>
 ${!brief?`<div class="search-row"><label class="search">${icon('Search',17)}<input id="search" type="search" placeholder="Find transaction or account" aria-label="Search by ID or account" value="${esc(s.query)}"></label>
 ${sel('bank','Filter by bank',[['all','All banks'],...s.run.guard.banks.map((b,i)=>[i,bankName(i)])],s.bank)}
 ${btn(s.frozen?'Resume feed':'Freeze feed','freeze',s.frozen?'Play':'Pause','outline','id="freeze"')}</div>`:''}
 <div class="data-grid"><div class="table-row table-head"><span>Transaction ID</span><span>Time</span><span>Route</span><span>Amount</span><span>Local score</span><span>Decision</span><span></span></div><div id="events"></div></div>
 ${!brief?`<div class="between feed-footer"><small id="pageInfo"></small><div class="tools">${ib('Previous page','prev','ChevronLeft','outline')+ib('Next page','next','ChevronRight','outline')}</div></div>`:''}</section>`
}
export function transaction(e,r){
 const d=e.guard
 return `<button class="table-row tx" data-do="tx:${e.id}">
 <span class="tx-id">${id(e)}${e.scene?icon('Zap',13):''}</span><time>${time(e.time)}</time>
 <span class="route">${bname(e.source)}${icon('ArrowRight',16)}${bname(e.target)}</span>
 <b class="amount">${money(e.amount)}</b><span class="score ${d.initial.toLowerCase()}"><span>${d.score}</span><i style="--w:${d.score}%"></i></span>
 <span class="result">${badge(d.status)}</span>${icon('ChevronRight',16)}</button>`
}
export function compare(){
 return `<div class="context">${icon('GitCompareArrows',21)}<div><b>Same requests, independent ledgers</b><p>Both paths see the same synthetic inputs. Only the UPI Guard path can use shared evidence and a payment-purpose check.</p></div></div>
 <div class="dual">${['local','guard'].map((key,i)=>`<section class="panel comparison ${key}">
 <div class="card-title"><h2>${icon(i?'ShieldCheck':'Landmark',21)}${i?'UPI Guard':'Local checks only'}</h2></div>
 <div id="compare-${key}" class="compare-body"></div></section>`).join('')}</div>
 <div class="panel compare-notes" id="interpret"></div><div class="panel health" id="health"></div><div id="incident"></div>`
}
export function updateCompare(r){
 for(const key of ['local','guard']){
  const g=r[key].stats
  get('compare-'+key).innerHTML=`<div class="cap">Posted fraud value</div><strong class="big">${money(g.loss)}</strong><div class="distribution" aria-label="${g.posted} posted, ${g.verify} verification, ${g.stopped} stopped">${['posted','verify','stopped','declined'].map(k=>`<i class="${k}" style="width:${100*g[k]/(g.total||1)}%"></i>`).join('')}</div>
  ${kv([['Payment attempts',num(g.total)],['Posted',num(g.posted)],['Awaiting verification',num(g.verify)],['Stopped',num(g.stopped)],['Insufficient balance',num(g.declined)],['Fraud attempts posted',num(g.missed)+' / '+num(g.fraud)],['Genuine payments flagged',pct(g.falseFlags,g.legit)],['Purpose checks',num(g.prompts)],['Shared evidence matches',num(g.matched)]])}`
 }
 const d=r.local.stats.loss-r.guard.stats.loss
 get('interpret').innerHTML=`<h2>${money(Math.abs(d))} ${d===0?'difference in':d>0?'less':'more'} posted fraud value with UPI Guard</h2><p>Fraud labels are used only for this evaluation. Payments awaiting verification remain unposted. Differences apply only to this simulation.</p>`
 get('health').innerHTML=`<h2>${icon('Activity')}Browser performance</h2><div class="health-cells">${[['Target rate',num(r.target)+' tx/s'],['Measured rate',num(r.playing?r.throughput:0)+' tx/s'],['Batch p99',r.p99.toFixed(2)+' ms'],['Backlog',num(Math.floor(r.carry))]].map(([k,v])=>`<div><small>${k}</small><b>${v}</b></div>`).join('')}</div><p>Last ${r.batchTimes.length} processing batches, including both rule sets. Timing excludes rendering and network I/O. Browser results depend on the device and exclude real bank infrastructure.</p>`
}
export function incidentHTML(r){
 const job=r.scenes[0]
 if(!job)return ''
 const e=job.events[0],status=job.done?(job.kind==='ring'&&job.links.length?'Link detected':e.guard.status):'In progress'
 return `<button class="incident panel" data-do="history"><span class="flash">${icon('Zap',20)}</span>
 <div><b>${scenarios[job.kind][0]}</b><small>${job.events.length} event${job.events.length===1?'':'s'} · ${job.links.length} shared pattern${job.links.length===1?'':'s'} · ${job.done?'Inspect results':'Scenario running'}</small></div>${badge(status)}${icon('ChevronRight',18)}</button>`
}
export function settings(s){
 const r=s.run
 return `<p>Changes to population, seed or clock start a new run. Export your current results first if you want to keep them.</p>
 <form id="config">
 <label for="banks">Simulated banks</label>${sel('banks','Simulated banks',[3,4,5,6,8,10,12,15,20],r.count)}
 <label for="accounts">Total accounts</label>${sel('accounts','Total accounts',[1000,5000,10000,25000,50000,100000].map(v=>[v,num(v)]),r.accounts)}
 <label for="speed">Simulation clock</label>${sel('speed','Simulation clock',[1,5,10,25,50,100].map(k=>[k,k+'×']),r.speed)}
 <label>Random seed<input id="seed" type="number" min="1" max="999999999" value="${r.seed}" required></label>
 <p>Clock speed affects simulated time. Traffic rate is set per real second. Guided incidents use their own timeline.</p>
 <button class="btn main full" type="submit">${icon('Play',16)}Start new run</button></form>`
}
export function txInfo(r,e){
 const d=e.guard
 const actor=(i,name)=>name?name+' · '+r.account(i):r.account(i)
 const signals=d.match?d.match.key+' · '+((e.time-d.match.time)/1000).toFixed(1)+' s old':e.shared?'No active match':'Sharing off'
 return `<div class="between"><strong class="big">${money(e.amount)}</strong>${badge(d.status)}</div>
 <p class="lead">${d.reason}</p>
 <div class="entry-route">${bname(e.source)}${icon('ArrowRight')}${bname(e.target)}</div>
 ${kv([['Simulated time',time(e.time)+' IST'],['From',actor(e.from,e.fromName)],['To',actor(e.to,e.toName)],['Profile',e.type],['Usual limit',money(e.limit)]])}
 <hr><h3>Bank decision</h3><div class="bands">${[...new Set([d.initial,d.beforeReply,d.band])].map(x=>badge(x)).join(icon('ArrowRight',16))}</div>
 ${kv([...d.reasons.map(([a,b])=>[a,'+'+b]),['Local payment score',d.score+' / 100'],['Sender account score',d.m+' / 100'],['Shared evidence',signals],['Customer response',d.reply||'Not asked']])}
 ${d.created?evidence(r,d.created):d.match?`<div class="evidence"><b>${d.match.key} · Provisional</b><p>${d.match.reason}</p><small>Target ${r.account(d.match.target)} · Expires ${time(d.match.expires)}</small></div>`:''}
 <hr><h3>Outcome comparison</h3>${kv([['Local checks only',badge(e.local.status)],['UPI Guard',badge(d.status)],['Transfer posted',d.status==='Posted'?'Yes':'No'],['Simulated label',e.fraud?'Fraud attempt':'Genuine payment']])}
 <p>The label is available to the evaluator only. Risk indices are illustrative rule scores.</p>`
}
export function evidence(r,link){
 return `<div class="evidence"><b>${link.key} · Shared destination</b>${link.edges.map(edge=>`<p>${bankName(edge.from%r.count)} sent ${money(edge.amount)} of ${money(edge.receipt)} (${Math.round(100*edge.ratio)}%) to ${r.account(link.to)}.</p>`).join('')}<small>Issued ${time(link.time)} · Received ${time(link.ready)} · Expires ${time(link.expires)}</small></div>`
}
export const miniTx=(r,e)=>`<button class="mini-row" data-do="tx:${e.id}"><span><b>${e.fromName||r.account(e.from)} → ${e.toName||r.account(e.to)}</b><small>${id(e)} · ${time(e.time)}</small></span><b>${money(e.amount)}</b>${badge(e.guard.status)}</button>`
export function bankInfo(r,i){
 const b=r.guard.banks[i],recent=r.rows().filter(e=>e.source===i||e.target===i).slice(0,12)
 const total=Math.ceil((r.accounts-i)/r.count),balance=total*500000+b.valueIn-b.valueOut
 return `<div class="line"><span class="banklogo">${emblem(i,34)}</span><div><strong class="big">${num(total)}</strong><p>Simulated accounts</p></div></div>
 ${kv([['Outgoing requests',num(b.total)],['Posted debits',num(b.sent)],['Posted credits',num(b.received)],['Value sent',money(b.valueOut)],['Value received',money(b.valueIn)],['Aggregate balance',money(balance)],['Stopped or held',num(b.flags)]])}
 <hr><h3>Recent activity</h3><p>Snapshot at ${time(r.time)} IST</p>${recent.map(e=>miniTx(r,e)).join('')||'<p>No recent transfers.</p>'}`
}
