// Reproducible single-process simulator. No network calls, ML models or real money.
// Times are simulated milliseconds. Money uses whole synthetic rupees.
export const scenarios = {
 refund: ['Refund scam','A student expects a refund, but the request sends ₹5,000 to X. Test whether the shared warning arrives before the debit.'],
 ring: ['Mule network','Seven payers fund X and Z. Both forward over 90% to the same new destination, Y. Inspect the shared evidence.'],
 takeover: ['Account takeover','An unfamiliar device, changed location and unusually large debit arrive together.'],
 merchant: ['Busy merchant','A canteen collects ₹20,000 and pays ₹19,600 to a familiar supplier. Compare this with rapid forwarding.'],
 late: ['Delayed intelligence','Hold back the shared warning until after the ₹5,000 payment, then check the next ₹4,900 debit at the receiving bank.'],
 outage: ['Shared service outage','Disconnect the shared service for 15 seconds. Local checks keep running, and a new refund attempt tests the missing signal.'],
 surge: ['Traffic surge','Request 5,000 transfers per second for 10 seconds, then restore your selected rate.']
}
export const bankName=i=>'Bank '+String.fromCharCode(65+i)
export const TIERS=['Student','Salaried','Merchant','Individual','Merchant','Family','Individual','Dormant']
const budget=[800,4000,8000,1750,14000,3000,2000,650]
const severity=score=>score>=75?'High':score>=40?'Medium':'Low'
const outcome=score=>score>=75?'Stopped':score>=40?'Verify':'Posted'
const blank=()=>({total:0,posted:0,value:0,stopped:0,verify:0,declined:0,fraud:0,missed:0,loss:0,falseFlags:0,legit:0,links:0,prompts:0,matched:0})
const bankStats=()=>({sent:0,received:0,valueIn:0,valueOut:0,flags:0,total:0})
export function randomGenerator(seed){
 let v=seed>>>0
 return ()=>{v=(Math.imul(v,1664525)+1013904223)>>>0;return v/4294967296}
}
function freshProfile(){return {credits:[],seen:new Set(),forwarded:false,m:0,lastForward:-Infinity}}
function newWorld(banks,count){
 return {stats:blank(),banks:Array.from({length:banks},bankStats),balances:new Float64Array(count).fill(500000),profiles:new Map(),groups:new Map(),signals:new Map(),evidence:[]}
}
function prune(items,time){while(items.length&&time-items[0].time>600000)items.shift()}
function profile(world,id){
 if(!world.profiles.has(id))world.profiles.set(id,freshProfile())
 return world.profiles.get(id)
}
function readProfile(p,time){
 prune(p.credits,time)
 if(time-p.lastForward>600000)p.forwarded=false
 const senders=new Set(p.credits.map(e=>e.from)).size
 const income=p.credits.reduce((s,c)=>s+c.amount,0)
 p.m=Math.min(99,senders*10+(p.forwarded?38:0))
 return {income,senders,m:p.m}
}
// Only posted credits, never refused attempts, enter the graph.
function post(world,e,src,dst,net,shared,run){
 const {from,to,amount,time,id}=e
 world.balances[from]-=amount
 world.balances[to]+=amount
 src.sent++;src.valueOut+=amount;dst.received++;dst.valueIn+=amount
 const p=profile(world,from),r=profile(world,to)
 const before=readProfile(p,time)
 const ratio=before.income?amount/before.income:0
 let created=null
 if(!e.familiar&&!p.seen.has(to)&&before.senders>=3&&ratio>.9&&ratio<=1.1){
  p.forwarded=true;p.lastForward=time
  if(net&&shared){
   const group=(world.groups.get(to)||[]).filter(a=>time-a.time<=600000&&a.from!==from)
   const prior=group.find(a=>a.from%run.count!==from%run.count)
   const link={from,to,time,amount,id,ratio,receipt:before.income,senders:before.senders}
   group.push(link);world.groups.set(to,group)
   if(prior){
    const key='G-'+(42+world.stats.links++)
    const issued=e.issuedAt??time,ready=issued+(e.delivery||0)
    created={key,time:issued,ready,expires:issued+60000,to,edges:[prior,link]}
    // Retain the graph separately. A matching bank sees a single scoped indicator.
    for(const token of [from,prior.from,to]){
     const role=token===to?'destination':'collector'
     world.signals.set(token,{key,target:token,role,time:issued,ready,expires:created.expires,
      revision:12,signatureStub:'simulated-v12',provisional:true,reason:role==='collector'?'Rapid forwarding to a common destination':'Common destination of rapid forwarding'})
    }
    world.evidence.unshift(created);world.evidence.length=Math.min(world.evidence.length,60)
   }
  }
 }
 if(p.seen.size>=32)p.seen.delete(p.seen.values().next().value)
 p.seen.add(to)
 r.credits.push({from,time,amount})
 // Bound retained detail at high load, keeping the last 64 credits for each account.
 if(r.credits.length>64)r.credits.shift()
 return {created,after:readProfile(r,time).m}
}
// Underlying labels live outside decide() and are read only by the evaluator.
function decide(world,e,net,run){
 const {from,to,amount,time,limit,familiar,device,location,burst}=e
 const p=profile(world,from),activity=readProfile(p,time)
 const isNew=!familiar&&!p.seen.has(to)
 const reasons=[['Base score',10]]
 if(isNew)reasons.push(['New recipient',12])
 if(amount>limit*3)reasons.push(['Far above usual amount',32])
 else if(amount>limit)reasons.push(['Above usual amount',10])
 if(device)reasons.push(['Unfamiliar device',24])
 if(location)reasons.push(['Location change',12])
 if(burst)reasons.push(['Repeated requests',20])
 const onward=activity.income>0&&amount>=.9*(p.forwarded?p.credits.at(-1).amount:activity.income)&&activity.senders>=3&&!familiar
 if(onward&&p.forwarded)reasons.push(['Repeated rapid forwarding',36])
 const score=Math.min(100,reasons.reduce((s,a)=>s+a[1],0))
 const signal=net&&run.online?world.signals.get(to):null
 // Design A section 12 uses a stub for simulated messages. It provides no real cryptographic verification.
 const validStamp=signal?.signatureStub==='simulated-v12'&&signal.revision===12
 const match=validStamp&&signal.target===to&&signal.time<=time&&signal.ready<=time&&time<signal.expires?signal:null
 const mule=onward&&activity.m>=80
 let policy=score
 if(match||mule)policy=Math.max(policy,40)
 const prompted=net&&policy>=40&&Boolean(e.reply)
 const mismatch=prompted&&e.reply==='Receive a refund'
 const band=mismatch?'High':severity(policy)
 const status=mismatch?'Stopped':outcome(policy)
 const action=status==='Posted'&&world.balances[from]<amount?'Declined':status
 const reason=action==='Declined'?'Insufficient balance':mismatch?'Refund intent on an outgoing debit':mule?'Rapid onward debit after credits':match?'Shared destination warning':score>=40?reasons.slice().sort((a,b)=>b[1]-a[1])[0][0]:e.type==='Merchant'&&familiar?'Usual merchant settlement':isNew?'New recipient, normal amount':'Within usual activity'
 return {score,band,status:action,reason,reasons,m:activity.m,senders:activity.senders,mule,match,prompted,reply:prompted?e.reply:null,mismatch,initial:severity(score),beforeReply:severity(policy)}
}
function evaluate(stats,d,amount,fraud){
 stats.total++
 if(d.status==='Posted'){stats.posted++;stats.value+=amount}
 if(d.status==='Verify')stats.verify++
 if(d.status==='Stopped')stats.stopped++
 if(d.status==='Declined')stats.declined++
 if(d.match)stats.matched++
 if(d.prompted)stats.prompts++
 if(fraud){
  stats.fraud++
  if(d.status==='Posted'){stats.missed++;stats.loss+=amount}
 }else{
  stats.legit++
  if(['Verify','Stopped'].includes(d.status))stats.falseFlags++
 }
}
function apply(world,e,d,net,run){
 const a=world.banks[e.from%run.count],b=world.banks[e.to%run.count]
 a.total++
 if(d.status==='Verify'||d.status==='Stopped')a.flags++
 let result=null
 if(d.status==='Posted')result=post(world,e,a,b,net,run.online,run)
 return {created:result?.created||null,creditM:result?.after??null}
}
export class Simulation{
 constructor({banks=5,accounts=5000,seed=204,rate=50,fraud=3,speed=1,online=true}={}){
  if(banks<3||banks>20||accounts<1000||accounts>100000)throw Error('Invalid population')
  this.count=banks;this.accounts=accounts;this.seed=seed;this.rate=rate;this.fraud=fraud;this.speed=speed
  this.online=online;this.random=randomGenerator(seed);this.local=newWorld(banks,accounts);this.guard=newWorld(banks,accounts)
  this.time=0;this.sequence=0;this.recent=[];this.scripts=[]
  this.runNo=0;this.scenes=[];this.restore=null;this.surgeUntil=0;this.playing=true;this.active=0
  this.carry=0;this.history=[];this.bucket=0;this.batchTimes=[];this.bankRate=[];this.throughput=0
  this.sample=()=>{};this.lastCount=0
 }
 get target(){return this.active<this.surgeUntil?5000:this.rate}
 account(i){return String.fromCharCode(65+i%this.count)+'-'+String(Math.floor(i/this.count)+1).padStart(4,'0')}
 // A named actor pool is kept out of the background generator.
 actor(bank,k){return (k+1)*this.count+bank}
 generate(){
  const r=this.random,n=this.count,first=10*n
  const from=first+Math.floor(r()*(this.accounts-first))
  let to=first+Math.floor(r()*(this.accounts-first))
  if(to%n===from%n)to=to===this.accounts-1?to-1:to+1
  const kind=Math.floor(from/n)%TIERS.length,limit=budget[kind]
  const fraud=r()*100<this.fraud,level=r(),known=r()<.65
  const base=Math.ceil(limit*(.04+r()*.88))
  let payment={from,to,amount:base,type:TIERS[kind],limit,familiar:known,device:false,location:false,burst:false}
  if(fraud&&level<.46)Object.assign(payment,{amount:Math.floor(3.4*limit),device:true,location:true,familiar:false})
  else if(fraud&&level<.86)Object.assign(payment,{amount:Math.ceil(limit*1.2),familiar:false,burst:true,reply:'Receive a refund'})
  else if(fraud)Object.assign(payment,{amount:Math.ceil(limit*1.4),familiar:false,reply:'Receive a refund'})
  else if(level<.014)Object.assign(payment,{device:true,familiar:false})
  else if(level<.022)Object.assign(payment,{amount:Math.ceil(limit*3.3)})
  else if(level<.031)Object.assign(payment,{location:true})
  return {payment,fraud}
 }
 // Inspect a reserved replay attempt at a fixed cutoff. No posting, evaluation or label access.
 inspect(payment){
  return decide(this.guard,{...payment,time:this.time},true,this)
 }
 attempt(payment,fraud=false){
  const e={...payment,time:this.time,id:++this.sequence}
  const local=decide(this.local,e,false,this),guard=decide(this.guard,e,true,this)
  const l=apply(this.local,e,local,false,this),g=apply(this.guard,e,guard,true,this)
  evaluate(this.local.stats,local,e.amount,fraud);evaluate(this.guard.stats,guard,e.amount,fraud)
  const source=e.from%this.count,target=e.to%this.count
  const event={...e,fraud,source,target,local:{...local,...l},guard:{...guard,...g},shared:this.online}
  this.recent[(e.id-1)%2000]=event
  this.sample(event)
  return event
 }
 rows(){
  const rows=[]
  for(let i=0;i<this.recent.length;i++)rows.push(this.recent[(this.sequence-1-i)%this.recent.length])
  return rows
 }
 // The same causal script is processed by both worlds. Only their policy differs.
 inject(kind,defer=false){
  if(!(kind in scenarios))return
  if(this.scripts.length)throw Error('Finish the current scenario first.')
  if(kind==='surge'){this.surgeUntil=this.active+10000;return null}
  const job={kind,no:++this.runNo,start:this.time,events:[],links:[],done:false,online:this.online}
  this.scenes.unshift(job);this.scenes.length=Math.min(this.scenes.length,20)
  if(kind==='outage'){this.restore={at:this.active+15000,online:this.restore?.online??this.online};this.online=false}
  const X=this.actor(1,0),Z=this.actor(0,1),Y=this.actor(2,2),student=this.actor(0,3)
  const names={[X]:'X',[Z]:'Z',[Y]:'Y',[student]:'Student'}
  const temp=[X,Z,Y,student]
  for(const w of [this.local,this.guard]){
   for(const id of temp){
    w.profiles.delete(id);w.signals.delete(id);w.groups.delete(id)
   }
  }
  const queue=(delay,from,to,amount,extra={},fraud=false)=>{
   const p={from,to,amount,type:'Individual',limit:25000,familiar:false,scene:job.no,fromName:names[from],toName:names[to],...extra}
   this.scripts.push({at:this.active+delay,job,p,fraud})
  }
  if(kind==='takeover'){
   queue(0,student,Y,28000,{type:'Student',limit:2000,device:true,location:true},true)
  }else if(kind==='merchant'){
   names[X]='Canteen';names[Y]='Supplier'
   for(let j=0;j<4;j++)queue(400*j,this.actor(j%2?0:2,4+j),X,5000)
   queue(1800,X,Y,19600,{type:'Merchant',familiar:true})
  }else{
   for(let j=0;j<4;j++)queue(320*j,this.actor(j%2?0:2,4+j),X,5000)
   for(let j=0;j<3;j++)queue(1280+320*j,this.actor(1,4+j),Z,4000)
   queue(2380,X,Y,19600)
   queue(2980,Z,Y,11400,{delivery:kind==='late'?5000:0})
   if(kind!=='ring')queue(3850,student,X,5000,{type:'Student',limit:3000,reply:'Receive a refund'},true)
   if(kind==='late')queue(6200,X,Y,4900,{followUp:true},true)
  }
  if(!defer)this.schedule()
  return job
 }
 schedule(){
  if(this.restore&&this.restore.at<=this.active){this.online=this.restore.online;this.restore=null}
  while(this.scripts.length&&this.scripts[0].at<=this.active){
   const {job,p,fraud}=this.scripts.shift()
   if(p.followUp){
    const warningTime=job.links[0]?.time??job.events.find(e=>e.fromName==='Z')?.time
    if(warningTime!==undefined)this.time=Math.max(this.time,warningTime+61000)
   }
   const event=this.attempt(p,fraud)
   job.events.unshift(event)
   if(event.guard.created)job.links.push(event.guard.created)
   job.done=this.scripts.length===0
  }
 }
 tick(ms){
  if(!this.playing||ms<=0)return
  const surgeMs=Math.min(ms,Math.max(0,this.surgeUntil-this.active))
  this.active+=ms;this.time+=ms*(this.scripts.length?1:this.speed)
  this.carry+=(surgeMs*5000+(ms-surgeMs)*this.rate)/1000
  const amount=Math.min(750,Math.floor(this.carry))
  this.carry-=amount
  const before=performance.now()
  for(let i=0;i<amount;i++){
   const {payment,fraud}=this.generate()
   this.attempt(payment,fraud)
  }
  this.schedule()
  const spent=performance.now()-before
  if(amount){
   this.batchTimes.push(spent)
   if(this.batchTimes.length>300)this.batchTimes.shift()
  }
  if(this.active-this.bucket>=1000){
   const sec=(this.active-this.bucket)/1000,g=this.guard.stats
   this.throughput=Math.round((this.sequence-this.lastCount)/sec)
   this.lastCount=this.sequence
   this.bankRate=this.guard.banks.map((v,i)=>({total:v.total,tps:Math.round((v.total-(this.bankRate[i]?.total||0))/sec)}))
   this.history.push({tps:this.throughput,value:g.value,stops:g.stopped,flags:g.verify,total:this.sequence,links:g.links})
   if(this.history.length>60)this.history.shift()
   this.bucket=this.active
  }
 }
 get p99(){
  const times=this.batchTimes.slice().sort((a,b)=>a-b)
  return times[Math.max(0,Math.ceil(times.length*.99)-1)]??0
 }
}

