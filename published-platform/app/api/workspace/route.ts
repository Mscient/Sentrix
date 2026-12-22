import { env } from 'cloudflare:workers'
import { getChatGPTUser, chatGPTSignInPath, chatGPTSignOutPath } from '../../chatgpt-auth'
import { workspace } from '../../../core/service.mjs'
export const dynamic='force-dynamic'
const send=(data:unknown,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store','Vary':'Cookie'}})
export async function POST(request:Request){
 if(!request.headers.get('content-type')?.startsWith('application/json')||request.headers.get('x-guard-request')!=='workspace'||request.headers.get('sec-fetch-site')==='cross-site')return send({error:'Use the dashboard to access this resource.'},403)
 const text=await request.text()
 if(text.length>4096)return send({error:'Request is too large.'},400)
 let body
 try{body=JSON.parse(text)}catch{return send({error:'Invalid action.'},400)}
 const identity=await getChatGPTUser()
 // The managed preview does not provide the hosted sign-in gateway. This branch is compiled out of production.
 const dev=import.meta.env.DEV && !identity && request.headers.get('x-guard-preview')==='local-demo'
 const user=identity || (dev?{userId:'preview-presenter',displayName:'Local preview'}:null)
 if(!user)return send({login:chatGPTSignInPath('/'),preview:!!import.meta.env.DEV},401)
 try{
  const result=await workspace(env.DB!,user,body,Date.now())
  return send({...result,logout:chatGPTSignOutPath('/'),preview:!!dev})
 }catch(e){
  const error=e as {status?:number,message?:string}
  if(error.status&&[400,401,403,409].includes(error.status))return send({error:error.message},error.status)
  return send({error:'The workspace could not sync. Retry in a moment.'},500)
 }
}
