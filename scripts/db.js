// One-way bootstrap into an empty D1 or incremental schema migrations.
// Execute via npm run db -- <action> [file] [--remote].
import {execFileSync} from 'node:child_process';
import {readFileSync,writeFileSync,mkdirSync,readdirSync,unlinkSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {isCalendarRound,mondayOf,weekSeconds} from '../shared/draw-calendar.ts';
process.umask(0o077);
const args=process.argv.slice(2);
const remote=args.includes('--remote');
const [action,file]=args.filter(a=>a!=='--remote');
const config='wrangler.remote.json';
const drawTables=['draw_rounds','draw_entries','prize_actions'];
const tables=['invite_limits','invitations','cards','points','waivers','periods','payouts','bookings','rejected_cards','revenue','withdrawals',...drawTables];
const proofTables=['proofs','rejected_proofs'];
const allTables=[...tables,...proofTables];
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
 const [ids,...rows]=query(['SELECT id FROM creators',...tables.map(t=>'SELECT * FROM '+t+' ORDER BY rowid')].join(';'));
 if(ids.length!==1||ids[0].id!=='personal')throw Error('此脚本仅迁移个人版，拒绝跳过其他创作者。');
 for(const table of proofTables){
   const proofs=[];
   for(;;){
     const [batch]=query('SELECT * FROM '+table+' ORDER BY rowid LIMIT 12 OFFSET '+proofs.length);
     proofs.push(...batch);
     if(batch.length<12)break;
   }
   rows.push(proofs);
 }
 return {schema:migrations,tables:Object.fromEntries(allTables.map((t,i)=>[t,rows[i]]))};
}
function literal(v){
 if(v===null)return 'NULL';
 if(Number.isSafeInteger(v))return String(v);
 if(typeof v!=='string')throw Error('备份字段类型错误');
 return "CAST(X'"+Buffer.from(v).toString('hex')+"' AS TEXT)";
}
function validate(data,fromVersion=migrations.length){
 if(JSON.stringify(data.schema)!==JSON.stringify(migrations))throw Error('备份与迁移版本不同，请先在来源库升级。');
 const test=new DatabaseSync(':memory:');
 try{
   const schema=migrations.slice(0,fromVersion);
   for(const file of schema)test.exec(readFileSync('migrations/'+file,'utf8'));
   const sql=[];
   for(const table of allTables){
     const cols=test.prepare('PRAGMA table_info('+table+')').all().map(c=>c.name);
     for(const row of data.tables[table]){
       if(row.creator_id!=='personal'||Object.keys(row).length!==cols.length)throw Error('备份字段不匹配');
       const split=proofTables.includes(table)&&row.images!=='[]';
       const line='INSERT INTO '+table+' ('+cols.join(',')+') VALUES ('+cols.map(k=>literal(split&&k==='images'?'':row[k])).join(',')+');';
       test.exec(line);sql.push(line);
       if(split){
         // Keep each D1 import statement short even with several screenshots.
         const files=JSON.parse(row.images);
         if(!Array.isArray(files)||files.length<1||files.length>3||files.some(f=>!/^data:image\/jpeg;base64,[a-zA-Z0-9+/]+=*$/.test(f)))throw Error('证明图片格式错误');
         for(let i=0;i<row.images.length;i+=32000){
           const part='UPDATE '+table+' SET images=images||'+literal(row.images.slice(i,i+32000))+' WHERE creator_id='+literal(row.creator_id)+' AND request_id='+literal(row.request_id)+';';
           test.exec(part);sql.push(part);
         }
       }
     }
   }
   // Apply data migrations to the actual backed up rows. Running them on
   // an empty database would lose both the schedule and the ledger baseline.
   if(fromVersion<migrations.length){
     // From 0020 on, refunds may create a shortfall after scheduling.
     // Those series are checked against their original funding below.
     if(fromVersion<20&&test.prepare('SELECT 1 FROM draw_pool WHERE paid+reserved>credited').get())throw Error('公共奖池超支');
     test.exec('BEGIN');
     for(const file of migrations.slice(fromVersion))test.exec(readFileSync('migrations/'+file,'utf8'));
     test.exec('COMMIT');
     for(const table of ['periods','draw_rounds','draw_entries']){
       data.tables[table]=test.prepare('SELECT * FROM '+table+' ORDER BY rowid').all().map(row=>({...row}));
     }
     return validate(data);
   }
   if(test.prepare('SELECT 1 FROM invitation_capacity WHERE issued>seats AND seats<1000').get())throw Error('邀请数量超过上限');
   if(test.prepare('PRAGMA foreign_key_check').get())throw Error('外键核对失败');
   if(test.prepare(`SELECT 1 FROM proofs p LEFT JOIN points e ON p.creator_id=e.creator_id AND e.event='proof:'||p.request_id
     WHERE p.state='approved' AND (e.code IS NOT p.code OR e.score IS NOT p.score)`).get())throw Error('审核记录与贡献分不一致');
   if(test.prepare(`SELECT 1 FROM withdrawals w JOIN payouts p USING(creator_id,year,code)
     WHERE p.amount<=0 OR (w.state='pending' AND p.state!='due')
       OR (w.state='approved' AND (p.state NOT IN ('due','sent') OR (p.state='sent' AND p.sent_at IS NULL)))
       OR (w.state='returned' AND coalesce(trim(w.comment),'')='')`).get())throw Error('提现记录与转账状态不一致');
   const mismatch=test.prepare(`SELECT p.year FROM periods p LEFT JOIN payouts b USING(creator_id,year)
     GROUP BY p.creator_id,p.year HAVING p.pool!=coalesce(sum(amount),0)+coalesce(p.reserve,0) OR p.units!=coalesce(sum(b.units),0)`).get();
   if(mismatch)throw Error('年度金额或权重核对失败 '+mismatch.year);
   const mismatchGroup=test.prepare(`SELECT p.year FROM periods p LEFT JOIN payouts b USING(creator_id,year)
     WHERE p.reserve IS NULL GROUP BY p.creator_id,p.year HAVING
     (p.invite_bps IS NULL AND (p.invite_pool IS NOT NULL OR p.invite_units IS NOT NULL OR count(b.audience)>0))
     OR (p.invite_bps IS NOT NULL AND (
       p.invite_pool IS NOT (p.pool*p.invite_bps+5000)/10000 OR count(b.audience)!=count(*)
       OR p.invite_pool IS NOT sum(CASE WHEN b.audience='invited' THEN b.amount ELSE 0 END)
       OR p.invite_units IS NOT sum(CASE WHEN b.audience='invited' THEN b.units ELSE 0 END)
       OR (p.invite_pool>0 AND p.invite_units=0)
       OR (p.pool>p.invite_pool AND p.units=p.invite_units)))`).get();
   if(mismatchGroup)throw Error('分组金额或权重核对失败 '+mismatchGroup.year);
   const badReserve=test.prepare(`SELECT p.year FROM periods p JOIN payouts b USING(creator_id,year)
     JOIN cards c ON c.creator_id=b.creator_id AND c.code=b.code
     WHERE p.reserve IS NOT NULL GROUP BY p.creator_id,p.year HAVING
     p.seat_limit IS NULL OR p.invite_pool IS NOT NULL OR p.invite_bps IS NOT NULL
     OR count(b.audience)!=count(*) OR count(b.honor_amount)!=count(*)
     OR sum(b.amount IS NOT b.base_amount+b.honor_amount+b.seat_amount)>0
     OR sum(b.base_amount IS NOT CASE WHEN b.units>0 THEN p.pool/5000 ELSE 0 END)>0
     OR sum(b.seat_amount IS NOT CASE WHEN c.invite IS NOT NULL AND b.units>0
       THEN p.pool*(CASE WHEN p.snapshot LIKE 'reserve-v3-%' THEN 30 ELSE 40 END)/100/p.seat_limit ELSE 0 END)>0
     OR sum(CASE WHEN b.audience='invited' THEN b.units ELSE 0 END) IS NOT p.invite_units
     OR sum(b.honor_amount) IS NOT CASE WHEN p.invite_units>0 THEN p.pool*(CASE WHEN p.snapshot LIKE 'reserve-v3-%' THEN 30 ELSE 40 END)/100 ELSE 0 END
     OR sum(CASE WHEN b.audience='public' OR b.units=0 THEN b.honor_amount ELSE 0 END)>0`).get();
   if(badReserve)throw Error('公共奖池与个人分红明细核对失败 '+badReserve.year);
   for(const p of data.tables.periods){
     // New bills record the ledger total seen at confirmation, which may
     // differ from both the manual settlement amount and today's receipts.
     const match=/-ledger-(-?\d+)$/.exec(p.snapshot);
     if(match&&(p.auto_credit!==Number(BigInt(match[1])*6n/100n)||p.auto_credit>p.reserve))
       throw Error('公共奖池已入池金额核对失败 '+p.year);
   }
   // Validate a promise against the funds present when scheduled, even if
   // later refunds temporarily exceed the uncommitted balance.
   const rounds=test.prepare('SELECT s.*,r.funding FROM draw_summary s JOIN draw_rounds r USING(creator_id,starts) ORDER BY s.starts').all();
   let paidBefore=0;
   for(let i=0;i<rounds.length;){
     const {weeks}=rounds[i];
     const series=rounds.slice(i,i+weeks);
     const total=series.reduce((n,r)=>n+r.budget,0);
     if(series[0].funding!==paidBefore+total)throw Error('公共奖池排期资金不一致');
     paidBefore+=series.reduce((n,r)=>n+r.paid,0);
     // A series can straddle 0019: completed draws keep their original
     // timestamps, remaining draws begin on the Monday of their own week.
     const monday=mondayOf(series[0].starts);
     if(series.length!==weeks||series.some((r,j)=>r.weeks!==weeks||r.week!==j+1||
       (isCalendarRound(r)?r.starts!==monday+weekSeconds*j:
         (!r.drawn||r.starts!==series[0].starts+weekSeconds*j||(j>0&&isCalendarRound(series[j-1]))))||
       r.budget!==Math.floor(total/weeks)+Number(j<total%weeks))||
       (i>0&&monday<=mondayOf(rounds[i-1].starts)))throw Error('红包排期或预算不一致');
     i+=weeks;
   }
   if(test.prepare(`SELECT 1 FROM draw_summary r WHERE
     (drawn IS NULL AND paid!=0) OR (drawn IS NOT NULL AND (
       eligible>joined OR winners!=min(eligible,10) OR paid>budget-(10-winners)
       OR (winners=10 AND paid!=budget)
       OR (winners>0 AND (SELECT amount FROM draw_entries e WHERE e.creator_id=r.creator_id AND e.starts=r.starts AND best=1)
         IS NOT (SELECT max(amount) FROM draw_entries e WHERE e.creator_id=r.creator_id AND e.starts=r.starts))
     ))`).get())throw Error('红包开奖与报名或派奖明细不一致');
   if(test.prepare('SELECT 1 FROM prize_accounts WHERE balance<0').get())throw Error('红包余额不足');
   if(test.prepare(`SELECT 1 FROM prize_actions a LEFT JOIN points p
     ON p.creator_id=a.creator_id AND p.event='packet:'||a.request_id WHERE
       (a.state='converted' AND (p.code IS NOT a.code OR p.score IS NOT a.amount/100))
       OR ((a.state='sent')!=(a.sent_at IS NOT NULL))
       OR ((a.state IN ('approved','returned','sent'))!=(a.decided IS NOT NULL))`).get())
     throw Error('红包兑换或转账记录不一致');
   return sql;
 }finally{test.close()}
}
function summary(data){
 console.log(allTables.map(t=>t+'='+data.tables[t].length).join('  '));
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
   cfg.vars.COFFEE_SHARED='1';
   delete cfg.services;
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
   // Upgrade only recognized schema prefixes, leaving the backup itself intact.
   const version=data.schema?.length;
   if(migrations.at(-1)==='0021_variable_draw_weeks.sql'&&version>=4&&version<=20&&
      JSON.stringify(data.schema)===JSON.stringify(migrations.slice(0,version))){
     if(version<6)data.tables.invitations=data.tables.invitations.map(row=>({...row,kind:'legacy',initial:0,title:''}));
     if(version<7)data.tables.periods=data.tables.periods.map(row=>({...row,invite_bps:null,invite_pool:null,invite_units:null}));
     if(version<7)data.tables.payouts=data.tables.payouts.map(row=>({...row,audience:null}));
     const issued=data.tables.invitations.length;
     if(version<8)data.tables.invite_limits=issued>30?[{creator_id:'personal',seats:Math.min(issued,1000)}]:[];
     if(version<9)data.tables.periods=data.tables.periods.map(row=>({...row,reserve:null,seat_limit:null}));
     if(version<9)data.tables.payouts=data.tables.payouts.map(row=>({...row,base_amount:null,honor_amount:null,seat_amount:null}));
     if(version<10)data.tables.cards=data.tables.cards.map(row=>({...row,identity_key:null}));
     if(version<11)data.tables.cards=data.tables.cards.map(row=>({...row,private_label:null}));
     if(version<12)data.tables.bookings=[];
     if(version<13){
       data.tables.rejected_cards=[];
       data.tables.rejected_proofs=[];
       const established=new Set(['points','payouts','waivers'].flatMap(t=>data.tables[t].map(r=>r.code)));
       data.tables.cards=data.tables.cards.map(row=>({...row,receipt:null,
         issued:Number(['active','left','legacy'].includes(row.status)||row.identity_key!==null||established.has(row.code))}));
     }
     if(version<14)data.tables.revenue=[];
     if(version<15)data.tables.revenue=data.tables.revenue.map(row=>({...row,dividend:1}));
     if(version<16)data.tables.withdrawals=[];
     if(version<17)for(const table of drawTables)data.tables[table]=[];
     else if(version===17)data.tables.draw_rounds=data.tables.draw_rounds.map(r=>({...r,closes:r.starts+600,draw_at:r.starts+600}));
     data.schema=migrations;
   }
   const sql=validate(data,Math.max(18,version));
   if(action==='check')return summary(data);
   if(action==='verify')return verify(data);
   const target=getData();
   if(allTables.some(t=>target.tables[t].length))throw Error('目标库非空，拒绝写入。升级请使用 migrate。');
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
