// All records are synthetic. Risk indices are scripted examples, not model outputs.
export const scenarios = {
 refund: { id:'P-204', label:'Refund', from:'Student at Bank A', to:'X at Bank B', amount:'5,000', score:32, summary:'See how the timing of warning G-42 changes the outcome of a single payment.' },
 canteen:{ id:'C-204', label:'Canteen', from:'Campus canteen', to:'Usual supplier', amount:'19,600',score:10,summary:'Compare a busy merchant’s regular settlement with the same amount forwarded by X.' },
 ordinary:{ id:'P-206', label:'Routine', from:'Student at Bank A', to:'Bookshop at Bank A', amount:'650',score:14,summary:'A familiar payee and an ordinary amount keep this payment in the Low band.' }
}
export const modes = ['Local only','Reviewed registry','Shared network','Shared evidence + intent']
export const timeline = [
 ['09:59:58','Payment requested','The student requests a ₹5,000 payment to X. Bank A resolves the payee and checks for a warning.','ArrowUpRight',''],
 ['10:00:00','Local score is 32 out of 100','The device is familiar. The location looks normal. This is the student’s first payment to X.','ChartColumn','Low'],
 ['10:00:00','G-42 triggers a check','A fresh signal links X to rapid forwarding. Bank A asks the student what they intend to do.','Radio','Medium'],
 ['10:00:02','The answer conflicts with the debit','The student chooses “Receive a refund”. The request would send money instead, so Bank A stops it.','OctagonMinus','High'],
 ['10:00:04','Case opened for review','No transfer posted. The investigator still needs to determine whether this was an attempted scam.','Inbox','Open']
]
export const eventsFor = item => {
 if(item.id==='A-017')return timeline
 const seconds = (item.bank==='Bank B' && item.id==='B-008')?36060:36000-item.age
 const time = offset=>new Date((seconds+offset)*1000).toISOString().slice(11,19)
 return [
  [time(0),'Payment requested',`${item.bank} receives a ₹${item.amount} debit request to ${item.to}.`,'ArrowUpRight',''],
  [time(0),`Local score is ${item.score} out of 100`,item.detail,'ChartColumn',item.risk],
  [time(1),item.outcome,item.risk==='High'?'The bank stopped the request. No transfer posted.':'The payment requires verification before it can proceed.','ShieldAlert',item.risk],
  [time(2),'Case opened for review','The bank can now review the evidence and record a finding.','Inbox','Open']
 ]
}
export const findings = ['Confirm attempted scam','Clear alert','Leave unresolved']
export function statusOf(entry){return !entry ? 'Open' : entry.finding===findings[2]?'In review':'Closed'}
export function channels(mode){
 return {shared: mode>=2, intent:mode===3}
}
export const stats = {
 Payments:[['Recall','Confirmed fraud detected'],['False alerts','Per 10,000 genuine attempts'],['Prompts','Genuine payments interrupted'],['Scoring p99','Target of 50 ms or less']],
 Accounts:[['Mules found','Within the daily review limit'],['Time to alert','Since first suspicious activity'],['False flags','By account type'],['Early detection','Before an onward payment']],
 System:[['Scoring p99','Target of 50 ms or less'],['Delivery p99','Target of 5 seconds or less'],['Coverage','Eligible recipients reached'],['Corrections','Revoked signals applied']]
}
