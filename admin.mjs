import {scryptSync,randomBytes} from 'node:crypto'
import fs from 'node:fs'
import {fileURLToPath} from 'node:url'
if(process.stdin.isTTY){console.error('请通过终端的隐藏输入提供密码，详情见 MUSE.md。');process.exit(1)}
const input=fs.readFileSync(0,'utf8').replace(/\r?\n$/,'')
if(input.length<10||input.length>256)throw Error('长度应为 10 到 256 个字符')
const salt=randomBytes(24)
const key=scryptSync(input,salt,64,{N:65536,r:8,p:1,maxmem:1024**2*96})
const file=fileURLToPath(new URL('secure/admin.json',import.meta.url))
const tmp=file+'.'+randomBytes(8).toString('hex')
fs.writeFileSync(tmp,JSON.stringify({username:'Nene',salt:salt.toString('base64'),hash:key.toString('base64')}),{mode:0o600,flag:'wx'})
fs.renameSync(tmp,file)
console.log('已生成 Nene 的登录校验文件。')
