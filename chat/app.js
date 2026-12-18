'use strict'
const $=s=>document.getElementById(s),each=(s,f)=>document.querySelectorAll(s).forEach(f)
const paths={
 panel:'M4 3h16q2 0 2 2v14q0 2-2 2H4q-2 0-2-2V5q0-2 2-2M9 3v18',
 plus:'M4 12h16M12 4v16',close:'M5 5l14 14M19 5L5 19',
 chat:'M21 11a9 8 0 0 1-11 8l-7 2 2-5A9 8 0 1 1 21 11ZM8 10h8M8 14h4',
 images:'M6 3h15v14H6zM6 15l5-5 3 3 3-3 4 4M3 7v14h14M15 7h.3',
 search:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15l6 6',
 right:'M9 5l7 7-7 7',left:'M15 5l-7 7 7 7',down:'M5 9l7 7 7-7',
 moon:'M21 14A9 9 0 1 1 10 3a8 8 0 0 0 11 11Z',
 sun:'M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1',
 expand:'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6',
 brush:'M9 14C6 13 4 15 4 18l-2 3c6 1 10-1 9-5ZM9 14C13 7 19 3 22 2c-1 4-6 10-11 14',
 film:'M2 5h14v14H2zM16 10l6-4v12l-6-4',
 clip:'M20 11l-9 9a6 6 0 0 1-8-8L13 2a4 4 0 0 1 6 6L9 18a2 2 0 0 1-3-3l9-9',
 globe:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M2 12h20M12 2q-9 10 0 20 9-10 0-20',
 send:'M12 20V4m-7 7 7-7 7 7',play:'M6 3l14 9-14 9z',sort:'M7 4v16l-4-4M17 20V4l4 4',
 save:'M4 16v5h16v-5M12 3v13l-5-5m5 5 5-5',refresh:'M21 10a9 9 0 1 0-2 8M21 4v6h-6',
 heart:'M12 21 3 12C-2 4 7 0 12 7c5-7 14-3 9 5Z'
}
const icon=k=>'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+paths[k]+'"/></svg>'
each('[data-icon]',b=>b.insertAdjacentHTML('afterbegin',icon(b.dataset.icon)))
const node=(tag,cl,txt)=>{const el=document.createElement(tag);el.className=cl||'';if(txt)el.textContent=txt;return el}
let account='offline'
const get=(k,d)=>{try{return JSON.parse(sessionStorage.getItem('xian3.'+account+'.'+k))??d}catch{return d}}
function save(k,v){try{sessionStorage.setItem('xian3.'+account+'.'+k,JSON.stringify(v))}catch{$('notice').textContent='浏览器未能保存本地记录。'}}
const offline=location.protocol==='file:',art={id:'xian',name:'弦 · 湖上春信',type:'image',url:'../home/portrait.png'}
const locationBase=new URL('./',location.href)
const api=async(route,options={})=>{const r=await fetch(new URL('api/'+route,locationBase),{...options,headers:{...options.headers,'X-Xian-Account':account}})
 if(r.status===401||r.status===409){location.replace('/');throw Error('请重新进入对话')}
 if(!r.ok)throw Error('服务暂时不可用，请检查登录与连接。')
 return r.json()}
