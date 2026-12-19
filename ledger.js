import './rewards.js';
import {proofActions} from './proofs.js';
const {settle,levels,weights,money,fmt}=globalThis.demoRewards;
export const text=(value,max=120)=>typeof value==='string'&&value.trim().length<=max?value.trim():'';
export const reply=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
export const fail=(message,status=400)=>reply({message},status);
const columns=`c.number,c.code,c.status,c.initial,c.title,
 COALESCE((SELECT sum(score) FROM points s WHERE s.creator_id=c.creator_id AND s.code=c.code),0) AS score,
 (SELECT json_group_array(json_object('tier',tier,'status',state)) FROM waivers w
 WHERE w.creator_id=c.creator_id AND w.code=c.code AND w.state!='returned') AS exemptions`;
function forScoring(m){
 return {counts:[0,0,0,0],extra:0,initial:m.initial,prior:m.score,
   follow:m.status==='active'?'active':'left',requests:JSON.parse(m.exemptions)};
}
export function createLedger(env){
 const id=env.CREATOR_ID,db=env.DB;
 const sql=(q,...params)=>db.prepare(q).bind(id,...params);
 const rows=async(...args)=>(await sql(...args).all()).results;
 const proofs=proofActions({id,db,sql,rows,reply,fail,text});
 const revision=async()=>(await sql('SELECT revision FROM creators WHERE id=?').first()).revision;
 async function profile(code){
   const m=await sql('SELECT '+columns+' FROM cards c WHERE c.creator_id=? AND c.code=?',code).first();
   if(!m)return;
   const p=settle([forScoring(m)],weights,0n).profiles[0];
   const verified=['active','left'].includes(m.status);
   return {number:m.number,status:m.status,tier:verified?levels[p.tier].name:'待核验',title:verified?m.title:'',
     contribution:verified?m.score:0,tierId:p.tier,promoted:p.promoted};
 }
 async function publicCard(code){
   const m=await profile(code);
   if(!m)return fail('找不到这张身份卡。',404);
   const {number,status,tier,title,contribution}=m;
   return reply({number,status,tier,title,contribution});
 }
 async function privateCard(code,reason){
   const m=await profile(code);
   if(!m||!['active','left'].includes(m.status))return fail('请等待创作者核验粉丝身份。',403);
   if(reason!==undefined){
     const message=text(reason,400);
     if(!message||!m.promoted||m.status!=='active')return fail('仅已晋升且关注中的成员可以提交申请，请填写申请理由。');
     const saved=await sql(`INSERT INTO waivers(creator_id,code,tier,reason,request_id) VALUES(?,?,?,?,?)
       ON CONFLICT DO NOTHING RETURNING tier`,code,m.tierId,message,crypto.randomUUID()).first();
     if(!saved)return fail('当前等级已有免折扣申请或已通过。',409);
   }
   const history=await rows(`SELECT p.year,p.amount,p.state,p.basis,p.units,p.sent_at,b.pool,b.units as total
    FROM payouts p JOIN periods b USING(creator_id,year) WHERE p.creator_id=? AND p.code=? ORDER BY p.year DESC`,code);
   const recent=history[0];
   const waiver=await sql('SELECT state,comment FROM waivers WHERE creator_id=? AND code=? AND tier=? ORDER BY rowid DESC LIMIT 1',code,m.tierId).first();
   return reply({year:recent?.year,amount:recent?money(BigInt(recent.amount)):'暂无结算',
     budget:recent?money(BigInt(recent.pool)):'—',basis:recent?.basis||'—',
     portion:recent?fmt(recent.units/10)+' / '+fmt(recent.total/10):'—',history,
     waiver,canApply:m.status==='active'&&m.promoted&&(!waiver||waiver.state==='returned')});
 }
 async function period(body,commit){
   const {year,income,bps}=body;
   if(!Number.isInteger(year)||year<2000||year>2199||!Number.isSafeInteger(income)||income<1||
       income>1000000000000||!Number.isInteger(bps)||bps<1||bps>10000)return fail('检查年度、净收益和回馈比例。');
   if(await sql('SELECT year FROM periods WHERE creator_id=? AND year=?',year).first())return fail('该年度已结算，不能重复生成账单。',409);
   const version=await revision();
   const members=await rows('SELECT '+columns+' FROM cards c WHERE c.creator_id=? ORDER BY c.number');
   if(members.some(m=>m.status==='review'))return fail('还有待复核的关注状态，请先处理。');
   const eligible=members.filter(m=>['active','left'].includes(m.status));
   const pool=BigInt(income)*BigInt(bps)/10000n;
   const {profiles,amounts,total}=settle(eligible.map(forScoring),weights,pool);
   if(!total||!pool)return fail('预算或总权重为零，暂不结算。');
   const lines=eligible.map((m,i)=>({number:m.number,code:m.code,amount:Number(amounts[i]),units:profiles[i].units,basis:profiles[i].origin}));
   const snapshot=[year,income,bps,version].join('-');
   if(!commit)return reply({snapshot,pool:Number(pool),lines});
   if(body.snapshot!==snapshot)return fail('名单或规则已变化，请重新预览。',409);
   // A stale revision produces NULL in a NOT NULL column, rolling back the complete D1 batch.
   const saves=[sql(`INSERT INTO periods(creator_id,year,income,bps,pool,units,snapshot)
     VALUES(?,?,?,?,?,?,(SELECT ? FROM creators WHERE id=? AND revision=?))`,year,income,bps,Number(pool),total,snapshot,id,version)];
   for(let i=0;i<lines.length;i+=50){
     saves.push(sql(`INSERT INTO payouts(creator_id,year,code,amount,units,basis)
       SELECT ?,?,value->>'code',value->>'amount',value->>'units',value->>'basis' FROM json_each(?)`,
       year,JSON.stringify(lines.slice(i,i+50))));
   }
   try{await db.batch(saves)}catch{return fail('未写入，请刷新名单并检查是否已结算。',409)}
   return reply({year,pool:Number(pool),count:lines.length});
 }
 async function admin(action,b){
   const {code}=b;
   if(action==='proof-images'||action==='review-proof')return proofs.admin(action,b);
   if(action==='list'){
     const members=await rows(`SELECT ${columns},c.platform,c.fan,c.channel,c.contact,c.joined_at,i.label
       FROM cards c LEFT JOIN invitations i ON i.creator_id=c.creator_id AND i.token=c.invite
       WHERE c.creator_id=? ORDER BY c.number`);
     const profiles=settle(members.map(forScoring),weights,0n).profiles;
     return reply({members:members.map((m,i)=>({...m,tier:levels[profiles[i].tier].name,weight:profiles[i].units/10})),
       invitations:await rows(`SELECT i.label,i.token FROM invitations i LEFT JOIN cards c ON c.creator_id=i.creator_id
         AND c.invite=i.token WHERE i.creator_id=? AND c.code IS NULL ORDER BY i.rowid DESC`),
       proofs:await proofs.list(),
       waivers:await rows("SELECT request_id,code,tier,reason FROM waivers WHERE creator_id=? AND state='pending'"),
       years:await rows('SELECT year,pool FROM periods WHERE creator_id=? ORDER BY year DESC')});
   }
   if(action==='invite'){
     const label=text(b.label,80);
     if(!label)return fail('请填写受邀粉丝备注。');
     const token=crypto.randomUUID();
     await sql('INSERT INTO invitations(creator_id,token,label) VALUES(?,?,?)',token,label).run();
     return reply({token});
   }
   if(action==='preview'||action==='finalize')return period(b,action==='finalize');
   if(action==='bills')return reply(await rows('SELECT * FROM payouts WHERE creator_id=? AND year=? ORDER BY amount DESC',b.year));
   if(action==='events')return reply(await rows('SELECT score,reason,created FROM points WHERE creator_id=? AND code=? ORDER BY rowid DESC',code));
   let saved;
   if(action==='member'){
     if(!['active','pending','left','review'].includes(b.status)||!Number.isInteger(b.initial)||!levels[b.initial]||
        typeof b.title!=='string'||b.title.length>40)return fail('请检查资料。');
     saved=await db.prepare('UPDATE cards SET status=?,initial=?,title=? WHERE creator_id=? AND code=? RETURNING number')
       .bind(b.status,b.initial,b.title.trim(),id,code).first();
   }else if(action==='score'){
     if(!Number.isInteger(b.score)||b.score<1||b.score>100000||!text(b.reason)||!text(b.event,64))return fail('请填写有效贡献分和说明。');
     saved=await sql(`INSERT INTO points(creator_id,event,code,reason,score) SELECT ?,?,?,?,?
       WHERE EXISTS(SELECT 1 FROM cards WHERE creator_id=? AND code=? AND status='active')
       ON CONFLICT DO NOTHING RETURNING event`,b.event,code,text(b.reason),b.score,id,code).first();
   }else if(action==='waiver'){
     if(!text(b.comment,300)||!['approved','returned'].includes(b.state))return fail('请填写审批意见。');
     saved=await db.prepare(`UPDATE waivers SET state=?,comment=?,decided=CURRENT_TIMESTAMP
       WHERE creator_id=? AND request_id=? AND state='pending' RETURNING request_id`).bind(b.state,b.comment,id,b.request).first();
   }else if(action==='pay'){
     const previous={contacted:'due',sent:'contacted',confirmed:'sent'}[b.state];
     if(typeof previous!=='string')return fail('请按顺序登记转账状态。');
     saved=await db.prepare(`UPDATE payouts SET state=?,sent_at=CASE WHEN ?='sent' THEN CURRENT_TIMESTAMP ELSE sent_at END
       WHERE creator_id=? AND code=? AND year=? AND state=? AND amount>0 RETURNING state`).bind(b.state,b.state,id,code,b.year,previous).first();
   }else return fail('未找到操作。',404);
   return saved?reply({ok:true}):fail('记录不存在、状态已变化或操作已完成，请刷新。',409);
 }
 return {admin,publicCard,privateCard,proofs};
}
