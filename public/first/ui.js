import {paths} from './icons.js'
export const icon=(i,n=18)=>i?`<svg width="${n}" height="${n}" class="icon" viewBox="0 0 24 24" aria-hidden="true">${paths[i]||''}</svg>`:''
export const esc = value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
export const tone = risk=>({High:'red',Medium:'amber',Low:'green',Open:'blue','In review':'amber','Closed':'green'}[risk]||'neutral')
export const badge = (text,color=tone(text),dot=true)=>`<span class="badge ${color}">${dot?'<i></i>':''}${text}</span>`
export function btn(label,action,ic='',style='',extra=''){
 return `<button type="button" data-act="${action}" class="btn ${style}" ${extra}>${icon(ic)}${label}</button>`
}
export function ib(label,action,ic,extra=''){
 return `<button type="button" class="iconbtn" aria-label="${label}" title="${label}" data-act="${action}" ${extra}>${icon(ic,19)}</button>`
}
export const tile=(ic,col='green')=>`<span class="tile ${col}">${icon(ic,20)}</span>`
export const title=(name,sub,actions='',extra='')=>`<div class="page-head"><div><div class="heading"><h1>${name}</h1>${extra}</div><p>${sub}</p></div>${actions?`<div class="actions">${actions}</div>`:''}</div>`
export const cardHead=(ic,name,right='',color='green')=>`<div class="card-head"><div class="row">${tile(ic,color)}<h2>${name}</h2></div>${right}</div>`
export const kv=rows=>`<dl class="kv">${rows.map(([label,val])=>`<div><dt>${label}</dt><dd>${val}</dd></div>`).join('')}</dl>`
export const note=(text,col='neutral',ic='Info')=>`<div class="note ${col}">${icon(ic,19)}<div>${text}</div></div>`
export const mono=x=>`<span class="mono">${x}</span>`
export function choose(key,values,selected,label,ic='',cls=''){
 return `<label class="select ${cls}">${icon(ic,17)}<select aria-label="${label}" data-choice="${key}">${values.map(v=>{
  const [value,text]=Array.isArray(v)?v:[v,v]
  return `<option value="${value}" ${selected==value?'selected':''}>${text}</option>`
 }).join('')}</select>${icon('ChevronDown',16)}</label>`
}
export function tabs(key,values,active,label=key){
 return `<div class="tabs" role="group" aria-label="${label}">${values.map(v=>{
 const [id,text]=Array.isArray(v)?v:[v,v]
 return `<button type="button" data-act="tab:${key}:${id}" aria-pressed="${active===id}">${text}</button>`
 }).join('')}</div>`
}
export const simpleTable=(heads,rows,cls='')=>`<div class="table-wrap"><table class="${cls}"><thead><tr>${heads.map(h=>`<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map(row=>`<tr>${row.map(c=>`<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`
export const logRow = (ts,a,b)=>`<div class="entry"><time>${ts}</time><strong>${a}</strong><span>${b}</span></div>`
