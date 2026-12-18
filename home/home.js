'use strict'
const $=id=>document.getElementById(id),local=location.protocol==='file:',dialog=$('modal')
const icons={
 chat:'M21 11a9 8 0 0 1-11 8l-7 2 2-5A9 8 0 1 1 21 11ZM8 10h8M8 14h4',
 picture:'M3 4h18v16H3zM3 17l6-7 5 6 3-3 4 4M15 8h.5',
 phone:'M7 2h10q2 0 2 2v16q0 2-2 2H7q-2 0-2-2V4q0-2 2-2Zm3 17h4',
 desktop:'M2 4h20v13H2zM12 17v4M8 21h8M6 9l2 2-2 2m5 0h4',
 snow:'M12 2v20M3 7l18 10M3 17 21 7M9 4l3 3 3-3M9 20l3-3 3 3M4 11l3-2-1-4M18 19l-1-4 3-2M4 13l3 2-1 4M18 5l-1 4 3 2',
 user:'M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 21a8 7 0 1 1 16 0',
 download:'M4 16v5h16v-5M12 3v13l-5-5m5 5 5-5',
 arrow:'M3 12h17m-7-7 7 7-7 7',swap:'M3 8h17l-4-4M21 16H4l4 4',
 close:'M5 5l14 14M19 5L5 19',zoom:'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6'
}
document.querySelectorAll('[data-ico]').forEach(el=>el.insertAdjacentHTML('afterbegin','<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+icons[el.dataset.ico]+'"/></svg>'))
let auth=null,after='',promptInstall
function show(id,title){
 for(const name of ['in','register','admin','out','see','install','choose','preview'])$(name).hidden=name!==id
 $('message').textContent='';$('title').textContent=title
 dialog.classList.toggle('large',id==='see'||id==='admin')
 if(!dialog.open)dialog.showModal()
}
$('close').onclick=()=>dialog.close()
dialog.onclose=()=>{$('login').reset();after=''}
dialog.onclick=e=>{if(e.target===dialog)dialog.close()}
$('art').onclick=()=>show('see','弦 · 湖上春信')
function app(){show('install','下载 App');$('installNow').hidden=!promptInstall
 if(local)$('platform').textContent='这是解压后的本地预览。部署后在 HTTPS 主页安装网页 App。'
 if(matchMedia('(display-mode: standalone)').matches||navigator.standalone)$('platform').textContent='你已在使用独立窗口版云水间。'
}
$('app').onclick=$('getApp').onclick=app
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();promptInstall=e;$('installNow').hidden=false})
$('installNow').onclick=async()=>{if(promptInstall){const p=promptInstall;promptInstall=null;$('installNow').hidden=true;await p.prompt();await p.userChoice}}
if(!local&&'serviceWorker' in navigator)navigator.serviceWorker.register('/xian-sw.js').catch(()=>{})
async function request(url,data){
 const res=await fetch('/portal/'+url,data?{method:'POST',headers:{'content-type':'application/json','X-Xian':'portal'},body:JSON.stringify(data)}:{cache:'no-store'})
 if(!res.ok){let m=res.status===429?'尝试次数较多，稍后再试。':res.status===401?'登录信息不匹配或已过期。':'暂时无法完成，检查账号授权或服务状态。';try{m=(await res.json()).error||m}catch{}throw Error(m)}
 return res.json()
}
let emailVerify=false
function applyEmailVerify(on){
 emailVerify=!!on
 $('emailCodeRow').hidden=!emailVerify
 $('emailLabel').textContent=emailVerify?'邮箱（必填）':'邮箱（选填）'
 $('regEmail').required=emailVerify
 $('emailCode').required=emailVerify
}
function setAuth(s){
 if(typeof s?.emailVerify==='boolean')applyEmailVerify(s.emailVerify)
 auth=s?.user?s:null;$('uname').textContent=auth?.user||'登录'
 const isAdmin=auth?.role==='admin'
 $('tileAdmin').hidden=!isAdmin;$('showAdmin').hidden=!isAdmin
 $('whoami').textContent=auth?('当前以 '+auth.user+(isAdmin?' 管理员':'')+' 身份登录。'):''
}
function login(next=''){
 if(local)return show('preview','本地预览')
 after=next;show('in','登录');$('login').elements.username.focus()
}
$('user').onclick=()=>auth?show('out','我的账户'):login()
$('logout').onclick=async()=>{try{await request('logout',{});try{for(const key of Object.keys(sessionStorage))if(key.startsWith('xian3.'))sessionStorage.removeItem(key)}catch{};setAuth(null);dialog.close()}catch(e){$('message').textContent=e.message}}
$('login').onsubmit=async e=>{
 e.preventDefault()
 if(local)return
 const b=e.target.querySelector('button');b.disabled=true
 try{setAuth(await request('login',Object.fromEntries(new FormData(e.target))));e.target.reset()
 const next=after;dialog.close()
 if(next==='accounts')await choose()
 else if(next)location.assign(next)
 }catch(e){$('message').textContent=e.message}finally{b.disabled=false}
}

