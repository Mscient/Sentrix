import {Simulation} from '../../shared/simulation.js'

// A replay has a case clock and a wall-paced background stream. The original
// simulator reserves the scripted actors so other traffic cannot alter the case.
export const episodes={timely:'On-time signal',late:'Delayed signal',offline:'CFIS off',merchant:'Busy canteen'}
export class Story{
 constructor(kind='timely',rate=50){
  this.kind=kind
  this.merchant=kind==='merchant'
  this.r=new Simulation({banks:3,accounts:5000,rate,seed:204,fraud:0,online:kind!=='offline'})
  this.phase='idle';this.time=-15000;this.cursor=0;this.logs=[];this.records=[];this.ms=0
  this.X=this.r.actor(1,0);this.Z=this.r.actor(0,1);this.Y=this.r.actor(2,2);this.A=this.r.actor(0,3)
 }
 at(t,fn){
  const saved=this.r.time
  this.time=this.r.time=t
  const start=performance.now()
  try{return fn()}finally{this.ms=+(performance.now()-start).toFixed(3);this.r.time=saved}
 }
 add(phase,t,description){
  this.time=t;this.phase=phase
  this.logs.unshift({phase,t,description})
 }
 post(p,t,ref,scam=false){
  const r=this.r,b=r.guard.balances,from=b[p.from],to=b[p.to]
  const evt=this.at(t,()=>r.attempt(p,scam))
  evt.ref=ref;evt.cpu=this.ms
  evt.change={debit:from-b[p.from],credit:b[p.to]-to}
  this.records.push(evt)
  return evt
 }
 start(){
  const r=this.r
  this.at(-15000,()=>r.inject(this.merchant?'merchant':this.kind==='late'?'late':'refund',true))
  this.queue=r.scripts.splice(0).map(e=>e.p)
  const n=this.merchant?4:9
  this.history=this.queue.splice(0,n)
  this.request=this.queue.shift()
  delete this.request.reply
  this.next=this.queue[0]
  this.add('fund',-15000,'Watching posted payments across three banks.')
 }
 advance(){
  const late=this.kind==='late',r=this.r
  switch(this.phase){
   case 'idle':this.start();break
   case 'fund':{
    const c=this.cursor++,p=this.history[c]
    const t=-13000+c*1000
    if(c===8){p.issuedAt=-1000;p.delivery=late?5000:0}
    const e=this.post(p,t,'H-'+(c+1))
    if(e.guard.created)this.pending=e.guard.created
    this.add('fund',t,e.guard.status+' · '+r.account(p.from)+' to '+r.account(p.to))
    if(this.cursor===this.history.length)this.phase='observed'
    break
   }
   case 'observed':
    this.add('resolve',-2000,this.merchant?'Recognised the canteen’s usual supplier.':'Resolved X at Bank B for this payment.')
    break
   case 'resolve':
    this.link=this.pending
    this.add('ready',-1000,this.link?'G-42 issued for one shared pattern.':this.merchant?'Four receipts posted. No network match.':'Shared coverage unavailable. Local checks remain active.')
    break
   case 'score':
    this.add('signal',0,this.draft.match?'Bank A read the eligible X indicator.':late?'No update in the local cache at cutoff.':'No eligible indicator in the local cache.');break
   case 'signal':
    if(this.kind!=='offline'&&['Medium','High'].includes(this.draft.beforeReply))
      this.add('ask',0,'Bank A requested the payment purpose.')
    else this.finish()
    break
   case 'posted':
    if(late){this.add('review',4000,this.suppressed?'Indicator withdrawn. No late match.':'X indicator received after posting. Review opened.');break}
    this.add('done',4000,'Both banks applied the posted transfer.');break
   case 'review':{
    this.onward=this.post(this.next,60000,'P-205',true)
    this.add('done',60000,'Bank B evaluated a new debit from X using local evidence.');break
   }
  }
 }
 tap(key){
  if(this.phase==='ready'&&key==='pay'){
   this.draft=this.at(0,()=>this.r.inspect(this.request));this.evalMs=this.ms
   this.add('score',0,'Local payment score T = '+this.draft.score+'.')
   return true
  }
  if(this.phase!=='ask'||!['refund','send','cancel'].includes(key))return false
  if(key==='cancel'){
   this.cancelled=true
   this.add('done',2000,'Customer cancelled. No transfer or fraud label was created.');return true
  }
  this.finish(key==='refund'?'Receive a refund':'Send money')
  return true
 }
 finish(reply){
  if(this.result)return
  this.result=this.post({...this.request,reply},2000,this.merchant?'C-204':'P-204',!this.merchant)
  const d=this.result.guard
  this.add(d.status==='Posted'?'posted':'done',2000,d.reason+'. '+d.status+'.')
 }
 get automated(){return ['fund','observed','resolve','score','signal','posted','review'].includes(this.phase)}
 get focus(){return this.onward||this.result}
 get ref(){return this.merchant?'C-204':'P-204'}
 get frames(){
  const d=this.result?.guard||this.draft
  const view=this.cancelled?'cancel':this.result?d.status==='Stopped'?'stop':d.status==='Posted'?'posted':'hold':
    ['ready','ask','score','signal'].includes(this.phase)?this.phase:'wait'
  const customer={view,case:this.ref,amount:this.merchant?19600:5000,merchant:this.merchant}
  const checked=!!d&&this.phase!=='score'
  const bank={...customer,clock:this.time,phase:this.phase,
    score:d?.score,initial:d?.initial,first:checked?d.beforeReply:null,
    signal:checked&&d.match?{id:d.match.key,age:0-d.match.time,expires:d.match.expires,rev:d.match.revision,reason:d.match.reason}:null,
    coverage:checked?(this.kind==='offline'?'offline':d.match?'match':'none'):null,
    evaluated:this.evalMs,final:this.result?.guard.band,
    reply:this.result?.guard.reply,status:this.cancelled?'Cancelled':this.result?.guard.status,
    debit:this.result?.change.debit??(this.cancelled?0:null),lateReview:this.kind==='late'&&!this.suppressed&&this.time>=4000,
    base:this.result?.local.status,revision:this.result?.guard.reply?2:1,
    cpu:this.result?.cpu,features:d?.reasons||[]}
  return {customer,bank}
 }
}
