import fs from 'node:fs'
import path from 'node:path'
import {spawn,spawnSync} from 'node:child_process'
import {createInterface as readLines} from 'node:readline'
import {cli,environment} from './profile.mjs'
const INPUT_IMAGE_LIMIT=8388608
const MAX_IMAGE_BYTES=12582912
export function validateImage(data){
 if(!Buffer.isBuffer(data)||data.length<12||data.length>INPUT_IMAGE_LIMIT)throw Error('图片大小不符')
 if(data.length>=24&&data.subarray(0,8).toString('hex')==='89504e470d0a1a0a'&&data.toString('ascii',12,16)==='IHDR'&&data.readUInt32BE(16)>0&&data.readUInt32BE(20)>0)return {ext:'png',data}
 if(data.subarray(0,3).toString('hex')==='ffd8ff')return {ext:'jpg',data}
 if(data.length>=20&&data.toString('ascii',0,4)==='RIFF'&&data.toString('ascii',8,12)==='WEBP')return {ext:'webp',data}
 throw Error('图片格式不符')
}
function checkedDirectory(dir){
 const st=fs.lstatSync(dir)
 if(!st.isDirectory()||st.isSymbolicLink())throw Error('生图目录异常')
 return fs.realpathSync(dir)
}

export function picture(home,id){
 if(typeof id!=='string'||!/^[a-zA-Z0-9_-]{6,100}$/.test(id))throw Error('缺少有效的生图会话编号')
 const realHome=checkedDirectory(home)
 const parent=path.join(realHome,'generated_images')
 const realParent=checkedDirectory(parent)
 if(path.dirname(realParent)!==realHome)throw Error('生图目录越界')
 const folder=path.join(realParent,id)
 const realFolder=checkedDirectory(folder)
 if(path.dirname(realFolder)!==realParent)throw Error('生图会话目录越界')
 const images=fs.readdirSync(realFolder).filter(n=>/\.(png|jpe?g|webp)$/i.test(n))
 if(images.length!==1)throw Error('本次会话没有返回唯一一张静态图片')
 const file=path.join(realFolder,images[0]),st=fs.lstatSync(file)
 if(!st.isFile()||st.isSymbolicLink()||st.nlink!==1||st.size<12||st.size>MAX_IMAGE_BYTES)throw Error('图片文件异常或超过 12 MB')
 if(path.dirname(fs.realpathSync(file))!==realFolder)throw Error('图片文件越界')
 const fd=fs.openSync(file,'r')
 try{
  const current=fs.fstatSync(fd)
  if(current.ino!==st.ino||current.dev!==st.dev||current.size!==st.size||current.nlink!==1)throw Error('图片读取时发生变化')
  const b=fs.readFileSync(fd)
  if(b.length!==st.size)throw Error('图片文件读取不完整')
  const png=b.length>=24&&b.subarray(0,8).toString('hex')==='89504e470d0a1a0a'&&b.toString('ascii',12,16)==='IHDR'&&b.readUInt32BE(16)>0&&b.readUInt32BE(20)>0
  const jpeg=b.length>=12&&b.subarray(0,3).toString('hex')==='ffd8ff'
  const webp=b.length>=20&&b.toString('ascii',0,4)==='RIFF'&&b.toString('ascii',8,12)==='WEBP'
  if(!png&&!jpeg&&!webp)throw Error('文件不是支持的静态图片')
  return 'base64://'+b.toString('base64')
 }finally{fs.closeSync(fd)}
}
export async function catalog(local,c={}){
 return new Promise(resolve=>{
  const child=spawn(process.execPath,[cli,'debug','models'],{env:environment(local,c),windowsHide:true,stdio:['ignore','pipe','ignore']})
  let output='',done=false
  const finish=value=>{if(done)return;done=true;clearTimeout(timer);resolve(value)}
  const timer=setTimeout(()=>{child.kill();finish([])},15000)
  child.stdout.on('data',b=>{if(output.length+b.length>8000000){child.kill();finish([])}else output+=b})
  child.on('error',()=>finish([]))
  child.on('close',()=>{try{const j=JSON.parse(output),models=Array.isArray(j)?j:j.models;finish((models||[]).filter(m=>m.visibility!=='hide'&&typeof m.slug==='string'))}catch{finish([])}})
 })
}
export function model(local,input,c={},draw=false,opt={}){
 let threadId='',timedOut=false,searched=false
 const work=fs.mkdtempSync(path.join(local,'run-')),out=path.join(work,'last.txt')
 return new Promise((resolve,reject)=>{
  let env,args=[]
  try{
   env=environment(local,c)
   if(opt.model){if(!/^[a-z0-9][a-z0-9._-]{1,79}$/i.test(opt.model))throw Error();args.push('-m',opt.model)}
   if(opt.effort){if(!['low','medium','high','xhigh'].includes(opt.effort))throw Error();args.push('-c','model_reasoning_effort="'+opt.effort+'"')}
   if(opt.image){const image=validateImage(opt.image.data),file=path.join(work,'input.'+image.ext);fs.writeFileSync(file,image.data,{flag:'wx'});args.push('--image',file)}
   if(opt.frames){
    if(!Array.isArray(opt.frames)||opt.frames.length>8)throw Error()
    let total=0
    for(const [i,frame] of opt.frames.entries()){
     const image=validateImage(frame.data);if((total+=image.data.length)>16000000)throw Error()
     const file=path.join(work,'frame'+i+'.'+image.ext);fs.writeFileSync(file,image.data,{flag:'wx'});args.push('--image',file)
    }
   }
  }catch{return reject(Error('模型或图片参数无效'))}
  const child=spawn(process.execPath,[cli,'exec','--json',draw?'--enable':'--disable','image_generation','--ignore-user-config','--ignore-rules','--ephemeral','--skip-git-repo-check','-s','read-only','--disable','shell_tool','--disable','unified_exec','--disable','plugins','-c','approval_policy="never"','-c',opt.search?'web_search="live"':'web_search="disabled"',...args,'-o',out,'-'],{cwd:work,env,windowsHide:true,stdio:['pipe','pipe','ignore']})
  const lines=readLines({input:child.stdout,crlfDelay:Infinity})
  lines.on('line',line=>{try{const e=JSON.parse(line);if(e.type==='thread.started'&&!threadId&&typeof e.thread_id==='string')threadId=e.thread_id;if(['web_search','web_search_call'].includes(e.item?.type))searched=true}catch{}})
  child.stdin.on('error',()=>{});child.stdin.end(input)
  const timer=setTimeout(()=>{
   timedOut=true
   if(process.platform==='win32')spawnSync('taskkill',['/PID',String(child.pid),'/T','/F'],{windowsHide:true,stdio:'ignore'})
   else child.kill()
  },draw?360000:180000)
  child.on('error',()=>{clearTimeout(timer);reject(Error('无法启动 Codex CLI'))})
  child.on('close',code=>{
   clearTimeout(timer)
   try{
    if(code!==0||timedOut)throw Error()
    if(draw)return resolve(picture(env.CODEX_HOME,threadId))
    const msg=fs.readFileSync(out,'utf8').trim();if(!msg)throw Error()
    resolve((opt.search&&!searched?'未检测到联网搜索事件，请自行核实。\n':'')+Array.from(msg).slice(0,4000).join(''))
   }catch{reject(Error(draw?(timedOut?'生图等待超过 6 分钟':'Codex 未返回有效图片，请检查生图权限、额度或网络'):'Codex 未返回文本，请检查登录、版本、用量或网络'))}
  })
 }).finally(()=>fs.rmSync(work,{force:true,recursive:true,maxRetries:3}))
}
