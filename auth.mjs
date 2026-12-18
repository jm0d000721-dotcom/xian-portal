import {randomBytes,randomInt,timingSafeEqual,scrypt,createHmac} from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import {spawn} from 'node:child_process'
import {promisify} from 'node:util'
import {profiles,logged,cli,environment,accountsDir,ownProfileHome} from './profile.mjs'
import {dataDir,users,invites,accountCodes,bindings,userProfiles,emailCodes,randomCode} from './store.mjs'
const derive=promisify(scrypt)
const SCRYPT={N:65536,r:8,p:1,maxmem:96*1024**2}
export const origin=process.env.PUBLIC_ORIGIN||'https://chatgpt.baba.lat'
const dev=/^http:\/\/127\.0\.0\.1:\d+$/.test(origin)
if(!dev&&(!origin.startsWith('https://')||new URL(origin).origin!==origin))throw Error('需要填写 HTTPS 源地址，末尾不要加斜线')
const sessionCookie=dev?'xian_local':'__Host-xian'
const admin=JSON.parse(fs.readFileSync(new URL('./secure/admin.json',import.meta.url)))
const sessions=new Map(),fails=new Map(),pendingLogins=new Map()
let running=0
const TTL=8*3600*1000
setInterval(()=>{
 for(const [key,v] of sessions)if(v.until<Date.now())sessions.delete(key)
 for(const [key,v] of fails)if(v.until<Date.now())fails.delete(key)
 for(const [key,v] of pendingLogins)if(v.until<Date.now()){try{v.child.kill()}catch{}pendingLogins.delete(key)}
},60000).unref()
const cookie=(key,ttl)=>sessionCookie+'='+key+'; Path=/; HttpOnly; SameSite=Lax; Max-Age='+ttl+(dev?'':'; Secure')
function sessionId(req){
 const item=(req.headers.cookie||'').split(';').map(x=>x.trim()).find(s=>s.startsWith(sessionCookie+'='))
 return item?.slice(sessionCookie.length+1)
}
export function readSession(req){
 const s=sessions.get(sessionId(req))
 return s?.until>Date.now()?s:null
}
export function accessibleProfiles(s){
 if(!s)return []
 if(s.role==='admin')return profiles().map(p=>({...p,kind:'shared'}))
 const bound=new Set(bindings.forUser(s.userId))
 const shared=profiles().filter(p=>bound.has(p.id)).map(p=>({...p,kind:'shared'}))
 const own=userProfiles.forUser(s.userId).map(p=>({id:p.id,label:p.label,home:p.home,kind:'own'}))
 return [...own,...shared]
}
export function activeProfile(s){
 const list=accessibleProfiles(s)
 return list.find(p=>p.id===s?.active)||list[0]||null
}
// Email verification is opt-in: only ENABLE_EMAIL_VERIFY=1 forces email+code
// at registration. With it off, registration behaves exactly as before and
// /portal/email-code is disabled, so this can deploy before DNS/key are ready.
export const emailVerifyEnabled=()=>process.env.ENABLE_EMAIL_VERIFY==='1'
function response(s){
 if(!s)return {user:null,emailVerify:emailVerifyEnabled()}
 return {user:s.user,role:s.role,emailVerify:emailVerifyEnabled(),active:activeProfile(s)?.id||null,
  profiles:accessibleProfiles(s).map(({id,label,kind})=>({id,label,kind}))}
}
export async function body(req,limit){
 const parts=[];let sum=0
 for await(const piece of req){if((sum+=piece.length)>limit)throw Error('too large');parts.push(piece)}
 return JSON.parse(Buffer.concat(parts).toString())
}
async function hashPassword(password){
 const salt=randomBytes(16)
 const hash=await derive(password,salt,64,SCRYPT)
 return {salt:salt.toString('base64'),hash:hash.toString('base64')}
}
async function verify(password,saltB64,hashB64){
 const result=await derive(password,Buffer.from(saltB64,'base64'),64,SCRYPT)
 const expected=Buffer.from(hashB64,'base64')
 return result.length===expected.length&&timingSafeEqual(result,expected)
}
function startSession(req,res,identity){
 sessions.delete(sessionId(req))
 const id=randomBytes(32).toString('hex')
 const s={...identity,until:Date.now()+TTL}
 s.active=activeProfile(s)?.id||null
 sessions.set(id,s)
 res.setHeader('Set-Cookie',cookie(id,TTL/1000))
 return s
}
const USERNAME=/^[A-Za-z0-9_\u4e00-\u9fff-]{2,32}$/
const CODE=/^[A-Za-z0-9-]{4,64}$/
const EMAIL=/^[^@\s]+@[^@\s]+\.[^@\s]+$/
// --- email verification codes (Resend) ---
const CODE_TTL=10*60000,CODE_MAX_ATTEMPTS=5
const SEND_COOLDOWN=60000,SEND_MAX_PER_HOUR=5,SEND_MAX_IP_PER_HOUR=20
let emailSecret
function codeHash(email,code){
 if(!emailSecret){
  const file=path.join(dataDir,'email-code-secret')
  try{emailSecret=fs.readFileSync(file,'utf8').trim()}catch{
   emailSecret=randomBytes(32).toString('hex')
   try{fs.writeFileSync(file,emailSecret,{mode:0o600,flag:'wx'})}
   catch{emailSecret=fs.readFileSync(file,'utf8').trim()}
  }
 }
 return createHmac('sha256',emailSecret).update(email+':'+code).digest('hex')
}
function resendKey(){
 const keyFile=process.env.RESEND_API_KEY_FILE||'/home/ubuntu/white-dragon/private/resend-key.txt'
 let key
 try{key=fs.readFileSync(keyFile,'utf8').trim()}catch{throw Error('邮件服务未配置')}
 if(!key)throw Error('邮件服务未配置')
 return key
}
async function sendEmailCode(email,code,key){
 const base=(process.env.RESEND_API_BASE||'https://api.resend.com').replace(/\/+$/,'')
 const from=process.env.RESEND_FROM||'noreply@chatgpt.baba.lat'
 let res
 try{
  res=await fetch(base+'/emails',{method:'POST',signal:AbortSignal.timeout(10000),
   headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},
   body:JSON.stringify({from,to:[email],subject:'云水间注册验证码',
    text:'你的云水间注册验证码是 '+code+'，10 分钟内有效，请勿转发给他人。如非本人操作，请忽略这封邮件。',
    html:'<p>你的云水间注册验证码是 <b style="font-size:20px;letter-spacing:2px">'+code+'</b>，10 分钟内有效，请勿转发给他人。</p><p>如非本人操作，请忽略这封邮件。</p>'})})
 }catch{throw Error('验证码发送失败，请稍后再试')}
 if(!res.ok)throw Error('验证码发送失败，请稍后再试')
}
// Returns the active code row when `code` matches; otherwise {error} and the
// attempt is counted. Does not consume: the caller consumes atomically only
// once every other registration check has passed, so a wrong code (or a
// failed invite consume) never burns the other credential first.
function checkEmailCode(email,code){
 const row=emailCodes.active(email)
 if(!row||row.expires_at<Date.now())return {error:'验证码无效或已过期，请重新获取'}
 if(row.attempts>=CODE_MAX_ATTEMPTS){emailCodes.invalidate(row.id);return {error:'验证码尝试次数过多，请重新获取'}}
 const expected=Buffer.from(row.code_hash,'hex'),actual=Buffer.from(codeHash(email,code),'hex')
 if(expected.length!==actual.length||!timingSafeEqual(expected,actual)){
  if(emailCodes.bumpAttempt(row.id)>=CODE_MAX_ATTEMPTS)emailCodes.invalidate(row.id)
  return {error:'验证码不正确'}
 }
 return {row}
}
function deviceLogin(home,cfg){
 fs.mkdirSync(path.join(home,'codex'),{recursive:true,mode:0o700})
 const child=spawn(process.execPath,[cli,'login','--device-auth'],{env:environment(home,cfg),windowsHide:true,stdio:['ignore','pipe','pipe']})
 const state={child,url:'',code:'',done:false,ok:false,until:Date.now()+15*60000,buf:''}
 const onData=d=>{
  state.buf=(state.buf+d.toString()).slice(-4000)
  const url=state.buf.match(/https:\/\/[^\s'"]+/)
  const code=state.buf.match(/\b[A-Z0-9]{4}-[A-Z0-9]{4,}\b/)
  if(url)state.url=url[0]
  if(code)state.code=code[0]
 }
 child.stdout.on('data',onData);child.stderr.on('data',onData)
 child.on('error',()=>{state.done=true})
 child.on('close',code=>{state.done=true;state.ok=code===0})
 return state
}
const sleep=ms=>new Promise(r=>setTimeout(r,ms))
export async function portal(req,res,route,json,cfg){
 let s=readSession(req)
 if(route==='/portal/session'&&req.method==='GET')return json(response(s))
 if(route==='/portal/verify'&&req.method==='GET'){
  if(s)res.setHeader('X-Xian-User',s.user)
  return json({},s?200:401)
 }
 if(route==='/portal/accounts/status'&&req.method==='GET'){
  if(!s)return json({},401)
  const id=new URL(req.url,origin).searchParams.get('id')||''
  const p=accessibleProfiles(s).find(a=>a.id===id)
  if(!p)return json({},404)
  const pending=pendingLogins.get(id)
  const isLogged=logged(p.home,cfg)
  if(isLogged&&pending){try{pending.child.kill()}catch{}pendingLogins.delete(id)}
  return json({id,logged:isLogged,pending:!!pending&&!pending.done,url:pending?.url||'',code:pending?.code||''})
 }
 if(req.method!=='POST'||req.headers.origin!==origin||req.headers['content-type']!=='application/json'||req.headers['x-xian']!=='portal')return json({},403)
 const data=await body(req,4096)
 if(route==='/portal/logout'){
  sessions.delete(sessionId(req));res.setHeader('Set-Cookie',cookie('',0));return json({})
 }
 if(route==='/portal/email-code'){
  if(!emailVerifyEnabled())return json({error:'邮箱验证码未开启'},404)
  const email=typeof data.email==='string'?data.email.trim().toLowerCase():''
  if(email.length>128||!EMAIL.test(email))return json({error:'邮箱格式不合法'},400)
  const ip=req.headers['x-real-ip']||req.socket.remoteAddress||''
  const hourAgo=Date.now()-3600000
  // Same response whether or not the email is already registered: never
  // check the users table here, so this endpoint cannot enumerate accounts.
  if(Date.now()-emailCodes.lastAt(email)<SEND_COOLDOWN
   ||emailCodes.countSince(email,hourAgo)>=SEND_MAX_PER_HOUR
   ||emailCodes.countIpSince(ip,hourAgo)>=SEND_MAX_IP_PER_HOUR)
   return json({error:'发送太频繁，请稍后再试'},429)
  let key
  try{key=resendKey()}catch(e){return json({error:e.message},502)}
  const code=String(randomInt(0,1000000)).padStart(6,'0')
  const id=emailCodes.add(email,codeHash(email,code),CODE_TTL,ip)
  try{await sendEmailCode(email,code,key)}
  catch(e){emailCodes.invalidate(id);return json({error:e.message},502)}
  return json({ok:true,cooldown:SEND_COOLDOWN/1000})
 }
 if(route==='/portal/register'){
  const {username,password,invite,email,emailCode}=data
  const verify=emailVerifyEnabled()
  if(typeof username!=='string'||!USERNAME.test(username)||username.toLowerCase()===admin.username.toLowerCase())return json({error:'用户名不合法'},400)
  if(typeof password!=='string'||password.length<8||password.length>256)return json({error:'密码至少 8 位'},400)
  if(typeof invite!=='string'||!invite)return json({error:'需要邀请码'},400)
  if(verify){
   if(typeof email!=='string'||email.trim().length>128||!EMAIL.test(email.trim()))return json({error:'请填写合法邮箱'},400)
   if(typeof emailCode!=='string'||!/^\d{6}$/.test(emailCode.trim()))return json({error:'请填写 6 位邮箱验证码'},400)
  }else if(email!==undefined&&email!==''&&(typeof email!=='string'||!EMAIL.test(email)))return json({error:'邮箱格式不合法'},400)
  if(users.byName(username))return json({error:'用户名已被注册'},409)
  const inv=invites.get(invite.trim())
  if(!inv||inv.used_by||inv.revoked||(inv.expires_at&&inv.expires_at<Date.now()))return json({error:'邀请码无效或已使用'},400)
  // Verify the email code before consuming anything: a wrong code must not
  // burn the invite. The code itself is consumed atomically below, just
  // before the invite, so a code race cannot burn an invite either.
  const normEmail=verify?email.trim().toLowerCase():email
  let codeRow=null
  if(verify){
   const checked=checkEmailCode(normEmail,emailCode.trim())
   if(checked.error)return json({error:checked.error},400)
   codeRow=checked.row
  }
  if(running>=2)return json({},429)
  running++
  try{
   const {salt,hash}=await hashPassword(password)
   if(verify&&!emailCodes.consume(codeRow.id))return json({error:'验证码无效或已过期，请重新获取'},400)
   if(!invites.consume(invite.trim(),username))return json({error:'邀请码无效或已使用'},400)
   try{users.create(username,normEmail||null,salt,hash,verify?1:0)}catch{return json({error:'用户名已被注册'},409)}
  }finally{running--}
  const u=users.byName(username)
  s=startSession(req,res,{user:u.username,userId:u.id,role:'user'})
  return json(response(s))
 }
 if(route==='/portal/login'){
  const addr=req.headers['x-real-ip']||req.socket.remoteAddress
  let limit=fails.get(addr)
  if(!limit||limit.until<Date.now()){limit={attempts:0,until:Date.now()+300000};fails.set(addr,limit)}
  if(limit.attempts>=6||running>=2)return json({},429)
  limit.attempts++
  if(typeof data.password!=='string'||data.password.length>256)return json({},401)
  running++
  let identity=null
  try{
   if(data.username===admin.username){
    if(await verify(data.password,admin.salt,admin.hash))identity={user:admin.username,userId:0,role:'admin'}
   }else if(typeof data.username==='string'){
    const u=users.byName(data.username)
    if(u&&await verify(data.password,u.pass_salt,u.pass_hash))identity={user:u.username,userId:u.id,role:u.role||'user'}
   }
  }finally{running--}
  if(!identity)return json({},401)
  fails.delete(addr)
  s=startSession(req,res,identity)
  return json(response(s))
 }
 if(!s)return json({},401)
 if(route.startsWith('/portal/admin/')&&s.role!=='admin')return json({error:'仅管理员可用'},403)
 if(route==='/portal/select'){
  const p=accessibleProfiles(s).find(a=>a.id===data.id)
  if(!p||(!logged(p.home,cfg)&&p.id!=='default'))return json({},409)
  s.active=p.id
  return json(response(s))
 }
 if(route==='/portal/bind'){
  if(s.role==='admin')return json({error:'管理员无需绑定'},400)
  if(typeof data.code!=='string'||!data.code.trim())return json({error:'请输入账号代码'},400)
  const rec=accountCodes.byCode(data.code.trim())
  if(!rec||!profiles().some(p=>p.id===rec.profile_id))return json({error:'代码无效'},400)
  bindings.add(s.userId,rec.profile_id)
  if(!s.active)s.active=rec.profile_id
  return json(response(s))
 }
 if(route==='/portal/accounts/add'){
  const label=typeof data.label==='string'?data.label.trim().slice(0,24):''
  if(!label)return json({error:'请填写账号名称'},400)
  const shared=s.role==='admin'&&data.scope==='shared'
  let id,home
  if(shared){
   id='s'+randomBytes(6).toString('hex')
   home=path.join(accountsDir,id)
   fs.mkdirSync(path.join(home,'codex'),{recursive:true,mode:0o700})
   fs.writeFileSync(path.join(home,'label.json'),JSON.stringify({label}),{mode:0o600})
  }else{
   id='u'+s.userId+'-'+randomBytes(6).toString('hex')
   home=ownProfileHome(dataDir,s.userId,id)
   fs.mkdirSync(path.join(home,'codex'),{recursive:true,mode:0o700})
   userProfiles.add(id,s.userId,label,home)
  }
  const state=deviceLogin(home,cfg)
  pendingLogins.set(id,state)
  for(let i=0;i<50&&!state.code&&!state.done;i++)await sleep(100)
  if(!s.active)s.active=id
  return json({id,label,url:state.url,code:state.code,pending:!state.done})
 }
 if(route==='/portal/admin/invites/create'){
  const days=Number(data.days)||0
  const code=typeof data.code==='string'&&data.code.trim()?data.code.trim():randomCode('XIAN-')
  if(!CODE.test(code))return json({error:'邀请码格式不合法'},400)
  try{invites.create(code,s.user,days>0?Math.min(days,3650):0)}catch{return json({error:'邀请码已存在'},409)}
  return json({code,invites:invites.list()})
 }
 if(route==='/portal/admin/invites/revoke'){
  invites.revoke(String(data.code||''))
  return json({invites:invites.list()})
 }
 if(route==='/portal/admin/overview'){
  return json({invites:invites.list(),users:users.list(),
   shared:profiles().map(p=>({id:p.id,label:p.label,code:accountCodes.byProfile(p.id)?.code||''}))})
 }
 if(route==='/portal/admin/account-code'){
  const p=profiles().find(a=>a.id===data.profileId)
  if(!p)return json({error:'账号不存在'},404)
  const code=typeof data.code==='string'&&data.code.trim()?data.code.trim():randomCode('GPT-')
  if(!CODE.test(code))return json({error:'代码格式不合法'},400)
  const existing=accountCodes.byCode(code)
  if(existing&&existing.profile_id!==p.id)return json({error:'该代码已被其他账号使用'},409)
  try{accountCodes.set(p.id,code)}catch{return json({error:'该代码已被其他账号使用'},409)}
  return json({profileId:p.id,code})
 }
 return json({},404)
}
