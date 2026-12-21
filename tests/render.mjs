import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import * as ui from '../public/panels.js'
import * as model from '../public/models.js'
import {queue,reviewSheet} from '../public/first/investigate.js'
const cases=JSON.parse(readFileSync(0,'utf8'))
for (const {values:v} of cases){
 const k=v.control
 const pages=[ui.present(v,false,model.liveBar(k,v.cfis)),ui.upi(v.customer),ui.cfisPage(v.cfis,'X'),model.settings(k),model.scoreReport(k,{}),model.releasePage(k)]
 for(const b of Object.values(v.banks)){
  const s={bank:'Bank '+b.code,host:true,items:b.queue,reviews:b.reviews,risk:'All risks',query:'',age:'Evidence age',bucket:'Open',native:true}
  pages.push(ui.bankPage(b,s),model.bankEvidence(b),queue(s))
  if(b.queue.length)pages.push(model.evidenceTrail(s,b.queue[0],b),reviewSheet(s))
 }
 for(const html of pages){
  assert(!/undefined|NaN|\[object Object\]/.test(html),html.match(/.{0,30}(undefined|NaN|\[object Object\]).{0,30}/)?.[0])
 }
}
console.log('Rendered dashboard states for',cases.length,'database-backed snapshots.')
