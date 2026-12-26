import {weekSeconds,mondayOf,signupEnd,sundayDraw,maxDrawWeeks,minDrawBudget,defaultDrawWeeks} from '../shared/draw-calendar.ts';

// Draw without modulo bias, including budgets larger than a 32-bit integer.
function below(limit){
 const span=2**48,cutoff=span-span%limit;
 let n;
 do{
   const [a,b,c]=crypto.getRandomValues(new Uint16Array(3));
   n=a*2**32+b*65536+c;
 }while(n>=cutoff);
 return n%limit;
}
function shuffleFirstTen(items){
 for(let i=0;i<Math.min(10,items.length-1);i++){
   const j=i+below(items.length-i);
   [items[i],items[j]]=[items[j],items[i]];
 }
 return items;
}
export function drawPackets(budget,eligible){
 if(!Number.isSafeInteger(budget)||budget<minDrawBudget||budget>=2**48)throw RangeError('红包预算无效');
 // Always split ten packets. Shuffle before assigning so unclaimed slots
 // are random too. Keep at least one cent for every remaining packet.
 const packets=[];
 for(let left=10;left>1;left--){
   const cap=Math.min(budget-left+1,Math.floor(2*budget/left));
   const cents=1+below(cap);
   packets.push(cents);
   budget-=cents;
 }
 packets.push(budget);
 shuffleFirstTen(packets);
 const winners=shuffleFirstTen([...eligible]).slice(0,10).map((code,i)=>({code,amount:packets[i]}));
 // Stable sort preserves random order for a tie.
 return winners.sort((a,b)=>b.amount-a.amount);
}

export async function closeDraws(env){
 const db=env.DB,id=env.CREATOR_ID;
 const {results:due}=await db.prepare(`SELECT starts,budget FROM draw_rounds
   WHERE creator_id=? AND drawn IS NULL AND draw_at<=unixepoch() ORDER BY starts`).bind(id).all();
 for(const {starts,budget} of due){
   const {revision}=await db.prepare('SELECT revision FROM creators WHERE id=?').bind(id).first();
   const {results}=await db.prepare(`SELECT e.code FROM draw_entries e JOIN cards c USING(creator_id,code)
     WHERE e.creator_id=? AND e.starts=? AND c.status='active'`).bind(id,starts).all();
   const prizes=drawPackets(budget,results.map(e=>e.code));
   // A second cron or page refresh can only write if it won the same
   // compare-and-set. A concurrent status change leaves the round for retry.
   const token=crypto.randomUUID();
   await db.batch([
     db.prepare(`UPDATE draw_rounds SET drawn=unixepoch(),draw_id=?,eligible=?
       WHERE creator_id=? AND starts=? AND drawn IS NULL AND draw_at<=unixepoch()
       AND EXISTS(SELECT 1 FROM creators WHERE id=? AND revision=?)`)
       .bind(token,results.length,id,starts,id,revision),
     db.prepare(`UPDATE draw_entries AS e SET amount=p.value->>'amount',best=(p.key=0)
       FROM json_each(?) p WHERE e.creator_id=? AND e.starts=? AND e.code=p.value->>'code'
       AND EXISTS(SELECT 1 FROM draw_rounds WHERE creator_id=? AND starts=? AND draw_id=?)`)
       .bind(JSON.stringify(prizes),id,starts,id,starts,token)
   ]);
 }
}

