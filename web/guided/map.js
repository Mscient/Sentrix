import {get,icon,emblem,num} from './ui.js'
import {bankName} from '../../shared/simulation.js'

const palette={Posted:'#47e6be',Verify:'#ffbf54',Stopped:'#ff6078',Declined:'#ff6078',Link:'#c69bff'}
function linePoint(p,t){
 const [a,b,c]=p,u=1-t
 return [a[0]*u*u+2*u*t*b[0]+c[0]*t*t,a[1]*u*u+2*u*t*b[1]+c[1]*t*t]
}
function curve(a,b,turn){
 return [a,[(a[0]+b[0])*.5-(b[1]-a[1])*turn,(a[1]+b[1])*.5+(b[0]-a[0])*turn],b]
}
export class SwitchMap{
 constructor(run){
  this.run=run;this.particles=[];this.nodes=[];this.keys=[];this.activeTime=0;this.last=0;this.visible=true
  this.focus=-1;this.links=[];this.special=[];this.zoom=1
 }
 mount(){
  const host=get('space')
  if(!host)return
  this.host=host
  this.nodes=Array.from({length:this.run.count},(_,i)=>{
   const button=document.createElement('button')
   button.dataset.do='bank:'+i;button.className='bank-node'
   button.innerHTML=`<span class="round-logo">${emblem(i,28)}</span><span class="bank-label">${bankName(i)}</span><span class="node-rate"></span>`
   host.appendChild(button)
   return button
  })
  this.ctx=get('flow').getContext('2d')
  this.ro=new ResizeObserver(()=>this.resize());this.ro.observe(host);this.resize()
  this.motion=matchMedia('(prefers-reduced-motion: reduce)').matches
  this.start=performance.now()
  const draw=now=>{
   this.frame=requestAnimationFrame(draw)
   if(!this.host.isConnected||document.hidden||now-this.last<31)return
   if(this.run.playing)this.activeTime+=Math.min(now-this.last,65)
   this.last=now
   if(!this.run.playing&&!this.dirty)return
   this.paint()
  }
  this.frame=requestAnimationFrame(draw)
 }
 destroy(){cancelAnimationFrame(this.frame);this.ro?.disconnect();this.ctx=null;this.nodes=[]}
 resize(){
  const host=this.host,w=host.clientWidth,h=host.clientHeight,n=this.run.count
  if(!w||!h)return
  this.w=w;this.h=h
  const dense=n>8||(n>5&&w<530)
  host.classList.toggle('dense',dense)
  host.classList.toggle('packed',n>12)
  const target=this.ctx.canvas,ratio=Math.min(2,devicePixelRatio||1)
  target.width=Math.round(w*ratio);target.height=Math.round(h*ratio);this.ctx.setTransform(ratio,0,0,ratio,0,0)
  const center=[w/2,h*.464]
  this.center=center
  const rx=w/2-(dense?48:Math.max(52,w*.142))
  const ry=h/2-(dense?38:53)
  this.coords=this.nodes.map((node,i)=>{
   const angle=(i+.5)*2*Math.PI/n-Math.PI/2
   const x=center[0]+Math.cos(angle)*rx, y=(h*.46)+Math.sin(angle)*ry
   const pos=[x,y]
   if(n===5){
    const pairs=w<520?[[.22,.173],[.80,.53],[.5,.79],[.20,.53],[.78,.173]]:[[.245,.166],[.837,.52],[.5,.793],[.163,.52],[.755,.166]]
    const j=[0,4,1,2,3][i];pos[0]=w*pairs[j][0];pos[1]=h*pairs[j][1]
   }
   if(n===3){pos[0]=w*[.19,.81,.5][i];pos[1]=h*[.255,.255,.77][i]}
   if(n===4){pos[0]=w*[.22,.78,.78,.22][i];pos[1]=h*[.21,.21,.72,.72][i]}
   if(w<540&&n>=10){
    const half=Math.ceil(n/2),col=i<half?0:1
    pos[0]=w*(col?.825:.175)
    pos[1]=.065*h+((i%half)/((col?n-half:half)-1))*.83*h
   }
   node.style.left=pos[0]+'px';node.style.top=pos[1]+'px'
   return pos
  })
  this.tracks=this.coords.map(a=>[curve(a,center,.235),curve(center,a,.235)])
  this.dirty=true
  this.update()
 }
 update(){
  this.nodes.forEach((el,i)=>{
    const stat=this.run.bankRate[i]?.tps||0
    const v=el.lastElementChild,txt=num(stat)+' /s'
    if(v.textContent!==txt)v.textContent=txt
    el.title=bankName(i)+' · '+txt+' outbound'
  })
 }
 receive(e){
  if(!this.ctx)return
  const flagged=e.guard.status!=='Posted'
  const rate=this.run.target
  if(e.guard.created)this.links=e.guard.created.edges.map(a=>({from:a.from%this.run.count,to:a.to%this.run.count,end:this.activeTime+15500}))
  const key=e.scene||flagged
  if(!key&&rate>16&&(e.id*2654435761>>>0)/4294967296>16/rate)return
  if(flagged&&!e.scene&&rate>=100&&(e.id*3266489917>>>0)/4294967296>65/rate)return
  if(this.particles.length>120)this.particles.shift()
  this.particles.push({from:e.source,to:e.target,status:e.guard.status,start:this.activeTime+(e.id%47),scene:!!e.scene})
  if(e.scene)this.nodes[e.source]?.animate?.([{filter:'brightness(1.7)'},{filter:'none'}],{duration:700})
 }
 stroke(p,color,width=1){
  const c=this.ctx;c.strokeStyle=color;c.lineWidth=width
  c.beginPath();c.moveTo(...p[0]);c.quadraticCurveTo(...p[1],...p[2]);c.stroke()
 }
 pulse(track,t,color,r){
  const c=this.ctx
  const [x,y]=linePoint(track,t),[xx,yy]=linePoint(track,Math.max(0,t-.14))
  const fade=c.createLinearGradient(xx,yy,x,y)
  fade.addColorStop(0,color+'00');fade.addColorStop(1,color+'d6')
  c.beginPath();c.moveTo(xx,yy);c.lineTo(x,y);c.strokeStyle=fade;c.lineWidth=r*.93;c.stroke()
  c.fillStyle=color;c.shadowColor=color;c.shadowBlur=9;c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fill()
  c.shadowBlur=0;c.fillStyle='#ffffffbc';c.beginPath();c.arc(x,y,r*.44,0,Math.PI*2);c.fill()
 }
 paint(){
  const c=this.ctx
  if(!this.tracks)return
  this.dirty=false
  c.clearRect(0,0,this.w,this.h)
  for(const pair of this.tracks)for(const p of pair)this.stroke(p,this.tracks.length>8?'#37677c8c':'#45958fa6',1.3)
  this.links=this.links.filter(l=>l.end>this.activeTime)
  for(const l of this.links){
   const t=curve(this.coords[l.from],this.coords[l.to],.12)
   c.setLineDash([5,4]);this.stroke(t,palette.Link,2.3);c.setLineDash([])
   this.pulse(t,this.motion?.57:(this.activeTime%1500)/1500,palette.Link,4)
  }
  this.particles=this.particles.filter(p=>this.activeTime-p.start<1790)
  for(const p of this.particles){
   const age=this.activeTime-p.start
   if(age<0)continue
   const done=p.status==='Posted',inbound=age>890&&done
   if(!done&&age>=800)continue
   const t=this.motion?.25+(p.start%400)/800:done?(age%890)/890:age/1300
   this.pulse(this.tracks[inbound?p.to:p.from][inbound?1:0],t,palette[p.status],p.scene?5:done?2.6:3.8)
  }
 }
}
