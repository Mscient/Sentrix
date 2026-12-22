import {paths} from './icons.js'
import {bankName} from '../../shared/simulation.js'
export const icon=(name,size=18)=>`<svg viewBox="0 0 24 24" width="${size}" height="${size}" class="ico" aria-hidden="true">${paths[name]||''}</svg>`
const fmt=new Intl.NumberFormat('en-IN')
export const num=n=>fmt.format(n)
export const money=n=>'₹'+num(n)
export const moneyShort=n=>n>=10000000?'₹'+(n/1e7).toFixed(2)+' Cr':n>=100000?'₹'+(n/1e5).toFixed(2)+' L':money(n)
export const time=t=>new Date(36000000+t).toISOString().slice(11,19)
export const id=e=>'TX-'+String(e.id).padStart(5,'0')
export const get=name=>document.getElementById(name)
export const text=(name,value)=>{const el=get(name);if(el&&el.textContent!==String(value))el.textContent=value}
export const pct=(n,d)=>d?(100*n/d).toFixed(1)+'%':'—'
export const esc=v=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
export const btn=(label,cmd,ic='',cls='',attrs='')=>`<button type="button" class="btn ${cls}" data-do="${cmd}" ${attrs}>${ic?icon(ic,17):''}${label}</button>`
export const ib=(name,cmd,ic,cls='')=>btn('',cmd,ic,'square '+cls,`title="${name}" aria-label="${name}"`)
export const sel=(name,label,arr,val,cls='')=>`<label class="select ${cls}"><select id="${name}" aria-label="${label}">${arr.map(a=>{const [k,v]=Array.isArray(a)?a:[a,a];return `<option value="${k}" ${k==val?'selected':''}>${v}</option>`}).join('')}</select>${icon('ChevronDown',15)}</label>`
export const badge=status=>`<span class="pill ${status.toLowerCase().replaceAll(' ','-')}"><i></i>${status}</span>`
export const kv=items=>`<dl>${items.map(([label,v])=>`<div><dt>${label}</dt><dd>${v}</dd></div>`).join('')}</dl>`
export const logos=[
 ['#1972DC','<path d="M3 26 14 5h5L8 26zm8 0 9-17 9 17h-6l-3-6-3 6Z"/>'],
 ['#7652D8','<path d="m15 2 13 7-13 7L2 9Zm0 16 13-7v6l-13 7-13-7v-6Zm0 8 13-7v4l-13 7-13-7v-4Z"/>'],
 ['#ED7623',Array.from({length:8},(_,i)=>`<rect x="14" y="2" rx="1.5" width="4" height="10" transform="rotate(${45*i} 16 16)"/>`).join('')],
 ['#019880','<path d="M4 15V4h11v11zm13 0V4h11v11zM4 17h11v11H4zm13 11V17h11c0 6-5 11-11 11Z"/>'],
 ['#D64B86','<path d="M4 6h7v20H4zm17 0h7v20h-7zM13 2h6v12h-6zm0 16h6v12h-6Z"/>']
]
export function emblem(i,size=22){
 const [c,path]=logos[i%5]
 return `<svg class="emblem" aria-hidden="true" width="${size}" height="${size}" fill="${c}" viewBox="0 0 32 32">${i<5?path:`<text x="16" y="22" text-anchor="middle" font-family="Inter" font-weight="700" font-size="19">${bankName(i).at(-1)}</text>`}</svg>`
}
export const bname=i=>`<span class="bank-inline">${emblem(i,19)}${bankName(i)}</span>`
export const rates=[10,25,50,100,250,500,1000,2500,5000]
