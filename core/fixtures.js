// Synthetic, bank-scoped case fixtures.
const rows = [
 ['A-017','Refund mismatch','P-204','High','5,000',1,'X at Bank B','The customer expected a refund. This request would send money to X.',32,'Stopped before debit'],
 ['A-016','New payee and device','P-198','High','12,800',120,'K at Bank C','An unfamiliar device and first-time payee appeared together on a large debit.',81,'Stopped before debit'],
 ['A-015','Unusual amount','P-182','Medium','8,400',300,'Q at Bank A','The amount is far above this customer’s usual payments to Q.',62,'Verification requested'],
 ['A-014','Repeated attempts','P-175','Medium','3,200',420,'R at Bank B','Four attempts were made to the same payee in less than a minute.',58,'Verification requested'],
 ['A-013','Travel and new payee','P-157','Medium','1,600',540,'L at Bank C','A new payee and a recent location change triggered a check.',47,'Verification requested'],
 ['A-012','Rapid outgoing debit','P-144','Medium','9,700',720,'T at Bank B','A large outgoing payment was requested shortly after a credit.',64,'Verification requested'],
 ['B-008','Onward payment','P-207','Medium','4,900',1,'Y at Bank C','X requested an onward debit 58 seconds after receiving ₹5,000. Bank B flagged the account for review.',46,'Verification requested'],
 ['B-007','New device and amount','P-166','Medium','6,200',480,'K at Bank C','A new handset was used for an amount above the recent range.',51,'Verification requested'],
 ['C-004','Repeated attempts','P-161','Medium','900',530,'H at Bank C','Several attempts to the same recipient arrived within one minute.',52,'Verification requested']
]
export const cases = rows.map(([id,reason,payment,risk,amount,age,to,detail,score,outcome])=>({id,reason,payment,risk,amount,age,to,detail,score,outcome,bank:'Bank '+id[0]}))
export const findings = ['Confirm attempted scam','Clear alert','Leave unresolved']
