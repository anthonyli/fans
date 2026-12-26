import {closeDraws} from './draws.js';
import {serveCoffee} from './coffee.js';
import {createLedger,reply,fail,text} from './ledger.js';
import {adminApi,serveSite} from './admin-auth.js';
import {parsePhoneNumberFromString} from 'libphonenumber-js/max';
const utf8=new TextEncoder();
const localHost=host=>['localhost','127.0.0.1','[::1]'].includes(host);
const digitsOfLength=length=>Array.from(crypto.getRandomValues(new Uint8Array(length/2)),n=>String(n%100).padStart(2,'0')).join('');
const pinValid=pin=>typeof pin==='string'&&/^\d{6}$/.test(pin);
const claimField=(value,max)=>text(text(value,max).normalize('NFKC').replace(/\p{Cf}/gu,''),max);
function wechatContact(value){
 if(/^[a-zA-Z][a-zA-Z0-9_-]{5,19}$/.test(value))return value;
 const digits=value.replace(/[\s()-]/g,'');
 const number=/^1[3-9]\d{9}$/.test(digits)?'+86'+digits:digits;
 if(!/^\+[1-9]\d{1,14}$/.test(number))return '';
 const phone=parsePhoneNumberFromString(number,{extract:false});
 return phone&&['MOBILE','FIXED_LINE_OR_MOBILE'].includes(phone.getType())?phone.number:'';
}
async function verifyPin(env,code,salt,pin,expected){
 const secret=await crypto.subtle.importKey('raw',utf8.encode(env.PIN_PEPPER),
   {name:'HMAC',hash:'SHA-256'},false,['sign','verify']);
 const base=await crypto.subtle.importKey('raw',utf8.encode(pin),'PBKDF2',false,['deriveBits']);
 const digest=await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',
   salt:utf8.encode(JSON.stringify([env.CREATOR_ID,code,salt])),iterations:100000},base,256);
 if(expected)return crypto.subtle.verify('HMAC',secret,Uint8Array.from(atob(expected),c=>c.charCodeAt(0)),digest);
 return btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.sign('HMAC',secret,digest))));
}
async function api(req,env,path){
 const id=env.CREATOR_ID;
 const sql=q=>env.DB.prepare(q);
 if(!id||!env.PIN_PEPPER)return fail('本地服务未配置。',503);
 if(path==='/api/draw'&&req.method==='GET')return createLedger(env).draws.overview();
 if(path==='/api/revenue'&&req.method==='GET'){
   return createLedger(env).revenue.publicList(Number(new URL(req.url).searchParams.get('page')??1));
 }
 if(path==='/api/numbers'&&req.method==='GET'){
   const {results}=await sql('SELECT number FROM cards WHERE creator_id=?').bind(id).all();
   return reply(results.map(row=>row.number));
 }
 if(path==='/api/card-wall'&&req.method==='GET'){
   const {levels,tierFor}=globalThis.demoRewards;
   const {results}=await sql(`SELECT c.number,c.initial,
     COALESCE((
       SELECT SUM(p.score) FROM points p WHERE p.creator_id=c.creator_id AND p.code=c.code
     ),0) AS score
     FROM cards c WHERE c.creator_id=? AND c.status IN ('active','left') ORDER BY c.number`).bind(id).all();
   return reply(results.map(({number,initial,score})=>({number,tier:levels[tierFor(initial,score)].name})));
 }
 if(req.method!=='POST'||req.headers.get('content-type')!=='application/json')return fail('请求格式错误。');
 const origin=req.headers.get('origin');
 if(origin&&origin!==new URL(req.url).origin)return fail('请求来源不匹配。',403);
 if(path==='/api/proofs'&&Number(req.headers.get('Content-Length'))>4096)return fail('仅支持文字，请将贡献说明控制在 400 字以内。',413);
 const body=await req.json().catch(()=>null);
 if(!body)return fail('请检查输入。');
 const {code:barcode,number,pin}=body;
 const ledger=createLedger(env);
 if(path.startsWith('/api/admin/')){
   return adminApi(req,env,path.slice('/api/admin/'.length),body,ledger);
 }
 if(path==='/api/invite'){
   const invite=text(body.invite,40);
   const available=invite&&await sql(`SELECT i.initial FROM invitations i WHERE i.creator_id=? AND i.token=?
     AND NOT EXISTS(SELECT 1 FROM cards c WHERE c.creator_id=i.creator_id AND c.invite=i.token)`).bind(id,invite).first();
   return available?reply({ok:true,tier:globalThis.demoRewards.levels[available.initial].name}):fail('邀请码无效或已使用。已领卡可从「我的收益」查询。',404);
 }
 if(path==='/api/cards'){
   if(!Number.isInteger(number)||number<1||number>1000||!pinValid(pin))return fail('请检查编号和六位查询密码。');
   const platform=claimField(body.platform,40),fan=claimField(body.fan,128),channel=body.channel,invite=text(body.invite,40);
   if(!platform)return fail('请填写关注平台。');
   if(!fan||/\s/.test(fan))return fail('请填写账号 ID，中间不能有空格。');
   let contact=claimField(body.contact,254);
   if(channel==='wechat'){
     contact=wechatContact(contact);
     if(!contact)return fail('微信号需 6–20 位，以字母开头，只能包含字母、数字、下划线和短横线。也可填手机号，中国大陆以外请加 + 和国家或地区码。');
   }else if(channel==='qq'){
     if(!/^[1-9]\d{4,11}$/.test(contact))return fail('QQ 号需 5–12 位数字，不能以 0 开头。');
   }else if(channel==='email'){
     if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact))return fail('请填写完整的邮箱地址。');
   }else return fail('请选择联系方式。');
   if(body.agreed!==true)return fail('请先勾选确认取关规则。');
   // Never take an initial tier, title, or verification status from the applicant.
   const shared=body.invite===undefined||body.invite===''||body.invite===null;
   const grant=shared?{initial:0,title:''}:invite&&await sql('SELECT initial,title FROM invitations WHERE creator_id=? AND token=?').bind(id,invite).first();
   if(!grant)return fail('专属邀请无效，请核对邀请码。',403);
   const barcode=digitsOfLength(16),receipt=digitsOfLength(20);
   const salt=crypto.randomUUID();
   const verifier=await verifyPin(env,barcode,salt,pin);
   const created=await sql(`INSERT INTO cards(creator_id,code,number,salt,verifier,platform,fan,channel,contact,invite,initial,title,status,joined_at,receipt)
      SELECT ?,?,?,?,?,?,?,?,?,?,?,?,'pending',CURRENT_TIMESTAMP,?
      WHERE ${shared?'EXISTS(SELECT 1 FROM invitation_capacity WHERE creator_id=? AND issued+ordinary<1000)'
          :'EXISTS(SELECT 1 FROM invitations WHERE creator_id=? AND token=?)'}
      AND NOT EXISTS(SELECT 1 FROM rejected_cards WHERE creator_id=? AND (code=? OR receipt=?))
      ON CONFLICT DO NOTHING RETURNING number`)
      .bind(id,barcode,number,salt,verifier,platform,fan,channel,contact,shared?null:invite,grant.initial,grant.title,receipt,id,...(shared?[]:[invite]),id,barcode,receipt).first();
   if(!created){
     const duplicate=await sql(`SELECT 1 FROM cards WHERE creator_id=? AND
       ((platform=? COLLATE NOCASE AND fan=? COLLATE NOCASE) OR (channel=? AND contact=? COLLATE NOCASE))`)
       .bind(id,platform,fan,channel,contact).first();
     if(duplicate)return fail('该平台账号或联系方式已登记。请到「我的收益」用编号和查询密码查卡，或使用原申请码。',409);
     return fail(shared?'普通名额已满或编号已被选走，请重新选号。':'编号或邀请已使用，已领卡请到「我的收益」查询。',409);
   }
   return reply({status:'pending',receipt},201);
 }
 if(path==='/api/application'){
   const {receipt}=body;
   if(typeof receipt!=='string'||!/^\d{20}$/.test(receipt))return fail('请提供 20 位申请码。');
   const row=await sql(`SELECT status,code FROM cards WHERE creator_id=? AND receipt=?
     UNION ALL SELECT 'rejected',NULL FROM rejected_cards WHERE creator_id=? AND receipt=?`)
     .bind(id,receipt,id,receipt).first();
   if(!row)return fail('找不到这份申请，请核对申请码。',404);
   if(row.status==='rejected')return reply({status:'rejected'});
   if(!['active','left'].includes(row.status))return reply({status:'pending'});
   return ledger.publicCard(row.code,true);
 }
 const byNumber=number!==undefined;
 const numberRoute=path==='/api/by-number';
 const acceptsNumber=numberRoute||['/api/statement','/api/draw-join','/api/draw-result'].includes(path);
 const short=typeof number==='string'&&/^\d{1,4}$/.test(number)?Number(number):number;
 if(byNumber||numberRoute){
   if(!acceptsNumber||barcode!==undefined||!Number.isInteger(short)||short<1||short>1000)
     return fail('请输入 0001 至 1000 的身份卡编号。');
 }else if(typeof barcode!=='string'||!/^\d{16}$/.test(barcode))return fail('请提供 16 位条码。');
 if(path==='/api/public')return ledger.publicCard(barcode);
 const prize=['/api/draw-join','/api/draw-result','/api/prize-withdraw','/api/prize-convert'].includes(path);
 if(!numberRoute&&!prize&&!['/api/statement','/api/withdraw','/api/apply','/api/proofs','/api/proof-history'].includes(path))return fail('未找到。',404);
 if(!pinValid(pin))return fail('请输入六位查询密码。');
 const ip=req.headers.get('CF-Connecting-IP');
 if(byNumber&&ip&&env.CARD_LOOKUP_LIMIT&&!(await env.CARD_LOOKUP_LIMIT.limit({key:id+':'+ip})).success)
   return fail('查询过于频繁，请稍后再试。',429);
 // Reserve a try on the same record for both identifiers. Capture the code
 // here so a released/reassigned number can never redirect a pending request.
 const now=Math.floor(Date.now()/1000);
 const card=await sql(`UPDATE cards SET
   attempts=CASE WHEN reset_at<=? THEN 1 ELSE attempts+1 END,
   reset_at=CASE WHEN reset_at<=? THEN ? ELSE reset_at END
   WHERE creator_id=? AND ${byNumber?'number':'code'}=? AND (reset_at<=? OR attempts<5)
   RETURNING code,status,verifier,salt`).bind(now,now,now+900,id,byNumber?short:barcode,now).first();
 if(!card)return fail(byNumber?'请核对编号或 15 分钟后再试。若编号已释放，请用原申请码查结果。':'暂时无法查询，请检查卡片或 15 分钟后再试。',429);
 const {code}=card;
 if(!await verifyPin(env,code,card.salt,pin,card.verifier))return fail(byNumber?'身份卡编号或查询密码不正确。':'查询密码不正确。',403);
 await sql('UPDATE cards SET attempts=0,reset_at=0 WHERE creator_id=? AND code=?').bind(id,code).run();
 if(!['active','left'].includes(card.status)){
   if(numberRoute||(byNumber&&path==='/api/statement'))return reply({status:'pending'});
   return fail('请等待创作者核验粉丝身份。',403);
 }
 if(numberRoute)return ledger.publicCard(code,true);
 if(byNumber&&path==='/api/statement')return ledger.privateCard(code,undefined,true);
 if(path==='/api/proofs'||path==='/api/proof-history')return ledger.proofs.member(code,path==='/api/proofs'?body:null);
 if(prize)return ledger.draws.member(path.slice(5),code,body,ledger.privateCard);
 if(path==='/api/withdraw')return ledger.withdraw(code,body.year);
 return ledger.privateCard(code,path==='/api/apply'?(body.reason??''):undefined);
}
export default {
 async scheduled(_event,env){await closeDraws(env)},
 async fetch(req,env){
   const url=new URL(req.url);
   if(!localHost(url.hostname)&&env.ALLOW_REMOTE!=='1')return fail('仅限本地。',403);
   try{
     if(url.pathname==='/coffee'||url.pathname.startsWith('/coffee/'))return await serveCoffee(req,env,url);
     if(!url.pathname.startsWith('/api/'))return await serveSite(req,env,url);
     return await api(req,env,url.pathname)
   }
   catch{return fail('服务暂时不可用，请稍后再试。',503)}
 }
};