$('toRegister').onclick=()=>show('register','邀请码注册')
$('toLogin').onclick=()=>show('in','登录')
let codeTimer
$('sendCode').onclick=async()=>{
 const email=$('regEmail').value.trim(),btn=$('sendCode')
 if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)){$('message').textContent='请先填写合法邮箱。';$('regEmail').focus();return}
 btn.disabled=true
 try{
  const r=await request('email-code',{email})
  $('message').textContent='验证码已发送到 '+email+'，10 分钟内有效。'
  $('emailCode').focus()
  let left=r.cooldown||60
  btn.textContent='重新发送（'+left+'）'
  clearInterval(codeTimer)
  codeTimer=setInterval(()=>{left--;if(left<=0){clearInterval(codeTimer);btn.disabled=false;btn.textContent='发送验证码'}else btn.textContent='重新发送（'+left+'）'},1000)
 }catch(err){$('message').textContent=err.message;btn.disabled=false}
}
$('registerForm').onsubmit=async e=>{
 e.preventDefault();const b=e.target.querySelector('button.mainBtn');b.disabled=true
 try{setAuth(await request('register',Object.fromEntries(new FormData(e.target))));e.target.reset();dialog.close();await choose()}
 catch(err){$('message').textContent=err.message}finally{b.disabled=false}
}
async function adminPanel(){
 if(auth?.role!=='admin')return
 show('admin','管理面板')
 try{
  const d=await request('admin/overview',{})
  $('inviteList').replaceChildren(...d.invites.map(v=>{
   const row=document.createElement('div');row.className='listRow'
   const state=v.used_by?('已用 · '+v.used_by):v.revoked?'已作废':(v.expires_at&&v.expires_at<Date.now())?'已过期':'可用'
   row.append(Object.assign(document.createElement('code'),{textContent:v.code}),Object.assign(document.createElement('span'),{textContent:state}))
   if(!v.used_by&&!v.revoked){const btn=document.createElement('button');btn.textContent='作废';btn.onclick=async()=>{await request('admin/invites/revoke',{code:v.code});adminPanel()};row.append(btn)}
   return row
  }))
  if(!d.invites.length)$('inviteList').textContent='暂无邀请码'
  $('sharedList').replaceChildren(...d.shared.map(p=>{
   const row=document.createElement('div');row.className='listRow'
   const input=document.createElement('input');input.value=p.code||'';input.placeholder='设置唯一代码';input.maxLength=64
   const btn=document.createElement('button');btn.textContent='保存代码'
   btn.onclick=async()=>{try{const r=await request('admin/account-code',{profileId:p.id,code:input.value});input.value=r.code;$('message').textContent='已保存，可把代码分享给用户绑定。'}catch(err){$('message').textContent=err.message}}
   row.append(Object.assign(document.createElement('span'),{textContent:p.label}),input,btn);return row
  }))
  $('userList').replaceChildren(...d.users.map(u=>{
   const row=document.createElement('div');row.className='listRow'
   row.textContent=u.username+(u.email?' · '+u.email:'')+' · '+new Date(u.created_at).toLocaleDateString('zh-CN')
   return row
  }))
  if(!d.users.length)$('userList').textContent='暂无注册用户'
 }catch(err){$('message').textContent=err.message}
}
$('showAdmin').onclick=adminPanel
$('tileAdmin').onclick=e=>{e.preventDefault();auth?adminPanel():login()}
$('tileAccounts').onclick=e=>{e.preventDefault();choose()}
$('inviteForm').onsubmit=async e=>{
 e.preventDefault()
 try{const d=Object.fromEntries(new FormData(e.target));d.days=Number(d.days)||0;const r=await request('admin/invites/create',d);e.target.reset();await adminPanel();$('message').textContent='邀请码：'+r.code}
 catch(err){$('message').textContent=err.message}
}
$('bindForm').onsubmit=async e=>{
 e.preventDefault()
 try{setAuth(await request('bind',Object.fromEntries(new FormData(e.target))));e.target.reset();$('message').textContent='绑定成功。';await choose()}
 catch(err){$('message').textContent=err.message}
}
$('addAccountForm').onsubmit=async e=>{
 e.preventDefault();const b=e.target.querySelector('button');b.disabled=true
 try{
  const r=await request('accounts/add',Object.fromEntries(new FormData(e.target)))
  const box=$('deviceBox');box.replaceChildren()
  if(r.url){const a=document.createElement('a');a.href=r.url;a.target='_blank';a.rel='noopener';a.textContent='打开 ChatGPT 授权页';box.append(a)}
  if(r.code){const c=document.createElement('p');c.innerHTML='设备码：<code></code>';c.querySelector('code').textContent=r.code;box.append(c)}
  const tip=document.createElement('p');tip.textContent='等待授权完成…';box.append(tip)
  const timer=setInterval(async()=>{
   try{const st=await request('accounts/status?id='+encodeURIComponent(r.id))
    if(st.logged){clearInterval(timer);tip.textContent='授权成功。';await choose()}
   }catch{clearInterval(timer)}
  },3000)
  setTimeout(()=>clearInterval(timer),15*60000)
 }catch(err){$('message').textContent=err.message}finally{b.disabled=false}
}
async function choose(){
 if(!auth)return login('accounts')
 show('choose','切换 GPT 账号')
 $('profiles').replaceChildren()
 try{
 setAuth(await request('session'))
 if(!auth)return login('accounts')
 for(const p of auth.profiles){
 const b=document.createElement('button'),active=p.id===auth.active
 b.textContent=p.label+(p.kind==='own'?'（我的）':'（共享）')+(active?' · 当前':'');b.classList.toggle('selected',active)
 b.onclick=async()=>{b.disabled=true
 try{setAuth(await request('select',{id:p.id}));location.assign('/chat/')}
 catch(e){$('message').textContent=e.message}finally{b.disabled=false}}
 $('profiles').append(b)
 }
 }catch(e){$('message').textContent=e.message}
}
$('accounts').onclick=$('showAccounts').onclick=choose
document.querySelectorAll('[data-page]').forEach(a=>{
 const target=a.getAttribute('href')
 if(local){a.href=target.startsWith('/chat/')?'chat/index.html'+(target.includes('#')?'#/gallery':''):'https://chatgpt.baba.lat'+target}
 else a.onclick=e=>{if(!auth){e.preventDefault();login(target)}}
})
window.addEventListener('pageshow',e=>{if(!local&&e.persisted)location.reload()})
if(local){$('hint').textContent='本地预览';$('uname').textContent='预览'}
else request('session').then(s=>{
 setAuth(s)
 const v=new URLSearchParams(location.search)
 if(v.has('switch'))choose()
 else if(v.has('login'))login(['/chat/','/qq/'].includes(v.get('to'))?v.get('to'):'')
}).catch(()=>{$('hint').textContent='登录服务暂时不可用'})
