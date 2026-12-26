import {drawActions} from './draws.js';
import {revenueActions} from './revenue.js';
import {sharedCoffee,coffeeAdmin} from './coffee.js';
import '../shared/rewards.js';
import {proofActions} from './proofs.js';
const {settle,settleGroups,levels,weights,money,fmt}=globalThis.demoRewards;
export const text=(value,max=120)=>typeof value==='string'&&value.trim().length<=max?value.trim():'';
export const reply=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
export const fail=(message,status=400)=>reply({message},status);
const columns=`c.invite IS NOT NULL AS invited,c.number,c.code,c.status,c.initial,c.title,
 COALESCE((SELECT sum(score) FROM points s WHERE s.creator_id=c.creator_id AND s.code=c.code),0) AS score,
 (SELECT json_group_array(json_object('tier',tier,'status',state)) FROM waivers w
 WHERE w.creator_id=c.creator_id AND w.code=c.code AND w.state!='returned') AS exemptions`;
const latestWithdrawal=`LEFT JOIN withdrawals w ON w.id=(
 SELECT id FROM withdrawals WHERE creator_id=p.creator_id AND year=p.year AND code=p.code ORDER BY id DESC LIMIT 1)`;
function forScoring(m){
 return {invited:m.invited,counts:[0,0,0,0],extra:0,initial:m.initial,prior:m.score,
   follow:m.status==='active'?'active':'left',requests:JSON.parse(m.exemptions)};
}
export function createLedger(env){
 const id=env.CREATOR_ID,db=env.DB;
 const coffeeEnabled=sharedCoffee(env)||(!!env.COFFEE_ADMIN && !!id && id===env.COFFEE_OWNER_ID);
 const sql=(q,...params)=>db.prepare(q).bind(id,...params);
 const rows=async(...args)=>(await sql(...args).all()).results;
 const revenue=revenueActions({env,sql,reply,fail,coffeeEnabled});
 const draws=drawActions({env,sql,rows,reply,fail,text});
 const proofs=proofActions({id,db,sql,rows,reply,fail,text});
 const revision=async()=>(await sql('SELECT revision FROM creators WHERE id=?').first()).revision;
 async function profile(code){
   const m=await sql('SELECT '+columns+' FROM cards c WHERE c.creator_id=? AND c.code=?',code).first();
   if(!m)return;
   const p=settle([forScoring(m)],weights,0n).profiles[0];
   const verified=['active','left'].includes(m.status);
   return {number:m.number,status:m.status,tier:verified?levels[p.tier].name:levels[m.initial].name,title:verified?m.title:'',
     contribution:verified?m.score:0,tierId:p.tier,promoted:p.promoted};
 }
 async function publicCard(code,issue=false){
   const m=await profile(code);
   if(!m)return fail('身份卡不存在或已失效。',404);
   if(!['active','left'].includes(m.status))return fail('申请尚未通过核验，通过后才能领取身份卡。',403);
   const {number,status,tier,title,contribution}=m;
   return reply({number,status,tier,title,contribution,...(issue?{code}:{})});
 }
 async function withdraw(code,year){
   if(!Number.isInteger(year)||year<2000||year>2199)return fail('请选择账单年度。');
   const saved=await db.prepare(`INSERT INTO withdrawals(creator_id,year,code,request_id)
     SELECT creator_id,year,code,? FROM payouts p JOIN cards c USING(creator_id,code)
     WHERE creator_id=? AND code=? AND year=? AND amount>0 AND p.state='due' AND c.status IN ('active','left')
     ON CONFLICT DO NOTHING RETURNING id`).bind(crypto.randomUUID(),id,code,year).first();
   if(!saved)return fail('该账单已申请、正在转账或没有可提现金额，请重新查询。',409);
   return privateCard(code);
 }
 async function privateCard(code,reason,issue=false){
   const m=await profile(code);
   if(!m||!['active','left'].includes(m.status))return fail('请等待创作者核验粉丝身份。',403);
   if(reason!==undefined){
     const message=text(reason,400);
     if(!message||!m.promoted||m.status!=='active')return fail('仅已晋升且关注中的成员可以提交申请，请填写申请理由。');
     const saved=await sql(`INSERT INTO waivers(creator_id,code,tier,reason,request_id) VALUES(?,?,?,?,?)
       ON CONFLICT DO NOTHING RETURNING tier`,code,m.tierId,message,crypto.randomUUID()).first();
     if(!saved)return fail('当前等级已有免折扣申请或已通过。',409);
   }
   const history=await rows(`SELECT p.year,p.amount,p.state,p.basis,p.units,p.sent_at,p.audience,p.base_amount,p.honor_amount,p.seat_amount,
    b.seat_limit,w.state AS withdrawal,w.comment AS withdrawal_comment,
    CASE WHEN b.reserve IS NOT NULL THEN b.pool
      WHEN p.audience='invited' THEN b.invite_pool WHEN p.audience='public' THEN b.pool-b.invite_pool ELSE b.pool END AS pool,
    CASE WHEN b.reserve IS NOT NULL THEN b.invite_units
      WHEN p.audience='invited' THEN b.invite_units WHEN p.audience='public' THEN b.units-b.invite_units ELSE b.units END AS total
    FROM payouts p JOIN periods b USING(creator_id,year) ${latestWithdrawal} WHERE p.creator_id=? AND p.code=? ORDER BY p.year DESC`,code);
   const recent=history[0];
   const waiver=await sql('SELECT state,comment FROM waivers WHERE creator_id=? AND code=? AND tier=? ORDER BY rowid DESC LIMIT 1',code,m.tierId).first();
   return reply({...(issue?{card:{number:m.number,status:m.status,tier:m.tier,title:m.title,contribution:m.contribution,code}}:{}),
     wallet:await draws.wallet(code),tier:m.tier,contribution:m.contribution,year:recent?.year,amount:recent?money(BigInt(recent.amount)):'暂无结算',
     audience:recent?.audience,budget:recent?money(BigInt(recent.pool)):'—',basis:recent?.basis||'—',
     portion:recent?.total&&(recent.seat_limit==null||recent.audience==='invited')?fmt(recent.units/10)+' / '+fmt(recent.total/10):'—',history,
     waiver,canApply:m.status==='active'&&m.promoted&&(!waiver||waiver.state==='returned')});
 }
 async function period(body,commit){
   const {year,income,bps}=body;
   if(!Number.isInteger(year)||year<2000||year>2199||!Number.isSafeInteger(income)||income<1||
       income>1000000000000||!Number.isInteger(bps)||bps<1||bps>10000)return fail('检查年度、净收益和回馈比例。');
   if(await sql('SELECT year FROM periods WHERE creator_id=? AND year=?',year).first())return fail('该年度已结算，不能重复生成账单。',409);
   const version=await revision();
   const ledger=await sql('SELECT income,auto_credit FROM draw_ledger_years WHERE creator_id=? AND year=?',year).first();
   const ledgerIncome=ledger?.income??0,autoCredit=ledger?.auto_credit??0;
   if(body.fromLedger===true&&ledgerIncome!==income)
     return fail('计入分红的金额已变化，请刷新账本后重新预览。',409);
   const members=await rows('SELECT '+columns+' FROM cards c WHERE c.creator_id=? ORDER BY c.number');
   if(members.some(m=>m.status==='review'))return fail('还有待复核的关注状态，请先处理。');
   const eligible=members.filter(m=>['active','left'].includes(m.status));
   const pool=BigInt(income)*BigInt(bps)/10000n;
   if(!pool)return fail('分红池不足 0.01 元，请检查净收益和回馈比例。');
   if(!members.length)return fail('还没有人领卡。请先在「成员与邀请」分享领卡地址并核验关注。');
   if(!members.some(m=>m.status==='active'))return fail('暂无已核验且仍在关注的成员。请先在「成员与邀请」核验关注。');
   const {seats}=await sql('SELECT seats FROM invitation_capacity WHERE creator_id=?').first();
   const {profiles,parts,amounts,counts,paid,held,reserve,publicShare,total:honorUnits}=settleGroups(eligible.map(forScoring),weights,pool,seats);
   const total=profiles.reduce((sum,p)=>sum+p.units,0);
   const summary=Object.keys(paid).map(key=>({key,count:counts[key],amount:Number(paid[key]),held:Number(held[key])}));
   const lines=eligible.map((m,i)=>({number:m.number,code:m.code,audience:profiles[i].audience,
     amount:Number(amounts[i]),units:profiles[i].units,basis:profiles[i].origin,
     base:Number(parts[i].base),honor:Number(parts[i].honor),seat:Number(parts[i].seat)}));
   const reserveDelta=Number(reserve)-autoCredit;
   const snapshot=['reserve-v3',year,income,bps,seats,version,'ledger',ledgerIncome].join('-');
   if(!commit)return reply({snapshot,pool:Number(pool),seats,summary,publicShare:Number(publicShare),reserve:Number(reserve),autoCredit,reserveDelta,lines});
   if(body.snapshot!==snapshot)return fail('账本、名单、名额或规则已变化，请重新预览。',409);
   if(reserveDelta<0)return fail('本年入池额低于已自动入池的金额，请核对净收益和回馈比例。',409);
   // Recheck the live ledger inside the write as well. Only the difference
   // between reserve and the already credited amount increases the pool.
   const saves=[sql(`INSERT INTO periods(creator_id,year,income,bps,pool,units,invite_units,reserve,seat_limit,auto_credit,snapshot)
     VALUES(?,?,?,?,?,?,?,?,?,?,(SELECT ? FROM creators WHERE id=? AND revision=?
       AND coalesce((SELECT income FROM draw_ledger_years WHERE creator_id=? AND year=?),0)=?))`,
     year,income,bps,Number(pool),total,honorUnits,Number(reserve),seats,autoCredit,snapshot,id,version,id,year,ledgerIncome)];
   for(let i=0;i<lines.length;i+=50){
     saves.push(sql(`INSERT INTO payouts(creator_id,year,code,amount,units,basis,audience,base_amount,honor_amount,seat_amount)
       SELECT ?,?,value->>'code',value->>'amount',value->>'units',value->>'basis',value->>'audience',
       value->>'base',value->>'honor',value->>'seat' FROM json_each(?)`,
       year,JSON.stringify(lines.slice(i,i+50))));
   }
   try{await db.batch(saves)}catch{return fail('未写入，请刷新名单并检查是否已结算。',409)}
   return reply({year,pool:Number(pool),count:lines.length});
 }
 async function admin(action,b){
   if(action==='schedule-draw')return draws.schedule(b);
   if(action==='review-prize'||action==='complete-prize')return draws.review(action,b);
   if(action==='revenue'||action.startsWith('revenue-'))return revenue.admin(action,b);
   const {code}=b;
   if(action==='bookings'||action==='booking-update'){
     if(!coffeeEnabled)return fail('未开通预约管理。',404);
     const {status,page,id,slot,decision}=b;
     try{
       const result=await coffeeAdmin(env,{action,status,page,id,slot,decision});
       if(result.headers.get('content-type')?.includes('application/json') && [200,400,409].includes(result.status)){
         const data=await result.json();
         if(action==='bookings'&&result.ok&&status!=='pending')await revenue.markBookings(data.items);
         return reply(data,result.status);
       }
     }catch{/* Keep other admin features available if Coffee is offline. */}
     return fail('暂时连不上 Coffee，请检查预约服务后刷新。',503);
   }
   if(action==='proof-images'||action==='review-proof')return proofs.admin(action,b);
   if(action==='list'){
     const [members,capacity,invitations,proofList,waivers,years,withdrawals,prizeRequests,draw]=await Promise.all([
       rows(`SELECT ${columns},c.issued,c.platform,c.fan,c.channel,c.contact,c.identity_key,c.joined_at,
         COALESCE(c.private_label,i.label,'') AS label,
         COALESCE(i.kind,CASE WHEN c.status='legacy' THEN 'legacy' ELSE 'public' END) AS kind
         FROM cards c LEFT JOIN invitations i ON i.creator_id=c.creator_id AND i.token=c.invite
         WHERE c.creator_id=? ORDER BY c.number`),
       sql('SELECT seats,issued,ordinary FROM invitation_capacity WHERE creator_id=?').first(),
       rows(`SELECT i.label,i.token,i.kind,i.initial,i.title FROM invitations i LEFT JOIN cards c ON c.creator_id=i.creator_id
         AND c.invite=i.token WHERE i.creator_id=? AND c.code IS NULL ORDER BY i.rowid DESC`),
       proofs.list(),
       rows("SELECT request_id,code,tier,reason FROM waivers WHERE creator_id=? AND state='pending'"),
       rows('SELECT year,pool,invite_pool,invite_bps,seat_limit,reserve FROM periods WHERE creator_id=? ORDER BY year DESC'),
       rows(`SELECT w.request_id,w.code,w.year,w.state,w.created,p.amount FROM withdrawals w
         JOIN payouts p USING(creator_id,year,code)
         WHERE w.creator_id=? AND w.state!='returned' AND p.state='due' ORDER BY w.id`),
       rows(`SELECT request_id,code,state,created,amount,'prize' AS kind FROM prize_actions
         WHERE creator_id=? AND state IN ('pending','approved') ORDER BY id`),
       draws.panel()
     ]);
     const profiles=settle(members.map(forScoring),weights,0n).profiles;
     return reply({capacity,invitations,proofs:proofList,waivers,years,withdrawals:[...withdrawals,...prizeRequests],draw,coffeeEnabled,
       members:members.map((m,i)=>({...m,audience:profiles[i].audience,tier:levels[profiles[i].tier].name,
         weight:profiles[i].units/10,weightBasis:m.status==='active'?profiles[i].origin:''}))});
   }
   if(action==='limit'){
     if(!Number.isInteger(b.seats)||b.seats<0||b.seats>1000)return fail('受邀上限应为 0 到 1000 的整数。');
     const changed=await db.prepare(`INSERT INTO invite_limits(creator_id,seats)
       SELECT creator_id,? FROM invitation_capacity WHERE creator_id=? AND issued<=?
       ON CONFLICT(creator_id) DO UPDATE SET seats=excluded.seats RETURNING seats`)
       .bind(b.seats,id,b.seats).first();
     return changed?reply(changed):fail('上限不能小于已发出的邀请数。可先撤回未领取的邀请。',409);
   }
   if(action==='revoke'){
     const revoked=await sql(`DELETE FROM invitations WHERE creator_id=? AND token=?
       AND NOT EXISTS(SELECT 1 FROM cards WHERE creator_id=invitations.creator_id AND invite=invitations.token)
       RETURNING token`,text(b.token,40)).first();
     return revoked?reply({ok:true}):fail('邀请已领取或已撤回，请刷新。',409);
   }
   if(action==='reject-member'){
     if(typeof code!=='string'||!/^\d{16}$/.test(code))return fail('请重新打开成员档案。');
     // The archive trigger and the release are one atomic statement, scoped by creator and original code.
     const rejected=await sql(`DELETE FROM cards WHERE creator_id=? AND code=? AND issued=0
       AND status IN ('pending','review') RETURNING number`,code).first();
     return rejected?reply(rejected):fail('只能拒绝尚未发卡的申请，请刷新后核对。',409);
   }
   if(action==='rejections'){
     const page=b.page??0;
     if(!Number.isSafeInteger(page)||page<0||page>1000000)return fail('页码无效。');
     const records=await rows(`SELECT number,platform,fan,channel,contact,kind,label,joined_at,rejected_at
       FROM rejected_cards WHERE creator_id=? ORDER BY rowid DESC LIMIT 21 OFFSET ?`,page*20);
     return reply({records:records.slice(0,20),more:records.length>20});
   }
   if(action==='member-label'){
     const label=text(b.label,80);
     if(!label||!label.replace(/[\s\p{Cf}]/gu,'')||/[\r\n]/.test(label))return fail('请填写 1 至 80 个字符的备注名称。');
     if(typeof code!=='string'||!/^\d{16}$/.test(code)||typeof b.previous!=='string')return fail('请重新打开成员档案。');
     const saved=await db.prepare(`UPDATE cards SET private_label=?
       WHERE creator_id=? AND code=? AND COALESCE(private_label,(
         SELECT i.label FROM invitations i WHERE i.creator_id=cards.creator_id AND i.token=cards.invite
       ),'')=? RETURNING private_label AS label`).bind(label,id,code,b.previous).first();
     return saved?reply(saved):fail('备注已变化或找不到成员，请刷新后重试。',409);
   }
   if(action==='invite'){
     const label=text(b.label,80);
     if(!label)return fail('请填写受邀粉丝备注。');
     const {kind='contributor',initial=0,title=''}=b;
     if(!['contributor','colleague'].includes(kind)||!Number.isInteger(initial)||!levels[initial]||
        typeof title!=='string'||title.length>40)return fail('请核对邀请身份、初始等级和特别称号。');
     const alphabet='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
     const token=Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>alphabet[n%32]).join('').match(/.{4}/g).join('-');
     // Checking and inserting in one statement prevents two tabs taking the last seat.
     const issued=await db.prepare(`INSERT INTO invitations(creator_id,token,label,kind,initial,title)
       SELECT creator_id,?,?,?,?,? FROM invitation_capacity
       WHERE creator_id=? AND issued<seats AND issued+ordinary<1000 RETURNING token`)
       .bind(token,label,kind,initial,title.trim(),id).first();
     if(!issued)return fail('受邀名额或总席位已满。请检查名额设置或撤回未领取的邀请。',409);
     return reply({token});
   }
   if(action==='preview'||action==='finalize')return period(b,action==='finalize');
   if(action==='bills')return reply(await rows(`SELECT p.*,w.state AS withdrawal,w.comment AS withdrawal_comment
     FROM payouts p ${latestWithdrawal} WHERE p.creator_id=? AND p.year=? ORDER BY p.amount DESC`,b.year));
   if(action==='events')return reply(await rows('SELECT score,reason,created FROM points WHERE creator_id=? AND code=? ORDER BY rowid DESC',code));
   let saved;
   if(action==='member'){
     if(!['active','pending','left','review'].includes(b.status)||!Number.isInteger(b.initial)||!levels[b.initial]||
        typeof b.title!=='string'||b.title.length>40)return fail('请检查资料。');
     const identity=text(b.identity_key,64).normalize('NFKC').replace(/[\s\p{Cf}]/gu,'');
     if(identity.length>64||(!identity&&(b.status==='active'||b.identity_key)))
       return fail('请填写核实后的唯一身份标识，最多 64 个字符。');
     // Keep the binding through unfollows and rechecks. The unique index arbitrates concurrent reviews.
     saved=await db.prepare(`UPDATE OR IGNORE cards SET status=?,initial=?,title=?,identity_key=COALESCE(?,identity_key),
       issued=CASE WHEN ?='active' THEN 1 ELSE issued END
       WHERE creator_id=? AND code=? AND (?!='left' OR issued=1) RETURNING number`)
       .bind(b.status,b.initial,b.title.trim(),identity||null,b.status,id,code,b.status).first();
     if(!saved&&identity){
       const owner=await sql('SELECT number FROM cards WHERE creator_id=? AND identity_key=? COLLATE NOCASE AND code<>?',identity,code).first();
       if(owner)return fail('该身份已绑定 #'+String(owner.number).padStart(4,'0')+'，请核对原卡，不可重复绑定。',409);
     }
   }else if(action==='score'){
     if(!Number.isInteger(b.score)||b.score<1||b.score>100000||!text(b.reason)||!text(b.event,64))return fail('请填写有效贡献分和说明。');
     saved=await sql(`INSERT INTO points(creator_id,event,code,reason,score) SELECT ?,?,?,?,?
       WHERE EXISTS(SELECT 1 FROM cards WHERE creator_id=? AND code=? AND status='active')
       ON CONFLICT DO NOTHING RETURNING event`,b.event,code,text(b.reason),b.score,id,code).first();
   }else if(action==='waiver'){
     if(!text(b.comment,300)||!['approved','returned'].includes(b.state))return fail('请填写审批意见。');
     saved=await db.prepare(`UPDATE waivers SET state=?,comment=?,decided=CURRENT_TIMESTAMP
       WHERE creator_id=? AND request_id=? AND state='pending' RETURNING request_id`).bind(b.state,b.comment,id,b.request).first();
   }else if(action==='review-withdrawal'){
     const comment=text(b.comment,300);
     if(!text(b.request,36)||!['approved','returned'].includes(b.state))return fail('请选择有效的提现申请和审核结果。');
     if(b.state==='returned'&&!comment)return fail('请填写退回原因，最多 300 个字符。');
     saved=await db.prepare(`UPDATE withdrawals SET state=?,comment=?,decided=CURRENT_TIMESTAMP
       WHERE creator_id=? AND request_id=? AND state='pending' AND EXISTS(
         SELECT 1 FROM payouts p WHERE p.creator_id=withdrawals.creator_id AND p.year=withdrawals.year
           AND p.code=withdrawals.code AND p.state='due' AND p.amount>0) RETURNING id`)
       .bind(b.state,b.state==='returned'?comment:null,id,b.request).first();
   }else if(action==='complete-withdrawal'){
     if(!text(b.request,36))return fail('请选择有效的提现申请。');
     saved=await sql(`UPDATE payouts SET state='sent',sent_at=CURRENT_TIMESTAMP
       WHERE creator_id=? AND state='due' AND amount>0 AND (year,code) IN (
         SELECT year,code FROM withdrawals WHERE creator_id=? AND request_id=? AND state='approved'
       ) RETURNING year`,id,b.request).first();
   }else if(action==='pay'){
     const previous={contacted:'due',sent:'contacted',confirmed:'sent'}[b.state];
     if(typeof previous!=='string')return fail('请按顺序登记转账状态。');
     saved=await db.prepare(`UPDATE payouts SET state=?,sent_at=CASE WHEN ?='sent' THEN CURRENT_TIMESTAMP ELSE sent_at END
       WHERE creator_id=? AND code=? AND year=? AND state=? AND amount>0
         AND NOT EXISTS(SELECT 1 FROM withdrawals w WHERE w.creator_id=payouts.creator_id
           AND w.year=payouts.year AND w.code=payouts.code) RETURNING state`).bind(b.state,b.state,id,code,b.year,previous).first();
   }else return fail('未找到操作。',404);
   return saved?reply({ok:true}):fail('记录不存在、状态已变化或操作已完成，请刷新。',409);
 }
 return {admin,revenue,publicCard,privateCard,withdraw,proofs,draws};
}
