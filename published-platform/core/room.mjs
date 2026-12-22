import { Story, episodes } from './story.js'
import { cases, findings } from './fixtures.js'

export const roles=['customer','bankA','bankB','bankC','cfis']
export function check(test,message='This operation is outside your role.',status=403){
 if(!test)throw Object.assign(new Error(message),{status})
}
const valid=(v,values)=>check(values.includes(v),'Select a valid option.',400)
const reason=v=>{check(typeof v==='string'&&v.trim().length>2&&v.length<=800,'Add a reason using 3–800 characters.',400);return v.trim()}
const actorBank=s=>s.merchant?'B':'A'
export const freshRoom=(kind='timely',n=1)=>({n,kind,events:['prepare'],reported:false,reviews:{},corrections:[],rollbacks:[]})
function advance(s){let k=24;while(s.automated&&k-->0)s.advance()}
function apply(s,command){
 switch(command){
 case 'prepare':s.advance();advance(s);break
 case 'begin':s.advance();break
 case 'next':check(s.automated,'Replay is waiting for a customer.',409);s.advance();break
 case 'finish':check(s.automated,'Replay is waiting for a customer.',409);advance(s);break
 case 'withdraw':
  check(!!s.link&&!s.withdrawn,'No active pattern to withdraw.',409)
  s.withdrawn=true
  if(s.phase==='ready')s.suppressed=true
  s.logs.unshift({phase:'correction',t:s.time,description:'G-42 withdrawn at v13. Earlier decisions are retained.'})
  if(s.phase==='ready')s.r.guard.signals.clear()
  break
 default:
  check(s.tap(command),'This step has already completed. Check the current payment.',409)
  advance(s)
 }
}
export function materialize(data){
 const s=new Story(data.kind)
 for(const op of data.events)apply(s,op)
 return s
}
function localQueue(s,data,code){
 const items=cases.filter(c=>c.bank==='Bank '+code&&c.id!=='A-017'&&c.id!=='B-008')
 if(code===actorBank(s)&&!s.merchant&&s.result&&(s.result.guard.status!=='Posted'||s.frames.bank.lateReview||data.reported)){
  const f=s.frames.bank
  const halted=f.status==='Stopped'
  items.unshift({id:'A-017',payment:s.ref,bank:'Bank A',amount:'5,000',age:f.signal?1:0,to:'X at Bank B',score:f.score,risk:f.final,
    outcome:halted?'Stopped before debit':f.status,reason:halted?'Refund mismatch':data.reported?'Customer report':f.lateReview?'Late indicator':'Check pending',
    detail:halted?'The customer expected a refund on an outgoing payment.':f.lateReview?'The warning arrived after posting. The payment remains posted.':data.reported?'The customer reported this payment. Review the evidence.':'The payee must be verified.',live:true})
 }
 if(code==='B'&&s.onward)items.unshift({...cases.find(c=>c.id==='B-008'),payment:'P-205',age:0,live:true})
 return items
}
function projectBank(s,data,code){
 const index=code.charCodeAt(0)-65
 const own=code===actorBank(s)
 const local=s.records.filter(e=>e.source===index||e.target===index&&e.guard.status==='Posted').map(e=>({
  ref:e.ref,amount:e.amount,at:e.time,action:e.guard.status,
  client:e.source===index?e.fromName||s.r.account(e.from):e.toName||s.r.account(e.to),
  direction:e.source===index?'Debit':'Credit',counterparty:'Bank '+String.fromCharCode(65+(e.source===index?e.target:e.source))
 }))
 const queue=localQueue(s,data,code)
 const target={A:'Z',B:'X',C:'Y'}[code]
 const indicator=s.link&&!s.withdrawn&&s.time<s.link.expires&&(s.kind!=='late'||s.time>=4000)?{target,reason:code==='C'?'Common destination of rapid forwarding':'Rapid forwarding to a common destination'}:null
 const transfer=data.transfer
 const shadow={code,local,queue,indicator,
  transfer:transfer&&['A','B'].includes(code)?{target:'X',status:transfer.status,time:transfer.time,...(code==='B'?{reason:transfer.reason}:{})}:null,reviews:Object.fromEntries(queue.filter(c=>data.reviews[c.id]).map(c=>[c.id,data.reviews[c.id]]))}
 if(own){
  const f=s.frames.bank
  // The investigator receives the recorded local decision. Only the evaluator can compare policies.
  const {base,phase,clock,cpu,evaluated,...allowed}=f
  shadow.decision={...allowed,resolved:!['idle','fund','observed'].includes(phase),reported:data.reported}
 }
 if(code==='B'&&s.onward)shadow.onward={ref:'P-205',status:s.onward.guard.status,amount:s.onward.amount,m:s.onward.guard.m,t:s.onward.guard.score}
 return shadow
}
function projectCFIS(s,data){
 const online=s.kind!=='offline'
 const token=i=>i===s.X?'X':i===s.Y?'Y':i===s.Z?'Z':i===s.A?'P8':'P'+(s.history?.findIndex(e=>e.from===i)+1)
 const edges=online?s.records.filter(e=>e.guard.status==='Posted').map(e=>({ref:'E-'+e.id,from:token(e.from),to:token(e.to),time:e.time,amount:e.amount,source:e.source,target:e.target})):[]
 const link=s.link?{id:s.link.key,status:s.withdrawn?'Withdrawn':s.time>=s.link.expires?'Expired':'Provisional',version:s.withdrawn?13:12,issued:s.link.time,expires:s.link.expires,
  ratios:s.link.edges.map(e=>({target:token(e.from),income:e.receipt,amount:e.amount,count:e.senders}))}:null
 // Only the category and token of an eligible, reviewed payment cross this boundary.
 const registry=[]
 if(online)for(const [caseId,target,bank] of [['A-017','X','Bank A'],['B-008','Y','Bank B']]){
  const current=data.reviews[caseId]
  if(!current)continue
  const category=current.finding===findings[0]?'Attempted scam':current.finding===findings[1]?'Cleared':'Suspended'
  if(category==='Suspended'&&!current.past.some(record=>record.finding===findings[0]))continue
  registry.push({id:'R-'+data.n+'-'+target,target,source:bank,scope:'Payment review',category,version:current.version,reviewed:current.time})
 }
 return {online,edges,link,registry,corrections:data.corrections.map(({time})=>({time,version:13}))}
}
export function project(data,role){
 const s=materialize(data),host=role==='host',out={}
 if(host||role==='customer'){
  out.customer={...s.frames.customer,reported:data.reported,amount:s.ref==='P-204'?5000:19600,
   posted:s.result?.guard.status==='Posted',complete:!!s.result||!!s.cancelled}
 }
 if(host||role==='cfis')out.cfis=projectCFIS(s,data)
 if(host||role.startsWith('bank')){
  out.banks={}
  for(const b of ['A','B','C'])if(host||role==='bank'+b)out.banks[b]=projectBank(s,data,b)
 }
 if(host){
  out.control={number:data.n,kind:s.kind,phase:s.phase,clock:s.time,auto:s.automated,ref:s.ref,
   owner:actorBank(s),posts:s.records.filter(e=>e.guard.status==='Posted').length,
   comparison:s.result?{local:s.result.local.status,guard:s.result.guard.status,...s.result.change}:null,
   logs:s.logs,rollbacks:data.rollbacks}
 }
 return out
}
export function transition(data,role,action,body,actor,now){
 const host=role==='host'
 const s=materialize(data)
 const stamp=new Date(now).toISOString()
 if(['start','reset'].includes(action)){
  check(host);valid(body.kind,Object.keys(episodes))
  const next=freshRoom(body.kind,data.n+1)
  next.rollbacks=data.rollbacks
  next.reviews=Object.fromEntries(Object.entries(data.reviews).filter(([k])=>!['A-017','B-008'].includes(k)))
  if(action==='start')next.events=['begin']
  return next
 }
 if(action==='refer'){
  check(s.kind!=='offline','Shared review unavailable in V0.',409)
  check(host||role==='bankA')
  check(!data.transfer&&s.result&&!s.merchant&&(s.result.guard.status!=='Posted'||data.reported||s.frames.bank.lateReview),'No eligible case to refer.',409)
  valid(body.reason,['Suspicious payment to X','Customer dispute','Late shared warning'])
  data.transfer={reason:reason(body.reason),actor,status:'Requested',time:stamp}
 }else if(action==='ack'){
  check(host||role==='bankB')
  check(data.transfer?.status==='Requested','No pending referral.',409)
  data.transfer.status='Under review'
  data.transfer.reviewer=actor
 }else if(action==='review'){
  const code=body.bank;valid(code,['A','B','C']);check(host||role==='bank'+code)
  const record=localQueue(s,data,code).find(c=>c.id===body.id)
  check(record)
  valid(body.finding,findings)
  const old=data.reviews[record.id]
  data.reviews[record.id]={finding:body.finding,reason:reason(body.reason),actor,time:stamp,version:(old?.version||0)+1,
   past:old?[{...old,past:undefined},...old.past].slice(0,8):[]}
 }else if(action==='report'){
  check(host||role==='customer');check(!!s.result&&!data.reported&&!s.merchant,'Payment cannot be reported.',409)
  data.reported=true
 }else if(action==='rollback'){
  check(host);valid(body.model,['Account M','Payment T']);valid(body.to,['v1','v2'])
  data.rollbacks.unshift({model:body.model,to:body.to,actor,reason:reason(body.reason),time:stamp})
  data.rollbacks=data.rollbacks.slice(0,20)
 }else{
  if(action==='withdraw'){
   check(host||role==='cfis')
   check(s.phase==='ready'||s.phase==='done','The payment is in progress. Its decision evidence stays fixed.',409)
   data.corrections.push({time:stamp,actor,reason:reason(body.reason)})
  }else if(['next','finish'].includes(action))check(host)
  else {valid(action,['pay','send','refund','cancel']);check(host||role==='customer')}
  apply(s,action);data.events.push(action)
 }
 return data
}
