import fs from 'node:fs'
import path from 'node:path'
const cap=32*1024*1024
async function bytes(r){
 if(!r.ok||Number(r.headers.get('content-length'))>cap)throw Error('视频下载失败或超过 32 MiB')
 const chunks=[]
 let n=0
 for await(const b of r.body){
 if((n+=b.length)>cap)throw Error('视频过大')
 chunks.push(b)
 }
 return Buffer.concat(chunks)
}
export async function generate(home,prompt,workflow){
 const graph=JSON.parse(fs.readFileSync(workflow,'utf8').replace(/^\uFEFF/,''))
 let replaced=false
 for(const node of Object.values(graph)){
 if(node.inputs?.text==='__QQ_PROMPT__'){node.inputs.text=prompt;replaced=true}
 if(node.inputs?.seed===-1)node.inputs.seed=Math.floor(Math.random()*2**32)
 if(node.inputs?.noise_seed===-1)node.inputs.noise_seed=Math.floor(Math.random()*2**32)
 }
 if(!replaced)throw Error('缺少提示词占位符')
 const call=async(route,body)=>{
 const r=await fetch('http://127.0.0.1:8188/'+route,{redirect:'error',signal:AbortSignal.timeout(30000),...(body?{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)}:{})})
 if(!r.ok)throw Error('工作流请求失败')
 return r
 }
 const id=(await (await call('prompt',{prompt:graph})).json()).prompt_id
 if(!/^[a-z0-9-]{6,100}$/i.test(id||''))throw Error('无任务编号')
 for(let i=0;i<300;i++){
 const task=(await (await call('history/'+id)).json())[id]
 if(task){
 if(task.status?.status_str==='error')throw Error('生成失败')
 for(const node of Object.values(task.outputs||{}))for(const list of Object.values(node)){
 if(!Array.isArray(list))continue
 for(const item of list){
 const {filename,subfolder='',type}=item||{}
 if(type!=='output'||!/^([^/\\]+)\.mp4$/i.test(filename)||subfolder.includes('..')||/[:\\]/.test(subfolder))continue
 const b=await bytes(await call('view?'+new URLSearchParams({filename,subfolder,type})))
 if(b.toString('ascii',4,8)!=='ftyp')throw Error('非 MP4')
 const dir=path.join(home,'videos')
 fs.mkdirSync(dir,{recursive:true})
 const name=id+'.mp4'
 fs.writeFileSync(path.join(dir,name),b)
 return {file:'base64://'+b.toString('base64'),name}
 }
 }
 throw Error('工作流没有 MP4 输出')
 }
 await new Promise(r=>setTimeout(r,3000))
 }
 throw Error('等候超时')
}