let items=[],favorites=get('likes',[]),historyList=get('sessions',[]),current=null,mode='chat',kind='all',web=false,attach=null,busy=false,ascending=false,shown=[],index=0,online=false
const isMobile=()=>matchMedia('(max-width:820px)').matches
function menu(open){document.body.classList.toggle('opened',open&&isMobile());document.body.classList.toggle('closed',!open&&!isMobile())}
$('collapse').onclick=$('shade').onclick=()=>menu(false)
$('menu').onclick=()=>menu(true)
function theme(d){document.body.classList.toggle('dark',d);$('theme').innerHTML=icon(d?'sun':'moon');save('dark',d)}
theme(get('dark',false));$('theme').onclick=()=>theme(!document.body.classList.contains('dark'))
function route(){
 const works=location.hash==='#/gallery'
 $('chat').hidden=works;$('gallery').hidden=!works
 $('crumb').textContent=works?'作品集':'与弦对话'
 $('talk').classList.toggle('active',!works);$('works').classList.toggle('active',works)
 document.title=(works?'作品集':'与弦对话')+' · 云水间'
 document.body.classList.remove('opened')
 if(works)refresh()
 else renderChat()
 window.scrollTo(0,0)
}
onhashchange=route
function nav(path){if(location.hash===path)route();else location.hash=path}
$('talk').onclick=()=>nav('#/chat')
$('works').onclick=$('all').onclick=()=>nav('#/gallery')
$('fresh').onclick=()=>{current=null;$('input').value='';clearFile();pick('chat');nav('#/chat');$('input').focus()}
$('profile').onclick=$('viewart').onclick=()=>openWork([art],0)
function tile(item,arr){
 const b=node('button','tile'),video=item.type==='video',m=node(video?'video':'img')
 if(video){m.muted=true;m.preload='metadata';m.playsInline=true}else{m.loading='lazy';m.alt=item.name}
 b.title=item.name;b.setAttribute('aria-label',item.name);m.src=item.url+(video?'#t=0.1':'');b.append(m)
 if(video)b.insertAdjacentHTML('beforeend','<i>'+icon('play')+'</i>')
 if(favorites.includes(item.id))b.insertAdjacentHTML('beforeend','<i class="fav">'+icon('heart')+'</i>')
 b.onclick=()=>openWork(arr,arr.indexOf(item))
 return b
}
const date=t=>new Date(t).toLocaleString('zh-CN',{year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false})
function openWork(arr,i){
 shown=arr;index=(i+arr.length)%arr.length;const it=arr[index]
 $('caption').textContent=it===art?it.name:(it.type==='video'?'视频':'图片')+' · '+(index+1)+' / '+arr.length
 $('detail').textContent=it===art?'白龙娘 · 同人原画':date(it.time)+'　'+(it.bytes/1048576).toFixed(2)+' MB'
 $('next').hidden=$('prev').hidden=arr.length<2
 $('like').hidden=it===art;$('like').classList.toggle('active',favorites.includes(it.id))
 $('download').href=it.url;$('download').download=it===art?'弦-湖上春信.png':it.name
 const media=node(it.type==='video'?'video':'img');media.src=it.url;media.controls=true;media.alt=it.name;media.playsInline=true
 $('frame').replaceChildren(media)
 if(!$('viewer').open)$('viewer').showModal()
}
$('viewer').onclose=()=>$('frame').replaceChildren()
$('viewer').onclick=e=>{if(e.target===$('viewer'))$('viewer').close()}
$('close').onclick=()=>$('viewer').close()
$('prev').onclick=()=>openWork(shown,index-1);$('next').onclick=()=>openWork(shown,index+1)
$('viewer').onkeydown=e=>{if(e.target.tagName!=='VIDEO'){if(e.key==='ArrowLeft')$('prev').click();if(e.key==='ArrowRight')$('next').click()}}
$('like').onclick=()=>{
 const id=shown[index].id
 favorites=favorites.includes(id)?favorites.filter(f=>f!==id):[...favorites,id];save('likes',favorites)
 $('like').classList.toggle('active',favorites.includes(id));renderGrid()
}
function renderGrid(){
 const filtered=items.filter(m=>kind==='all'||kind===m.type||(kind==='fav'&&favorites.includes(m.id)))
 if(ascending)filtered.reverse()
 $('grid').replaceChildren();$('strip').replaceChildren()
 $('count').textContent=items.length
 each('[data-kind]',b=>b.classList.toggle('active',kind===b.dataset.kind))
 $('latest').hidden=!items.length||!!current
 for(const m of items.slice(0,4))$('strip').append(tile(m,items))
 if(!filtered.length)$('grid').append(node('p','empty',offline?'本地预览未加载私有作品。部署后会读取当前账号的图片和视频。':kind==='fav'?'点开作品，按爱心就能收藏。':'这里暂时没有作品。'))
 for(const m of filtered){
 const wrap=node('div'),meta=node('div','meta')
 meta.append(node('span','',m.type==='video'?'视频':'图片'),node('time','',date(m.time)))
 wrap.append(tile(m,filtered),meta);$('grid').append(wrap)
 }
}
each('[data-kind]',b=>b.onclick=()=>{kind=b.dataset.kind;renderGrid()})
$('order').onclick=()=>{ascending=!ascending;$('order').innerHTML=icon('sort')+(ascending?'最早优先':'最新优先');renderGrid()}
async function refresh(){
 $('reload').disabled=true
 try{items=offline?[]:await api('works');renderGrid()}
 catch{$('grid').replaceChildren(node('p','empty','作品加载失败，请刷新重试。'))}
 finally{$('reload').disabled=false}
}
$('reload').onclick=refresh
function threadList(){
 const list=$('threads'),term=$('query').value.trim().toLowerCase()
 list.replaceChildren()
 for(const t of historyList.filter(x=>x.messages.some(m=>m.text.toLowerCase().includes(term)))){
 const b=node('button',current===t?'active':'',t.messages[0].text);b.title=b.textContent
 b.onclick=()=>{current=t;clearFile();$('input').value='';nav('#/chat')}
 list.append(b)
 }
 if(!list.childElementCount)list.append(node('p','',term?'没有匹配的对话':'暂无对话'))
}
$('find').onclick=()=>{const el=$('query');el.hidden=!el.hidden;el.value='';threadList();if(!el.hidden)el.focus()}
$('query').oninput=threadList
function renderChat(){
 threadList();$('chat').classList.toggle('live',!!current)
 $('welcome').hidden=!!current;$('log').hidden=!current;$('latest').hidden=!!current||!items.length
 const l=$('log');l.replaceChildren()
 if(!current)return
 for(const m of current.messages){
 const row=node('div',m.me?'msg me':'msg'),b=node('div','bubble',m.text)
 if(!m.me)row.append(node('span','face'))
 if(m.media){const item=items.find(x=>x.id===m.media);if(item)b.append(tile(item,[item]))}
 row.append(b);l.append(row)
 }
 if(current.pending)l.append(node('div','bubble','弦正在回应…'))
 l.scrollTop=l.scrollHeight
}
function clearFile(){attach=null;$('attachment').hidden=true;$('file').value='';$('thumb').removeAttribute('src')}
function pick(v){
 mode=v;each('[data-mode]',b=>b.classList.toggle('active',b.dataset.mode===v))
 $('input').placeholder={chat:'写下想对弦说的话…',image:'描绘你心中的画面，或上传图片说说想改哪里…',video:'描述画面、镜头与动作…'}[v]
 if(v==='video')clearFile()
 $('attach').hidden=v==='video';$('web').hidden=v!=='chat';$('modelBox').hidden=v==='video'
}
each('[data-mode]',b=>b.onclick=()=>pick(b.dataset.mode))
$('web').onclick=()=>{web=!web;$('web').classList.toggle('active',web)}
$('remove').onclick=clearFile
$('attach').onclick=()=>$('file').click()
$('file').onchange=()=>{
 const f=$('file').files[0];if(!f)return
 if(f.size>8388608||!/^image\/(png|jpeg|webp)$/.test(f.type)){clearFile();$('notice').textContent='请选择 8 MB 以内的 PNG、JPEG 或 WebP 图片。';return}
 const r=new FileReader();r.onload=()=>{if($('file').files[0]!==f)return;attach=r.result;$('thumb').src=attach;$('filename').textContent=f.name;$('attachment').hidden=false};r.readAsDataURL(f)
}
$('input').onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();$('compose').requestSubmit()}}
$('input').oninput=()=>{const a=$('input');a.style.height='auto';a.style.height=Math.max(54,a.scrollHeight)+'px'}
function persist(){save('sessions',historyList.map(t=>({messages:t.messages})))}
$('compose').onsubmit=async e=>{
 e.preventDefault()
 const note=$('notice')
 if(!online){note.textContent=offline?'本地预览不读取私有作品。在线聊天需部署服务。':'此处仅开放作品浏览，聊天服务未接入。';return}
 if(busy)return
 let text=$('input').value.trim()
 if(!text&&attach&&mode==='chat')text='请描述这张图。'
 if(!text){$('input').focus();return}
 const t=current||{messages:[]}
 const payload={mode,text,model:$('model').value,web:mode==='chat'&&web,attachment:attach,history:t.messages.slice(-12).map(m=>({me:m.me,text:m.text}))}
 busy=true;t.pending=true;$('go').disabled=true;note.textContent=''
 current=t;historyList=[t,...historyList.filter(v=>v!==t)].slice(0,60)
 t.messages.push({me:true,text});persist();clearFile();$('input').value='';$('input').oninput();renderChat()
 try{
 const ans=await api('message',{method:'POST',headers:{'Content-Type':'application/json','X-Xian':'chat'},body:JSON.stringify(payload)})
 if(ans.media)await refresh()
 t.messages.push({text:ans.text,media:ans.media})
 }catch{t.messages.push({text:'暂时没收到回复，请检查服务连接。'})}
 finally{busy=false;delete t.pending;$('go').disabled=false;persist();renderChat()}
}
const modelKey=()=>'xian.model.'+account
function applyInfo(info){
 online=info.ready;account=info.id
 historyList=get('sessions',[]);favorites=get('likes',[])
 $('switcher').textContent=info.label+' · 切换'
 const sel=$('model'),models=Array.isArray(info.models)?info.models:[]
 sel.replaceChildren(new Option(info.defaultModel?'默认模型（'+info.defaultModel+'）':'默认模型',''))
 for(const id of models)sel.add(new Option(id,id))
 let saved=''
 try{saved=localStorage.getItem(modelKey())||''}catch{}
 sel.value=models.includes(saved)?saved:''
 sel.disabled=!online
 $('modelReload').hidden=models.length>0
 if(online&&!models.length)$('notice').textContent='模型列表未加载到，当前只能用默认模型，可点「重新加载模型」重试。'
 $('status').textContent=online?'服务已连接':'仅浏览'
 $('status').classList.toggle('on',online)
}
async function loadInfo(){
 // One automatic retry: a transient info failure used to leave the model
 // dropdown with only the default entry and no hint.
 for(let attempt=0;;attempt++){
  try{return await api('info')}
  catch(e){if(attempt>=1)throw e;await new Promise(r=>setTimeout(r,800))}
 }
}
$('model').onchange=()=>{try{localStorage.setItem(modelKey(),$('model').value)}catch{}}
$('modelReload').onclick=async()=>{
 $('modelReload').disabled=true;$('notice').textContent='正在重新加载模型列表…'
 try{applyInfo(await loadInfo());if($('model').options.length>1)$('notice').textContent='模型列表已加载。'}
 catch{$('notice').textContent='模型列表加载失败，请检查连接后重试。'}
 finally{$('modelReload').disabled=false}
}
async function init(){
 pick('chat')
 $('switcher').hidden=offline
 if(!offline)document.querySelector('.back').href='/'
 let infoFailed=false
 if(!offline){
 try{applyInfo(await loadInfo())}
 catch{infoFailed=true;$('modelReload').hidden=false}
 }
 route();if(location.hash!=='#/gallery')await refresh()
 if(offline){
  $('status').textContent='离线预览';$('model').disabled=true
  $('notice').textContent='界面预览 · 登录部署后的站点查看作品和聊天。'
 }else if(infoFailed){
  $('status').textContent='仅浏览';$('model').disabled=true
  $('notice').textContent='模型列表加载失败，当前只能用默认模型，可点「重新加载模型」重试。'
 }else if(!online){
  $('notice').textContent='聊天未启用，当前仅供浏览。'
 }
}
init()

window.addEventListener('pageshow',e=>{if(!offline&&e.persisted)location.reload()})
if(!offline)document.addEventListener('visibilitychange',async()=>{if(!document.hidden){try{const t=await (await fetch('/portal/session')).json();if(t.active!==account)location.replace('/')}catch{}}})
