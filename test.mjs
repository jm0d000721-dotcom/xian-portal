import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import {tmpdir} from 'node:os'
import {once} from 'node:events'
import {spawn,spawnSync} from 'node:child_process'
import assert from 'node:assert/strict'
import {randomBytes} from 'node:crypto'
import {fileURLToPath} from 'node:url'
const tmp=fs.mkdtempSync(path.join(tmpdir(),'xian-portal-'))
const origin='http://127.0.0.1:31947',root=fileURLToPath(new URL('.',import.meta.url))
const pass=process.argv.includes('--stdin')?fs.readFileSync(0,'utf8'):randomBytes(20).toString('hex')
let child,mock,antMock
try{
 const dir=path.join(tmp,'site')
 fs.mkdirSync(dir);fs.mkdirSync(path.join(dir,'secure'))
 for(const f of ['adapter.mjs','auth.mjs','server.mjs','profile.mjs','store.mjs','video.mjs','admin.mjs','index.html','qq.html','ant.mjs','ant.html','ant.js','ant.css','home','chat','xian-sw.js'])fs.cpSync(path.join(root,f),path.join(dir,f),{recursive:true})
 if(process.argv.includes('--stdin'))fs.copyFileSync(path.join(root,'secure/admin.json'),path.join(dir,'secure/admin.json'))
 else assert.equal(spawnSync(process.execPath,['admin.mjs'],{cwd:dir,input:pass}).status,0)
 const main=path.join(tmp,'bot/private'),alt=path.join(dir,'secure/profiles/second')
 for(const d of [main,alt]){
 fs.mkdirSync(path.join(d,'codex/generated_images/folder'),{recursive:true})
 fs.writeFileSync(path.join(d,'codex/generated_images/folder/output.png'),d===main?'AAA':'BBB')
 }
 fs.writeFileSync(path.join(alt,'label.json'),JSON.stringify({label:'模拟副号'}))
 fs.mkdirSync(path.join(main,'videos'))
 fs.writeFileSync(path.join(main,'videos/one.mp4'),'0123456789')
 fs.writeFileSync(path.join(main,'config.json'),'{}')
 const stub=path.join(tmp,'stub.cjs')
 for(const d of [main,alt])fs.writeFileSync(path.join(d,'codex/auth.json'),'{}')
 fs.writeFileSync(stub,`const fs=require('node:fs'),path=require('node:path'),a=process.argv,home=process.env.CODEX_HOME
 if(a[2]==='login'&&a[3]==='--device-auth'){console.log('Open https://auth.example.test/device and enter ABCD-1234');fs.mkdirSync(home,{recursive:true});fs.writeFileSync(path.join(home,'auth.json'),'{}')}
 else if(a[2]==='login')console.log(fs.existsSync(path.join(home,'auth.json'))?'Logged in using ChatGPT':'Not logged in')
 else if(a[2]==='debug')console.log(JSON.stringify({models:[{slug:'sample'},{slug:'sample-two'}]}))
 else{fs.writeFileSync(path.join(home,'last-args.txt'),a.join(' '));fs.writeFileSync(a[a.indexOf('-o')+1],home.includes('second')?'second':home.includes('users')?'own':'main')}`)
 const antCalls=[],antKeyFile=path.join(tmp,'ant-maas-key.txt')
 antMock=http.createServer((req,res)=>{
  let raw='';req.on('data',c=>raw+=c);req.on('end',()=>{
   antCalls.push({url:req.url,auth:req.headers.authorization,payload:raw?JSON.parse(raw):null})
   res.writeHead(200,{'Content-Type':'application/json'})
   res.end(JSON.stringify(req.url==='/v1/models'
    ?{data:[{id:'Ling-3.2-flash'},{id:'DeepSeek-V4.1-Flash-1214'}]}
    :{choices:[{message:{content:'蚂蚁回复'}}]}))
  })
 })
 await new Promise(r=>antMock.listen(0,'127.0.0.1',r))
 const serverEnv={...process.env,BOT_ROOT:path.join(tmp,'bot'),XIAN_ACCOUNTS:path.dirname(alt),XIAN_DATA:path.join(tmp,'data'),ENABLE_CHAT:'1',PORT:'31947',PUBLIC_ORIGIN:origin,CODEX_JS:stub,ENABLE_EMAIL_VERIFY:'0',
  ANT_MAAS_API_BASE:'http://127.0.0.1:'+antMock.address().port,ANT_MAAS_KEY_FILE:antKeyFile}
 child=spawn(process.execPath,['server.mjs'],{cwd:dir,env:serverEnv,stdio:['ignore','pipe','inherit']})
 await once(child.stdout,'data')
 const get=(route,cookie='',id='default',extra={})=>fetch(origin+route,{headers:{Cookie:cookie,'X-Xian-Account':id,...extra},redirect:'manual'})
 const post=(route,data,cookie='',id='default',from=origin)=>fetch(origin+route,{method:'POST',headers:{Cookie:cookie,Origin:from,'X-Xian':route.startsWith('/portal')?'portal':route.startsWith('/ant')?'ant':'chat','X-Xian-Account':id,'Content-Type':'application/json'},body:JSON.stringify(data)})
 for(const f of ['/','/home/portrait.png','/home/app.webmanifest','/home/Xian.url','/home/icon.png','/xian-sw.js'])assert.equal((await get(f)).status,200)
 assert.equal((await get('/secure/admin.json')).status,404)
 // email verification off: session says so, email-code endpoint disabled,
 // registration below (alice with email, bob without) is the old flow
 assert.equal((await(await get('/portal/session')).json()).emailVerify,false)
 assert.equal((await post('/portal/email-code',{email:'alice@example.test'})).status,404)
 assert.equal((await get('/portal/verify')).status,401)
 assert.equal((await get('/chat/api/works')).status,401)
 assert.equal((await post('/portal/login',{username:'Nene',password:'invalid'})).status,401)
 async function login(){
 const r=await post('/portal/login',{username:'Nene',password:pass})
 assert.equal(r.status,200)
 assert.match(r.headers.get('set-cookie'),/HttpOnly/)
 assert.equal((await r.json()).profiles.length,2)
 return r.headers.get('set-cookie').split(';')[0]
 }
 const a=await login(),b=await login()
 assert.equal((await get('/portal/verify',a)).headers.get('X-Xian-User'),'Nene')
 for(const f of ['/chat/','/chat/style.css','/chat/app.js'])assert.equal((await get(f,a)).status,200)
 assert.equal((await post('/portal/select',{id:'second'},a,'default','https://example.org')).status,403)
 assert.equal((await post('/portal/select',{id:'../'},a)).status,409)
 const works=await(await get('/chat/api/works',a)).json()
 assert.equal(works.length,2)
 const video='/chat/'+works.find(i=>i.type==='video').url
 const range=await get(video,a,'default',{range:'bytes=2-5'})
 assert.equal(range.status,206);assert.equal(await range.text(),'2345')
 assert.equal((await get(video,a,'default',{range:'bytes=50-'})).status,416)
 const ask=async(c,id)=>(await(await post('/chat/api/message',{mode:'chat',text:'ok',history:[]},c,id)).json()).text
 assert.equal(await ask(a,'default'),'main')
 assert.equal((await post('/portal/select',{id:'second'},a)).status,200)
 assert.equal((await get('/chat/api/works',a)).status,409)
 assert.equal((await get(video,a,'second')).status,404)
 assert.equal((await(await get('/chat/api/works',a,'second')).json()).length,1)
 assert.equal(await ask(a,'second'),'second')
 assert.equal(await ask(b,'default'),'main')
 // model switching: available cache is still empty (no /chat/api/info yet),
 // a chosen non-default model must catalog on the spot and reach the CLI -m
 const switched=await post('/chat/api/message',{mode:'chat',text:'ok',model:'sample-two',history:[]},b,'default')
 assert.equal(switched.status,200);assert.equal((await switched.json()).text,'main')
 assert.match(fs.readFileSync(path.join(main,'codex/last-args.txt'),'utf8'),/-m sample-two/)
 // frontend: model reload button, retry + localStorage persistence wired up
 assert.match(await(await get('/chat/',b)).text(),/id="modelReload"/)
 const chatJs=await(await get('/chat/app.js',b)).text()
 assert.match(chatJs,/xian\.model\./);assert.match(chatJs,/localStorage\.setItem\(modelKey\(\)/)
 assert.match(chatJs,/attempt>=1/);assert.match(chatJs,/defaultModel/)
 console.log('PASS · model switch with cold cache reaches CLI -m, frontend retry/persistence present')
 assert.equal((await post('/portal/logout',{},a)).status,200)
 assert.equal((await get('/chat/api/works',a)).status,401)

 // ---- multi-user: invites, registration, /qq gate, account codes, own accounts ----
 const adminCookie=b
 assert.equal((await get('/qq/',adminCookie)).status,200)
 assert.equal((await get('/qq/')).status,303)
 const inv=await post('/portal/admin/invites/create',{code:'TEST-INVITE-1',days:7},adminCookie)
 assert.equal(inv.status,200)
 assert.equal((await post('/portal/register',{username:'alice',password:'alice-pass-1'})).status,400)
 assert.equal((await post('/portal/register',{username:'alice',password:'alice-pass-1',invite:'WRONG'})).status,400)
 const reg=await post('/portal/register',{username:'alice',password:'alice-pass-1',invite:'TEST-INVITE-1',email:'alice@example.test'})
 assert.equal(reg.status,200)
 const alice=reg.headers.get('set-cookie').split(';')[0]
 const aliceSession=await reg.json()
 assert.equal(aliceSession.role,'user');assert.equal(aliceSession.profiles.length,0)
 assert.equal((await post('/portal/register',{username:'bob',password:'bob-pass-123',invite:'TEST-INVITE-1'})).status,400)
 assert.equal((await post('/portal/admin/invites/create',{code:'X2'},alice)).status,403)
 assert.equal((await post('/portal/admin/overview',{},alice)).status,403)
 assert.equal((await get('/qq/',alice)).status,403)
 // ---- ant MaaS: any logged-in user, own API key, admin server-key fallback ----
 assert.equal((await get('/ant/',adminCookie)).status,200)
 const antAnon=await get('/ant/')
 assert.equal(antAnon.status,303);assert.equal(antAnon.headers.get('location'),'/?login=1&to=/ant/')
 assert.equal((await get('/ant/',alice)).status,200)
 assert.equal((await get('/ant/app.js',alice)).status,200)
 assert.equal((await get('/ant/app.js')).status,403)
 const antChat={model:'Ling-3.2-flash',messages:[{role:'user',content:'你好'}]}
 assert.equal((await post('/ant/api/chat',antChat)).status,401)
 // normal user without a key gets a fill-in prompt, never the admin/server key
 const aliceNoKey=await post('/ant/api/chat',antChat,alice)
 assert.equal(aliceNoKey.status,400);assert.match((await aliceNoKey.json()).error,/填写.*API Key/)
 assert.equal((await get('/ant/api/models',alice,'default',{'X-Xian':'ant'})).status,400)
 const aliceKey0=await(await get('/ant/api/key',alice,'default',{'X-Xian':'ant'})).json()
 assert.equal(aliceKey0.saved,false);assert.equal(aliceKey0.masked,null)
 // admin without own key and without server key file: 502 未配置
 const antNoKey=await post('/ant/api/chat',antChat,adminCookie)
 assert.equal(antNoKey.status,502);assert.match((await antNoKey.json()).error,/未配置/)
 assert.equal((await get('/ant/api/models',adminCookie,'default',{'X-Xian':'ant'})).status,502)
 // save validation, mask-only status, per-user file perms
 assert.equal((await post('/ant/api/key',{key:'short'},alice)).status,400)
 assert.equal((await post('/ant/api/key',{key:'has space in it!!'},alice)).status,400)
 const aliceSave=await post('/ant/api/key',{key:'alice-ant-key-1111'},alice)
 assert.equal(aliceSave.status,200)
 const aliceSaveBody=await aliceSave.text()
 assert.ok(!aliceSaveBody.includes('alice-ant-key-1111'))
 assert.equal(JSON.parse(aliceSaveBody).masked,'••••1111')
 const aliceStatus=await(await get('/ant/api/key',alice,'default',{'X-Xian':'ant'})).text()
 assert.ok(!aliceStatus.includes('alice-ant-key-1111'))
 assert.equal(JSON.parse(aliceStatus).saved,true)
 const userDb=new DatabaseSync(path.join(tmp,'data/xian.sqlite'),{readOnly:true})
 const aliceId=userDb.prepare("SELECT id FROM users WHERE username='alice'").get().id
 userDb.close()
 const aliceKeyPath=path.join(tmp,'data/users',String(aliceId),'ant-maas-key.txt')
 assert.equal(fs.statSync(aliceKeyPath).mode&0o777,0o600)
 assert.equal(fs.statSync(path.dirname(aliceKeyPath)).mode&0o777,0o700)
 const antOk=await post('/ant/api/chat',antChat,alice)
 assert.equal(antOk.status,200);assert.equal((await antOk.json()).text,'蚂蚁回复')
 assert.equal(antCalls.at(-1).url,'/v1/chat/completions')
 assert.equal(antCalls.at(-1).auth,'Bearer alice-ant-key-1111')
 assert.equal(antCalls.at(-1).payload.model,'Ling-3.2-flash')
 const antModels=await get('/ant/api/models',alice,'default',{'X-Xian':'ant'})
 assert.equal(antModels.status,200)
 assert.deepEqual((await antModels.json()).models,['Ling-3.2-flash','DeepSeek-V4.1-Flash-1214'])
 assert.equal(antCalls.at(-1).auth,'Bearer alice-ant-key-1111')
 // delete: key gone, chat prompts again
 const aliceDel=await post('/ant/api/key/delete',{},alice)
 assert.equal(aliceDel.status,200);assert.equal((await aliceDel.json()).saved,false)
 assert.equal(fs.existsSync(aliceKeyPath),false)
 assert.equal((await post('/ant/api/chat',antChat,alice)).status,400)
 console.log('PASS · ant MaaS user key save/mask/delete, no-key prompt, mock chat + models')
 // unbound shared account cannot be selected or used
 assert.equal((await post('/portal/select',{id:'default'},alice)).status,409)
 assert.equal((await get('/chat/api/info',alice,'default')).status,200)
 assert.equal((await(await get('/chat/api/info',alice,'default')).json()).ready,false)
 // admin sets unique account codes
 assert.equal((await post('/portal/admin/account-code',{profileId:'default',code:'SHARE-MAIN'},adminCookie)).status,200)
 assert.equal((await post('/portal/admin/account-code',{profileId:'second',code:'SHARE-MAIN'},adminCookie)).status,409)
 assert.equal((await post('/portal/admin/account-code',{profileId:'second',code:'SHARE-SECOND'},adminCookie)).status,200)
 assert.equal((await post('/portal/bind',{code:'NOPE'},alice)).status,400)
 const bound=await post('/portal/bind',{code:'share-main'},alice)
 assert.equal(bound.status,200);assert.equal((await bound.json()).active,'default')
 assert.equal(await ask(alice,'default'),'main')
 const info=await(await get('/chat/api/info',alice,'default')).json()
 assert.deepEqual(info.models,['sample','sample-two'])
 assert.equal(info.defaultModel,'sample')
 // preferences.model becomes the labelled default when it is in the catalog
 const prefDb=new DatabaseSync(path.join(main,'memory.sqlite'))
 prefDb.exec('CREATE TABLE IF NOT EXISTS settings(k TEXT PRIMARY KEY,v TEXT)')
 prefDb.prepare("INSERT OR REPLACE INTO settings(k,v) VALUES('global',?)").run(JSON.stringify({model:'sample-two'}))
 prefDb.close()
 assert.equal((await(await get('/chat/api/info',alice,'default')).json()).defaultModel,'sample-two')
 // own account via device-auth, isolated from other users
 const add=await post('/portal/accounts/add',{label:'alice的号'},alice)
 assert.equal(add.status,200)
 const added=await add.json()
 assert.match(added.url,/auth\.example\.test/);assert.equal(added.code,'ABCD-1234')
 const status=await(await get('/portal/accounts/status?id='+added.id,alice)).json()
 assert.equal(status.logged,true)
 assert.equal((await post('/portal/select',{id:added.id},alice)).status,200)
 assert.equal(await ask(alice,added.id),'own')
 const inv2=await post('/portal/admin/invites/create',{},adminCookie)
 const inv2code=(await inv2.json()).code
 assert.ok(inv2code.length>=16)
 const reg2=await post('/portal/register',{username:'bob',password:'bob-pass-123',invite:inv2code})
 assert.equal(reg2.status,200)
 const bob=reg2.headers.get('set-cookie').split(';')[0]
 assert.equal((await reg2.json()).profiles.length,0)
 assert.equal((await post('/portal/select',{id:added.id},bob)).status,409)
 assert.equal((await get('/portal/accounts/status?id='+added.id,bob)).status,404)
 // ant keys are isolated per user; deleting bob's does not affect alice's
 assert.equal((await post('/ant/api/key',{key:'alice-ant-key-1111'},alice)).status,200)
 assert.equal((await post('/ant/api/key',{key:'bob-ant-key-2222'},bob)).status,200)
 assert.equal((await post('/ant/api/chat',antChat,alice)).status,200)
 assert.equal(antCalls.at(-1).auth,'Bearer alice-ant-key-1111')
 assert.equal((await post('/ant/api/chat',antChat,bob)).status,200)
 assert.equal(antCalls.at(-1).auth,'Bearer bob-ant-key-2222')
 const bobStatus=await(await get('/ant/api/key',bob,'default',{'X-Xian':'ant'})).text()
 assert.ok(!bobStatus.includes('bob-ant-key-2222')&&!bobStatus.includes('alice-ant-key'))
 assert.equal(JSON.parse(bobStatus).masked,'••••2222')
 const bobDel=await fetch(origin+'/ant/api/key',{method:'DELETE',headers:{Cookie:bob,Origin:origin,'X-Xian':'ant'}})
 assert.equal(bobDel.status,200);assert.equal((await bobDel.json()).saved,false)
 assert.equal((await post('/ant/api/chat',antChat,bob)).status,400)
 assert.equal((await post('/ant/api/chat',antChat,alice)).status,200)
 assert.equal(antCalls.at(-1).auth,'Bearer alice-ant-key-1111')
 // admin falls back to the server key file, own key wins when saved
 fs.writeFileSync(antKeyFile,'server-ant-key-9999\n',{mode:0o600})
 const adminStatus=await(await get('/ant/api/key',adminCookie,'default',{'X-Xian':'ant'})).json()
 assert.equal(adminStatus.saved,false);assert.equal(adminStatus.fallback,true)
 assert.equal(adminStatus.masked,'••••9999')
 assert.equal((await post('/ant/api/chat',antChat,adminCookie)).status,200)
 assert.equal(antCalls.at(-1).auth,'Bearer server-ant-key-9999')
 assert.equal((await post('/ant/api/key',{key:'admin-own-key-3333'},adminCookie)).status,200)
 assert.equal((await post('/ant/api/chat',antChat,adminCookie)).status,200)
 assert.equal(antCalls.at(-1).auth,'Bearer admin-own-key-3333')
 assert.equal((await post('/ant/api/key/delete',{},adminCookie)).status,200)
 assert.equal((await post('/ant/api/chat',antChat,adminCookie)).status,200)
 assert.equal(antCalls.at(-1).auth,'Bearer server-ant-key-9999')
 console.log('PASS · ant MaaS per-user key isolation, admin server-key fallback')
 // revoked invite cannot register
 await post('/portal/admin/invites/create',{code:'TEST-INVITE-2'},adminCookie)
 await post('/portal/admin/invites/revoke',{code:'TEST-INVITE-2'},adminCookie)
 assert.equal((await post('/portal/register',{username:'carol',password:'carol-pass-1',invite:'TEST-INVITE-2'})).status,400)
 const overview=await(await post('/portal/admin/overview',{},adminCookie)).json()
 assert.equal(overview.users.length,2);assert.equal(overview.shared.length,2)
 console.log('PASS · invites, registration, qq gate, account codes, binding, own-account isolation')
 console.log('PASS · Nene, cookies, origin, PWA assets, media ranges, per-session profiles with mock CLI, logout')
 console.log('PASS · email verification off: old registration flow unchanged, email-code disabled')

 // ---- email verification on: mock Resend, same data dir ----
 child.kill();await once(child,'exit')
 // simulate a database created before attempts/ip columns existed
 const oldDb=new DatabaseSync(path.join(tmp,'data/xian.sqlite'))
 oldDb.exec('ALTER TABLE email_codes DROP COLUMN attempts;ALTER TABLE email_codes DROP COLUMN ip')
 oldDb.close()
 const sent=[]
 mock=http.createServer((req,res)=>{
  let raw='';req.on('data',c=>raw+=c);req.on('end',()=>{
   const payload=JSON.parse(raw)
   sent.push({url:req.url,auth:req.headers.authorization,payload})
   const fail=payload.to?.[0]?.startsWith('fail@')
   res.writeHead(fail?422:200,{'Content-Type':'application/json'})
   res.end(JSON.stringify(fail?{message:'mock rejection'}:{id:'mock-id'}))
  })
 })
 await new Promise(r=>mock.listen(0,'127.0.0.1',r))
 const keyFile=path.join(tmp,'resend-key.txt')
 fs.writeFileSync(keyFile,'test-key-not-real\n',{mode:0o600})
 child=spawn(process.execPath,['server.mjs'],{cwd:dir,env:{...serverEnv,ENABLE_EMAIL_VERIFY:'1',
  RESEND_API_BASE:'http://127.0.0.1:'+mock.address().port,RESEND_API_KEY_FILE:keyFile,
  RESEND_FROM:'noreply@chatgpt.baba.lat'},stdio:['ignore','pipe','inherit']})
 await once(child.stdout,'data')
 const codeFor=email=>{
  const mail=[...sent].reverse().find(m=>m.payload.to[0]===email)
  assert.ok(mail,'mock Resend received mail for '+email)
  return mail.payload.text.match(/验证码是 (\d{6})/)[1]
 }
 assert.equal((await(await get('/portal/session')).json()).emailVerify,true)
 const admin2=await login()
 assert.equal((await post('/portal/admin/invites/create',{code:'TEST-INVITE-3'},admin2)).status,200)
 // no email / no code: rejected, invite untouched
 assert.equal((await post('/portal/register',{username:'dave',password:'dave-pass-123',invite:'TEST-INVITE-3'})).status,400)
 assert.equal((await post('/portal/register',{username:'dave',password:'dave-pass-123',invite:'TEST-INVITE-3',email:'dave@example.test'})).status,400)
 assert.equal((await post('/portal/email-code',{email:'not-an-email'})).status,400)
 const send=await post('/portal/email-code',{email:'Dave@Example.Test'})
 assert.equal(send.status,200);assert.equal((await send.json()).ok,true)
 assert.equal(sent.length,1)
 assert.equal(sent[0].url,'/emails')
 assert.equal(sent[0].auth,'Bearer test-key-not-real')
 assert.equal(sent[0].payload.from,'noreply@chatgpt.baba.lat')
 assert.deepEqual(sent[0].payload.to,['dave@example.test'])
 const daveCode=codeFor('dave@example.test')
 // resend cooldown
 assert.equal((await post('/portal/email-code',{email:'dave@example.test'})).status,429)
 // wrong code: rejected and invite not burned, correct code then succeeds
 const wrong=daveCode==='000000'?'111111':'000000'
 assert.equal((await post('/portal/register',{username:'dave',password:'dave-pass-123',invite:'TEST-INVITE-3',email:'dave@example.test',emailCode:wrong})).status,400)
 const regDave=await post('/portal/register',{username:'dave',password:'dave-pass-123',invite:'TEST-INVITE-3',email:'dave@example.test',emailCode:daveCode})
 assert.equal(regDave.status,200)
 assert.equal((await regDave.json()).emailVerify,true)
 // code reuse fails; send failure leaves no usable code; invite survives both
 assert.equal((await post('/portal/admin/invites/create',{code:'TEST-INVITE-4'},admin2)).status,200)
 assert.equal((await post('/portal/register',{username:'erin',password:'erin-pass-123',invite:'TEST-INVITE-4',email:'dave@example.test',emailCode:daveCode})).status,400)
 assert.equal((await post('/portal/email-code',{email:'fail@example.test'})).status,502)
 assert.equal((await post('/portal/register',{username:'frank',password:'frank-pass-1',invite:'TEST-INVITE-4',email:'fail@example.test',emailCode:'123456'})).status,400)
 // already-registered email gets the same ok response (no enumeration)
 assert.equal((await post('/portal/email-code',{email:'alice@example.test'})).status,200)
 assert.equal((await post('/portal/email-code',{email:'erin@example.test'})).status,200)
 const regErin=await post('/portal/register',{username:'erin',password:'erin-pass-123',invite:'TEST-INVITE-4',email:'erin@example.test',emailCode:codeFor('erin@example.test')})
 assert.equal(regErin.status,200)
 // attempt cap: 5 wrong guesses invalidate the code, invite still unused
 assert.equal((await post('/portal/admin/invites/create',{code:'TEST-INVITE-5'},admin2)).status,200)
 assert.equal((await post('/portal/email-code',{email:'grace@example.test'})).status,200)
 const graceCode=codeFor('grace@example.test'),graceWrong=graceCode==='000000'?'111111':'000000'
 for(let i=0;i<5;i++)assert.equal((await post('/portal/register',{username:'grace',password:'grace-pass-1',invite:'TEST-INVITE-5',email:'grace@example.test',emailCode:graceWrong})).status,400)
 assert.equal((await post('/portal/register',{username:'grace',password:'grace-pass-1',invite:'TEST-INVITE-5',email:'grace@example.test',emailCode:graceCode})).status,400)
 const overview2=await(await post('/portal/admin/overview',{},admin2)).json()
 assert.equal(overview2.users.length,4)
 assert.equal(overview2.users.find(u=>u.username==='dave').email_verified,1)
 assert.equal(overview2.users.find(u=>u.username==='erin').email_verified,1)
 assert.equal(overview2.users.find(u=>u.username==='alice').email_verified,0)
 assert.equal(overview2.invites.find(v=>v.code==='TEST-INVITE-5').used_by,null)
 console.log('PASS · email verification on: mock Resend send, cooldown, wrong/no/reused code keeps invite, verified registration, attempt cap, send-failure invalidation')
}finally{
 if(child&&child.exitCode===null){child.kill();await once(child,'exit')}
 if(mock)await new Promise(r=>mock.close(r))
 if(antMock)await new Promise(r=>antMock.close(r))
 fs.rmSync(tmp,{force:true,recursive:true})
}
