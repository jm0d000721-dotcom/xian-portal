const $=id=>document.getElementById(id)
const history=[]
function showKeyStatus(s){
 $('keyStatus').textContent=s.saved?'已保存（'+s.masked+'）'
  :s.fallback?'未保存自己的 key，当前使用服务器 key（'+s.masked+'）'
  :'未保存，请先填入你的 API Key'
 $('deleteKey').disabled=!s.saved
}
async function loadKeyStatus(){
 try{
  const r=await fetch('/ant/api/key',{headers:{'X-Xian':'ant'}})
  const data=await r.json().catch(()=>({}))
  if(!r.ok)throw Error(data.error||('请求失败 '+r.status))
  showKeyStatus(data)
 }catch(e){$('keyStatus').textContent=e.message}
}
$('saveKey').onclick=async()=>{
 const key=$('apiKey').value.trim()
 if(!key){$('status').textContent='请先粘贴 API Key';return}
 $('saveKey').disabled=true
 try{
  const r=await fetch('/ant/api/key',{method:'POST',
   headers:{'Content-Type':'application/json','X-Xian':'ant'},
   body:JSON.stringify({key})})
  const data=await r.json().catch(()=>({}))
  if(!r.ok)throw Error(data.error||('请求失败 '+r.status))
  $('apiKey').value='';showKeyStatus(data);$('status').textContent='API Key 已保存'
 }catch(e){$('status').textContent=e.message}
 finally{$('saveKey').disabled=false}
}
$('deleteKey').onclick=async()=>{
 $('deleteKey').disabled=true
 try{
  const r=await fetch('/ant/api/key/delete',{method:'POST',
   headers:{'Content-Type':'application/json','X-Xian':'ant'},body:'{}'})
  const data=await r.json().catch(()=>({}))
  if(!r.ok)throw Error(data.error||('请求失败 '+r.status))
  $('apiKey').value='';showKeyStatus(data);$('status').textContent='API Key 已删除'
 }catch(e){$('status').textContent=e.message;$('deleteKey').disabled=false}
}
loadKeyStatus()
function add(role,text){
 const div=document.createElement('div')
 div.className='antMsg '+(role==='user'?'me':'ai')
 div.textContent=text
 $('messages').append(div)
 div.scrollIntoView({block:'end'})
}
async function send(){
 const text=$('input').value.trim()
 if(!text)return
 const model=$('customModel').value.trim()||$('model').value
 history.push({role:'user',content:text})
 add('user',text);$('input').value='';$('send').disabled=true;$('status').textContent='思考中…'
 try{
  const r=await fetch('/ant/api/chat',{method:'POST',
   headers:{'Content-Type':'application/json','X-Xian':'ant'},
   body:JSON.stringify({model,messages:history})})
  const data=await r.json().catch(()=>({}))
  if(!r.ok)throw Error(data.error||('请求失败 '+r.status))
  history.push({role:'assistant',content:data.text})
  add('assistant',data.text);$('status').textContent=''
 }catch(e){
  history.pop();$('status').textContent=e.message
 }finally{$('send').disabled=false;$('input').focus()}
}
$('send').onclick=send
$('input').addEventListener('keydown',e=>{
 if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();send()}
})
$('clear').onclick=()=>{history.length=0;$('messages').replaceChildren();$('status').textContent=''}
$('refresh').onclick=async()=>{
 $('status').textContent='拉取中…'
 try{
  const r=await fetch('/ant/api/models',{headers:{'X-Xian':'ant'}})
  const data=await r.json().catch(()=>({}))
  if(!r.ok)throw Error(data.error||('请求失败 '+r.status))
  if(data.models?.length){
   $('model').replaceChildren(...data.models.map(m=>{
    const o=document.createElement('option');o.textContent=m;return o
   }))
   $('status').textContent='已拉取 '+data.models.length+' 个模型'
  }else $('status').textContent='上游未返回模型'
 }catch(e){$('status').textContent=e.message}
}
