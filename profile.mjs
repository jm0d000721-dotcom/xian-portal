import fs from 'node:fs'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import {spawnSync} from 'node:child_process'
export const here=fileURLToPath(new URL('.',import.meta.url))
export const bot=path.resolve(process.env.BOT_ROOT||path.join(here,'bot')),base=path.join(bot,'private')
export const cli=path.resolve(process.env.CODEX_JS||path.join(bot,'node_modules/@openai/codex/bin/codex.js'))
export const accountsDir=path.resolve(process.env.XIAN_ACCOUNTS||path.join(here,'secure/profiles'))
const directory=accountsDir
const isid=id=>/^[a-z][a-z0-9_-]{0,23}$/.test(id)&&id!=='default'
export function profiles(){
 const list=[{id:'default',label:'主账号',home:base}]
 if(fs.existsSync(directory)){
 for(const d of fs.readdirSync(directory,{withFileTypes:true})){
 if(!d.isDirectory()||!isid(d.name))continue
 const home=path.join(directory,d.name)
 try{
 const {label}=JSON.parse(fs.readFileSync(path.join(home,'label.json'),'utf8'))
 if(typeof label==='string')list.push({id:d.name,home,label})
 }catch{}
 }
 }
 return list
}
export const sharedProfiles=profiles
export function ownProfileHome(dataDir,userId,profileId){return path.join(dataDir,'users',String(userId),profileId)}
export function environment(home,config={}){
 const env={...process.env,CODEX_HOME:path.join(home,'codex')}
 for(const k of ['OPENAI_API_KEY','CODEX_API_KEY','OPENAI_BASE_URL','OPENAI_ORG_ID','OPENAI_PROJECT_ID','CODEX_AUTH_JSON','CODEX_ACCESS_TOKEN'])delete env[k]
 if(config.cliProxy){
 const proxy=new URL(config.cliProxy)
 if(!['http:','https:','socks5:','socks5h:'].includes(proxy.protocol))throw Error('代理格式错误')
 env.HTTP_PROXY=env.HTTPS_PROXY=env.ALL_PROXY=proxy.href
 env.NO_PROXY='localhost,127.0.0.1,::1'
 }
 return env
}
export function logged(home,cfg){
 if(!fs.existsSync(cli)||!fs.existsSync(path.join(home,'codex')))return false
 const result=spawnSync(process.execPath,[cli,'login','status'],{encoding:'utf8',env:environment(home,cfg),timeout:10000,windowsHide:true})
 return result.status===0&&/logged in (with|using) ChatGPT/i.test(result.stdout+result.stderr)
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
 const [cmd,id,label]=process.argv.slice(2)
 if(cmd==='list'){for(const p of profiles())console.log(p.id,p.label,logged(p.home)?'已登录':'未登录')}
 else if(cmd==='add'&&isid(id)&&label&&label.length<=24){
 if(!fs.existsSync(cli))throw Error('请检查 BOT_ROOT 或 CODEX_JS')
 const dest=path.join(directory,id)
 if(fs.existsSync(dest))throw Error('该标识已存在，请换一个标识，避免覆盖已有账号')
 fs.mkdirSync(path.join(dest,'codex'),{recursive:true,mode:0o700})
 const cfg=fs.existsSync(path.join(base,'config.json'))?JSON.parse(fs.readFileSync(path.join(base,'config.json'),'utf8').replace(/^\uFEFF/,'')):{}
 const args=[cli,'login']
 if(!process.argv.includes('--browser'))args.push('--device-auth')
 const p=spawnSync(process.execPath,args,{env:environment(dest,cfg),stdio:'inherit'})
 if(p.status!==0||!logged(dest,cfg))throw Error('本次授权未完成，账号未加入列表。重试请换新标识。')
 fs.writeFileSync(path.join(dest,'label.json'),JSON.stringify({label}),{mode:0o600,flag:'wx'})
 console.log('已加入账号，在页面重新打开切换面板即可。')
 }else{console.log('node profile.mjs list | node profile.mjs add 标识 显示名称 [--browser]');process.exitCode=1}
}
