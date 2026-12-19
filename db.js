// One-way bootstrap into an empty D1 or incremental schema migrations.
// Execute via npm run db -- <action> [file] [--remote].
import {execFileSync} from 'node:child_process';
import {readFileSync,writeFileSync,mkdirSync,readdirSync,unlinkSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
process.umask(0o077);
const args=process.argv.slice(2);
const remote=args.includes('--remote');
const [action,file]=args.filter(a=>a!=='--remote');
const config='wrangler.remote.json';
const tables=['invitations','cards','points','waivers','periods','payouts','proofs'];
const migrations=readdirSync('migrations').filter(f=>f.endsWith('.sql')).sort();
const flags=remote?['--remote','--config',config]:['--local'];
if(process.env.FANS_STATE&&!remote)flags.push('--persist-to',process.env.FANS_STATE);
function cli(cmd,json=false){
 const out=execFileSync('node_modules/.bin/wrangler',['d1',...cmd,'DB',...flags,...(json?['--json']:[])],{
    stdio:json?['ignore','pipe','inherit']:['ignore','inherit','inherit'],encoding:'utf8',maxBuffer:128*1024*1024});
 if(json)return JSON.parse(out);
}
function execute(opts,json=false){
 return execFileSync('node_modules/.bin/wrangler',['d1','execute','DB',...flags,...opts,...(json?['--json']:[])],{
   encoding:'utf8',stdio:json?['ignore','pipe','pipe']:['ignore','inherit','inherit'],maxBuffer:128*1024*1024});
}
const query=sql=>JSON.parse(execute(['--command',sql],true)).map(x=>x.results);
function getData(){
 const [ids,...rows]=query(['SELECT id FROM creators',...tables.slice(0,-1).map(t=>'SELECT * FROM '+t+' ORDER BY rowid')].join(';'));
 if(ids.length!==1||ids[0].id!=='personal')throw Error('此脚本仅迁移个人版，拒绝跳过其他创作者。');
 const proofs=[];
 for(;;){
   const [batch]=query('SELECT * FROM proofs ORDER BY rowid LIMIT 12 OFFSET '+proofs.length);
   proofs.push(...batch);
   if(batch.length<12)break;
 }
 rows.push(proofs);
 return {schema:migrations,tables:Object.fromEntries(tables.map((t,i)=>[t,rows[i]]))};
}
function literal(v){
 if(v===null)return 'NULL';
 if(Number.isSafeInteger(v))return String(v);
 if(typeof v!=='string')throw Error('备份字段类型错误');
 return "CAST(X'"+Buffer.from(v).toString('hex')+"' AS TEXT)";
}
function validate(data){
 if(JSON.stringify(data.schema)!==JSON.stringify(migrations))throw Error('备份与迁移版本不同，请先在来源库升级。');
 const test=new DatabaseSync(':memory:');
 try{
   for(const file of migrations)test.exec(readFileSync('migrations/'+file,'utf8'));
   const sql=[];
   for(const table of tables){
     const cols=test.prepare('PRAGMA table_info('+table+')').all().map(c=>c.name);
     for(const row of data.tables[table]){
       if(row.creator_id!=='personal'||Object.keys(row).length!==cols.length)throw Error('备份字段不匹配');
       const split=table==='proofs';
       const line='INSERT INTO '+table+' ('+cols.join(',')+') VALUES ('+cols.map(k=>literal(split&&k==='images'?'':row[k])).join(',')+');';
       test.exec(line);sql.push(line);
       if(split){
         // Keep each D1 import statement short even with several screenshots.
         const files=JSON.parse(row.images);
         if(!Array.isArray(files)||files.length<1||files.length>3||files.some(f=>!/^data:image\/jpeg;base64,[a-zA-Z0-9+/]+=*$/.test(f)))throw Error('证明图片格式错误');
         for(let i=0;i<row.images.length;i+=32000){
           const part='UPDATE proofs SET images=images||'+literal(row.images.slice(i,i+32000))+' WHERE creator_id='+literal(row.creator_id)+' AND request_id='+literal(row.request_id)+';';
           test.exec(part);sql.push(part);
         }
       }
     }
   }
   if(test.prepare('PRAGMA foreign_key_check').get())throw Error('外键核对失败');
   if(test.prepare(`SELECT 1 FROM proofs p LEFT JOIN points e ON p.creator_id=e.creator_id AND e.event='proof:'||p.request_id
     WHERE p.state='approved' AND (e.code IS NOT p.code OR e.score IS NOT p.score)`).get())throw Error('审核记录与贡献分不一致');
   const mismatch=test.prepare(`SELECT p.year FROM periods p LEFT JOIN payouts b USING(creator_id,year)
     GROUP BY p.creator_id,p.year HAVING p.pool!=coalesce(sum(amount),0) OR p.units!=coalesce(sum(b.units),0)`).get();
   if(mismatch)throw Error('年度金额或权重核对失败 '+mismatch.year);
   return sql;
 }finally{test.close()}
}
function summary(data){
 console.log(tables.map(t=>t+'='+data.tables[t].length).join('  '));
}
function verify(source){
 const target=getData();
 try{assert.deepStrictEqual(target,source)}catch{throw Error('导入前后数据不一致，请暂停写入并检查目标库。')}
 summary(target);
 console.log('逐行核对通过');
}
function main(){
 if(action==='configure'){
   if(!/^[a-f\d]{8}(-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(file||''))throw Error('请指定实际 D1 UUID');
   const cfg=JSON.parse(readFileSync('wrangler.jsonc','utf8'));
   cfg.name='fans-personal';
   cfg.d1_databases[0]={binding:'DB',database_name:'fans-personal',database_id:file};
   cfg.vars.ALLOW_REMOTE='1';
   writeFileSync(config,JSON.stringify(cfg,null,2)+'\n',{flag:'wx'});return;
 }
 if(remote){
   const cfg=JSON.parse(readFileSync(config,'utf8'));
   if(!cfg.d1_databases[0].database_id||cfg.d1_databases[0].database_id.startsWith('00000000-'))throw Error('请配置远程数据库');
 }
 if(action==='migrate')return cli(['migrations','apply']);
 if(action==='list')return cli(['migrations','list']);
 mkdirSync('.backups',{recursive:true,mode:0o700});
 if(action==='backup'){
   const data=getData();validate(data);
   const name=file||'.backups/'+(remote?'remote-':'local-')+Date.now()+'.json';
   writeFileSync(name,JSON.stringify(data,null,2)+'\n',{flag:'wx',mode:0o600});
   summary(data);console.log(name);return;
 }
 if(['check','import','verify'].includes(action)&&file){
   const data=JSON.parse(readFileSync(file,'utf8'));
   const sql=validate(data);
   if(action==='check')return summary(data);
   if(action==='verify')return verify(data);
   const target=getData();
   if(tables.some(t=>target.tables[t].length))throw Error('目标库非空，拒绝写入。升级请使用 migrate。');
   if(!sql.length)throw Error('备份无业务记录。');
   const temp='.backups/'+randomUUID()+'.sql';
   try{
     writeFileSync(temp,sql.join('\n')+'\n',{mode:0o600,flag:'wx'});
     execute(['--file',temp,'--yes'],true);
   }finally{try{unlinkSync(temp)}catch{}}
   return verify(data);
 }
 throw Error('用法：npm run db -- configure <UUID> | migrate | list | backup [文件] | check/import/verify <文件> [--remote]');
}
try{main()}catch(error){
 console.error(error.status?'Wrangler 命令失败，请检查目标配置及迁移版本。':error.message);
 process.exitCode=1;
}