export function drawActions({env,sql,rows,reply,fail,text}){
 const db=env.DB,id=env.CREATOR_ID;
 async function schedule({starts,draw_at,available,weeks=defaultDrawWeeks}){
   if(!Number.isSafeInteger(starts)||starts<=0||starts!==mondayOf(starts)||draw_at!==sundayDraw(starts))
     return fail('请选择首期开奖日。每周一零点开放，周日 19:00 开奖（北京时间）。');
   if(!Number.isInteger(weeks)||weeks<1||weeks>maxDrawWeeks)return fail('排期期数必须是 1 到 '+maxDrawWeeks+' 之间的整数。');
   const minimum=weeks*minDrawBudget;
   if(!Number.isSafeInteger(available)||available<minimum)
     return fail('排定 '+weeks+' 期至少需要 '+(minimum/100).toFixed(2)+' 元。');
   if(Math.ceil(available/weeks)>=2**48)return fail('单期红包金额过大，请增加期数。');
   const closes=signupEnd(starts);
   // Take the exact displayed balance once. New credits and unused packets
   // stay available for the next series, never enlarging later weeks here.
   const planned=await db.prepare(`WITH RECURSIVE slots(n,total) AS (
       SELECT 0,CAST(? AS INTEGER) UNION ALL SELECT n+1,total FROM slots WHERE n+1<total
     )
     INSERT INTO draw_rounds(creator_id,starts,closes,draw_at,week,weeks,budget,funding)
     SELECT creator_id,?+n*604800,?+n*604800,?+n*604800,n+1,total,available/total+(n<available%total),
       CASE WHEN n=0 THEN credited END
     FROM draw_pool CROSS JOIN slots
     WHERE creator_id=? AND available=? AND reserved=0
       AND unixepoch()<? AND ?<=unixepoch()+31536000
       AND NOT EXISTS(SELECT 1 FROM draw_rounds WHERE creator_id=? AND starts>?)
     RETURNING starts`).bind(weeks,starts,closes,draw_at,id,available,closes,draw_at,id,starts-weekSeconds).first();
   return planned?reply({ok:true}):fail('奖池金额已变化，或所选周已截止或已有排期，请刷新后重新选择。',409);
 }
 async function overview(){
   await closeDraws(env);
   const [current,history]=await Promise.all([
     sql(`SELECT starts,closes,draw_at,week,weeks,budget,unixepoch() AS now,
       (SELECT count(*) FROM draw_entries e WHERE e.creator_id=r.creator_id AND e.starts=r.starts) AS joined
       FROM draw_rounds r WHERE creator_id=? AND drawn IS NULL ORDER BY starts LIMIT 1`).first(),
     rows(`SELECT r.starts,r.draw_at,r.week,r.weeks,min(10,r.eligible) AS winners,
       (SELECT c.number FROM draw_entries e JOIN cards c USING(creator_id,code)
        WHERE e.creator_id=r.creator_id AND e.starts=r.starts AND e.best=1) AS best
       FROM draw_rounds r WHERE creator_id=? AND drawn IS NOT NULL ORDER BY starts DESC LIMIT 8`)
   ]);
   return reply({current:current??null,history});
 }
 async function panel(){
   await closeDraws(env);
   // Bound the history only. A long series must not hide the current
   // registration window or push the last draw and its winners out of view.
   const recent=`SELECT starts FROM draw_rounds WHERE creator_id=? AND drawn IS NOT NULL ORDER BY starts DESC LIMIT 16`;
   const [pool,rounds,actions,prizes]=await Promise.all([
     sql('SELECT credited,annual,automatic,reserved,paid,available,shortfall,unixepoch() AS now FROM draw_pool WHERE creator_id=?').first(),
     rows(`SELECT starts,closes,draw_at,week,weeks,budget,drawn,eligible,joined,paid,winners,best
       FROM draw_summary WHERE creator_id=? AND (drawn IS NULL OR starts IN (${recent})) ORDER BY starts DESC`,id),
     rows(`SELECT code,amount,state,created,sent_at,comment FROM prize_actions WHERE creator_id=?
       AND state IN ('sent','returned','converted') ORDER BY id DESC LIMIT 50`),
     rows(`SELECT starts,code,amount,best FROM draw_entries WHERE creator_id=? AND amount>0 AND starts IN (${recent})
       ORDER BY starts DESC,amount DESC,best DESC`,id)
   ]);
   return {...pool,rounds:rounds.map(r=>({...r,prizes:prizes.filter(p=>p.starts===r.starts)})),actions};
 }
 async function wallet(code){
   await closeDraws(env);
   const [account,packets,actions]=await Promise.all([
     sql('SELECT balance,version FROM prize_accounts WHERE creator_id=? AND code=?',code).first(),
     rows(`SELECT e.starts,r.draw_at,r.week,r.drawn,e.amount,e.best FROM draw_entries e JOIN draw_rounds r USING(creator_id,starts)
       WHERE e.creator_id=? AND e.code=? ORDER BY e.starts DESC`,code),
     rows('SELECT amount,state,created,comment,sent_at FROM prize_actions WHERE creator_id=? AND code=? ORDER BY id DESC',code)
   ]);
   return {...account,packets,actions};
 }
 async function member(action,code,body,statement){
   if(action==='draw-result'){
     if(!Number.isSafeInteger(body.starts))return fail('请选择开奖期数。');
     await closeDraws(env);
     const result=await db.prepare(`SELECT r.starts,r.week,r.draw_at,r.drawn,e.joined,e.amount,e.best
       FROM draw_rounds r LEFT JOIN draw_entries e
         ON r.creator_id=e.creator_id AND r.starts=e.starts AND e.code=?
       WHERE r.creator_id=? AND r.starts=?`).bind(code,id,body.starts).first();
     return result?reply(result):fail('找不到这期活动。',404);
   }
   if(action==='draw-join'){
     if(!Number.isSafeInteger(body.starts))return fail('请选择本期活动。');
     const joined=await sql(`INSERT INTO draw_entries(creator_id,starts,code,joined)
       SELECT r.creator_id,r.starts,c.code,unixepoch() FROM draw_rounds r JOIN cards c USING(creator_id)
       WHERE r.creator_id=? AND r.starts=? AND c.code=? AND c.status='active'
         AND r.drawn IS NULL AND unixepoch()>=r.starts AND unixepoch()<r.closes
       ON CONFLICT DO NOTHING RETURNING starts`,body.starts,code).first();
     if(joined)return reply(joined);
     const previous=await sql(`SELECT e.starts,unixepoch()<r.closes AS open
       FROM draw_entries e JOIN draw_rounds r USING(creator_id,starts)
       WHERE e.creator_id=? AND e.starts=? AND e.code=?`,body.starts,code).first();
     // A returning fan can confirm a successful signup after a reload or a lost response.
     if(body.confirmExisting===true&&previous?.open)return reply({starts:previous.starts});
     return fail(previous?'本期已经报名，无需重复参加。':'本期未开放或不符合参与条件，请刷新查看。',409);
   }
   const {version,amount}=body;
   const convert=action==='prize-convert';
   if(!Number.isSafeInteger(version)||version<0||!Number.isSafeInteger(amount)||amount<1||
     (convert&&(amount%100!==0||amount>10000000)))return fail('请核对金额。每次可用 1 至 100,000 整元兑换贡献分。');
   const request=crypto.randomUUID();
   const save=db.prepare(`INSERT INTO prize_actions(creator_id,code,request_id,amount,state)
     SELECT creator_id,code,?,?,? FROM prize_accounts
     WHERE creator_id=? AND code=? AND version=? AND balance${convert?'>=':'='}?
       AND status IN (${convert?"'active'":"'active','left'"}) RETURNING id`)
     .bind(request,amount,convert?'converted':'pending',id,code,version,amount);
   if(convert){
     // Both changes commit together or neither does. Replaying an old form
     // cannot spend the next whole yuan even if there is enough left.
     await db.batch([save,sql(`INSERT INTO points(creator_id,event,code,reason,score)
       SELECT creator_id,'packet:'||request_id,code,'每周红包兑换',amount/100
       FROM prize_actions WHERE creator_id=? AND request_id=? AND state='converted'`,request)]);
   }else await save.run();
   const saved=await sql('SELECT id FROM prize_actions WHERE creator_id=? AND request_id=?',request).first();
   return saved?statement(code):fail('红包余额或关注状态已变化，请重新查询。',409);
 }
 async function review(action,b){
   if(!text(b.request,36))return fail('请选择红包提现申请。');
   let saved;
   if(action==='complete-prize'){
     saved=await sql(`UPDATE prize_actions SET state='sent',sent_at=CURRENT_TIMESTAMP
       WHERE creator_id=? AND request_id=? AND state='approved' RETURNING id`,b.request).first();
   }else{
     const comment=text(b.comment,300);
     if(!['approved','returned'].includes(b.state)||(b.state==='returned'&&!comment))
       return fail('请选择审核结果，退回需填写原因。');
     saved=await db.prepare(`UPDATE prize_actions SET state=?,comment=?,decided=CURRENT_TIMESTAMP
       WHERE creator_id=? AND request_id=? AND state='pending' RETURNING id`)
       .bind(b.state,b.state==='returned'?comment:null,id,b.request).first();
   }
   return saved?reply({ok:true}):fail('申请状态已变化，请刷新。',409);
 }
 return {schedule,overview,panel,wallet,member,review};
}
