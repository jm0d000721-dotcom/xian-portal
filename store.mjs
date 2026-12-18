// Multi-user store: sqlite under XIAN_DATA (default ./secure/data). Private, never serve statically.
import fs from 'node:fs'
import path from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import {randomBytes} from 'node:crypto'
import {fileURLToPath} from 'node:url'
const here=fileURLToPath(new URL('.',import.meta.url))
export const dataDir=path.resolve(process.env.XIAN_DATA||path.join(here,'secure','data'))
fs.mkdirSync(dataDir,{recursive:true,mode:0o700})
const db=new DatabaseSync(path.join(dataDir,'xian.sqlite'))
db.exec(`
CREATE TABLE IF NOT EXISTS users(
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 username TEXT NOT NULL UNIQUE COLLATE NOCASE,
 email TEXT, email_verified INTEGER NOT NULL DEFAULT 0,
 pass_salt TEXT NOT NULL, pass_hash TEXT NOT NULL,
 role TEXT NOT NULL DEFAULT 'user', created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS invites(
 code TEXT PRIMARY KEY, created_by TEXT NOT NULL, created_at INTEGER NOT NULL,
 expires_at INTEGER, used_by TEXT, used_at INTEGER, revoked INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS account_codes(
 profile_id TEXT PRIMARY KEY, code TEXT NOT NULL UNIQUE COLLATE NOCASE, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS bindings(
 user_id INTEGER NOT NULL, profile_id TEXT NOT NULL, created_at INTEGER NOT NULL,
 PRIMARY KEY(user_id,profile_id));
CREATE TABLE IF NOT EXISTS user_profiles(
 id TEXT PRIMARY KEY, user_id INTEGER NOT NULL, label TEXT NOT NULL,
 home TEXT NOT NULL, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS email_codes(
 email TEXT NOT NULL, code_hash TEXT NOT NULL, expires_at INTEGER NOT NULL,
 used_at INTEGER, created_at INTEGER NOT NULL);
`)
// email_codes migration for databases created before verification shipped:
// attempts caps guessing, ip backs per-IP send limits.
{
 const cols=db.prepare('PRAGMA table_info(email_codes)').all().map(c=>c.name)
 if(!cols.includes('attempts'))db.exec('ALTER TABLE email_codes ADD COLUMN attempts INTEGER NOT NULL DEFAULT 0')
 if(!cols.includes('ip'))db.exec('ALTER TABLE email_codes ADD COLUMN ip TEXT')
 db.exec('CREATE INDEX IF NOT EXISTS email_codes_email_created ON email_codes(email,created_at)')
}
export const now=()=>Date.now()
export const randomCode=(prefix='')=>prefix+randomBytes(12).toString('base64url').replace(/[-_]/g,'').slice(0,20).toUpperCase()
export const users={
 byName:name=>db.prepare('SELECT * FROM users WHERE username=? COLLATE NOCASE').get(name),
 create:(username,email,salt,hash,emailVerified=0)=>db.prepare('INSERT INTO users(username,email,email_verified,pass_salt,pass_hash,created_at) VALUES(?,?,?,?,?,?)').run(username,email||null,emailVerified?1:0,salt,hash,now()),
 list:()=>db.prepare('SELECT id,username,email,email_verified,role,created_at FROM users ORDER BY id').all(),
}
export const invites={
 create:(code,by,days)=>db.prepare('INSERT INTO invites(code,created_by,created_at,expires_at) VALUES(?,?,?,?)').run(code,by,now(),days?now()+days*86400000:null),
 get:code=>db.prepare('SELECT * FROM invites WHERE code=?').get(code),
 list:()=>db.prepare('SELECT code,created_by,created_at,expires_at,used_by,used_at,revoked FROM invites ORDER BY created_at DESC').all(),
 revoke:code=>db.prepare('UPDATE invites SET revoked=1 WHERE code=? AND used_by IS NULL').run(code),
 // Atomic one-time consume; returns true only for the first successful registration.
 consume:(code,username)=>{
  const r=db.prepare('UPDATE invites SET used_by=?,used_at=? WHERE code=? AND used_by IS NULL AND revoked=0 AND (expires_at IS NULL OR expires_at>?)').run(username,now(),code,now())
  return r.changes===1
 },
}
export const accountCodes={
 set:(profileId,code)=>db.prepare('INSERT INTO account_codes(profile_id,code,created_at) VALUES(?,?,?) ON CONFLICT(profile_id) DO UPDATE SET code=excluded.code').run(profileId,code,now()),
 byProfile:id=>db.prepare('SELECT * FROM account_codes WHERE profile_id=?').get(id),
 byCode:code=>db.prepare('SELECT * FROM account_codes WHERE code=? COLLATE NOCASE').get(code),
 list:()=>db.prepare('SELECT * FROM account_codes').all(),
}
export const bindings={
 add:(userId,profileId)=>db.prepare('INSERT OR IGNORE INTO bindings(user_id,profile_id,created_at) VALUES(?,?,?)').run(userId,profileId,now()),
 forUser:userId=>db.prepare('SELECT profile_id FROM bindings WHERE user_id=?').all(userId).map(r=>r.profile_id),
}
export const userProfiles={
 add:(id,userId,label,home)=>db.prepare('INSERT INTO user_profiles(id,user_id,label,home,created_at) VALUES(?,?,?,?,?)').run(id,userId,label,home,now()),
 forUser:userId=>db.prepare('SELECT * FROM user_profiles WHERE user_id=? ORDER BY created_at').all(userId),
 get:id=>db.prepare('SELECT * FROM user_profiles WHERE id=?').get(id),
}
// Email verification codes: store only an HMAC hash, short expiry, one-time use.
// Emails are stored normalized (trimmed, lowercased) by the caller.
export const emailCodes={
 // Issuing a new code supersedes any still-unused code for the same email.
 add:(email,codeHash,ttlMs=600000,ip=null)=>{
  db.prepare('UPDATE email_codes SET used_at=? WHERE email=? AND used_at IS NULL').run(now(),email)
  const r=db.prepare('INSERT INTO email_codes(email,code_hash,expires_at,created_at,ip) VALUES(?,?,?,?,?)').run(email,codeHash,now()+ttlMs,now(),ip)
  return Number(r.lastInsertRowid)
 },
 // Latest unused code row for an email (may already be expired), or undefined.
 active:email=>db.prepare('SELECT rowid AS id,* FROM email_codes WHERE email=? AND used_at IS NULL ORDER BY created_at DESC,rowid DESC LIMIT 1').get(email),
 bumpAttempt:id=>{db.prepare('UPDATE email_codes SET attempts=attempts+1 WHERE rowid=?').run(id)
  return db.prepare('SELECT attempts FROM email_codes WHERE rowid=?').get(id)?.attempts},
 // Atomic one-time consume; false if already used/superseded or expired.
 consume:id=>db.prepare('UPDATE email_codes SET used_at=? WHERE rowid=? AND used_at IS NULL AND expires_at>?').run(now(),id,now()).changes===1,
 invalidate:id=>db.prepare('UPDATE email_codes SET used_at=? WHERE rowid=? AND used_at IS NULL').run(now(),id),
 lastAt:email=>db.prepare('SELECT MAX(created_at) AS t FROM email_codes WHERE email=?').get(email)?.t||0,
 countSince:(email,since)=>db.prepare('SELECT COUNT(*) AS n FROM email_codes WHERE email=? AND created_at>?').get(email,since).n,
 countIpSince:(ip,since)=>ip?db.prepare('SELECT COUNT(*) AS n FROM email_codes WHERE ip=? AND created_at>?').get(ip,since).n:0,
}
export {db}
