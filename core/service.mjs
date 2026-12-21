import {roles,check,project,transition,freshRoom} from './room.mjs'
const minute=60000,day=1440*minute
const random=()=>crypto.randomUUID().replaceAll('-','')
async function digest(value){
 const data=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))
 return Array.from(new Uint8Array(data),v=>v.toString(16).padStart(2,'0')).join('')
}
export async function workspace(db,user,request,now=Date.now()){
 check(user?.userId,'Sign in to continue.',401)
 check(request&&typeof request==='object','Invalid request.',400)
 const {op='read',version,key}=request
 const uid=user.userId
 const q=(sql,...args)=>db.prepare(sql).bind(...args)
 const actor='User '+(await digest(uid)).slice(0,8)
 let room,role='host',grant=''
 const publicUser={name:user.displayName||'Signed in',actor}
 const membership=()=>q('SELECT * FROM guard_seats WHERE key=? AND until>?',grant,now).first()
 if(key!==undefined){
  check(typeof key==='string'&&/^[a-f0-9]{32}$/.test(key),'Invalid invitation.',403)
  grant=await digest(key)
  let seat=await membership()
  check(seat,'This invitation has expired or was revoked.')
  if(!seat.uid){
   await q('UPDATE guard_seats SET uid=?,until=?,seen=? WHERE key=? AND uid IS NULL AND until>?',uid,now+2*60*minute,now,grant,now).run()
   seat=await membership()
  }
  check(seat?.uid===uid,'This invitation is already assigned to another account.')
  role=seat.role
  check(roles.includes(role))
  room=await q('SELECT * FROM guard_rooms WHERE id=? AND expires>?',seat.room,now).first()
  check(room,'The presenter session has ended.')
  if(now-seat.seen>10000)await q('UPDATE guard_seats SET seen=? WHERE key=? AND uid=?',now,grant,uid).run()
 }else{
  room=await q('SELECT * FROM guard_rooms WHERE owner=? AND expires>?',uid,now).first()
  if(!room){
   check(op==='read','Refresh to start a new session.',409)
   await db.batch([
    q('DELETE FROM guard_audit WHERE stamp<=?',now-day),
    q('DELETE FROM guard_seats WHERE until<=?',now),
    q('DELETE FROM guard_rooms WHERE expires<=?',now),
    q('INSERT OR IGNORE INTO guard_rooms (id,owner,version,state,expires) VALUES (?,?,?,?,?)',random(),uid,1,JSON.stringify(freshRoom()),now+day)])
   room=await q('SELECT * FROM guard_rooms WHERE owner=?',uid).first()
  }
 }
 const host=role==='host'
 const log=(verb,ver=room.version)=>q('INSERT INTO guard_audit(room,role,actor,verb,version,stamp) VALUES (?,?,?,?,?,?)',room.id,role,actor,verb,ver,now)
 if(op==='grants'){
  check(host)
  const seats=await q('SELECT role,uid IS NOT NULL AS claimed,seen,until FROM guard_seats WHERE room=? AND until>?',room.id,now).all()
  return {seats:seats.results}
 }
 if(op==='invite'||op==='revoke'){
  check(host)
  const target=request.target
  check(roles.includes(target),'Invalid role.',400)
  const token=random()
  const stmts=[q('DELETE FROM guard_seats WHERE room=? AND role=?',room.id,target)]
  if(op==='invite')stmts.push(q('INSERT INTO guard_seats(key,room,role,until,seen) VALUES (?,?,?,?,?)',await digest(token),room.id,target,now+10*minute,0))
  stmts.push(log(op+' '+target))
  await db.batch(stmts)
  return op==='invite'?{invite:token}:{revoked:true}
 }
 if(op==='audit'){
  check(host)
  await log('Read access log').run()
  return {rows:(await q('SELECT stamp,actor,role,verb,version FROM guard_audit WHERE room=? AND stamp>? ORDER BY id DESC LIMIT 80',room.id,now-day).all()).results}
 }
 if(op==='read'&&version===room.version&&request.room===room.id)return {unchanged:true}
 let data=JSON.parse(room.state)
 if(op!=='read'){
  check(request.room===room.id&&version===room.version,'This screen changed. Check the newest result.',409)
  data=transition(data,role,op,request,actor,now)
  const params=[JSON.stringify(data),room.id,room.version,now]
  const permission=host?'owner=?':'EXISTS(SELECT 1 FROM guard_seats WHERE key=? AND room=guard_rooms.id AND uid=? AND role=? AND until>?)'
  const updated=await q('UPDATE guard_rooms SET state=?, version=version+1 WHERE id=? AND version=? AND expires>? AND '+permission,...params,...(host?[uid]:[grant,uid,role,now])).run()
  check(updated.meta.changes,'State changed. Reload this session.',409)
  room.version++
  await log(op+(op==='review'?' '+request.id:op==='rollback'?' '+request.to:'' )).run()
 }else{
  const scope=['present','bank','upi','cfis','queue','trail','account','scorecard','models','replay','guide','lab'].includes(request.view)?request.view:'workspace'
  await log('Read '+(host?scope:role+' / '+scope)).run()
 }
 const values=project(data,role)
 for(const r of values.cfis?.registry||[])r.expires=room.expires
 return {role,room:room.id,version:room.version,expires:room.expires,user:publicUser,values}
}
