// Ant Digital MaaS chat proxy for logged-in users. Each user fills in their
// own API key, stored per-user under XIAN_DATA/users/<uid>/ (700/600), never
// echoed back (status shows only a last-4 mask). The admin may fall back to
// the server key file when they have not saved their own; normal users never
// use the server/admin key.
import fs from 'node:fs'
import path from 'node:path'
import {origin,readSession,body as readBody} from './auth.mjs'
import {dataDir} from './store.mjs'
const hits=new Map()
function rateOk(uid){
 const now=Date.now(),list=(hits.get(uid)||[]).filter(t=>t>=now-60000)
 if(list.length>=20){hits.set(uid,list);return false}
 list.push(now);hits.set(uid,list);return true
}
const KEY_RE=/^[A-Za-z0-9._\-+/=]{8,256}$/
function userKeyFile(session){
 const uid=session?.userId
 if(!Number.isInteger(uid)||uid<0)return null
 const dir=path.join(dataDir,'users',String(uid))
 if(!dir.startsWith(path.join(dataDir,'users')+path.sep))return null
 return path.join(dir,'ant-maas-key.txt')
}
function readKeyFile(file){
 try{const v=fs.readFileSync(file,'utf8').trim();if(v)return v}catch{}
 return null
}
const serverKeyFile=()=>process.env.ANT_MAAS_KEY_FILE||'/home/ubuntu/white-dragon/private/ant-maas-key.txt'
// Returns {key,source:'own'|'server'} or null. Own key wins; only the admin
// falls back to the server key file.
function resolveKey(session){
 const file=userKeyFile(session),own=file&&readKeyFile(file)
 if(own)return {key:own,source:'own'}
 if(session.role==='admin'){
  const server=readKeyFile(serverKeyFile())
  if(server)return {key:server,source:'server'}
 }
 return null
}
const mask=key=>key.length>4?'••••'+key.slice(-4):'••••'
function keyStatus(session){
 const file=userKeyFile(session),own=file&&readKeyFile(file)
 if(own)return {saved:true,masked:mask(own),source:'own',fallback:false}
 if(session.role==='admin'){
  const server=readKeyFile(serverKeyFile())
  if(server)return {saved:false,masked:mask(server),source:'server',fallback:true}
 }
 return {saved:false,masked:null,source:null,fallback:false}
}
const base=()=>(process.env.ANT_MAAS_API_BASE||'https://maas-api.antdigital.com').replace(/\/+$/,'')
async function upstream(path2,options,key){
 let res
 try{
  res=await fetch(base()+path2,{...options,signal:AbortSignal.timeout(120000),
   headers:{Authorization:'Bearer '+key,'Content-Type':'application/json',...(options?.headers||{})}})
 }catch{return {error:'上游请求失败或超时，请稍后再试'}}
 let data=null
 try{data=await res.json()}catch{}
 if(!res.ok){
  const msg=data?.error?.message||data?.message||('上游返回 '+res.status)
  return {error:String(msg).slice(0,300)}
 }
 return {data}
}
function noKey(session,json){
 return session.role==='admin'
  ?json({error:'蚂蚁 MaaS key 未配置'},502)
  :json({error:'请先在上方填写你的蚂蚁 MaaS API Key 再使用'},400)
}
export async function ant(req,res,key2,json,deliver,here,path3){
 const session=readSession(req)
 if(key2==='/ant'||key2==='/ant/'){
  if(!session){res.writeHead(303,{Location:'/?login=1&to=/ant/'});return res.end()}
  return deliver(req,res,path3.join(here,'ant.html'))
 }
 if(key2==='/ant/app.js'||key2==='/ant/style.css'){
  if(!session)return json({},403)
  return deliver(req,res,path3.join(here,key2==='/ant/app.js'?'ant.js':'ant.css'))
 }
 if(key2==='/ant/api/key'&&req.method==='GET'){
  if(!session)return json({error:'请先登录'},401)
  if(req.headers['x-xian']!=='ant')return json({},403)
  return json(keyStatus(session))
 }
 if(key2==='/ant/api/key'&&req.method==='POST'){
  if(!session)return json({error:'请先登录'},401)
  if(req.headers.origin!==origin||req.headers['x-xian']!=='ant'||req.headers['content-type']!=='application/json')return json({},403)
  if(!rateOk(session.userId))return json({error:'请求太频繁，请稍后再试'},429)
  const data=await readBody(req,4096)
  const key=typeof data?.key==='string'?data.key.trim():''
  if(!KEY_RE.test(key))return json({error:'API Key 格式不正确'},400)
  const file=userKeyFile(session)
  if(!file)return json({error:'无法保存 API Key'},400)
  const dir=path.dirname(file)
  fs.mkdirSync(dir,{recursive:true,mode:0o700})
  fs.chmodSync(dir,0o700)
  fs.writeFileSync(file,key+'\n',{mode:0o600})
  fs.chmodSync(file,0o600)
  return json(keyStatus(session))
 }
 if((key2==='/ant/api/key/delete'&&req.method==='POST')||(key2==='/ant/api/key'&&req.method==='DELETE')){
  if(!session)return json({error:'请先登录'},401)
  if(req.headers.origin!==origin||req.headers['x-xian']!=='ant')return json({},403)
  if(req.method==='POST'&&req.headers['content-type']!=='application/json')return json({},403)
  if(!rateOk(session.userId))return json({error:'请求太频繁，请稍后再试'},429)
  if(req.method==='POST')await readBody(req,4096).catch(()=>null)
  const file=userKeyFile(session)
  if(file)fs.rmSync(file,{force:true})
  return json(keyStatus(session))
 }
 if(key2==='/ant/api/models'&&req.method==='GET'){
  if(!session)return json({error:'请先登录'},401)
  if(req.headers['x-xian']!=='ant')return json({},403)
  if(!rateOk(session.userId))return json({error:'请求太频繁，请稍后再试'},429)
  const resolved=resolveKey(session)
  if(!resolved)return noKey(session,json)
  const r=await upstream('/v1/models',{method:'GET'},resolved.key)
  if(r.error)return json({error:r.error},502)
  const models=(Array.isArray(r.data?.data)?r.data.data:[]).map(m=>m?.id).filter(v=>typeof v==='string'&&v)
  return json({models})
 }
 if(key2==='/ant/api/chat'&&req.method==='POST'){
  if(!session)return json({error:'请先登录'},401)
  if(req.headers.origin!==origin||req.headers['x-xian']!=='ant'||req.headers['content-type']!=='application/json')return json({},403)
  if(!rateOk(session.userId))return json({error:'请求太频繁，请稍后再试'},429)
  const data=await readBody(req,256*1024)
  const model=typeof data?.model==='string'?data.model.trim():''
  const messages=Array.isArray(data?.messages)?data.messages:[]
  const valid=model.length>=1&&model.length<=100&&messages.length>=1&&messages.length<=50&&
   messages.every(m=>['system','user','assistant'].includes(m?.role)&&typeof m.content==='string'&&m.content.length<=8000)
  if(!valid)return json({error:'模型或消息格式不正确'},400)
  const resolved=resolveKey(session)
  if(!resolved)return noKey(session,json)
  const r=await upstream('/v1/chat/completions',{method:'POST',
   body:JSON.stringify({model,messages:messages.map(m=>({role:m.role,content:m.content}))})},resolved.key)
  if(r.error)return json({error:r.error},502)
  const text=r.data?.choices?.[0]?.message?.content
  if(typeof text!=='string')return json({error:'上游未返回文本'},502)
  return json({text})
 }
 return json({},404)
}
